import {
  Controller, Get, Post, Patch, Delete,
  Body, Param, Query, UseGuards, UseInterceptors, ParseUUIDPipe, HttpCode, HttpStatus,
} from '@nestjs/common';
import { AvailabilityService } from './availability.service.js';
import { SetAvailabilityDto } from './dto/set-availability.dto.js';
import { CreateTimeOffDto } from './dto/create-time-off.dto.js';
import { UpdateTimeOffDto } from './dto/update-time-off.dto.js';
import { GetAvailableSlotsDto } from './dto/get-slots.dto.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { TenantInterceptor } from '../../common/interceptors/tenant.interceptor.js';
import { AuditInterceptor } from '../../common/interceptors/audit.interceptor.js';

@Controller('availability')
@UseInterceptors(TenantInterceptor, AuditInterceptor)
@UseGuards()
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  // ─── Available Slots ────────────────────────────────────────────────────────

  /**
   * GET /availability/slots?doctor_id=&date=&duration_minutes=
   * Returns list of free ISO datetime slots for a doctor's given day.
   */
  @Get('slots')
  @Roles(
    UserRole.CLINIC_OWNER, UserRole.DOCTOR, UserRole.NURSE,
    UserRole.RECEPTIONIST, UserRole.SUPER_ADMIN,
  )
  async getAvailableSlots(
    @CurrentUser('tenant_id') tenantId: string,
    @Query() query: GetAvailableSlotsDto,
  ) {
    const slots = await this.availability.getAvailableSlots(
      tenantId,
      query.doctor_id,
      query.date,
      query.duration_minutes,
    );
    return { data: slots };
  }

  // ─── Weekly Schedule ────────────────────────────────────────────────────────

  /**
   * POST /availability/schedule
   * Set full weekly schedule for a doctor. Pass all 7 days to replace current.
   */
  @Post('schedule')
  @Roles(UserRole.CLINIC_OWNER, UserRole.DOCTOR, UserRole.SUPER_ADMIN)
  async setWeeklySchedule(
    @CurrentUser('tenant_id') tenantId: string,
    @Body() dto: SetAvailabilityDto,
  ) {
    const data = await this.availability.setWeeklySchedule(tenantId, dto);
    return { data };
  }

  /**
   * GET /availability/schedule/:doctorId
   * Get weekly schedule for a specific doctor.
   */
  @Get('schedule/:doctorId')
  @Roles(
    UserRole.CLINIC_OWNER, UserRole.DOCTOR, UserRole.NURSE,
    UserRole.RECEPTIONIST, UserRole.SUPER_ADMIN,
  )
  async getWeeklySchedule(
    @CurrentUser('tenant_id') tenantId: string,
    @Param('doctorId', ParseUUIDPipe) doctorId: string,
  ) {
    const schedule = await this.availability.getWeeklySchedule(tenantId, doctorId);
    return { data: schedule };
  }

  /**
   * GET /availability/schedules
   * Get weekly schedules for all doctors in the tenant (for calendar display).
   */
  @Get('schedules')
  @Roles(
    UserRole.CLINIC_OWNER, UserRole.DOCTOR, UserRole.NURSE,
    UserRole.RECEPTIONIST, UserRole.SUPER_ADMIN,
  )
  async getAllSchedules(@CurrentUser('tenant_id') tenantId: string) {
    const schedules = await this.availability.getAllWeeklySchedules(tenantId);
    return { data: schedules };
  }

  // ─── Time-Off ──────────────────────────────────────────────────────────────

  /**
   * POST /availability/time-off
   * Create a new time-off block (vacation, sick leave, conference, etc.).
   */
  @Post('time-off')
  @Roles(UserRole.CLINIC_OWNER, UserRole.DOCTOR, UserRole.SUPER_ADMIN)
  async createTimeOff(
    @CurrentUser('tenant_id') tenantId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateTimeOffDto,
  ) {
    const timeOff = await this.availability.createTimeOff(tenantId, dto, userId);
    return { data: timeOff };
  }

  /**
   * GET /availability/time-off?doctor_id=
   * List time-off blocks. Optional filter by doctor_id.
   */
  @Get('time-off')
  @Roles(
    UserRole.CLINIC_OWNER, UserRole.DOCTOR, UserRole.NURSE,
    UserRole.RECEPTIONIST, UserRole.SUPER_ADMIN,
  )
  async getTimeOffs(
    @CurrentUser('tenant_id') tenantId: string,
    @Query('doctor_id') doctorId?: string,
  ) {
    const timeOffs = await this.availability.getTimeOffs(tenantId, doctorId);
    return { data: timeOffs };
  }

  /**
   * PATCH /availability/time-off/:id
   * Update a time-off block.
   */
  @Patch('time-off/:id')
  @Roles(UserRole.CLINIC_OWNER, UserRole.DOCTOR, UserRole.SUPER_ADMIN)
  async updateTimeOff(
    @CurrentUser('tenant_id') tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTimeOffDto,
  ) {
    const updated = await this.availability.updateTimeOff(tenantId, id, dto);
    return { data: updated };
  }

  /**
   * DELETE /availability/time-off/:id
   * Delete a time-off block.
   */
  @Delete('time-off/:id')
  @Roles(UserRole.CLINIC_OWNER, UserRole.DOCTOR, UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteTimeOff(
    @CurrentUser('tenant_id') tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.availability.deleteTimeOff(tenantId, id);
  }
}
