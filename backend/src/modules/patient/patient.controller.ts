import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseInterceptors, NotFoundException, ParseUUIDPipe, Res } from '@nestjs/common';
import { Response } from 'express';
import { PatientService } from './patient.service.js';
import { PatientPdfService } from './patient-pdf.service.js';
import { GdprService } from './gdpr.service.js';
import { CreatePatientDto } from './dto/create-patient.dto.js';
import { CreateVitalSignDto } from './dto/vital-signs.dto.js';
import { UpdateMedicalInfoDto } from './dto/medical-info.dto.js';
import { TenantInterceptor } from '../../common/interceptors/tenant.interceptor.js';
import { AuditInterceptor } from '../../common/interceptors/audit.interceptor.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { PaginationDto, PaginatedResponse } from '../../common/dto/pagination.dto.js';
import { UserRole } from '@prisma/client';

@UseInterceptors(TenantInterceptor, AuditInterceptor)
@Controller('patients')
export class PatientController {
  constructor(
    private readonly patientService: PatientService,
    private readonly patientPdfService: PatientPdfService,
    private readonly gdprService: GdprService,
  ) {}

  @Post()
  @Roles(UserRole.CLINIC_OWNER, UserRole.DOCTOR, UserRole.NURSE, UserRole.RECEPTIONIST)
  async create(
    @CurrentUser('tenant_id') tenantId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreatePatientDto,
  ) {
    return this.patientService.create(tenantId, dto, userId);
  }

  @Get()
  @Roles(UserRole.CLINIC_OWNER, UserRole.DOCTOR, UserRole.NURSE, UserRole.RECEPTIONIST, UserRole.ACCOUNTANT, UserRole.PATIENT)
  async findAll(
    @CurrentUser() user: any,
    @Query('search') search?: string,
    @Query() pagination?: PaginationDto,
  ): Promise<PaginatedResponse<any>> {
    return this.patientService.findAll(user.tenant_id, search, pagination, user);
  }

  @Get(':id/timeline')
  @Roles(UserRole.CLINIC_OWNER, UserRole.DOCTOR, UserRole.NURSE, UserRole.RECEPTIONIST, UserRole.ACCOUNTANT, UserRole.PATIENT)
  async timeline(
    @CurrentUser() user: any,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.patientService.timeline(user.tenant_id, id, user);
  }

  @Get(':id/summary.pdf')
  @Roles(UserRole.CLINIC_OWNER, UserRole.DOCTOR, UserRole.NURSE, UserRole.RECEPTIONIST, UserRole.PATIENT)
  async downloadClinicalSummaryPdf(
    @CurrentUser() user: any,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    const pdfBuffer = await this.patientPdfService.generateClinicalSummaryPdf(user.tenant_id, id, user);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="kartela-${id.slice(0, 8)}.pdf"`,
      'Content-Length': pdfBuffer.length,
    });
    res.end(pdfBuffer);
  }

  @Get(':id')
  @Roles(UserRole.CLINIC_OWNER, UserRole.DOCTOR, UserRole.NURSE, UserRole.RECEPTIONIST, UserRole.ACCOUNTANT, UserRole.PATIENT)
  async findOne(
    @CurrentUser() user: any,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.patientService.findOne(user.tenant_id, id, user);
  }

  @Patch(':id')
  @Roles(UserRole.CLINIC_OWNER, UserRole.DOCTOR, UserRole.NURSE, UserRole.RECEPTIONIST)
  async update(
    @CurrentUser('tenant_id') tenantId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: Partial<CreatePatientDto>,
  ) {
    return this.patientService.update(tenantId, id, dto, userId);
  }

  @Patch(':id/medical-info')
  @Roles(UserRole.CLINIC_OWNER, UserRole.DOCTOR, UserRole.NURSE)
  async updateMedicalInfo(
    @CurrentUser('tenant_id') tenantId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateMedicalInfoDto,
  ) {
    return this.patientService.updateMedicalInfo(tenantId, id, dto, userId);
  }

  @Post(':id/vitals')
  @Roles(UserRole.CLINIC_OWNER, UserRole.DOCTOR, UserRole.NURSE)
  async addVitalSigns(
    @CurrentUser('tenant_id') tenantId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateVitalSignDto,
  ) {
    return this.patientService.addVitalSigns(tenantId, id, dto, userId);
  }

  @Get(':id/export')
  @Roles(UserRole.CLINIC_OWNER, UserRole.DOCTOR, UserRole.SUPER_ADMIN, UserRole.PATIENT)
  async exportPatientData(
    @CurrentUser() user: any,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    // PATIENT role can only export their own data
    if (user.role === UserRole.PATIENT && user.patient_id && user.patient_id !== id) {
      throw new NotFoundException('Patient not found');
    }
    const data = await this.gdprService.exportPatientData(user.tenant_id, id);
    if (!data) {
      throw new NotFoundException('Patient not found');
    }
    return data;
  }

  @Delete(':id')
  @Roles(UserRole.CLINIC_OWNER, UserRole.SUPER_ADMIN)
  async deletePatientData(
    @CurrentUser('tenant_id') tenantId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const result = await this.gdprService.deletePatientData(tenantId, id);
    if (!result) {
      throw new NotFoundException('Patient not found');
    }
    return result;
  }
}
