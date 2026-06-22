import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PokpayService } from '../pokpay/pokpay.service.js';
import { CreateSubscriptionDto } from './dto/create-subscription.dto.js';
import { SubscriptionPlan } from '@prisma/client';

@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly pokpay: PokpayService,
  ) {}

  private resolveSubscriptionPlan(planName: string): SubscriptionPlan {
    if (Object.values(SubscriptionPlan).includes(planName as SubscriptionPlan)) {
      return planName as SubscriptionPlan;
    }

    this.logger.warn(`Plan ${planName} is not a valid tenant subscription plan; defaulting tenant to FREE`);
    return SubscriptionPlan.FREE;
  }

  async findAllPlans() {
    return this.prisma.runWithoutRls((tx) =>
      tx.plan.findMany({
        where: { is_active: true },
        orderBy: { sort_order: 'asc' },
      }),
    );
  }

  async findTenantSubscription(tenantId: string) {
    return this.prisma.client.subscription.findFirst({
      where: { tenant_id: tenantId },
      include: { plan: true, payments: { orderBy: { created_at: 'desc' } } },
    });
  }

  async findTenantUsage(tenantId: string) {
    const subscription = await this.findTenantSubscription(tenantId);
    const plan = subscription?.plan || await this.prisma.client.plan.findFirst({
      where: { name: 'FREE', is_active: true },
    });

    const [users, patients, documents, storage, appointments, invoices] = await Promise.all([
      this.prisma.client.user.count({ where: { tenant_id: tenantId, is_active: true } }),
      this.prisma.client.patient.count({ where: { tenant_id: tenantId } }),
      this.prisma.client.document.count({ where: { tenant_id: tenantId } }),
      this.prisma.client.document.aggregate({
        where: { tenant_id: tenantId },
        _sum: { size_bytes: true },
      }),
      this.prisma.client.appointment.count({
        where: {
          tenant_id: tenantId,
          scheduled_at: {
            gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
          },
        },
      }),
      this.prisma.client.invoice.count({
        where: {
          tenant_id: tenantId,
          created_at: {
            gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
          },
        },
      }),
    ]);

    const storageMb = Math.ceil(Number(storage._sum.size_bytes || 0) / (1024 * 1024));

    return {
      plan: plan ? {
        id: plan.id,
        name: plan.name,
        display_name_en: plan.display_name_en,
        display_name_sq: plan.display_name_sq,
        max_users: plan.max_users,
        max_patients: plan.max_patients,
        max_storage_mb: plan.max_storage_mb,
      } : null,
      subscription_status: subscription?.status || 'FREE',
      usage: {
        users,
        patients,
        documents,
        storage_mb: storageMb,
        appointments_this_month: appointments,
        invoices_this_month: invoices,
      },
      limits: {
        users: plan?.max_users || 0,
        patients: plan?.max_patients || 0,
        storage_mb: plan?.max_storage_mb || 0,
      },
    };
  }

  async createSubscription(tenantId: string, dto: CreateSubscriptionDto) {
    const plan = await this.prisma.client.plan.findUnique({
      where: { id: dto.plan_id },
    });

    if (!plan || !plan.is_active) {
      throw new NotFoundException('Plan not found or inactive');
    }

    const amount = dto.interval === 'yearly' ? plan.price_yearly : plan.price_monthly;
    const currency = 'ALL';

    // Create pending subscription
    const now = new Date();
    const periodEnd = new Date();
    if (dto.interval === 'yearly') {
      periodEnd.setFullYear(now.getFullYear() + 1);
    } else {
      periodEnd.setMonth(now.getMonth() + 1);
    }

    const subscription = await this.prisma.client.subscription.create({
      data: {
        tenant_id: tenantId,
        plan_id: plan.id,
        status: 'TRIAL',
        amount,
        currency,
        interval: dto.interval || 'monthly',
        current_period_start: now,
        current_period_end: periodEnd,
      },
    });

    return subscription;
  }

  async initiatePayment(tenantId: string, subscriptionId: string) {
    const subscription = await this.prisma.client.subscription.findFirst({
      where: { id: subscriptionId, tenant_id: tenantId },
      include: { plan: true },
    });

    if (!subscription) {
      throw new NotFoundException('Subscription not found');
    }

    if (subscription.status === 'ACTIVE') {
      throw new BadRequestException('Subscription is already active');
    }

    // Create PokPay order
    const orderId = await this.pokpay.createOrder(
      subscription.amount,
      subscription.currency,
      `Subscription: ${subscription.plan.name} (${subscription.interval})`,
    );

    // Create payment record
    const payment = await this.prisma.client.subscriptionPayment.create({
      data: {
        tenant_id: tenantId,
        subscription_id: subscriptionId,
        plan_id: subscription.plan_id,
        amount: subscription.amount,
        currency: subscription.currency,
        status: 'PENDING',
        provider: 'pokpay',
        provider_order_id: orderId,
      },
    });

    return {
      order_id: orderId,
      payment_id: payment.id,
      amount: subscription.amount,
      currency: subscription.currency,
    };
  }

  async confirmPayment(tenantId: string, subscriptionId: string, orderId: string) {
    const subscription = await this.prisma.client.subscription.findFirst({
      where: { id: subscriptionId, tenant_id: tenantId },
    });

    if (!subscription) {
      throw new NotFoundException('Subscription not found');
    }

    const payment = await this.prisma.client.subscriptionPayment.findFirst({
      where: {
        tenant_id: tenantId,
        subscription_id: subscriptionId,
        provider_order_id: orderId,
      },
    });

    if (!payment) {
      throw new NotFoundException('Payment record not found');
    }

    // Verify order status with PokPay
    try {
      const orderData = await this.pokpay.getOrder(orderId);
      const isPaid = orderData.status === 'CAPTURED' || orderData.status === 'PAID';

      if (isPaid) {
        await this.prisma.client.subscriptionPayment.updateMany({
          where: { id: payment.id, tenant_id: tenantId, subscription_id: subscriptionId },
          data: {
            status: 'COMPLETED',
            paid_at: new Date(),
            provider_transaction_id: orderData.id,
          },
        });

        await this.prisma.client.subscription.updateMany({
          where: { id: subscriptionId, tenant_id: tenantId },
          data: { status: 'ACTIVE' },
        });

        const plan = await this.prisma.client.plan.findUnique({
          where: { id: subscription.plan_id },
        });
        if (plan) {
          await this.prisma.client.tenant.update({
            where: { id: tenantId },
            data: { subscription_plan: this.resolveSubscriptionPlan(plan.name) },
          });
        }

        return { success: true, status: 'ACTIVE' };
      } else {
        await this.prisma.client.subscriptionPayment.updateMany({
          where: { id: payment.id, tenant_id: tenantId, subscription_id: subscriptionId },
          data: { status: 'FAILED' },
        });

        return { success: false, status: orderData.status, message: 'Payment not completed' };
      }
    } catch (err) {
      this.logger.error(`Payment confirmation failed: ${(err as Error).message}`);
      throw new BadRequestException('Failed to confirm payment with provider');
    }
  }

  async handleWebhook(payload: any) {
    // PokPay webhook handler
    this.logger.log(`Received PokPay webhook: ${JSON.stringify(payload)}`);

    const { orderId, status, transactionId } = payload;
    if (!orderId) {
      this.logger.warn('Webhook missing orderId');
      return { received: true };
    }

    const payment = await this.prisma.client.subscriptionPayment.findFirst({
      where: { provider_order_id: orderId },
      include: { subscription: true },
    });

    if (!payment) {
      this.logger.warn(`Webhook for unknown order: ${orderId}`);
      return { received: true };
    }

    if (status === 'CAPTURED' || status === 'PAID') {
      await this.prisma.client.subscriptionPayment.updateMany({
        where: { id: payment.id, tenant_id: payment.tenant_id, subscription_id: payment.subscription_id },
        data: {
          status: 'COMPLETED',
          paid_at: new Date(),
          provider_transaction_id: transactionId || null,
        },
      });

      await this.prisma.client.subscription.updateMany({
        where: { id: payment.subscription_id, tenant_id: payment.tenant_id },
        data: { status: 'ACTIVE' },
      });

      // Update tenant plan
      const sub = await this.prisma.client.subscription.findFirst({
        where: { id: payment.subscription_id, tenant_id: payment.tenant_id },
        include: { plan: true },
      });
      if (sub && sub.plan) {
        await this.prisma.client.tenant.update({
          where: { id: sub.tenant_id },
          data: { subscription_plan: this.resolveSubscriptionPlan(sub.plan.name) },
        });
      }
    } else if (status === 'FAILED') {
      await this.prisma.client.subscriptionPayment.updateMany({
        where: { id: payment.id, tenant_id: payment.tenant_id, subscription_id: payment.subscription_id },
        data: { status: 'FAILED' },
      });
    }

    return { received: true };
  }

  async cancelSubscription(tenantId: string, subscriptionId: string) {
    const subscription = await this.prisma.client.subscription.findFirst({
      where: { id: subscriptionId, tenant_id: tenantId },
    });

    if (!subscription) {
      throw new NotFoundException('Subscription not found');
    }

    await this.prisma.client.subscription.updateMany({
      where: { id: subscriptionId, tenant_id: tenantId },
      data: { status: 'CANCELLED' },
    });

    await this.prisma.client.tenant.update({
      where: { id: tenantId },
      data: { subscription_plan: SubscriptionPlan.FREE },
    });

    return { success: true, status: 'CANCELLED' };
  }

  async upgradeSubscription(tenantId: string, subscriptionId: string, newPlanId: string, interval?: string) {
    const current = await this.prisma.client.subscription.findFirst({
      where: { id: subscriptionId, tenant_id: tenantId },
    });

    if (!current) {
      throw new NotFoundException('Subscription not found');
    }

    const plan = await this.prisma.client.plan.findUnique({
      where: { id: newPlanId },
    });

    if (!plan || !plan.is_active) {
      throw new NotFoundException('Plan not found or inactive');
    }

    const selectedInterval = interval || current.interval || 'monthly';
    const amount = selectedInterval === 'yearly' ? plan.price_yearly : plan.price_monthly;

    // Expire current subscription
    await this.prisma.client.subscription.updateMany({
      where: { id: subscriptionId, tenant_id: tenantId },
      data: { status: 'EXPIRED' },
    });

    const now = new Date();
    const periodEnd = new Date();
    if (selectedInterval === 'yearly') {
      periodEnd.setFullYear(now.getFullYear() + 1);
    } else {
      periodEnd.setMonth(now.getMonth() + 1);
    }

    const newSub = await this.prisma.client.subscription.create({
      data: {
        tenant_id: tenantId,
        plan_id: plan.id,
        status: 'TRIAL',
        amount,
        currency: current.currency,
        interval: selectedInterval,
        current_period_start: now,
        current_period_end: periodEnd,
      },
    });

    return newSub;
  }
}
