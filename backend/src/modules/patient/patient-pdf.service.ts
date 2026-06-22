import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { PatientService } from './patient.service.js';

interface PatientPdfUser {
  role: string;
  patient_id?: string | null;
}

interface PatientPdfData {
  id: string;
  full_name: string;
  national_id?: string | null;
  date_of_birth?: Date | string | null;
  gender?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  insurance_provider?: string | null;
  medical_info?: {
    allergies?: string[] | null;
    chronic_diseases?: string[] | null;
    medications?: string[] | null;
    surgeries?: string[] | null;
    vaccinations?: string[] | null;
    family_history?: string | null;
  } | null;
  vital_signs?: Array<{
    recorded_at?: Date | string | null;
    systolic_bp?: number | null;
    diastolic_bp?: number | null;
    heart_rate?: number | null;
    body_temp_c?: number | null;
    oxygen_saturation?: number | null;
  }>;
  soap_notes?: Array<{
    created_at?: Date | string | null;
    assessment?: string | null;
    plan?: string | null;
    doctor?: { first_name?: string | null; last_name?: string | null } | null;
  }>;
  prescriptions?: Array<{
    created_at?: Date | string | null;
    is_cancelled?: boolean;
  }>;
  invoices?: Array<{
    status?: string;
    grand_total?: unknown;
  }>;
}

@Injectable()
export class PatientPdfService {
  constructor(private readonly patientService: PatientService) {}

