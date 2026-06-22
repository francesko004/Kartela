import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseInterceptors, HttpCode, HttpStatus, ParseUUIDPipe, Res } from '@nestjs/common';
import { Response } from 'express';
import { LabService } from './lab.service.js';
import { LabPdfService } from './lab-pdf.service.js';
import { CreateLabOrderDto } from './dto/create-lab-order.dto.js';
import { UpdateLabOrderDto } from './dto/update-lab-order.dto.js';
import { CreateLabResultDto } from './dto/create-lab-result.dto.js';
import { TenantInterceptor } from '../../common/interceptors/tenant.interceptor.js';
import { AuditInterceptor } from '../../common/interceptors/audit.interceptor.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { PaginationDto, PaginatedResponse } from '../../common/dto/pagination.dto.js';
import { UserRole } from '@prisma/client';
import { RequireFeature } from '../../common/decorators/require-feature.decorator.js';

@RequireFeature('lab')
@UseInterceptors(TenantInterceptor, AuditInterceptor)
@Controller('labs')
export class LabController {
  constructor(
    private readonly labService: LabService,
    private readonly labPdfService: LabPdfService,
  ) {}

  @Post('orders')
  @Roles(UserRole.DOCTOR, UserRole.CLINIC_OWNER)
  async createOrder(
    @CurrentUser('tenant_id') tenantId: string,
    @CurrentUser('id') doctorId: string,
    @Body() dto: CreateLabOrderDto,
  ) {
    return this.labService.createOrder(tenantId, doctorId, dto);
  }

  @Get('orders')
  @Roles(UserRole.DOCTOR, UserRole.CLINIC_OWNER, UserRole.NURSE, UserRole.RECEPTIONIST, UserRole.LABORATORY_STAFF, UserRole.PATIENT)
  async findAllOrders(
    @CurrentUser('tenant_id') tenantId: string,
    @CurrentUser() user: any,
    @Query('patientId') patientId?: string,
    @Query() pagination?: PaginationDto,
  ): Promise<PaginatedResponse<any>> {
    return this.labService.findAllOrders(tenantId, patientId, pagination, user);
  }

  @Get('orders/:id')
  @Roles(UserRole.DOCTOR, UserRole.CLINIC_OWNER, UserRole.NURSE, UserRole.LABORATORY_STAFF, UserRole.PATIENT)
  async findOrder(
    @CurrentUser('tenant_id') tenantId: string,
    @CurrentUser() user: any,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.labService.findOrder(tenantId, id, user);
  }

  @Get('orders/:id/pdf')
  @Roles(UserRole.DOCTOR, UserRole.CLINIC_OWNER, UserRole.NURSE, UserRole.LABORATORY_STAFF, UserRole.PATIENT)
  async downloadOrderPdf(
    @CurrentUser('tenant_id') tenantId: string,
    @CurrentUser() user: any,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    const pdfBuffer = await this.labPdfService.generateLabOrderPdf(tenantId, id, user);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="lab-${id.slice(0, 8)}.pdf"`,
      'Content-Length': pdfBuffer.length,
    });
    res.end(pdfBuffer);
  }

  @Patch('orders/:id')
  @Roles(UserRole.DOCTOR, UserRole.CLINIC_OWNER, UserRole.LABORATORY_STAFF)
  async updateOrder(
    @CurrentUser('tenant_id') tenantId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateLabOrderDto,
  ) {
    return this.labService.updateOrder(tenantId, id, dto);
  }

  @Delete('orders/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(UserRole.DOCTOR, UserRole.CLINIC_OWNER)
  async deleteOrder(
    @CurrentUser('tenant_id') tenantId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.labService.deleteOrder(tenantId, id);
  }

  @Post('orders/:id/results')
  @Roles(UserRole.DOCTOR, UserRole.CLINIC_OWNER, UserRole.LABORATORY_STAFF)
  async createResult(
    @CurrentUser('tenant_id') tenantId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateLabResultDto,
  ) {
    return this.labService.createResult(tenantId, id, dto);
  }

  @Patch('orders/:id/results/:resultId')
  @Roles(UserRole.DOCTOR, UserRole.CLINIC_OWNER, UserRole.LABORATORY_STAFF)
  async updateResult(
    @CurrentUser('tenant_id') tenantId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('resultId', new ParseUUIDPipe()) resultId: string,
    @Body() dto: CreateLabResultDto,
  ) {
    return this.labService.updateResult(tenantId, id, resultId, dto);
  }
}
