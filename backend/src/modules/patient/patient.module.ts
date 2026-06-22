import { Module } from '@nestjs/common';
import { PatientService } from './patient.service.js';
import { PatientPdfService } from './patient-pdf.service.js';
import { GdprService } from './gdpr.service.js';
import { PatientController } from './patient.controller.js';

@Module({
  controllers: [PatientController],
  providers: [PatientService, PatientPdfService, GdprService],
  exports: [PatientService, PatientPdfService, GdprService],
})
export class PatientModule {}