  async generateClinicalSummaryPdf(tenantId: string, patientId: string, user?: PatientPdfUser): Promise<Buffer> {
    const patient = await this.patientService.findOne(tenantId, patientId, user) as PatientPdfData;

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const generatedAt = new Date();
      const shortId = patient.id.slice(0, 8).toUpperCase();
      const medicalInfo = patient.medical_info || {};
      const latestVitals = patient.vital_signs?.[0];

      this.drawHeader(doc, shortId);
      this.drawIdentity(doc, patient);
      this.drawRiskStrip(doc, medicalInfo, latestVitals);
      this.drawMedicalSummary(doc, medicalInfo);
      this.drawVitals(doc, latestVitals);
      this.drawRecentCare(doc, patient);
      this.drawFooter(doc, generatedAt);

      doc.end();
    });
  }

  private drawHeader(doc: PDFKit.PDFDocument, shortId: string) {
    doc.rect(0, 0, doc.page.width, 116).fill('#0f766e');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(22).text('KARTELA.AL', 48, 34);
    doc.font('Helvetica').fontSize(9).fillColor('#ccfbf1').text('Permbledhje klinike e pacientit per kujdes, referim dhe dokumentim', 48, 61);

    doc.font('Helvetica-Bold').fontSize(16).fillColor('#ffffff').text('PERMBLEDHJE KLINIKE', 302, 34, {
      width: 243,
      align: 'right',
    });
    doc.font('Helvetica').fontSize(9).fillColor('#ccfbf1').text(`Kartela Nr. ${shortId}`, 302, 58, {
      width: 243,
      align: 'right',
    });
    doc.fillColor('#0f172a');
  }

  private drawIdentity(doc: PDFKit.PDFDocument, patient: PatientPdfData) {
    const y = 146;
    this.drawCard(doc, 48, y, 497, 126, 'IDENTITETI I PACIENTIT');
    this.keyValue(doc, 'Emri', patient.full_name, 66, y + 36, 145);
    this.keyValue(doc, 'ID Kombetar', patient.national_id || '-', 66, y + 58, 145);
    this.keyValue(doc, 'Datelindja', this.formatDate(patient.date_of_birth), 66, y + 80, 145);
    this.keyValue(doc, 'Gjinia', patient.gender || '-', 66, y + 102, 145);

    this.keyValue(doc, 'Telefon', patient.phone || '-', 310, y + 36, 155);
    this.keyValue(doc, 'Email', patient.email || '-', 310, y + 58, 155);
    this.keyValue(doc, 'Sigurimi', patient.insurance_provider || 'FSDKSH', 310, y + 80, 155);
    this.keyValue(doc, 'Adresa', patient.address || '-', 310, y + 102, 155);
    doc.y = y + 154;
  }

  private drawRiskStrip(doc: PDFKit.PDFDocument, medicalInfo: NonNullable<PatientPdfData['medical_info']>, latestVitals?: NonNullable<PatientPdfData['vital_signs']>[number]) {
    const allergies = medicalInfo.allergies || [];
    const chronic = medicalInfo.chronic_diseases || [];
    const highBp = latestVitals?.systolic_bp && latestVitals.systolic_bp > 140;
    const lowSpo2 = latestVitals?.oxygen_saturation && latestVitals.oxygen_saturation < 94;
    const risks = [
      allergies.length > 0 ? `${allergies.length} alergji` : 'Pa alergji te regjistruara',
      chronic.length > 0 ? `${chronic.length} gjendje kronike` : 'Pa gjendje kronike',
      highBp ? 'TA e larte' : 'TA pa alarm',
      lowSpo2 ? 'SpO2 e ulet' : 'SpO2 pa alarm',
    ];

    doc.roundedRect(48, doc.y, 497, 42, 12).fill('#ecfeff').stroke('#bae6fd');
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#0369a1').text('Sinjale klinike', 66, doc.y + 14);
    doc.font('Helvetica').fontSize(8).fillColor('#0f172a').text(risks.join('  |  '), 158, doc.y + 14, { width: 365 });
    doc.y += 60;
  }

  private drawMedicalSummary(doc: PDFKit.PDFDocument, medicalInfo: NonNullable<PatientPdfData['medical_info']>) {
    this.drawSection(doc, 'Permbledhje mjekesore', [
      ['Alergji', this.list(medicalInfo.allergies)],
      ['Semundje kronike', this.list(medicalInfo.chronic_diseases)],
      ['Medikamente aktuale', this.list(medicalInfo.medications)],
      ['Kirurgji', this.list(medicalInfo.surgeries)],
      ['Vaksinime', this.list(medicalInfo.vaccinations)],
      ['Histori familjare', medicalInfo.family_history || '-'],
    ]);
  }

  private drawVitals(doc: PDFKit.PDFDocument, latestVitals?: NonNullable<PatientPdfData['vital_signs']>[number]) {
    if (!latestVitals) {
      this.drawSection(doc, 'Shenjat vitale te fundit', [['Statusi', 'Nuk ka shenja vitale te regjistruara']]);
      return;
    }

    this.drawSection(doc, 'Shenjat vitale te fundit', [
      ['Data', this.formatDateTime(latestVitals.recorded_at || new Date())],
      ['Tensioni arterial', this.bp(latestVitals)],
      ['Pulsi', latestVitals.heart_rate ? `${latestVitals.heart_rate} bpm` : '-'],
      ['Temperatura', latestVitals.body_temp_c ? `${latestVitals.body_temp_c} C` : '-'],
      ['SpO2', latestVitals.oxygen_saturation ? `${latestVitals.oxygen_saturation}%` : '-'],
    ]);
  }

  private drawRecentCare(doc: PDFKit.PDFDocument, patient: PatientPdfData) {
    const soap = patient.soap_notes || [];
    const activePrescriptions = (patient.prescriptions || []).filter((item) => !item.is_cancelled).length;
    const openInvoices = (patient.invoices || []).filter((invoice) => invoice.status !== 'PAID').length;
    const latestNote = soap[0];

    this.drawSection(doc, 'Aktivitet i fundit klinik', [
      ['SOAP notes', `${soap.length} te fundit ne dosje`],
      ['Receta aktive', String(activePrescriptions)],
      ['Fatura te hapura', String(openInvoices)],
      ['Vleresimi i fundit', latestNote?.assessment || '-'],
      ['Plani i fundit', latestNote?.plan || '-'],
    ]);
  }

  private drawSection(doc: PDFKit.PDFDocument, title: string, rows: Array<[string, string]>) {
    if (doc.y > 660) doc.addPage();
    const startY = doc.y;
    const rowHeight = 20;
    const height = rows.length * rowHeight + 42;
    doc.roundedRect(48, startY, 497, height, 10).fill('#ffffff').stroke('#e2e8f0');
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f766e').text(title, 66, startY + 14);

    let y = startY + 38;
    rows.forEach(([key, value]) => {
      doc.font('Helvetica').fontSize(7).fillColor('#64748b').text(`${key}:`, 66, y, { width: 108 });
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text(value, 178, y, { width: 345 });
      y += rowHeight;
    });

    doc.y = startY + height + 12;
  }

  private drawFooter(doc: PDFKit.PDFDocument, generatedAt: Date) {
    const footerY = 778;
    doc.moveTo(48, footerY).lineTo(545, footerY).stroke('#e2e8f0');
    doc.font('Helvetica').fontSize(7).fillColor('#94a3b8').text(
      `Gjeneruar automatikisht nga Kartela.al me ${this.formatDateTime(generatedAt)}. Perdoreni si permbledhje klinike, jo si zevendesim te dosjes se plote.`,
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

  private keyValue(doc: PDFKit.PDFDocument, key: string, value: string, x: number, y: number, width: number) {
    doc.font('Helvetica').fontSize(7).fillColor('#64748b').text(`${key}:`, x, y, { width: 74 });
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text(value, x + 78, y, { width });
  }

  private list(value?: string[] | null) {
    return value && value.length > 0 ? value.join(', ') : '-';
  }

  private bp(vitals: NonNullable<PatientPdfData['vital_signs']>[number]) {
    return vitals.systolic_bp && vitals.diastolic_bp ? `${vitals.systolic_bp}/${vitals.diastolic_bp} mmHg` : '-';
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
