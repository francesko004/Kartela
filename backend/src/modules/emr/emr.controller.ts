import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseInterceptors, HttpCode, HttpStatus, ParseUUIDPipe, Res } from '@nestjs/common';
import { Response } from 'express';
import { EmrService } from './emr.service.js';
import { EmrPdfService } from './emr-pdf.service.js';
import { CreateSoapDto } from './dto/create-soap.dto.js';
import { UpdateSoapDto } from './dto/update-soap.dto.js';
import { TenantInterceptor } from '../../common/interceptors/tenant.interceptor.js';
import { AuditInterceptor } from '../../common/interceptors/audit.interceptor.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UserRole } from '@prisma/client';

@UseInterceptors(TenantInterceptor, AuditInterceptor)
@Controller('emr')
export class EmrController {
  constructor(
    private readonly emrService: EmrService,
    private readonly emrPdfService: EmrPdfService,
  ) {}

  @Post('soap')
  @Roles(UserRole.DOCTOR, UserRole.CLINIC_OWNER)
  async createSoap(
    @CurrentUser('tenant_id') tenantId: string,
    @CurrentUser('id') doctorId: string,
    @Body() dto: CreateSoapDto,
  ) {
    return this.emrService.createSoap(tenantId, doctorId, dto);
  }

  @Get('soap/patient/:patientId')
  @Roles(UserRole.DOCTOR, UserRole.NURSE, UserRole.CLINIC_OWNER, UserRole.PATIENT)
  async findPatientSoapNotes(
    @CurrentUser() user: any,
    @Param('patientId', new ParseUUIDPipe()) patientId: string,
  ) {
    return this.emrService.findPatientSoapNotes(user.tenant_id, patientId, user);
  }

  @Get('soap/:id')
  @Roles(UserRole.DOCTOR, UserRole.NURSE, UserRole.CLINIC_OWNER, UserRole.PATIENT)
  async findSoapNote(
    @CurrentUser() user: any,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.emrService.findSoapNote(user.tenant_id, id, user);
  }

  @Get('soap/:id/pdf')
  @Roles(UserRole.DOCTOR, UserRole.NURSE, UserRole.CLINIC_OWNER, UserRole.PATIENT)
  async downloadSoapPdf(
    @CurrentUser() user: any,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    const pdfBuffer = await this.emrPdfService.generateSoapPdf(user.tenant_id, id, user);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="soap-${id.slice(0, 8)}.pdf"`,
      'Content-Length': pdfBuffer.length,
    });
    res.end(pdfBuffer);
  }

  @Get('soap-suggest')
  @Roles(UserRole.DOCTOR, UserRole.NURSE, UserRole.CLINIC_OWNER, UserRole.PATIENT)
  async getSuggestions(@Query('text') text: string) {
    return this.emrService.generateSuggestions(text || '');
  }

  @Patch('soap/:id')
  @Roles(UserRole.DOCTOR, UserRole.CLINIC_OWNER)
  async updateSoap(
    @CurrentUser('tenant_id') tenantId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateSoapDto,
  ) {
    return this.emrService.updateSoap(tenantId, id, dto);
  }

  @Delete('soap/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(UserRole.DOCTOR, UserRole.CLINIC_OWNER)
  async deleteSoap(
    @CurrentUser('tenant_id') tenantId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.emrService.deleteSoap(tenantId, id);
  }

  @Get('appointments')
  @Roles(UserRole.DOCTOR, UserRole.NURSE, UserRole.CLINIC_OWNER, UserRole.RECEPTIONIST)
  async findAppointments(@CurrentUser('tenant_id') tenantId: string) {
    return this.emrService.findAppointments(tenantId);
  }
}
