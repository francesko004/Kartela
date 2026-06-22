import { BadRequestException, Injectable, Logger, NotFoundException, HttpException, HttpStatus } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CreateTelemedicineSessionDto } from './dto/create-session.dto.js';
import { SendMessageDto } from './dto/send-message.dto.js';
import * as crypto from 'crypto';

@Injectable()
export class TelemedicineService {
  private readonly logger = new Logger(TelemedicineService.name);

  constructor(private readonly prisma: PrismaService) {}

  async createSession(tenantId: string, dto: CreateTelemedicineSessionDto) {
    try {
      await this.ensureAppointmentBelongsToTenant(tenantId, dto.appointment_id);

      const existingSession = await this.prisma.client.telemedicineSession.findFirst({
        where: { tenant_id: tenantId, appointment_id: dto.appointment_id },
        select: { id: true },
      });

      if (existingSession) {
        throw new BadRequestException('A telemedicine session already exists for this appointment');
      }

      const roomName = `kartela-${dto.appointment_id.slice(0, 8)}`;
      const token = crypto.randomBytes(32).toString('hex');

      return this.prisma.client.telemedicineSession.create({
        data: {
          tenant_id: tenantId,
          appointment_id: dto.appointment_id,
          room_name: roomName,
          token,
          is_active: true,
        },
        include: {
          appointment: {
            select: {
              id: true,
              scheduled_at: true,
              patient: { select: { id: true, full_name: true } },
              doctor: { select: { id: true, first_name: true, last_name: true } },
            },
          },
        },
      });
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof NotFoundException) throw error;
      this.logger.error('Failed to create telemedicine session', error);
      throw new HttpException('Failed to create telemedicine session', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  async findSessionByAppointment(tenantId: string, appointmentId: string) {
    try {
      const session = await this.prisma.client.telemedicineSession.findFirst({
        where: { tenant_id: tenantId, appointment_id: appointmentId },
        include: {
          appointment: {
            select: {
              id: true,
              scheduled_at: true,
              patient: { select: { id: true, full_name: true } },
              doctor: { select: { id: true, first_name: true, last_name: true } },
            },
          },
        },
      });

      if (!session) {
        throw new NotFoundException(`No telemedicine session found for appointment ${appointmentId}`);
      }

      return session;
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      this.logger.error('Failed to find session by appointment', error);
      throw new HttpException('Failed to find telemedicine session', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  async findSession(tenantId: string, sessionId: string) {
    try {
      const session = await this.prisma.client.telemedicineSession.findFirst({
        where: { id: sessionId, tenant_id: tenantId },
        include: {
          appointment: {
            select: {
              id: true,
              scheduled_at: true,
              patient: { select: { id: true, full_name: true } },
              doctor: { select: { id: true, first_name: true, last_name: true } },
            },
          },
        },
      });

      if (!session) {
        throw new NotFoundException(`Telemedicine session with ID ${sessionId} not found`);
      }

      return session;
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      this.logger.error('Failed to find telemedicine session', error);
      throw new HttpException('Failed to find telemedicine session', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  async endSession(tenantId: string, sessionId: string) {
    try {
      const session = await this.findSession(tenantId, sessionId);

      if (!session.is_active) {
        throw new BadRequestException('Session is already ended');
      }

      await this.prisma.client.telemedicineSession.updateMany({
        where: { id: sessionId, tenant_id: tenantId },
        data: { is_active: false },
      });

      return this.findSession(tenantId, sessionId);
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof NotFoundException) throw error;
      this.logger.error('Failed to end telemedicine session', error);
      throw new HttpException('Failed to end telemedicine session', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  async sendMessage(tenantId: string, sessionId: string, senderId: string, dto: SendMessageDto) {
    try {
      const session = await this.findSession(tenantId, sessionId);

      if (!session.is_active) {
        throw new BadRequestException('Cannot send messages to an ended session');
      }

      return this.prisma.client.telemedicineMessage.create({
        data: {
          tenant_id: tenantId,
          session_id: sessionId,
          sender_id: senderId,
          content: dto.content,
          file_url: dto.file_url,
        },
      });
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof NotFoundException) throw error;
      this.logger.error('Failed to send telemedicine message', error);
      throw new HttpException('Failed to send message', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  async getMessages(tenantId: string, sessionId: string, page?: number, limit?: number) {
    try {
      await this.findSession(tenantId, sessionId);

      const p = page || 1;
      const l = limit || 100;
      const skip = (p - 1) * l;

      const [data, total] = await Promise.all([
        this.prisma.client.telemedicineMessage.findMany({
          where: { tenant_id: tenantId, session_id: sessionId },
          orderBy: { created_at: 'asc' },
          skip,
          take: l,
        }),
        this.prisma.client.telemedicineMessage.count({
          where: { tenant_id: tenantId, session_id: sessionId },
        }),
      ]);

      return {
        data,
        meta: {
          page: p,
          limit: l,
          total,
          totalPages: Math.ceil(total / l),
        },
      };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      this.logger.error('Failed to get telemedicine messages', error);
      throw new HttpException('Failed to retrieve messages', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  async getActiveSessions(tenantId: string, page?: number, limit?: number) {
    try {
      const p = page || 1;
      const l = limit || 20;
      const skip = (p - 1) * l;
      const where = { tenant_id: tenantId, is_active: true };

      const [data, total] = await Promise.all([
        this.prisma.client.telemedicineSession.findMany({
          where,
          include: {
            appointment: {
              select: {
                id: true,
                scheduled_at: true,
                patient: { select: { id: true, full_name: true } },
                doctor: { select: { id: true, first_name: true, last_name: true } },
              },
            },
          },
          orderBy: { created_at: 'desc' },
          skip,
          take: l,
        }),
        this.prisma.client.telemedicineSession.count({ where }),
      ]);

      return {
        data,
        meta: {
          page: p,
          limit: l,
          total,
          totalPages: Math.ceil(total / l),
        },
      };
    } catch (error) {
      this.logger.error('Failed to get active sessions', error);
      throw new HttpException('Failed to retrieve active sessions', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  async getPatientSessions(tenantId: string, patientId: string, page?: number, limit?: number) {
    try {
      const p = page || 1;
      const l = limit || 20;
      const skip = (p - 1) * l;
      const where = {
        tenant_id: tenantId,
        appointment: { patient_id: patientId },
      };

      const [data, total] = await Promise.all([
        this.prisma.client.telemedicineSession.findMany({
          where,
          include: {
            appointment: {
              select: {
                id: true,
                scheduled_at: true,
                patient: { select: { id: true, full_name: true } },
                doctor: { select: { id: true, first_name: true, last_name: true } },
              },
            },
          },
          orderBy: { created_at: 'desc' },
          skip,
          take: l,
        }),
        this.prisma.client.telemedicineSession.count({
          where: {
          tenant_id: tenantId,
          appointment: { patient_id: patientId },
          },
        }),
      ]);

      return {
        data,
        meta: {
          page: p,
          limit: l,
          total,
          totalPages: Math.ceil(total / l),
        },
      };
    } catch (error) {
      this.logger.error('Failed to get patient sessions', error);
      throw new HttpException('Failed to retrieve patient sessions', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  private async ensureAppointmentBelongsToTenant(tenantId: string, appointmentId: string) {
    const appointment = await this.prisma.client.appointment.findFirst({
      where: { id: appointmentId, tenant_id: tenantId },
      select: { id: true },
    });
    if (!appointment) {
      throw new NotFoundException(`Appointment with ID ${appointmentId} not found`);
    }
  }
}
