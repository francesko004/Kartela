import { Test, TestingModule } from '@nestjs/testing';
import { PatientPdfService } from './patient-pdf.service.js';
import { PatientService } from './patient.service.js';

describe('PatientPdfService', () => {
  let service: PatientPdfService;
  let patientService: { findOne: jest.Mock };

  const tenantId = 'tenant-uuid-1';
  const patientId = 'patient-uuid-1';
  const user = { id: 'user-uuid-1', role: 'DOCTOR' };

  beforeEach(async () => {
    patientService = {
      findOne: jest.fn().mockResolvedValue({
        id: patientId,
        full_name: 'Arta Hoxha',
        national_id: 'J12345678K',
        date_of_birth: new Date('1988-04-10T00:00:00Z'),
        gender: 'FEMALE',
        phone: '+355****4567',
        email: 'arta@example.com',
        address: 'Tirane',
        insurance_provider: 'FSDKSH',
        medical_info: {
          allergies: ['Penicillin'],
          chronic_diseases: ['Hypertension'],
          medications: ['Lisinopril 10mg'],
          surgeries: [],
          vaccinations: ['COVID-19'],
          family_history: 'Father with hypertension',
        },
        vital_signs: [
          {
            recorded_at: new Date('2026-06-22T08:00:00Z'),
            systolic_bp: 150,
            diastolic_bp: 90,
            heart_rate: 82,
            body_temp_c: 36.8,
            oxygen_saturation: 98,
          },
        ],
        soap_notes: [
          {
            assessment: 'Hypertension follow-up',
            plan: 'Continue treatment and monitor BP',
            created_at: new Date('2026-06-22T09:00:00Z'),
          },
        ],
        prescriptions: [{ is_cancelled: false }],
        invoices: [{ status: 'PENDING', grand_total: 2500 }],
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PatientPdfService,
        { provide: PatientService, useValue: patientService },
      ],
    }).compile();

    service = module.get<PatientPdfService>(PatientPdfService);
  });

  it('generates a non-empty PDF for a tenant-scoped patient clinical summary', async () => {
    const buffer = await service.generateClinicalSummaryPdf(tenantId, patientId, user);

    expect(patientService.findOne).toHaveBeenCalledWith(tenantId, patientId, user);
    expect(buffer.length).toBeGreaterThan(1000);
    expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
  });
});
