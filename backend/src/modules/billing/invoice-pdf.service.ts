import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import PDFDocument from 'pdfkit';

interface InvoicePdfData {
  id: string;
  invoice_number?: string | null;
  status?: string;
  total_amount?: unknown;
  vat_amount?: unknown;
  grand_total?: unknown;
  payment_due_date?: Date | string;
  created_at?: Date | string;
  fiscal_code?: string | null;
  fiscal_url?: string | null;
  tenant?: {
    name?: string;
    fiscal_code?: string | null;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
  } | null;
  patient?: {
    full_name?: string;
    national_id?: string | null;
    phone?: string | null;
    email?: string | null;
  } | null;
  items?: Array<{
    service_name: string;
    quantity: unknown;
    unit_price: unknown;
    vat_rate?: unknown;
    total: unknown;
  }>;
  payments?: Array<{
    amount?: unknown;
    method?: string | null;
    paid_at?: Date | string | null;
  }>;
}

@Injectable()
export class InvoicePdfService {
  constructor(private readonly prisma: PrismaService) {}

  async generateInvoicePdf(invoiceId: string, tenantId: string): Promise<Buffer> {
    const invoice = await this.prisma.client.invoice.findFirst({
      where: { id: invoiceId, tenant_id: tenantId },
      include: {
        items: true,
        patient: true,
        tenant: true,
        payments: true,
      },
    }) as InvoicePdfData | null;

    if (!invoice) {
      throw new NotFoundException(`Invoice with ID ${invoiceId} not found`);
    }

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const tenant = invoice.tenant || {};
      const patient = invoice.patient || {};
      const generatedAt = new Date();
      const invoiceNo = invoice.invoice_number || invoice.id.slice(0, 8).toUpperCase();

      this.drawHeader(doc, tenant.name || 'Kartela.al Clinic', invoiceNo, invoice.status || 'DRAFT');
      this.drawParties(doc, tenant, patient, invoice);
      this.drawItems(doc, invoice.items || []);
      this.drawTotals(doc, invoice);
      this.drawFiscalization(doc, invoice);
      this.drawPaymentSummary(doc, invoice.payments || []);
      this.drawFooter(doc, tenant.name || 'Kartela.al Clinic', generatedAt);

      doc.end();
    });
  }

  private drawHeader(doc: PDFKit.PDFDocument, tenantName: string, invoiceNo: string, status: string) {
    doc.rect(0, 0, doc.page.width, 116).fill('#0f172a');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(22).text(tenantName, 48, 32, { width: 280 });
    doc.font('Helvetica').fontSize(9).fillColor('#cbd5e1').text('Fature profesionale per sherbime shendetesore', 48, 62);

    doc.font('Helvetica-Bold').fontSize(18).fillColor('#ffffff').text('FATURE / INVOICE', 315, 32, {
      width: 230,
      align: 'right',
    });
    doc.font('Helvetica').fontSize(9).fillColor('#cbd5e1').text(`Nr. ${invoiceNo}`, 315, 58, {
      width: 230,
      align: 'right',
    });

    doc.roundedRect(412, 78, 133, 22, 11).fill(this.statusColor(status));
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#ffffff').text(status.replace(/_/g, ' '), 422, 85, {
      width: 113,
      align: 'center',
    });

    doc.fillColor('#0f172a');
  }

  private drawParties(
    doc: PDFKit.PDFDocument,
    tenant: NonNullable<InvoicePdfData['tenant']>,
    patient: NonNullable<InvoicePdfData['patient']>,
    invoice: InvoicePdfData,
  ) {
    const y = 146;
    this.drawCard(doc, 48, y, 240, 144, 'KLINIKA');
    this.keyValue(doc, 'Emri', tenant.name || '-', 66, y + 34);
    this.keyValue(doc, 'NIPT', tenant.fiscal_code || '-', 66, y + 54);
    this.keyValue(doc, 'Adresa', tenant.address || '-', 66, y + 74);
    this.keyValue(doc, 'Telefon', tenant.phone || '-', 66, y + 94);
    this.keyValue(doc, 'Email', tenant.email || '-', 66, y + 114);

    this.drawCard(doc, 306, y, 239, 144, 'PACIENTI / FATURA');
    this.keyValue(doc, 'Pacienti', patient.full_name || '-', 324, y + 34);
    this.keyValue(doc, 'ID Kombetar', patient.national_id || '-', 324, y + 54);
    this.keyValue(doc, 'Telefon', patient.phone || '-', 324, y + 74);
    this.keyValue(doc, 'Data', this.formatDate(invoice.created_at || new Date()), 324, y + 94);
    this.keyValue(doc, 'Afati', this.formatDate(invoice.payment_due_date || new Date()), 324, y + 114);

    doc.y = y + 174;
  }

  private drawItems(doc: PDFKit.PDFDocument, items: NonNullable<InvoicePdfData['items']>) {
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#0f172a').text('Sherbimet', 48, doc.y);
    doc.font('Helvetica').fontSize(8).fillColor('#64748b').text('Detajet e sherbimeve te faturuara.', 48, doc.y + 17);

    const tableTop = doc.y + 42;
    doc.roundedRect(48, tableTop, 497, 28, 8).fill('#f1f5f9');
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#334155');
    doc.text('Sherbimi', 62, tableTop + 10, { width: 190 });
    doc.text('Sasia', 260, tableTop + 10, { width: 48, align: 'right' });
    doc.text('Cmimi', 318, tableTop + 10, { width: 78, align: 'right' });
    doc.text('TVSH', 404, tableTop + 10, { width: 48, align: 'right' });
    doc.text('Totali', 462, tableTop + 10, { width: 66, align: 'right' });

    let y = tableTop + 42;
    if (items.length === 0) {
      doc.font('Helvetica').fontSize(9).fillColor('#64748b').text('Nuk ka sherbime te regjistruara.', 62, y);
      doc.y = y + 28;
      return;
    }

    items.forEach((item, index) => {
      if (y > 700) {
        doc.addPage();
        y = 64;
      }

      const rowHeight = Math.max(doc.heightOfString(item.service_name, { width: 190 }), 28) + 10;
      if (index % 2 === 0) {
        doc.roundedRect(48, y - 8, 497, rowHeight, 6).fill('#fafafa');
      }

      doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text(item.service_name, 62, y, { width: 190 });
      doc.font('Helvetica').fontSize(8).fillColor('#334155');
      doc.text(String(item.quantity), 260, y, { width: 48, align: 'right' });
      doc.text(this.money(item.unit_price), 318, y, { width: 78, align: 'right' });
      doc.text(`${Number(item.vat_rate || 0)}%`, 404, y, { width: 48, align: 'right' });
      doc.font('Helvetica-Bold').text(this.money(item.total), 462, y, { width: 66, align: 'right' });
      y += rowHeight;
    });

    doc.y = y + 18;
  }

  private drawTotals(doc: PDFKit.PDFDocument, invoice: InvoicePdfData) {
    if (doc.y > 660) doc.addPage();

    const x = 330;
    const y = doc.y;
    doc.roundedRect(x, y, 215, 108, 12).fill('#f8fafc').stroke('#e2e8f0');
    this.totalLine(doc, 'Nentotali', this.money(invoice.total_amount), x + 16, y + 18, false);
    this.totalLine(doc, 'TVSH', this.money(invoice.vat_amount), x + 16, y + 42, false);
    doc.moveTo(x + 16, y + 67).lineTo(x + 199, y + 67).stroke('#cbd5e1');
    this.totalLine(doc, 'TOTALI', this.money(invoice.grand_total), x + 16, y + 76, true);
    doc.y = y + 130;
  }

  private drawFiscalization(doc: PDFKit.PDFDocument, invoice: InvoicePdfData) {
    if (!invoice.fiscal_code && !invoice.fiscal_url) return;
    if (doc.y > 705) doc.addPage();

    const y = doc.y;
    doc.roundedRect(48, y, 497, 62, 10).fill('#ecfdf5').stroke('#bbf7d0');
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#047857').text('Fiskalizimi', 66, y + 14);
    doc.font('Helvetica').fontSize(8).fillColor('#0f172a').text(`Kodi fiskal: ${invoice.fiscal_code || '-'}`, 66, y + 31, { width: 460 });
    if (invoice.fiscal_url) {
      doc.fillColor('#2563eb').text(`Verifikimi: ${invoice.fiscal_url}`, 66, y + 45, {
        width: 460,
        link: invoice.fiscal_url,
      });
    }
    doc.y = y + 80;
  }

  private drawPaymentSummary(doc: PDFKit.PDFDocument, payments: NonNullable<InvoicePdfData['payments']>) {
    if (payments.length === 0) return;
    if (doc.y > 705) doc.addPage();

    const paid = payments.reduce((sum, payment) => sum + this.num(payment.amount), 0);
    const y = doc.y;
    doc.roundedRect(48, y, 497, 44, 10).fill('#eff6ff').stroke('#bfdbfe');
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#1d4ed8').text('Pagesat', 66, y + 14);
    doc.font('Helvetica').fontSize(8).fillColor('#0f172a').text(`Paguar: ${this.money(paid)} | Pagesa: ${payments.length}`, 150, y + 14);
    doc.y = y + 62;
  }

  private drawFooter(doc: PDFKit.PDFDocument, tenantName: string, generatedAt: Date) {
    const footerY = 778;
    doc.moveTo(48, footerY).lineTo(545, footerY).stroke('#e2e8f0');
    doc.font('Helvetica').fontSize(7).fillColor('#94a3b8').text(
      `Gjeneruar automatikisht nga ${tenantName} ne Kartela.al me ${this.formatDateTime(generatedAt)}.`,
      48,
      footerY + 10,
      { width: 497, align: 'center' },
    );
  }

  private drawCard(doc: PDFKit.PDFDocument, x: number, y: number, width: number, height: number, title: string) {
    doc.roundedRect(x, y, width, height, 12).fill('#ffffff').stroke('#e2e8f0');
    doc.roundedRect(x, y, width, 26, 12).fill('#f8fafc');
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text(title, x + 18, y + 10);
  }

  private keyValue(doc: PDFKit.PDFDocument, key: string, value: string, x: number, y: number) {
    doc.font('Helvetica').fontSize(7).fillColor('#64748b').text(`${key}:`, x, y, { width: 72 });
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text(value, x + 76, y, { width: 145 });
  }

  private totalLine(doc: PDFKit.PDFDocument, label: string, value: string, x: number, y: number, strong: boolean) {
    doc.font(strong ? 'Helvetica-Bold' : 'Helvetica').fontSize(strong ? 11 : 8).fillColor(strong ? '#059669' : '#64748b').text(label, x, y, { width: 78 });
    doc.font('Helvetica-Bold').fontSize(strong ? 11 : 8).fillColor(strong ? '#059669' : '#0f172a').text(value, x + 84, y, { width: 100, align: 'right' });
  }

  private statusColor(status: string) {
    if (status === 'PAID') return '#059669';
    if (status === 'OVERDUE') return '#dc2626';
    if (status === 'SENT') return '#2563eb';
    if (status === 'CANCELLED') return '#64748b';
    return '#d97706';
  }

  private money(value: unknown) {
    return `${this.num(value).toLocaleString('sq-AL')} Lek`;
  }

  private num(value: unknown) {
    const normalized = Number(value || 0);
    return Number.isFinite(normalized) ? normalized : 0;
  }

  private formatDate(value: Date | string) {
    return new Date(value).toLocaleDateString('sq-AL');
  }

  private formatDateTime(value: Date | string) {
    return new Date(value).toLocaleString('sq-AL', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  }
}
