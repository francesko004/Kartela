import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { PrescriptionService } from './prescription.service.js';

interface PrescriptionPdfUser {
  role: string;
  patient_id?: string | null;
}

interface PrescriptionPdfData {
  id: string;
  created_at?: Date | string;
  signed_at?: Date | string | null;
  is_cancelled?: boolean;
  digital_signature?: string | null;
  patient?: {
    full_name?: string;
    national_id?: string | null;
    date_of_birth?: Date | string | null;
    gender?: string | null;
    phone?: string | null;
  } | null;
  doctor?: {
    first_name?: string | null;
    last_name?: string | null;
    email?: string | null;
  } | null;
  items?: Array<{
    medication_name: string;
    active_ingredient?: string | null;
    dosage: string;
    frequency: string;
    duration_days: number;
    instructions?: string | null;
  }>;
}

@Injectable()
export class PrescriptionPdfService {
  constructor(private readonly prescriptionService: PrescriptionService) {}

  async generatePrescriptionPdf(tenantId: string, prescriptionId: string, user?: PrescriptionPdfUser): Promise<Buffer> {
    const prescription = await this.prescriptionService.findOnePrescription(
      tenantId,
      prescriptionId,
      user,
    ) as PrescriptionPdfData;

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const generatedAt = new Date();
      const signedAt = prescription.signed_at ? new Date(prescription.signed_at) : generatedAt;
      const issuedAt = prescription.created_at ? new Date(prescription.created_at) : signedAt;
      const doctorName = this.joinName(prescription.doctor?.first_name, prescription.doctor?.last_name) || 'Mjeku';
      const patientName = prescription.patient?.full_name || 'Pacienti';
      const shortId = prescription.id.slice(0, 8).toUpperCase();

      this.drawHeader(doc, shortId, prescription.is_cancelled === true);
      this.drawPatientAndDoctorBlock(doc, {
        patientName,
        patientNationalId: prescription.patient?.national_id,
        patientBirthDate: prescription.patient?.date_of_birth,
        patientGender: prescription.patient?.gender,
        patientPhone: prescription.patient?.phone,
        doctorName,
        doctorEmail: prescription.doctor?.email,
        issuedAt,
        signedAt,
      });
      this.drawMedicationTable(doc, prescription.items || []);
      this.drawSignatureBlock(doc, doctorName, prescription.digital_signature, signedAt);
      this.drawFooter(doc, generatedAt);

      doc.end();
    });
  }

  private drawHeader(doc: PDFKit.PDFDocument, shortId: string, isCancelled: boolean) {
    doc.rect(0, 0, doc.page.width, 116).fill('#0f766e');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(22).text('KARTELA.AL', 48, 34);
    doc.font('Helvetica').fontSize(9).fillColor('#ccfbf1').text('Platforme profesionale EMR per klinika dhe mjeke', 48, 61);

    doc.font('Helvetica-Bold').fontSize(16).fillColor('#ffffff').text('RECETE MJEKESORE', 330, 34, {
      width: 215,
      align: 'right',
    });
    doc.font('Helvetica').fontSize(9).fillColor('#ccfbf1').text(`Nr. ${shortId}`, 330, 58, {
      width: 215,
      align: 'right',
    });

    if (isCancelled) {
      doc.roundedRect(392, 78, 153, 22, 11).fill('#dc2626');
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#ffffff').text('E ANULUAR / CANCELLED', 405, 85);
    }

    doc.fillColor('#0f172a');
  }

  private drawPatientAndDoctorBlock(
    doc: PDFKit.PDFDocument,
    details: {
      patientName: string;
      patientNationalId?: string | null;
      patientBirthDate?: Date | string | null;
      patientGender?: string | null;
      patientPhone?: string | null;
      doctorName: string;
      doctorEmail?: string | null;
      issuedAt: Date;
      signedAt: Date;
    },
  ) {
    const y = 146;
    this.drawCard(doc, 48, y, 240, 132, 'PACIENTI');
    this.keyValue(doc, 'Emri', details.patientName, 66, y + 34);
    this.keyValue(doc, 'ID Kombetar', details.patientNationalId || '-', 66, y + 53);
    this.keyValue(doc, 'Datelindja', this.formatDate(details.patientBirthDate), 66, y + 72);
    this.keyValue(doc, 'Gjinia', details.patientGender || '-', 66, y + 91);
    this.keyValue(doc, 'Telefoni', details.patientPhone || '-', 66, y + 110);

    this.drawCard(doc, 306, y, 239, 132, 'MJEKU / DOKUMENTI');
    this.keyValue(doc, 'Mjeku', details.doctorName, 324, y + 34);
    this.keyValue(doc, 'Email', details.doctorEmail || '-', 324, y + 53);
    this.keyValue(doc, 'Data', this.formatDate(details.issuedAt), 324, y + 72);
    this.keyValue(doc, 'Nenshkruar', this.formatDateTime(details.signedAt), 324, y + 91);
    this.keyValue(doc, 'Lloji', 'Recete mjekesore digjitale', 324, y + 110);
  }

  private drawMedicationTable(doc: PDFKit.PDFDocument, items: PrescriptionPdfData['items']) {
    const top = 312;
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#0f172a').text('Medikamentet', 48, top);
    doc.font('Helvetica').fontSize(8).fillColor('#64748b').text('Lista e barnave, doza, frekuenca dhe udhezimet per pacientin.', 48, top + 17);

    const tableTop = top + 42;
    doc.roundedRect(48, tableTop, 497, 28, 8).fill('#f1f5f9');
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#334155');
    doc.text('Medikamenti', 62, tableTop + 10, { width: 130 });
    doc.text('Doza', 196, tableTop + 10, { width: 70 });
    doc.text('Frekuenca', 274, tableTop + 10, { width: 75 });
    doc.text('Dite', 358, tableTop + 10, { width: 35, align: 'right' });
    doc.text('Udhezime', 408, tableTop + 10, { width: 120 });

    let y = tableTop + 42;
    const rows = items && items.length > 0 ? items : [];

    if (rows.length === 0) {
      doc.font('Helvetica').fontSize(9).fillColor('#64748b').text('Nuk ka medikamente te regjistruara.', 62, y);
      return;
    }

    rows.forEach((item, index) => {
      if (y > 690) {
        doc.addPage();
        y = 64;
      }

      const rowHeight = Math.max(
        doc.heightOfString(this.medicationName(item), { width: 130 }),
        doc.heightOfString(item.instructions || '-', { width: 120 }),
        32,
      ) + 12;

      if (index % 2 === 0) {
        doc.roundedRect(48, y - 8, 497, rowHeight, 6).fill('#fafafa');
      }

      doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text(this.medicationName(item), 62, y, { width: 130 });
      doc.font('Helvetica').fontSize(8).fillColor('#334155');
      doc.text(item.dosage, 196, y, { width: 70 });
      doc.text(item.frequency, 274, y, { width: 75 });
      doc.text(String(item.duration_days), 358, y, { width: 35, align: 'right' });
      doc.text(item.instructions || '-', 408, y, { width: 120 });

      y += rowHeight;
    });

    doc.y = y + 18;
  }

  private drawSignatureBlock(doc: PDFKit.PDFDocument, doctorName: string, signature?: string | null, signedAt?: Date) {
    const y = Math.max(doc.y + 18, 650);
    if (y > 705) {
      doc.addPage();
    }

    const blockY = doc.y > 650 ? doc.y : 650;
    doc.moveTo(48, blockY).lineTo(545, blockY).stroke('#cbd5e1');
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a').text('Nenshkrimi digjital', 48, blockY + 18);
    doc.font('Helvetica').fontSize(8).fillColor('#475569').text(
      'Ky dokument eshte gjeneruar nga Kartela.al dhe permban gjurme digjitale per verifikim klinik.',
      48,
      blockY + 35,
      { width: 310 },
    );

    doc.font('Helvetica').fontSize(8).fillColor('#64748b').text('Mjeku:', 390, blockY + 18);
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text(doctorName, 390, blockY + 32, { width: 155 });
    doc.font('Helvetica').fontSize(8).fillColor('#64748b').text(`Data: ${this.formatDateTime(signedAt || new Date())}`, 390, blockY + 49, { width: 155 });

    const signatureText = signature ? `${signature.slice(0, 24)}...${signature.slice(-8)}` : '-';
    doc.font('Helvetica').fontSize(7).fillColor('#64748b').text(`Hash: ${signatureText}`, 48, blockY + 67, { width: 497 });
  }

  private drawFooter(doc: PDFKit.PDFDocument, generatedAt: Date) {
    const footerY = 778;
    doc.moveTo(48, footerY).lineTo(545, footerY).stroke('#e2e8f0');
    doc.font('Helvetica').fontSize(7).fillColor('#94a3b8').text(
      `Gjeneruar automatikisht nga Kartela.al me ${this.formatDateTime(generatedAt)}. Per perdorim klinik nga personeli i autorizuar.`,
      48,
      footerY + 10,
      { width: 497, align: 'center' },
    );
  }

  private drawCard(doc: PDFKit.PDFDocument, x: number, y: number, width: number, height: number, title: string) {
    doc.roundedRect(x, y, width, height, 12).fill('#ffffff').stroke('#e2e8f0');
    doc.roundedRect(x, y, width, 26, 12).fill('#f8fafc');
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f766e').text(title, x + 18, y + 10);
  }

  private keyValue(doc: PDFKit.PDFDocument, key: string, value: string, x: number, y: number) {
    doc.font('Helvetica').fontSize(7).fillColor('#64748b').text(`${key}:`, x, y, { width: 70 });
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text(value, x + 74, y, { width: 145 });
  }

  private medicationName(item: NonNullable<PrescriptionPdfData['items']>[number]) {
    return item.active_ingredient ? `${item.medication_name} (${item.active_ingredient})` : item.medication_name;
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
