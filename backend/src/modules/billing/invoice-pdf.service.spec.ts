import { Test, TestingModule } from '@nestjs/testing';
import { InvoicePdfService } from './invoice-pdf.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotFoundException } from '@nestjs/common';

describe('InvoicePdfService', () => {
  let service: InvoicePdfService;
  let mockPrisma: any;

  const tenantId = 'tenant-uuid-1';
  const invoiceId = 'invoice-uuid-1';

  beforeEach(async () => {
    mockPrisma = {
      client: {
        invoice: {
          findFirst: jest.fn().mockResolvedValue({
            id: invoiceId,
            tenant_id: tenantId,
            invoice_number: 'INV-2026-0001',
            status: 'PAID',
            total_amount: 5000,
            vat_amount: 1000,
            grand_total: 6000,
            created_at: new Date('2026-06-22T09:00:00Z'),
            payment_due_date: new Date('2026-06-29T09:00:00Z'),
            fiscal_code: 'NSLF-123',
            fiscal_url: 'https://verify.example/invoice',
            tenant: {
              name: 'Klinika Test',
              fiscal_code: 'L12345678A',
              address: 'Tirane',
              phone: '+355****4567',
              email: 'info@example.com',
            },
            patient: {
              full_name: 'Arta Hoxha',
              national_id: 'J12345678K',
              phone: '+355****9999',
              email: 'arta@example.com',
            },
            items: [
              {
                service_name: 'Consultation',
                quantity: 1,
                unit_price: 5000,
                vat_rate: 20,
                total: 5000,
              },
            ],
            payments: [
              {
                amount: 6000,
                method: 'CASH',
                paid_at: new Date('2026-06-22T10:00:00Z'),
              },
            ],
          }),
        },
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvoicePdfService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<InvoicePdfService>(InvoicePdfService);
  });

  it('generates a non-empty tenant-scoped invoice PDF', async () => {
    const buffer = await service.generateInvoicePdf(invoiceId, tenantId);

    expect(mockPrisma.client.invoice.findFirst).toHaveBeenCalledWith({
      where: { id: invoiceId, tenant_id: tenantId },
      include: {
        items: true,
        patient: true,
        tenant: true,
        payments: true,
      },
    });
    expect(buffer.length).toBeGreaterThan(1000);
    expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('throws NotFoundException when the invoice is outside tenant scope', async () => {
    mockPrisma.client.invoice.findFirst.mockResolvedValue(null);

    await expect(service.generateInvoicePdf(invoiceId, tenantId)).rejects.toThrow(NotFoundException);
  });
});
