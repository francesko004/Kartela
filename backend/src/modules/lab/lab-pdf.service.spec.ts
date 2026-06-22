import { Test, TestingModule } from '@nestjs/testing';
import { LabPdfService } from './lab-pdf.service.js';
import { LabService } from './lab.service.js';

describe('LabPdfService', () => {
  let service: LabPdfService;
  let labService: { findOrder: jest.Mock };

  const tenantId = 'tenant-uuid-1';
  const orderId = 'lab-order-uuid-1';
  const user = { id: 'user-uuid-1', role: 'DOCTOR' };

  beforeEach(async () => {
    labService = {
      findOrder: jest.fn().mockResolvedValue({
        id: orderId,
        status: 'COMPLETED',
        notes: 'Repeat CBC in 2 weeks if symptoms persist.',
        created_at: new Date('2026-06-22T10:00:00Z'),
        patient: {
          id: 'patient-uuid-1',
          full_name: 'Arta Hoxha',
          national_id: 'J12345678K',
          date_of_birth: new Date('1988-04-10T00:00:00Z'),
          gender: 'FEMALE',
        },
        ordered_by: {
          first_name: 'Elira',
          last_name: 'Doda',
          email: 'elira@example.com',
        },
        results: [
          {
            test_name: 'Hemoglobin',
            value: '12.8',
            unit: 'g/dL',
            reference_range: '12.0-16.0',
            is_abnormal: false,
          },
          {
            test_name: 'WBC',
            value: '14.1',
            unit: '10^9/L',
            reference_range: '4.0-11.0',
            is_abnormal: true,
          },
        ],
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LabPdfService,
        { provide: LabService, useValue: labService },
      ],
    }).compile();

    service = module.get<LabPdfService>(LabPdfService);
  });

  it('generates a non-empty PDF for a tenant-scoped lab order', async () => {
    const buffer = await service.generateLabOrderPdf(tenantId, orderId, user);

    expect(labService.findOrder).toHaveBeenCalledWith(tenantId, orderId, user);
    expect(buffer.length).toBeGreaterThan(1000);
    expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
  });
});
