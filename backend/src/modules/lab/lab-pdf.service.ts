import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { LabService } from './lab.service.js';

interface LabPdfUser {
  role: string;
  patient_id?: string | null;
}

interface LabPdfOrder {
  id: string;
  status?: string;
  notes?: string | null;
  created_at?: Date | string;
  patient?: {
    id?: string;
    full_name?: string;
    national_id?: string | null;
    date_of_birth?: Date | string | null;
    gender?: string | null;
  } | null;
  ordered_by?: {
    first_name?: string | null;
    last_name?: string | null;
    email?: string | null;
  } | null;
  results?: Array<{
    test_name: string;
    value: string;
    unit?: string | null;
    reference_range?: string | null;
    is_abnormal?: boolean;
    created_at?: Date | string;
    updated_at?: Date | string;
  }>;
}

@Injectable()
export class LabPdfService {
  constructor(private readonly labService: LabService) {}

  async generateLabOrderPdf(tenantId: string, orderId: string, user?: LabPdfUser): Promise<Buffer> {
    const order = await this.labService.findOrder(tenantId, orderId, user) as LabPdfOrder;

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const generatedAt = new Date();
      const orderedAt = order.created_at ? new Date(order.created_at) : generatedAt;
      const doctorName = this.joinName(order.ordered_by?.first_name, order.ordered_by?.last_name) || 'Mjeku';
      const patientName = order.patient?.full_name || 'Pacienti';
      const shortId = order.id.slice(0, 8).toUpperCase();

      this.drawHeader(doc, shortId, order.status || 'ORDERED');
      this.drawOrderContext(doc, {
        patientName,
        patientNationalId: order.patient?.national_id,
        patientBirthDate: order.patient?.date_of_birth,
        patientGender: order.patient?.gender,
        doctorName,
        doctorEmail: order.ordered_by?.email,
        orderedAt,
        status: order.status || 'ORDERED',
      });
      this.drawResultsTable(doc, order.results || []);
      this.drawNotes(doc, order.notes);
      this.drawFooter(doc, generatedAt);

      doc.end();
    });
  }

  private drawHeader(doc: PDFKit.PDFDocument, shortId: string, status: string) {
    doc.rect(0, 0, doc.page.width, 116).fill('#1d4ed8');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(22).text('KARTELA.AL', 48, 34);
    doc.font('Helvetica').fontSize(9).fillColor('#dbeafe').text('Raport laboratorik profesional per dosjen klinike', 48, 61);

    doc.font('Helvetica-Bold').fontSize(16).fillColor('#ffffff').text('RAPORT LABORATORI', 315, 34, {
      width: 230,
      align: 'right',
    });
    doc.font('Helvetica').fontSize(9).fillColor('#dbeafe').text(`Nr. ${shortId}`, 315, 58, {
      width: 230,
      align: 'right',
    });
    doc.roundedRect(407, 78, 138, 22, 11).fill(this.statusColor(status));
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#ffffff').text(status.replace(/_/g, ' '), 417, 85, {
      width: 118,
      align: 'center',
    });
    doc.fillColor('#0f172a');
  }

  private drawOrderContext(
    doc: PDFKit.PDFDocument,
    details: {
      patientName: string;
      patientNationalId?: string | null;
      patientBirthDate?: Date | string | null;
      patientGender?: string | null;
      doctorName: string;
      doctorEmail?: string | null;
      orderedAt: Date;
      status: string;
    },
  ) {
    const y = 146;
    this.drawCard(doc, 48, y, 240, 128, 'PACIENTI');
    this.keyValue(doc, 'Emri', details.patientName, 66, y + 34);
    this.keyValue(doc, 'ID Kombetar', details.patientNationalId || '-', 66, y + 54);
    this.keyValue(doc, 'Datelindja', this.formatDate(details.patientBirthDate), 66, y + 74);
    this.keyValue(doc, 'Gjinia', details.patientGender || '-', 66, y + 94);

    this.drawCard(doc, 306, y, 239, 128, 'URDHERI LABORATORIK');
    this.keyValue(doc, 'Mjeku', details.doctorName, 324, y + 34);
    this.keyValue(doc, 'Email', details.doctorEmail || '-', 324, y + 54);
    this.keyValue(doc, 'Data', this.formatDateTime(details.orderedAt), 324, y + 74);
    this.keyValue(doc, 'Statusi', details.status.replace(/_/g, ' '), 324, y + 94);
  }

  private drawResultsTable(doc: PDFKit.PDFDocument, results: NonNullable<LabPdfOrder['results']>) {
    const top = 306;
    const abnormalCount = results.filter((result) => result.is_abnormal && result.value !== 'PENDING').length;
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#0f172a').text('Rezultatet', 48, top);
    doc.font('Helvetica').fontSize(8).fillColor('#64748b').text(
      `${results.length} analiza te regjistruara${abnormalCount > 0 ? `, ${abnormalCount} jashte references` : ''}.`,
      48,
      top + 17,
    );

    const tableTop = top + 42;
    doc.roundedRect(48, tableTop, 497, 28, 8).fill('#f1f5f9');
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#334155');
    doc.text('Analiza', 62, tableTop + 10, { width: 142 });
    doc.text('Rezultati', 210, tableTop + 10, { width: 92 });
    doc.text('Njesia', 306, tableTop + 10, { width: 70 });
    doc.text('Referenca', 382, tableTop + 10, { width: 82 });
    doc.text('Statusi', 466, tableTop + 10, { width: 62 });

    let y = tableTop + 42;
    if (results.length === 0) {
      doc.font('Helvetica').fontSize(9).fillColor('#64748b').text('Nuk ka rezultate laboratorike te regjistruara.', 62, y);
      return;
    }

    results.forEach((result, index) => {
      if (y > 710) {
        doc.addPage();
        y = 64;
      }

      const pending = result.value === 'PENDING';
      const abnormal = Boolean(result.is_abnormal && !pending);
      const rowHeight = Math.max(
        doc.heightOfString(result.test_name, { width: 142 }),
        doc.heightOfString(result.reference_range || '-', { width: 82 }),
        28,
      ) + 12;

      if (abnormal) {
        doc.roundedRect(48, y - 8, 497, rowHeight, 6).fill('#fef2f2');
      } else if (index % 2 === 0) {
        doc.roundedRect(48, y - 8, 497, rowHeight, 6).fill('#fafafa');
      }

      doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text(result.test_name, 62, y, { width: 142 });
      doc.font('Helvetica-Bold').fontSize(8).fillColor(abnormal ? '#dc2626' : pending ? '#94a3b8' : '#0f172a').text(result.value, 210, y, { width: 92 });
      doc.font('Helvetica').fontSize(8).fillColor('#334155').text(result.unit || '-', 306, y, { width: 70 });
      doc.text(result.reference_range || '-', 382, y, { width: 82 });
      doc.font('Helvetica-Bold').fontSize(7).fillColor(abnormal ? '#dc2626' : pending ? '#64748b' : '#059669').text(
        abnormal ? 'JASHTE' : pending ? 'NE PRITJE' : 'NORMAL',
        466,
        y,
        { width: 62 },
      );

      y += rowHeight;
    });

    doc.y = y + 16;
  }

  private drawNotes(doc: PDFKit.PDFDocument, notes?: string | null) {
    if (!notes) return;
    if (doc.y > 690) doc.addPage();
    doc.roundedRect(48, doc.y, 497, 64, 10).fill('#f8fafc').stroke('#e2e8f0');
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text('Shenime klinike', 66, doc.y + 14);
    doc.font('Helvetica').fontSize(8).fillColor('#334155').text(notes, 66, doc.y + 30, { width: 460 });
  }

  private drawFooter(doc: PDFKit.PDFDocument, generatedAt: Date) {
    const footerY = 778;
    doc.moveTo(48, footerY).lineTo(545, footerY).stroke('#e2e8f0');
    doc.font('Helvetica').fontSize(7).fillColor('#94a3b8').text(
      `Gjeneruar automatikisht nga Kartela.al me ${this.formatDateTime(generatedAt)}. Raporti eshte pjese e dosjes klinike elektronike.`,
      48,
      footerY + 10,
      { width: 497, align: 'center' },
    );
  }

  private drawCard(doc: PDFKit.PDFDocument, x: number, y: number, width: number, height: number, title: string) {
    doc.roundedRect(x, y, width, height, 12).fill('#ffffff').stroke('#e2e8f0');
    doc.roundedRect(x, y, width, 26, 12).fill('#f8fafc');
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#1d4ed8').text(title, x + 18, y + 10);
  }

  private keyValue(doc: PDFKit.PDFDocument, key: string, value: string, x: number, y: number) {
    doc.font('Helvetica').fontSize(7).fillColor('#64748b').text(`${key}:`, x, y, { width: 70 });
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text(value, x + 74, y, { width: 145 });
  }

  private statusColor(status: string) {
    if (status === 'COMPLETED') return '#059669';
    if (status === 'CANCELLED') return '#dc2626';
    if (status === 'PROCESSING') return '#ea580c';
    if (status === 'SAMPLE_COLLECTED') return '#d97706';
    return '#0284c7';
  }

  private joinName(first?: string | null, last?: string | null) {
    return [first, last].filter(Boolean).join(' ').trim();
  }

  private formatDate(value?: Date | string | null) {
    if (!value) return '-';
    return new Date(value).toLocaleDateString('sq-AL');
  }

  private formatDateTime(value: Date | string) {
    return new Date(value).toLocaleString('sq-AL', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  }
}
