import { Test, TestingModule } from '@nestjs/testing';
import { SubscriptionService } from './subscription.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PokpayService } from '../pokpay/pokpay.service.js';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { SubscriptionPlan } from '@prisma/client';

describe('SubscriptionService', () => {
  let service: SubscriptionService;
  let mockPrismaClient: any;
  let mockPrisma: any;
  let mockPokpay: jest.Mocked<PokpayService>;

  const tenantId = 'tenant-uuid-1';
  const subscriptionId = 'sub-uuid-1';

  const mockPlan = {
    id: 'plan-uuid-1',
    name: 'PREMIUM',
    is_active: true,
    price_monthly: 2500,
    price_yearly: 25000,
    max_users: 10,
    max_patients: 500,
    max_storage_mb: 5000,
    sort_order: 2,
  };

  const mockSubscription = {
    id: subscriptionId,
    tenant_id: tenantId,
    plan_id: 'plan-uuid-1',
    status: 'TRIAL',
    amount: 2500,
    currency: 'ALL',
    interval: 'monthly',
    current_period_start: new Date(),
    current_period_end: new Date(),
    created_at: new Date(),
    updated_at: new Date(),
    plan: mockPlan,
    payments: [],
  };

  const mockPayment = {
    id: 'payment-uuid-1',
    tenant_id: tenantId,
    subscription_id: subscriptionId,
    plan_id: 'plan-uuid-1',
    amount: 2500,
    currency: 'ALL',
    status: 'PENDING',
    provider: 'pokpay',
    provider_order_id: 'order-123',
    paid_at: null,
    provider_transaction_id: null,
    created_at: new Date(),
    updated_at: new Date(),
  };

  beforeEach(async () => {
    mockPokpay = {
      createOrder: jest.fn().mockResolvedValue('order-123'),
      getOrder: jest.fn().mockResolvedValue({ id: 'order-123', status: 'CAPTURED', amount: 2500, currency: 'ALL' }),
      confirmOrder: jest.fn(),
      confirmOrderAsGuest: jest.fn(),
      getAccessToken: jest.fn(),
      setupTokenized3ds: jest.fn(),
    } as any;

    mockPrismaClient = {
      plan: {
        findUnique: jest.fn().mockResolvedValue(mockPlan),
        findMany: jest.fn().mockResolvedValue([mockPlan]),
      },
      subscription: {
        create: jest.fn().mockResolvedValue(mockSubscription),
        findFirst: jest.fn().mockResolvedValue(mockSubscription),
        findUnique: jest.fn().mockResolvedValue(mockSubscription),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      subscriptionPayment: {
        create: jest.fn().mockResolvedValue(mockPayment),
        findFirst: jest.fn().mockResolvedValue(mockPayment),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      tenant: {
        update: jest.fn().mockResolvedValue({ id: tenantId, subscription_plan: SubscriptionPlan.PREMIUM }),
      },
    };

    mockPrisma = {
      client: mockPrismaClient,
      runWithoutRls: jest.fn().mockImplementation((fn: any) => fn(mockPrismaClient)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SubscriptionService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: PokpayService, useValue: mockPokpay },
      ],
    }).compile();

    service = module.get<SubscriptionService>(SubscriptionService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAllPlans', () => {
    it('should return active plans', async () => {
      const result = await service.findAllPlans();

      expect(result).toEqual([mockPlan]);
      expect(mockPrismaClient.plan.findMany).toHaveBeenCalledWith({
        where: { is_active: true },
        orderBy: { sort_order: 'asc' },
      });
    });
  });

  describe('findTenantSubscription', () => {
    it('should return subscription with plan for a tenant', async () => {
      const result = await service.findTenantSubscription(tenantId);

      expect(result).toEqual(mockSubscription);
      expect(mockPrismaClient.subscription.findFirst).toHaveBeenCalledWith({
        where: { tenant_id: tenantId },
        include: { plan: true, payments: { orderBy: { created_at: 'desc' } } },
      });
    });
  });

  describe('createSubscription', () => {
    it('should create a trial subscription for a valid plan', async () => {
      const dto = { plan_id: 'plan-uuid-1', interval: 'monthly' };

      const result = await service.createSubscription(tenantId, dto);

      expect(mockPrismaClient.plan.findUnique).toHaveBeenCalledWith({
        where: { id: 'plan-uuid-1' },
      });
      expect(mockPrismaClient.subscription.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenant_id: tenantId,
            plan_id: 'plan-uuid-1',
            status: 'TRIAL',
            amount: 2500,
            currency: 'ALL',
            interval: 'monthly',
          }),
        }),
      );
      expect(result).toEqual(mockSubscription);
    });

    it('should calculate yearly amount correctly', async () => {
      const dto = { plan_id: 'plan-uuid-1', interval: 'yearly' };

      await service.createSubscription(tenantId, dto);

      expect(mockPrismaClient.subscription.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            amount: 25000,
            interval: 'yearly',
          }),
        }),
      );
    });

    it('should throw NotFoundException for inactive or nonexistent plan', async () => {
      mockPrismaClient.plan.findUnique.mockResolvedValue(null);

      const dto = { plan_id: 'nonexistent-plan', interval: 'monthly' };

      await expect(service.createSubscription(tenantId, dto)).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException when plan is inactive', async () => {
      mockPrismaClient.plan.findUnique.mockResolvedValue({ ...mockPlan, is_active: false });

      const dto = { plan_id: 'plan-uuid-1', interval: 'monthly' };

      await expect(service.createSubscription(tenantId, dto)).rejects.toThrow(NotFoundException);
    });
  });

  describe('initiatePayment', () => {
    it('should create PokPay order and payment record', async () => {
      const result = await service.initiatePayment(tenantId, subscriptionId);

      expect(mockPokpay.createOrder).toHaveBeenCalledWith(2500, 'ALL', expect.any(String));
      expect(mockPrismaClient.subscriptionPayment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenant_id: tenantId,
            subscription_id: subscriptionId,
            status: 'PENDING',
            provider: 'pokpay',
            provider_order_id: 'order-123',
          }),
        }),
      );
      expect(result).toEqual({
        order_id: 'order-123',
        payment_id: 'payment-uuid-1',
        amount: 2500,
        currency: 'ALL',
      });
    });

    it('should throw NotFoundException if subscription is not found', async () => {
      mockPrismaClient.subscription.findFirst.mockResolvedValue(null);

      await expect(service.initiatePayment(tenantId, 'nonexistent-sub')).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if subscription is already active', async () => {
      mockPrismaClient.subscription.findFirst.mockResolvedValue({
        ...mockSubscription,
        status: 'ACTIVE',
      });

      await expect(service.initiatePayment(tenantId, subscriptionId)).rejects.toThrow(BadRequestException);
    });
  });

  describe('confirmPayment', () => {
    it('should confirm payment and activate subscription', async () => {
      mockPrismaClient.subscription.findFirst.mockResolvedValueOnce(mockSubscription);
      mockPrismaClient.subscriptionPayment.findFirst.mockResolvedValue(mockPayment);
      mockPokpay.getOrder.mockResolvedValue({ id: 'order-123', status: 'CAPTURED', amount: 2500, currency: 'ALL' });
      mockPrismaClient.plan.findUnique.mockResolvedValue(mockPlan);

      const result = await service.confirmPayment(tenantId, subscriptionId, 'order-123');

      expect(result).toEqual({ success: true, status: 'ACTIVE' });
      expect(mockPrismaClient.subscriptionPayment.findFirst).toHaveBeenCalledWith({
        where: { tenant_id: tenantId, subscription_id: subscriptionId, provider_order_id: 'order-123' },
      });
      expect(mockPrismaClient.subscriptionPayment.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'payment-uuid-1', tenant_id: tenantId, subscription_id: subscriptionId },
          data: expect.objectContaining({ status: 'COMPLETED' }),
        }),
      );
      expect(mockPrismaClient.subscription.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: subscriptionId, tenant_id: tenantId },
          data: { status: 'ACTIVE' },
        }),
      );
      expect(mockPrismaClient.tenant.update).toHaveBeenCalledWith({
        where: { id: tenantId },
        data: { subscription_plan: SubscriptionPlan.PREMIUM },
      });
    });

    it('defaults tenant plan to FREE when a paid plan name is not supported by the tenant enum', async () => {
      mockPrismaClient.subscription.findFirst.mockResolvedValueOnce(mockSubscription);
      mockPrismaClient.subscriptionPayment.findFirst.mockResolvedValue(mockPayment);
      mockPokpay.getOrder.mockResolvedValue({ id: 'order-123', status: 'PAID', amount: 2500, currency: 'ALL' });
      mockPrismaClient.plan.findUnique.mockResolvedValue({ ...mockPlan, name: 'LEGACY_PRO' });

      await service.confirmPayment(tenantId, subscriptionId, 'order-123');

      expect(mockPrismaClient.tenant.update).toHaveBeenCalledWith({
        where: { id: tenantId },
        data: { subscription_plan: SubscriptionPlan.FREE },
      });
    });

    it('should handle failed payment and mark payment as FAILED', async () => {
      mockPrismaClient.subscription.findFirst.mockResolvedValueOnce(mockSubscription);
      mockPrismaClient.subscriptionPayment.findFirst.mockResolvedValue(mockPayment);
      mockPokpay.getOrder.mockResolvedValue({ id: 'order-123', status: 'FAILED', amount: 2500, currency: 'ALL' });

      const result = await service.confirmPayment(tenantId, subscriptionId, 'order-123');

      expect(result).toEqual({ success: false, status: 'FAILED', message: 'Payment not completed' });
      expect(mockPrismaClient.subscriptionPayment.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'payment-uuid-1', tenant_id: tenantId, subscription_id: subscriptionId },
          data: { status: 'FAILED' },
        }),
      );
    });

    it('should throw NotFoundException if subscription is not found', async () => {
      mockPrismaClient.subscription.findFirst.mockResolvedValue(null);

      await expect(service.confirmPayment(tenantId, 'nonexistent', 'order-123')).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException if payment record is not found', async () => {
      mockPrismaClient.subscription.findFirst.mockResolvedValue(mockSubscription);
      mockPrismaClient.subscriptionPayment.findFirst.mockResolvedValue(null);

      await expect(service.confirmPayment(tenantId, subscriptionId, 'order-123')).rejects.toThrow(NotFoundException);
    });

    it('should not confirm a payment outside the tenant scope', async () => {
      mockPrismaClient.subscription.findFirst.mockResolvedValue(mockSubscription);
      mockPrismaClient.subscriptionPayment.findFirst.mockResolvedValue(null);

      await expect(service.confirmPayment(tenantId, subscriptionId, 'order-123')).rejects.toThrow(NotFoundException);
      expect(mockPokpay.getOrder).not.toHaveBeenCalled();
      expect(mockPrismaClient.subscriptionPayment.updateMany).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException when PokPay API call fails', async () => {
      mockPrismaClient.subscription.findFirst.mockResolvedValueOnce(mockSubscription);
      mockPrismaClient.subscriptionPayment.findFirst.mockResolvedValue(mockPayment);
      mockPokpay.getOrder.mockRejectedValue(new Error('Network error'));

      await expect(service.confirmPayment(tenantId, subscriptionId, 'order-123')).rejects.toThrow(BadRequestException);
    });
  });

  describe('cancelSubscription', () => {
    it('should cancel subscription and revert tenant to FREE plan', async () => {
      const result = await service.cancelSubscription(tenantId, subscriptionId);

      expect(mockPrismaClient.subscription.updateMany).toHaveBeenCalledWith({
        where: { id: subscriptionId, tenant_id: tenantId },
        data: { status: 'CANCELLED' },
      });
      expect(mockPrismaClient.tenant.update).toHaveBeenCalledWith({
        where: { id: tenantId },
        data: { subscription_plan: SubscriptionPlan.FREE },
      });
      expect(result).toEqual({ success: true, status: 'CANCELLED' });
    });

    it('should throw NotFoundException if subscription is not found', async () => {
      mockPrismaClient.subscription.findFirst.mockResolvedValue(null);

      await expect(service.cancelSubscription(tenantId, 'nonexistent-sub')).rejects.toThrow(NotFoundException);
    });
  });

  describe('upgradeSubscription', () => {
    it('should expire current subscription and create new one', async () => {
      const newPlan = { ...mockPlan, id: 'plan-uuid-2', name: 'CLINIC', price_monthly: 5000, price_yearly: 50000 };
      mockPrismaClient.plan.findUnique.mockResolvedValue(newPlan);
      const newSubscription = { ...mockSubscription, id: 'sub-uuid-2', plan_id: 'plan-uuid-2', status: 'TRIAL', amount: 5000 };
      mockPrismaClient.subscription.create.mockResolvedValue(newSubscription);

      const result = await service.upgradeSubscription(tenantId, subscriptionId, 'plan-uuid-2', 'monthly');

      expect(mockPrismaClient.subscription.updateMany).toHaveBeenCalledWith({
        where: { id: subscriptionId, tenant_id: tenantId },
        data: { status: 'EXPIRED' },
      });
      expect(mockPrismaClient.subscription.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenant_id: tenantId,
            plan_id: 'plan-uuid-2',
            status: 'TRIAL',
            amount: 5000,
          }),
        }),
      );
      expect(result).toEqual(newSubscription);
    });

    it('should throw NotFoundException if current subscription is not found', async () => {
      mockPrismaClient.subscription.findFirst.mockResolvedValue(null);

      await expect(service.upgradeSubscription(tenantId, 'nonexistent', 'plan-uuid-2')).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException if new plan is not found', async () => {
      mockPrismaClient.plan.findUnique.mockResolvedValue(null);

      await expect(service.upgradeSubscription(tenantId, subscriptionId, 'nonexistent-plan')).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException if new plan is inactive', async () => {
      mockPrismaClient.plan.findUnique.mockResolvedValue({ ...mockPlan, is_active: false });

      await expect(service.upgradeSubscription(tenantId, subscriptionId, 'plan-uuid-1')).rejects.toThrow(NotFoundException);
    });
  });
});
