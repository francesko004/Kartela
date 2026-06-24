import { BadRequestException, Inject, Injectable, Logger, NotFoundException, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CreateInvoiceDto } from './dto/create-invoice.dto.js';
import { UpdateInvoiceDto } from './dto/update-invoice.dto.js';
import { PaginationDto, PaginatedResponse } from '../../common/dto/pagination.dto.js';
import { InvoiceStatus, PaymentMethod } from '@prisma/client';
import { FISCALIZATION_PROVIDER, FiscalizationProvider } from './providers/fiscalization.provider.js';
import * as crypto from 'crypto';

@Injectable()
export class BillingService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BillingService.name);
  private invoiceProcessingInterval: NodeJS.Timeout | null = null;
  
  constructor(
    private readonly prisma: PrismaService,
    @Inject(FISCALIZATION_PROVIDER)
    private readonly fiscalizationProvider: FiscalizationProvider,
  ) {}

  onModuleInit() {
    // Process offline invoices 10s after bootstrap, and every 5 minutes thereafter
    setTimeout(() => this.processOfflineInvoices(), 10000);
    this.invoiceProcessingInterval = setInterval(() => this.processOfflineInvoices(), 300000);
  }

  onModuleDestroy() {
    if (this.invoiceProcessingInterval) {
      clearInterval(this.invoiceProcessingInterval);
    }
  }

  async createInvoice(tenantId: string, dto: CreateInvoiceDto, userId: string) {
    await this.ensurePatientBelongsToTenant(tenantId, dto.patient_id);
    if (dto.appointment_id) {
      await this.ensureAppointmentBelongsToPatient(tenantId, dto.appointment_id, dto.patient_id);
    }

    let subtotal = 0;
    const itemsData = dto.items.map((item) => {
      const total = item.quantity * item.unit_price;
      subtotal += total;
      return {
        service_name: item.service_name,
        quantity: item.quantity,
        unit_price: item.unit_price,
        vat_rate: 0.0, // standard 0% for medical services in Albania
        total,
      };
    });

    const vatAmount = 0.0;
    const grandTotal = subtotal + vatAmount;

    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + 30); // 30 days default payment term

    return this.prisma.client.invoice.create({
      data: {
        tenant_id: tenantId,
        patient_id: dto.patient_id,
        appointment_id: dto.appointment_id || null,
        status: InvoiceStatus.DRAFT,
        total_amount: subtotal,
        vat_amount: vatAmount,
        grand_total: grandTotal,
        payment_due_date: dueDate,
        created_by: userId,
        items: {
          create: itemsData,
        },
      },
      include: {
        items: true,
        patient: {
          select: { full_name: true, national_id: true },
        },
      },
    });
  }

  async fiscalizeInvoice(tenantId: string, id: string, paymentMethod: PaymentMethod, userId: string, user?: { role: string; patient_id?: string | null }) {
    const invoice = await this.prisma.client.invoice.findFirst({
      where: { id, tenant_id: tenantId },
      include: {
        items: true,
        tenant: true,
      },
    });

    if (!invoice) {
      throw new NotFoundException(`Invoice with ID ${id} not found`);
    }

    if (user?.role === 'PATIENT' && user?.patient_id && invoice.patient_id !== user.patient_id) {
      throw new NotFoundException(`Invoice with ID ${id} not found`);
    }

    if (invoice.status === InvoiceStatus.PAID) {
      throw new BadRequestException('Invoice is already paid and fiscalized');
    }

    const issuedAt = new Date();
    let fiscalization: Awaited<ReturnType<typeof this.fiscalizationProvider.fiscalize>> | null = null;
    let fiscalizationError: Error | null = null;

    // ── Attempt fiscalization with exponential-backoff retries ─────────────────
    //
    // Retries on transient DPT errors:
    //   • Network / timeout errors
    //   • HTTP 429 (rate limited)
    //   • HTTP 5xx (DPT server-side errors)
    //
    // Does NOT retry on:
    //   • HTTP 400/401/403/404 — invoice data is bad, retries won't help
    //   • Stub mode — not a real provider, no point retrying
    //
    // If all attempts fail, falls through to the OFFLINE_FALLBACK path below.

    const RETRY_ATTEMPTS = 3;
    const BASE_DELAY_MS   = 1_000;  // 1 second
    const MAX_DELAY_MS    = 8_000;  // 8 seconds

    for (let attempt = 1; attempt <= RETRY_ATTEMPTS; attempt++) {
      try {
        fiscalization = await this.fiscalizationProvider.fiscalize({
          invoiceId: invoice.id,
          tenantFiscalCode: invoice.tenant.fiscal_code,
          amount: Number(invoice.grand_total),
          paymentMethod,
          issuedAt,
          items: invoice.items.map((item) => ({
            name: item.service_name,
            quantity: item.quantity,
            unitPrice: Number(item.unit_price),
            totalPrice: Number(item.total),
          })),
        });
        // Success — break out of retry loop
        break;
      } catch (err: any) {
        fiscalizationError = err;
        const isRetriable =
          attempt < RETRY_ATTEMPTS && (
            err?.code === 'ECONNRESET' ||
            err?.code === 'ENOTFOUND' ||
            err?.code === 'ETIMEDOUT' ||
            err?.code === 'ECONNREFUSED' ||
            err?.response?.status === 429 ||
            (err?.response?.status !== undefined && err.response.status >= 500)
          );

        if (isRetriable) {
          // Exponential backoff: 1 s → 2 s → 4 s
          const delay = Math.min(BASE_DELAY_MS * Math.pow(2, attempt - 1), MAX_DELAY_MS);
          this.logger.warn(
            `⚠️  DPT fiscalization attempt ${attempt}/${RETRY_ATTEMPTS} failed ` +
            `[${err?.response?.status ?? err?.code ?? 'network'}]: ${err.message}. ` +
            `Retrying in ${delay}ms…`
          );
          await new Promise<void>((resolve) => setTimeout(resolve, delay));
        } else {
          // Non-retriable or last attempt — stop retrying
          this.logger.error(
            `DPT fiscalization failed (non-retriable, attempt ${attempt}/${RETRY_ATTEMPTS}): ${err.message}`
          );
          break;
        }
      }
    }

    // ── Apply fiscalization result or fallback to offline ─────────────────────

    if (fiscalization) {
      // Check if fiscalization was done in stub mode
      if (fiscalization.mode === 'stub') {
        this.logger.warn(
          `⚠️  Invoice ${id} fiscalized in STUB mode - NOT legally valid!\n` +
          `Configure DPT certificates and set FISCALIZATION_PROVIDER=production for real fiscalization.`
        );
      }

      // Update invoice fields with tenant scope on the final write.
      await this.prisma.client.invoice.updateMany({
        where: { id, tenant_id: tenantId },
        data: {
          status: InvoiceStatus.PAID,
          fiscal_code: fiscalization.nslf,
          fiscal_url: fiscalization.verificationUrl,
          invoice_number: fiscalization.invoiceNumber,
          updated_by: userId,
        },
      });
      const updatedInvoice = await this.findInvoice(tenantId, id);

      // Record payment transaction
      await this.prisma.client.payment.create({
        data: {
          tenant_id: tenantId,
          invoice_id: id,
          amount: invoice.grand_total,
          payment_method: paymentMethod,
          transaction_ref: `FISK-${fiscalization.nivf.slice(0, 8)}`,
          created_by: userId,
        },
      });

      return {
        ...updatedInvoice,
        nivf: fiscalization.nivf,
        fiscalization_provider: fiscalization.provider,
        fiscalization_mode: fiscalization.mode,
        verification_url: fiscalization.verificationUrl,
        warning: fiscalization.mode === 'stub' ? 'This invoice was fiscalized in stub mode and is NOT legally valid.' : undefined,
      };
    }

    // All retry attempts exhausted or non-retriable error — offline fallback
    {
      const year = issuedAt.getFullYear();
      const random = crypto.randomInt(100000, 999999);
      const tempInvoiceNumber = `OFFLINE_${invoice.tenant.fiscal_code || 'UNCONFIGURED-NIPT'}/${year}/${random}`;
      const tempNivf = crypto.createHash('sha256').update(`${tempInvoiceNumber}_${invoice.grand_total.toString()}`).digest('hex').toUpperCase();
      const tempNslf = `OFFLINE_${crypto.randomUUID()}`;
      const tempUrl = `https://efiskalizimi.tatime.gov.al/temporary-offline-link?invoiceId=${invoice.id}`;

      this.logger.warn(
        `⚠️  Invoice ${id} fiscalized in OFFLINE mode - NOT legally valid!\n` +
        `DPT fiscalization failed after ${RETRY_ATTEMPTS} attempts: ${fiscalizationError?.message}\n` +
        `Invoice will be retried automatically when DPT becomes available.`
      );

      // Update invoice as paid offline (do not specify 'notes').
      await this.prisma.client.invoice.updateMany({
        where: { id, tenant_id: tenantId },
        data: {
          status: InvoiceStatus.PAID,
          fiscal_code: tempNslf,
          fiscal_url: tempUrl,
          invoice_number: tempInvoiceNumber,
          updated_by: userId,
        },
      });
      const updatedInvoice = await this.findInvoice(tenantId, id);

      // Record payment transaction
      await this.prisma.client.payment.create({
        data: {
          tenant_id: tenantId,
          invoice_id: id,
          amount: invoice.grand_total,
          payment_method: paymentMethod,
          transaction_ref: `OFFLINE-${tempNivf.slice(0, 8)}`,
          created_by: userId,
        },
      });

      return {
        ...updatedInvoice,
        nivf: tempNivf,
        fiscalization_provider: 'OFFLINE_FALLBACK',
        fiscalization_mode: 'offline',
        verification_url: tempUrl,
        warning: 'Invoice fiscalized in offline mode. DPT verification is required for legal validity.',
      };
    }
  }

  async findTenantInvoices(tenantId: string, pagination?: PaginationDto, user?: { role: string; patient_id?: string | null }): Promise<PaginatedResponse<any>> {
    const page = pagination?.page || 1;
    const limit = pagination?.limit || 20;
    const skip = (page - 1) * limit;

    const where: any = { tenant_id: tenantId };
    if (user?.role === 'PATIENT' && user?.patient_id) {
      where.patient_id = user.patient_id;
    }

    const [data, total] = await Promise.all([
      this.prisma.client.invoice.findMany({
        where,
        skip,
        take: limit,
        include: {
          patient: {
            select: { full_name: true },
          },
        },
        orderBy: { created_at: 'desc' },
      }),
      this.prisma.client.invoice.count({ where }),
    ]);

    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async updateInvoice(tenantId: string, id: string, dto: UpdateInvoiceDto) {
    const invoice = await this.findInvoice(tenantId, id);

    if (invoice.status === InvoiceStatus.PAID) {
      throw new BadRequestException('Cannot update a paid and fiscalized invoice');
    }

    if (dto.items) {
      let subtotal = 0;
      const itemsData = dto.items.map((item) => {
        const total = item.quantity * item.unit_price;
        subtotal += total;
        return {
          invoice_id: id,
          service_name: item.service_name,
          quantity: item.quantity,
          unit_price: item.unit_price,
          vat_rate: 0.0,
          total,
        };
      });

      const grandTotal = subtotal;

      await this.prisma.client.$transaction([
        this.prisma.client.invoiceItem.deleteMany({
          where: { invoice_id: id, invoice: { tenant_id: tenantId } },
        }),
        this.prisma.client.invoice.updateMany({
          where: { id, tenant_id: tenantId },
          data: {
            total_amount: subtotal,
            grand_total: grandTotal,
          },
        }),
        this.prisma.client.invoiceItem.createMany({ data: itemsData }),
      ]);

      return this.findInvoice(tenantId, id);
    }

    return invoice;
  }

  async deleteInvoice(tenantId: string, id: string) {
    const invoice = await this.findInvoice(tenantId, id);

    if (invoice.status === InvoiceStatus.PAID) {
      throw new BadRequestException('Cannot delete a paid and fiscalized invoice');
    }

    await this.prisma.client.$transaction([
      this.prisma.client.payment.deleteMany({ where: { invoice_id: id, tenant_id: tenantId } }),
      this.prisma.client.invoiceItem.deleteMany({ where: { invoice_id: id, invoice: { tenant_id: tenantId } } }),
      this.prisma.client.invoice.deleteMany({ where: { id, tenant_id: tenantId } }),
    ]);

    return { success: true };
  }

  async findInvoice(tenantId: string, id: string, user?: { role: string; patient_id?: string | null }) {
    const invoice = await this.prisma.client.invoice.findFirst({
      where: { id, tenant_id: tenantId },
      include: {
        items: true,
        payments: true,
        patient: true,
        tenant: true,
      },
    });

    if (!invoice) {
      throw new NotFoundException(`Invoice with ID ${id} not found`);
    }

    if (user?.role === 'PATIENT' && user?.patient_id && invoice.patient_id !== user.patient_id) {
      throw new NotFoundException(`Invoice with ID ${id} not found`);
    }

    return invoice;
  }

  private async ensurePatientBelongsToTenant(tenantId: string, patientId: string) {
    const patient = await this.prisma.client.patient.findFirst({
      where: { id: patientId, tenant_id: tenantId },
      select: { id: true },
    });
    if (!patient) {
      throw new NotFoundException(`Patient with ID ${patientId} not found`);
    }
  }

  private async ensureAppointmentBelongsToPatient(tenantId: string, appointmentId: string, patientId: string) {
    const appointment = await this.prisma.client.appointment.findFirst({
      where: { id: appointmentId, tenant_id: tenantId, patient_id: patientId },
      select: { id: true },
    });
    if (!appointment) {
      throw new BadRequestException('Appointment does not belong to the selected patient');
    }
  }

  /**
   * Process offline invoices that failed DPT fiscalization.
   * Uses raw SQL to bypass RLS for cross-tenant background processing.
   */
  async processOfflineInvoices() {
    try {
      // Use raw SQL to bypass RLS - this is a cross-tenant background job
      const offlineInvoices = await this.prisma.$queryRaw`
        SELECT 
          i.id,
          i.tenant_id,
          i.grand_total,
          i.status,
          t.fiscal_code as tenant_fiscal_code
        FROM invoices i
        JOIN tenants t ON i.tenant_id = t.id
        WHERE i.status = 'PAID' 
          AND i.fiscal_code LIKE 'OFFLINE_%'
        LIMIT 50
      ` as any[];

      if (!offlineInvoices || offlineInvoices.length === 0) {
        return;
      }

      this.logger.log(`Found ${offlineInvoices.length} offline invoices to retry fiscalization`);

      for (const invoice of offlineInvoices) {
        try {
          // Get invoice items using raw SQL
          const items = await this.prisma.$queryRaw`
            SELECT 
              ii.service_name,
              ii.quantity,
              ii.unit_price as "unitPrice",
              ii.total as "totalPrice"
            FROM invoice_items ii
            JOIN invoices i ON i.id = ii.invoice_id
            WHERE ii.invoice_id = ${invoice.id}
              AND i.tenant_id = ${invoice.tenant_id}
          ` as any[];

          // Get payment info
          const payments = await this.prisma.$queryRaw`
            SELECT 
              payment_method,
              paid_at
            FROM payments
            WHERE invoice_id = ${invoice.id}
              AND tenant_id = ${invoice.tenant_id}
            ORDER BY created_at DESC
            LIMIT 1
          ` as any[];

          if (!payments || payments.length === 0) {
            continue;
          }

          const payment = payments[0];
          const paymentMethod = payment.payment_method as PaymentMethod;
          const issuedAt = payment.paid_at || new Date();

          const fiscalization = await this.fiscalizationProvider.fiscalize({
            invoiceId: invoice.id,
            tenantFiscalCode: invoice.tenant_fiscal_code,
            amount: Number(invoice.grand_total),
            paymentMethod,
            issuedAt,
            subsequentDeliveryType: 1,
            items: items.map((item: any) => ({
              name: item.service_name,
              quantity: item.quantity,
              unitPrice: Number(item.unitPrice),
              totalPrice: Number(item.totalPrice),
            })),
          });

          // Update invoice with real fiscalization
          await this.prisma.$executeRaw`
            UPDATE invoices 
            SET fiscal_code = ${fiscalization.nslf},
                fiscal_url = ${fiscalization.verificationUrl},
                invoice_number = ${fiscalization.invoiceNumber},
                updated_at = NOW()
            WHERE id = ${invoice.id}
              AND tenant_id = ${invoice.tenant_id}
          `;

          // Update payment transaction reference
          await this.prisma.$executeRaw`
            UPDATE payments 
            SET transaction_ref = ${`FISK-${fiscalization.nivf.slice(0, 8)}`}
            WHERE invoice_id = ${invoice.id}
              AND tenant_id = ${invoice.tenant_id}
          `;

          this.logger.log(`Successfully re-fiscalized offline invoice ${invoice.id}`);
        } catch (err) {
          this.logger.warn(`Failed to re-fiscalize invoice ${invoice.id}: ${err}`);
          // ignore individual error, retry next time
        }
      }
    } catch (e) {
      this.logger.warn(`Error processing offline invoices: ${e}`);
    }
  }

  async voidInvoice(tenantId: string, id: string, userId: string) {
    const invoice = await this.prisma.client.invoice.findFirst({
      where: { id, tenant_id: tenantId },
      include: {
        items: true,
        tenant: true,
      },
    });

    if (!invoice) {
      throw new NotFoundException(`Invoice with ID ${id} not found`);
    }

    if (invoice.status !== InvoiceStatus.PAID) {
      throw new BadRequestException('Only paid and fiscalized invoices can be voided');
    }

    if (invoice.fiscal_code && invoice.fiscal_code.startsWith('VOID_')) {
      throw new BadRequestException('Invoice is already voided');
    }

    // Create correction invoice with negative quantities and values
    const correctionInvoice = await this.prisma.client.invoice.create({
      data: {
        tenant_id: tenantId,
        patient_id: invoice.patient_id,
        appointment_id: invoice.appointment_id,
        status: InvoiceStatus.PAID,
        total_amount: -invoice.total_amount,
        vat_amount: -invoice.vat_amount,
        grand_total: -invoice.grand_total,
        payment_due_date: new Date(),
        created_by: userId,
        invoice_number: `CORR-${invoice.invoice_number}`,
        fiscal_code: `VOID-${invoice.fiscal_code}`,
        fiscal_url: invoice.fiscal_url,
        items: {
          create: invoice.items.map((item) => ({
            service_name: `[Correction] ${item.service_name}`,
            quantity: -item.quantity,
            unit_price: item.unit_price,
            vat_rate: item.vat_rate,
            total: -item.total,
          })),
        },
      },
    });

    // Create a negative payment record for the correction
    const correctionPayment = await this.prisma.client.payment.create({
      data: {
        tenant_id: tenantId,
        invoice_id: correctionInvoice.id,
        amount: invoice.grand_total, // Use positive amount for the payment record
        payment_method: PaymentMethod.CASH,
        transaction_ref: `VOID-${invoice.id.slice(0, 8)}`,
        created_by: userId,
      },
    });

    try {
      const fiscalization = await this.fiscalizationProvider.fiscalize({
        invoiceId: correctionInvoice.id,
        tenantFiscalCode: invoice.tenant.fiscal_code,
        amount: Number(invoice.grand_total),
        paymentMethod: PaymentMethod.CASH,
        issuedAt: new Date(),
        items: invoice.items.map((item) => ({
          name: `[Correction] ${item.service_name}`,
          quantity: -item.quantity,
          unitPrice: Number(item.unit_price),
          totalPrice: -Number(item.total),
        })),
      });

      await this.prisma.client.invoice.updateMany({
        where: { id: correctionInvoice.id, tenant_id: tenantId },
        data: {
          fiscal_code: fiscalization.nslf,
          fiscal_url: fiscalization.verificationUrl,
          invoice_number: fiscalization.invoiceNumber,
        },
      });

      await this.prisma.client.payment.updateMany({
        where: { id: correctionPayment.id, tenant_id: tenantId },
        data: {
          transaction_ref: `FISK-${fiscalization.nivf.slice(0, 8)}`,
        },
      });
    } catch (err) {
      const issuedAt = new Date();
      const year = issuedAt.getFullYear();
      const random = crypto.randomInt(100000, 999999);
      const tempInvoiceNumber = `OFFLINE_CORR_${invoice.tenant.fiscal_code || 'UNCONFIGURED-NIPT'}/${year}/${random}`;
      const tempNslf = `OFFLINE_VOID_${crypto.randomUUID()}`;
      
      await this.prisma.client.invoice.updateMany({
        where: { id: correctionInvoice.id, tenant_id: tenantId },
        data: {
          fiscal_code: tempNslf,
          invoice_number: tempInvoiceNumber,
        },
      });
    }

    await this.prisma.client.invoice.updateMany({
      where: { id, tenant_id: tenantId },
      data: {
        fiscal_code: `VOID_${invoice.fiscal_code}`,
      },
    });

    return correctionInvoice;
  }
}
