import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { TelemedicineService } from './telemedicine.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';

describe('TelemedicineService', () => {
  let service: TelemedicineService;
  let mockPrisma: any;

  const tenantId = 'tenant-uuid-1';
  const sessionId = 'session-uuid-1';
  const appointmentId = 'appointment-uuid-1';
  const patientId = 'patient-uuid-1';
  const senderId = 'user-uuid-1';

  const activeSession = {
    id: sessionId,
    tenant_id: tenantId,
    appointment_id: appointmentId,
    is_active: true,
  };

  beforeEach(async () => {
    mockPrisma = {
      client: {
        appointment: {
          findFirst: jest.fn(),
        },
        telemedicineSession: {
          findFirst: jest.fn(),
          findMany: jest.fn(),
          count: jest.fn(),
          create: jest.fn(),
          updateMany: jest.fn(),
        },
        telemedicineMessage: {
          create: jest.fn(),
          findMany: jest.fn(),
          count: jest.fn(),
        },
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TelemedicineService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<TelemedicineService>(TelemedicineService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('sendMessage', () => {
    it('uses the authenticated user as sender and ignores client-supplied sender ids', async () => {
      mockPrisma.client.telemedicineSession.findFirst.mockResolvedValue(activeSession);
      mockPrisma.client.telemedicineMessage.create.mockResolvedValue({ id: 'message-uuid-1' });

      await service.sendMessage(tenantId, sessionId, senderId, {
        content: 'Hello',
      });

      expect(mockPrisma.client.telemedicineMessage.create).toHaveBeenCalledWith({
        data: {
          tenant_id: tenantId,
          session_id: sessionId,
          sender_id: senderId,
          content: 'Hello',
          file_url: undefined,
        },
      });
    });

    it('rejects messages for ended sessions', async () => {
      mockPrisma.client.telemedicineSession.findFirst.mockResolvedValue({
        ...activeSession,
        is_active: false,
      });

      await expect(
        service.sendMessage(tenantId, sessionId, senderId, { content: 'Hello' }),
      ).rejects.toThrow(BadRequestException);
      expect(mockPrisma.client.telemedicineMessage.create).not.toHaveBeenCalled();
    });
  });

  describe('getActiveSessions', () => {
    it('returns active sessions with tenant-scoped pagination', async () => {
      mockPrisma.client.telemedicineSession.findMany.mockResolvedValue([activeSession]);
      mockPrisma.client.telemedicineSession.count.mockResolvedValue(1);

      const result = await service.getActiveSessions(tenantId, 2, 10);

      expect(mockPrisma.client.telemedicineSession.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenant_id: tenantId, is_active: true },
          skip: 10,
          take: 10,
          orderBy: { created_at: 'desc' },
        }),
      );
      expect(mockPrisma.client.telemedicineSession.count).toHaveBeenCalledWith({
        where: { tenant_id: tenantId, is_active: true },
      });
      expect(result.meta).toEqual({ page: 2, limit: 10, total: 1, totalPages: 1 });
    });
  });

  describe('getPatientSessions', () => {
    it('returns patient sessions with tenant-scoped pagination', async () => {
      mockPrisma.client.telemedicineSession.findMany.mockResolvedValue([activeSession]);
      mockPrisma.client.telemedicineSession.count.mockResolvedValue(1);

      const result = await service.getPatientSessions(tenantId, patientId, 3, 5);

      expect(mockPrisma.client.telemedicineSession.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenant_id: tenantId, appointment: { patient_id: patientId } },
          skip: 10,
          take: 5,
          orderBy: { created_at: 'desc' },
        }),
      );
      expect(mockPrisma.client.telemedicineSession.count).toHaveBeenCalledWith({
        where: { tenant_id: tenantId, appointment: { patient_id: patientId } },
      });
      expect(result.meta).toEqual({ page: 3, limit: 5, total: 1, totalPages: 1 });
    });
  });

  describe('findSession', () => {
    it('throws NotFoundException when a session is outside the tenant scope', async () => {
      mockPrisma.client.telemedicineSession.findFirst.mockResolvedValue(null);

      await expect(service.findSession(tenantId, sessionId)).rejects.toThrow(NotFoundException);
      expect(mockPrisma.client.telemedicineSession.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: sessionId, tenant_id: tenantId } }),
      );
    });
  });
});
