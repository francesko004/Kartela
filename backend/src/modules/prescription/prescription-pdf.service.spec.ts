import { Test, TestingModule } from '@nestjs/testing';
import { PrescriptionPdfService } from './prescription-pdf.service.js';
import { PrescriptionService } from './prescription.service.js';

describe('PrescriptionPdfService', () => {
  let service: PrescriptionPdfService;
  let prescriptionService: { findOnePrescription: jest.Mock };

  const tenantId = 'tenant-uuid-1';
  const prescriptionId = 'prescription-uuid-1';
  const user = { id: 'user-uuid-1', role: 'DOCTOR' };

  beforeEach(async () => {
    prescriptionService = {
      findOnePrescription: jest.fn().mockResolvedValue({
        id: prescriptionId,
        created_at: new Date('2026-06-22T09:00:00Z'),
        signed_at: new Date('2026-06-22T09:05:00Z'),
        is_cancelled: false,
        digital_signature: 'abcdef1234567890abcdef1234567890abcdef1234567890',
        patient: {
          full_name: 'Arta Hoxha',
          national_id: 'J12345678K',
          date_of_birth: new Date('1988-04-10T00:00:00Z'),
          gender: 'FEMALE',
          phone: '+355691234567',
        },
        doctor: {
          first_name: 'Elira',
          last_name: 'Doda',
          email: 'elira@example.com',
        },
        items: [
          {
            medication_name: 'Amoxicillin',
            active_ingredient: 'Amoxicillin',
            dosage: '500mg',
            frequency: '2x/day',
            duration_days: 7,
            instructions: 'Pas ushqimit',
          },
        ],
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PrescriptionPdfService,
        { provide: PrescriptionService, useValue: prescriptionService },
      ],
    }).compile();

    service = module.get<PrescriptionPdfService>(PrescriptionPdfService);
  });

  it('generates a non-empty PDF for a tenant-scoped prescription', async () => {
    const buffer = await service.generatePrescriptionPdf(tenantId, prescriptionId, user);

    expect(prescriptionService.findOnePrescription).toHaveBeenCalledWith(tenantId, prescriptionId, user);
    expect(buffer.length).toBeGreaterThan(1000);
    expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
  });
});
