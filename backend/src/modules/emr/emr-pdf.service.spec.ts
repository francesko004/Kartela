import { Test, TestingModule } from '@nestjs/testing';
import { EmrPdfService } from './emr-pdf.service.js';
import { EmrService } from './emr.service.js';

describe('EmrPdfService', () => {
  let service: EmrPdfService;
  let emrService: { findSoapNote: jest.Mock };

  const tenantId = 'tenant-uuid-1';
  const soapId = 'soap-note-uuid-1';
  const user = { id: 'user-uuid-1', role: 'DOCTOR' };

  beforeEach(async () => {
    emrService = {
      findSoapNote: jest.fn().mockResolvedValue({
        id: soapId,
        subjective: 'Headache for three days with mild nausea.',
        objective: 'BP 150/90, afebrile, neurologic exam normal.',
        assessment: 'Likely migraine with elevated blood pressure.',
        plan: 'Hydration, analgesic as needed, BP monitoring, follow-up in one week.',
        follow_up_date: new Date('2026-06-29T09:00:00Z'),
        created_at: new Date('2026-06-22T09:00:00Z'),
        patient: {
          id: 'patient-uuid-1',
          full_name: 'Arta Hoxha',
          national_id: 'J12345678K',
          date_of_birth: new Date('1988-04-10T00:00:00Z'),
          gender: 'FEMALE',
        },
        doctor: {
          first_name: 'Elira',
          last_name: 'Doda',
        },
        diagnoses: [
          { icd10_code: 'R51', description: 'Headache', severity: 'MILD', status: 'ACTIVE' },
          { icd10_code: 'I10', description: 'Essential hypertension', severity: 'MODERATE', status: 'ACTIVE' },
        ],
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmrPdfService,
        { provide: EmrService, useValue: emrService },
      ],
    }).compile();

    service = module.get<EmrPdfService>(EmrPdfService);
  });

  it('generates a non-empty PDF for a tenant-scoped SOAP note', async () => {
    const buffer = await service.generateSoapPdf(tenantId, soapId, user);

    expect(emrService.findSoapNote).toHaveBeenCalledWith(tenantId, soapId, user);
    expect(buffer.length).toBeGreaterThan(1000);
    expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
  });
});
