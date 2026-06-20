import { Injectable } from '@nestjs/common';
import { AppointmentStatus, InvoiceStatus, LabOrderStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';


type DashboardPriorityItem = {
  id: string;
  type: string;
  title: string;
  detail: string;
  href: string;
  severity: 'info' | 'warning' | 'critical';
  created_at?: Date;
};

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private sumMoney(rows: Array<{ amount?: unknown; grand_total?: unknown }>, field: 'amount' | 'grand_total') {
    return rows.reduce((sum, row) => sum + Number(row[field] ?? 0), 0);
  }

  private mapAuditActivity(entries: Array<{ id: string; action: string; target_table?: string | null; created_at: Date; user?: { first_name?: string | null; last_name?: string | null } | null }>, fallbackUserName = 'Me') {
    return entries.map((entry) => ({
      id: entry.id,
      action: entry.action,
      target_table: entry.target_table,
      created_at: entry.created_at,
      user_name: entry.user
        ? [entry.user.first_name, entry.user.last_name].filter(Boolean).join(' ') || null
        : fallbackUserName,
    }));
  }

  private async buildPriorityItems(
    tenantId: string,
    user: { id: string; role: UserRole; patient_id?: string | null },
    todayStart: Date,
    todayEnd: Date,
  ): Promise<DashboardPriorityItem[]> {
    const role = user.role;
    const userId = user.id;
    const items: DashboardPriorityItem[] = [];

    if (role === UserRole.CLINIC_OWNER || role === UserRole.SUPER_ADMIN) {
      const [overdueInvoices, abnormalLabs, noShows] = await Promise.all([
        this.prisma.client.invoice.findMany({
          where: { tenant_id: tenantId, status: InvoiceStatus.OVERDUE },
          include: { patient: { select: { full_name: true } } },
          orderBy: { payment_due_date: 'asc' },
          take: 3,
        }),
        this.prisma.client.labOrder.findMany({
          where: { tenant_id: tenantId, results: { some: { is_abnormal: true } } },
          include: { patient: { select: { full_name: true } }, results: { where: { is_abnormal: true }, take: 1 } },
          orderBy: { updated_at: 'desc' },
          take: 3,
        }),
        this.prisma.client.appointment.findMany({
          where: { tenant_id: tenantId, status: AppointmentStatus.NO_SHOW, scheduled_at: { gte: todayStart, lt: todayEnd } },
          include: { patient: { select: { full_name: true } } },
          orderBy: { scheduled_at: 'desc' },
          take: 3,
        }),
      ]);

      items.push(...overdueInvoices.map((invoice) => ({
        id: invoice.id,
        type: 'OVERDUE_INVOICE',
        title: 'Overdue invoice',
        detail: `${invoice.patient?.full_name ?? 'Patient'} - Lek ${Number(invoice.grand_total).toLocaleString()}`,
        href: '/dashboard/billing',
        severity: 'warning' as const,
        created_at: invoice.payment_due_date,
      })));
      items.push(...abnormalLabs.map((order) => ({
        id: order.id,
        type: 'ABNORMAL_LAB',
        title: 'Abnormal lab result',
        detail: `${order.patient?.full_name ?? 'Patient'} - ${order.results[0]?.test_name ?? 'Review lab result'}`,
        href: '/dashboard/labs',
        severity: 'critical' as const,
        created_at: order.updated_at,
      })));
      items.push(...noShows.map((appointment) => ({
        id: appointment.id,
        type: 'NO_SHOW',
        title: 'No-show follow-up',
        detail: appointment.patient?.full_name ?? 'Patient missed appointment',
        href: '/dashboard/calendar',
        severity: 'info' as const,
        created_at: appointment.scheduled_at,
      })));
    }

    if (role === UserRole.DOCTOR) {
      const [unsignedNotes, abnormalLabs, followUps] = await Promise.all([
        this.prisma.client.appointment.findMany({
          where: {
            tenant_id: tenantId,
            doctor_id: userId,
            status: { in: [AppointmentStatus.CHECKED_IN, AppointmentStatus.IN_CONSULTATION, AppointmentStatus.COMPLETED] },
            soap_notes: { none: {} },
          },
          include: { patient: { select: { id: true, full_name: true } } },
          orderBy: { scheduled_at: 'desc' },
          take: 4,
        }),
        this.prisma.client.labOrder.findMany({
          where: { tenant_id: tenantId, ordered_by_id: userId, results: { some: { is_abnormal: true } } },
          include: { patient: { select: { id: true, full_name: true } }, results: { where: { is_abnormal: true }, take: 1 } },
          orderBy: { updated_at: 'desc' },
          take: 3,
        }),
        this.prisma.client.sOAPNote.findMany({
          where: { tenant_id: tenantId, doctor_id: userId, follow_up_date: { gte: todayStart, lt: todayEnd } },
          include: { patient: { select: { id: true, full_name: true } } },
          orderBy: { follow_up_date: 'asc' },
          take: 3,
        }),
      ]);

      items.push(...unsignedNotes.map((appointment) => ({
        id: appointment.id,
        type: 'UNSIGNED_NOTE',
        title: 'SOAP note needed',
        detail: appointment.patient?.full_name ?? 'Patient encounter needs documentation',
        href: appointment.patient?.id ? `/dashboard/patients/${appointment.patient.id}/soap` : '/dashboard/patients',
        severity: 'warning' as const,
        created_at: appointment.scheduled_at,
      })));
      items.push(...abnormalLabs.map((order) => ({
        id: order.id,
        type: 'ABNORMAL_LAB',
        title: 'Abnormal lab result',
        detail: `${order.patient?.full_name ?? 'Patient'} - ${order.results[0]?.test_name ?? 'Review lab result'}`,
        href: '/dashboard/labs',
        severity: 'critical' as const,
        created_at: order.updated_at,
      })));
      items.push(...followUps.map((note) => ({
        id: note.id,
        type: 'FOLLOW_UP_DUE',
        title: 'Follow-up due today',
        detail: note.patient?.full_name ?? 'Patient follow-up',
        href: `/dashboard/patients/${note.patient_id}`,
        severity: 'info' as const,
        created_at: note.follow_up_date ?? note.updated_at,
      })));
    }

    if (role === UserRole.NURSE) {
      const queue = await this.prisma.client.appointment.findMany({
        where: { tenant_id: tenantId, status: AppointmentStatus.CHECKED_IN, scheduled_at: { gte: todayStart, lt: todayEnd } },
        include: { patient: { select: { id: true, full_name: true } } },
        orderBy: { scheduled_at: 'asc' },
        take: 5,
      });
      items.push(...queue.map((appointment) => ({
        id: appointment.id,
        type: 'VITALS_PENDING',
        title: 'Vitals pending',
        detail: appointment.patient?.full_name ?? 'Checked-in patient',
        href: appointment.patient?.id ? `/dashboard/patients/${appointment.patient.id}` : '/dashboard/patients',
        severity: 'warning' as const,
        created_at: appointment.scheduled_at,
      })));
    }

    if (role === UserRole.RECEPTIONIST) {
      const [noShows, dueInvoices] = await Promise.all([
        this.prisma.client.appointment.findMany({
          where: { tenant_id: tenantId, status: AppointmentStatus.NO_SHOW, scheduled_at: { gte: todayStart, lt: todayEnd } },
          include: { patient: { select: { full_name: true } } },
          orderBy: { scheduled_at: 'desc' },
          take: 4,
        }),
        this.prisma.client.invoice.findMany({
          where: { tenant_id: tenantId, status: { in: [InvoiceStatus.ISSUED, InvoiceStatus.OVERDUE] } },
          include: { patient: { select: { full_name: true } } },
          orderBy: { payment_due_date: 'asc' },
          take: 3,
        }),
      ]);
      items.push(...noShows.map((appointment) => ({
        id: appointment.id,
        type: 'NO_SHOW',
        title: 'Call no-show patient',
        detail: appointment.patient?.full_name ?? 'Missed appointment',
        href: '/dashboard/calendar',
        severity: 'info' as const,
        created_at: appointment.scheduled_at,
      })));
      items.push(...dueInvoices.map((invoice) => ({
        id: invoice.id,
        type: 'PAYMENT_DUE',
        title: 'Payment follow-up',
        detail: `${invoice.patient?.full_name ?? 'Patient'} - Lek ${Number(invoice.grand_total).toLocaleString()}`,
        href: '/dashboard/billing',
        severity: invoice.status === InvoiceStatus.OVERDUE ? 'warning' as const : 'info' as const,
        created_at: invoice.payment_due_date,
      })));
    }

    if (role === UserRole.LABORATORY_STAFF) {
      const labQueue = await this.prisma.client.labOrder.findMany({
        where: { tenant_id: tenantId, status: { in: [LabOrderStatus.ORDERED, LabOrderStatus.SAMPLE_COLLECTED, LabOrderStatus.PROCESSING] } },
        include: { patient: { select: { full_name: true } } },
        orderBy: { created_at: 'asc' },
        take: 5,
      });
      items.push(...labQueue.map((order) => ({
        id: order.id,
        type: 'LAB_PROCESSING',
        title: order.status === LabOrderStatus.PROCESSING ? 'Result in processing' : 'Sample/order pending',
        detail: order.patient?.full_name ?? 'Lab order',
        href: '/dashboard/labs',
        severity: order.status === LabOrderStatus.PROCESSING ? 'warning' as const : 'info' as const,
        created_at: order.created_at,
      })));
    }

    if (role === UserRole.ACCOUNTANT) {
      const overdueInvoices = await this.prisma.client.invoice.findMany({
        where: { tenant_id: tenantId, status: InvoiceStatus.OVERDUE },
        include: { patient: { select: { full_name: true } } },
        orderBy: { payment_due_date: 'asc' },
        take: 5,
      });
      items.push(...overdueInvoices.map((invoice) => ({
        id: invoice.id,
        type: 'OVERDUE_INVOICE',
        title: 'Collect overdue invoice',
        detail: `${invoice.patient?.full_name ?? 'Patient'} - Lek ${Number(invoice.grand_total).toLocaleString()}`,
        href: '/dashboard/billing',
        severity: 'warning' as const,
        created_at: invoice.payment_due_date,
      })));
    }

    if (role === UserRole.PATIENT && user.patient_id) {
      const [appointments, abnormalLabs] = await Promise.all([
        this.prisma.client.appointment.findMany({
          where: { tenant_id: tenantId, patient_id: user.patient_id, scheduled_at: { gte: new Date() } },
          orderBy: { scheduled_at: 'asc' },
          take: 3,
        }),
        this.prisma.client.labOrder.findMany({
          where: { tenant_id: tenantId, patient_id: user.patient_id, results: { some: { is_abnormal: true } } },
          include: { results: { where: { is_abnormal: true }, take: 1 } },
          orderBy: { updated_at: 'desc' },
          take: 2,
        }),
      ]);
      items.push(...appointments.map((appointment) => ({
        id: appointment.id,
        type: 'UPCOMING_VISIT',
        title: 'Upcoming appointment',
        detail: appointment.scheduled_at.toLocaleString(),
        href: '/dashboard/calendar',
        severity: 'info' as const,
        created_at: appointment.scheduled_at,
      })));
      items.push(...abnormalLabs.map((order) => ({
        id: order.id,
        type: 'LAB_REVIEW',
        title: 'Lab result needs review',
        detail: order.results[0]?.test_name ?? 'Review your lab result',
        href: '/dashboard/labs',
        severity: 'warning' as const,
        created_at: order.updated_at,
      })));
    }

    return items.sort((a, b) => {
      const severityRank = { critical: 0, warning: 1, info: 2 } as const;
      const severityDiff = severityRank[a.severity] - severityRank[b.severity];
      if (severityDiff !== 0) return severityDiff;
      return (b.created_at?.getTime() ?? 0) - (a.created_at?.getTime() ?? 0);
    }).slice(0, 6);
  }

  async dashboard(tenantId: string, user: { id: string; role: UserRole; patient_id?: string | null }) {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date(todayStart);
    todayEnd.setDate(todayEnd.getDate() + 1);

    const role = user.role;
    const userId = user.id;
    const priorityItems = await this.buildPriorityItems(tenantId, user, todayStart, todayEnd);

    // 1. SUPER_ADMIN or CLINIC_OWNER (Full access)
    if (role === UserRole.CLINIC_OWNER || role === UserRole.SUPER_ADMIN) {
      const [
        activePatients,
        appointmentsToday,
        completedAppointmentsToday,
        openInvoices,
        pendingLabs,
        recentAppointments,
        recentActivity,
      ] = await Promise.all([
        this.prisma.client.patient.count({ where: { tenant_id: tenantId } }),
        this.prisma.client.appointment.count({
          where: { tenant_id: tenantId, scheduled_at: { gte: todayStart, lt: todayEnd } },
        }),
        this.prisma.client.appointment.count({
          where: { tenant_id: tenantId, status: 'COMPLETED', scheduled_at: { gte: todayStart, lt: todayEnd } },
        }),
        this.prisma.client.invoice.findMany({
          where: { tenant_id: tenantId, status: { in: [InvoiceStatus.DRAFT, InvoiceStatus.ISSUED, InvoiceStatus.OVERDUE] } },
          select: { grand_total: true },
        }),
        this.prisma.client.labOrder.count({
          where: { tenant_id: tenantId, status: { in: [LabOrderStatus.ORDERED, LabOrderStatus.SAMPLE_COLLECTED, LabOrderStatus.PROCESSING] } },
        }),
        this.prisma.client.appointment.findMany({
          where: { tenant_id: tenantId, scheduled_at: { gte: todayStart, lt: todayEnd } },
          include: {
            patient: { select: { id: true, full_name: true } },
            doctor: { select: { first_name: true, last_name: true } },
          },
          orderBy: { scheduled_at: 'asc' },
          take: 20,
        }),
        this.prisma.client.auditLog.findMany({
          where: { tenant_id: tenantId },
          orderBy: { created_at: 'desc' },
          take: 8,
          select: {
            id: true,
            action: true,
            target_table: true,
            created_at: true,
            user: { select: { first_name: true, last_name: true } },
          },
        }),
      ]);

      return {
        role,
        priority_items: priorityItems,
        active_patients: activePatients,
        appointments_today: appointmentsToday,
        completed_appointments_today: completedAppointmentsToday,
        open_invoices_amount: this.sumMoney(openInvoices, 'grand_total'),
        pending_labs: pendingLabs,
        today_appointments: recentAppointments,
        recent_activity: recentActivity.map((entry) => ({
          id: entry.id,
          action: entry.action,
          target_table: entry.target_table,
          created_at: entry.created_at,
          user_name: [entry.user?.first_name, entry.user?.last_name].filter(Boolean).join(' ') || null,
        })),
      };
    }

    // 2. DOCTOR
    if (role === UserRole.DOCTOR) {
      const [
        appointmentsToday,
        completedAppointmentsToday,
        myPatientsCount,
        pendingSoapNotesCount,
        prescriptionsCount,
        todayAppointments,
        recentActivity,
      ] = await Promise.all([
        this.prisma.client.appointment.count({
          where: { tenant_id: tenantId, doctor_id: userId, scheduled_at: { gte: todayStart, lt: todayEnd } },
        }),
        this.prisma.client.appointment.count({
          where: { tenant_id: tenantId, doctor_id: userId, status: 'COMPLETED', scheduled_at: { gte: todayStart, lt: todayEnd } },
        }),
        // Count of unique patients this doctor has appointments with
        this.prisma.client.appointment.groupBy({
          by: ['patient_id'],
          where: { tenant_id: tenantId, doctor_id: userId },
        }).then(groups => groups.length),
        // Pending SOAP notes: checked in or completed appointments with no SOAP note
        this.prisma.client.appointment.count({
          where: {
            tenant_id: tenantId,
            doctor_id: userId,
            status: { in: ['CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED'] },
            soap_notes: { none: {} }
          }
        }),
        this.prisma.client.prescription.count({
          where: { tenant_id: tenantId, doctor_id: userId }
        }),
        this.prisma.client.appointment.findMany({
          where: { tenant_id: tenantId, doctor_id: userId, scheduled_at: { gte: todayStart, lt: todayEnd } },
          include: {
            patient: { select: { id: true, full_name: true } },
          },
          orderBy: { scheduled_at: 'asc' },
          take: 20,
        }),
        this.prisma.client.auditLog.findMany({
          where: { tenant_id: tenantId, user_id: userId },
          orderBy: { created_at: 'desc' },
          take: 8,
          select: {
            id: true,
            action: true,
            target_table: true,
            created_at: true,
          },
        }),
      ]);

      return {
        role,
        priority_items: priorityItems,
        appointments_today: appointmentsToday,
        completed_appointments_today: completedAppointmentsToday,
        my_patients: myPatientsCount,
        pending_soap_notes: pendingSoapNotesCount,
        prescriptions_created: prescriptionsCount,
        today_appointments: todayAppointments,
        recent_activity: recentActivity.map((entry) => ({
          id: entry.id,
          action: entry.action,
          target_table: entry.target_table,
          created_at: entry.created_at,
          user_name: 'Me',
        })),
      };
    }

    // 3. NURSE
    if (role === UserRole.NURSE) {
      // Find appointments today with CHECKED_IN status to compute vitals pending count
      const checkedInAppointments = await this.prisma.client.appointment.findMany({
        where: {
          tenant_id: tenantId,
          status: 'CHECKED_IN',
          scheduled_at: { gte: todayStart, lt: todayEnd }
        },
        select: { patient_id: true }
      });
      
      const patientIds = checkedInAppointments.map(a => a.patient_id);
      let vitalsPendingCount = 0;
      if (patientIds.length > 0) {
        const patientVitalsToday = await this.prisma.client.vitalSign.findMany({
          where: {
            tenant_id: tenantId,
            patient_id: { in: patientIds },
            recorded_at: { gte: todayStart, lt: todayEnd }
          },
          select: { patient_id: true }
        });
        const patientVitalsTodaySet = new Set(patientVitalsToday.map(v => v.patient_id));
        vitalsPendingCount = checkedInAppointments.filter(a => !patientVitalsTodaySet.has(a.patient_id)).length;
      }

      const [
        appointmentsToday,
        completedAppointmentsToday,
        patientQueue,
        todayAppointments,
        recentActivity,
      ] = await Promise.all([
        this.prisma.client.appointment.count({
          where: { tenant_id: tenantId, scheduled_at: { gte: todayStart, lt: todayEnd } },
        }),
        this.prisma.client.appointment.count({
          where: { tenant_id: tenantId, status: 'COMPLETED', scheduled_at: { gte: todayStart, lt: todayEnd } },
        }),
        // patient queue: CHECKED_IN or IN_CONSULTATION
        this.prisma.client.appointment.findMany({
          where: {
            tenant_id: tenantId,
            status: { in: ['CHECKED_IN', 'IN_CONSULTATION'] },
            scheduled_at: { gte: todayStart, lt: todayEnd }
          },
          include: {
            patient: { select: { id: true, full_name: true } },
            doctor: { select: { first_name: true, last_name: true } },
          },
          orderBy: { scheduled_at: 'asc' },
        }),
        this.prisma.client.appointment.findMany({
          where: { tenant_id: tenantId, scheduled_at: { gte: todayStart, lt: todayEnd } },
          include: {
            patient: { select: { id: true, full_name: true } },
            doctor: { select: { first_name: true, last_name: true } },
          },
          orderBy: { scheduled_at: 'asc' },
          take: 20,
        }),
        this.prisma.client.auditLog.findMany({
          where: { tenant_id: tenantId, user_id: userId },
          orderBy: { created_at: 'desc' },
          take: 8,
          select: {
            id: true,
            action: true,
            target_table: true,
            created_at: true,
          },
        }),
      ]);

      return {
        role,
        priority_items: priorityItems,
        appointments_today: appointmentsToday,
        completed_appointments_today: completedAppointmentsToday,
        vitals_pending: vitalsPendingCount,
        patient_queue: patientQueue,
        today_appointments: todayAppointments,
        recent_activity: recentActivity.map((entry) => ({
          id: entry.id,
          action: entry.action,
          target_table: entry.target_table,
          created_at: entry.created_at,
          user_name: 'Me',
        })),
      };
    }

    // 4. RECEPTIONIST
    if (role === UserRole.RECEPTIONIST) {
      const [
        appointmentsToday,
        completedAppointmentsToday,
        checkInsToday,
        upcomingCount,
        todayAppointments,
        recentActivity,
      ] = await Promise.all([
        this.prisma.client.appointment.count({
          where: { tenant_id: tenantId, scheduled_at: { gte: todayStart, lt: todayEnd } },
        }),
        this.prisma.client.appointment.count({
          where: { tenant_id: tenantId, status: 'COMPLETED', scheduled_at: { gte: todayStart, lt: todayEnd } },
        }),
        this.prisma.client.appointment.count({
          where: { tenant_id: tenantId, status: 'CHECKED_IN', scheduled_at: { gte: todayStart, lt: todayEnd } },
        }),
        this.prisma.client.appointment.count({
          where: { tenant_id: tenantId, scheduled_at: { gte: new Date() } },
        }),
        this.prisma.client.appointment.findMany({
          where: { tenant_id: tenantId, scheduled_at: { gte: todayStart, lt: todayEnd } },
          include: {
            patient: { select: { id: true, full_name: true } },
            doctor: { select: { first_name: true, last_name: true } },
          },
          orderBy: { scheduled_at: 'asc' },
          take: 20,
        }),
        this.prisma.client.auditLog.findMany({
          where: { tenant_id: tenantId, user_id: userId },
          orderBy: { created_at: 'desc' },
          take: 8,
          select: {
            id: true,
            action: true,
            target_table: true,
            created_at: true,
          },
        }),
      ]);

      return {
        role,
        priority_items: priorityItems,
        appointments_today: appointmentsToday,
        completed_appointments_today: completedAppointmentsToday,
        check_ins: checkInsToday,
        upcoming_appointments_count: upcomingCount,
        today_appointments: todayAppointments,
        recent_activity: recentActivity.map((entry) => ({
          id: entry.id,
          action: entry.action,
          target_table: entry.target_table,
          created_at: entry.created_at,
          user_name: 'Me',
        })),
      };
    }

    // 5. LABORATORY_STAFF
    if (role === UserRole.LABORATORY_STAFF) {
      const [
        pendingLabs,
        processingLabs,
        completedToday,
        labQueue,
        recentActivity,
      ] = await Promise.all([
        this.prisma.client.labOrder.count({
          where: { tenant_id: tenantId, status: { in: ['ORDERED', 'SAMPLE_COLLECTED', 'PROCESSING'] } },
        }),
        this.prisma.client.labOrder.count({
          where: { tenant_id: tenantId, status: 'PROCESSING' },
        }),
        this.prisma.client.labOrder.count({
          where: {
            tenant_id: tenantId,
            status: 'COMPLETED',
            updated_at: { gte: todayStart, lt: todayEnd }
          },
        }),
        this.prisma.client.labOrder.findMany({
          where: {
            tenant_id: tenantId,
            status: { in: ['ORDERED', 'SAMPLE_COLLECTED', 'PROCESSING'] }
          },
          include: {
            patient: { select: { id: true, full_name: true } },
            ordered_by: { select: { first_name: true, last_name: true } },
          },
          orderBy: { created_at: 'asc' },
          take: 20,
        }),
        this.prisma.client.auditLog.findMany({
          where: { tenant_id: tenantId, user_id: userId },
          orderBy: { created_at: 'desc' },
          take: 8,
          select: {
            id: true,
            action: true,
            target_table: true,
            created_at: true,
          },
        }),
      ]);

      return {
        role,
        priority_items: priorityItems,
        pending_labs: pendingLabs,
        processing_labs: processingLabs,
        completed_today: completedToday,
        lab_queue: labQueue,
        recent_activity: recentActivity.map((entry) => ({
          id: entry.id,
          action: entry.action,
          target_table: entry.target_table,
          created_at: entry.created_at,
          user_name: 'Me',
        })),
      };
    }

    // 6. ACCOUNTANT
    if (role === UserRole.ACCOUNTANT) {
      const monthStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1);

      const [
        openInvoices,
        paymentsToday,
        paymentsThisMonth,
        overdueCount,
        recentInvoices,
        recentActivity,
      ] = await Promise.all([
        this.prisma.client.invoice.findMany({
          where: { tenant_id: tenantId, status: { in: [InvoiceStatus.DRAFT, InvoiceStatus.ISSUED, InvoiceStatus.OVERDUE] } },
          select: { grand_total: true },
        }),
        this.prisma.client.payment.findMany({
          where: { tenant_id: tenantId, paid_at: { gte: todayStart, lt: todayEnd } },
          select: { amount: true },
        }),
        this.prisma.client.payment.findMany({
          where: { tenant_id: tenantId, paid_at: { gte: monthStart } },
          select: { amount: true },
        }),
        this.prisma.client.invoice.count({
          where: { tenant_id: tenantId, status: InvoiceStatus.OVERDUE },
        }),
        this.prisma.client.invoice.findMany({
          where: { tenant_id: tenantId },
          include: {
            patient: { select: { id: true, full_name: true } },
          },
          orderBy: { created_at: 'desc' },
          take: 10,
        }),
        this.prisma.client.auditLog.findMany({
          where: { tenant_id: tenantId, user_id: userId },
          orderBy: { created_at: 'desc' },
          take: 8,
          select: {
            id: true,
            action: true,
            target_table: true,
            created_at: true,
          },
        }),
      ]);

      return {
        role,
        priority_items: priorityItems,
        open_invoices_amount: this.sumMoney(openInvoices, 'grand_total'),
        paid_today_amount: this.sumMoney(paymentsToday, 'amount'),
        monthly_revenue: this.sumMoney(paymentsThisMonth, 'amount'),
        overdue_invoices_count: overdueCount,
        recent_invoices: recentInvoices,
        recent_activity: recentActivity.map((entry) => ({
          id: entry.id,
          action: entry.action,
          target_table: entry.target_table,
          created_at: entry.created_at,
          user_name: 'Me',
        })),
      };
    }

    // 7. PATIENT
    if (role === UserRole.PATIENT) {
      const patientId = user.patient_id;
      if (!patientId) {
        return { role, priority_items: priorityItems, error: 'No associated patient profile found' };
      }

      const [
        upcomingAppointments,
        prescriptions,
        labOrders,
        upcomingCount,
        activePrescriptionsCount,
        completedLabsCount,
      ] = await Promise.all([
        this.prisma.client.appointment.findMany({
          where: { tenant_id: tenantId, patient_id: patientId, scheduled_at: { gte: new Date() } },
          include: {
            doctor: { select: { first_name: true, last_name: true } },
          },
          orderBy: { scheduled_at: 'asc' },
          take: 5,
        }),
        this.prisma.client.prescription.findMany({
          where: { tenant_id: tenantId, patient_id: patientId },
          include: {
            doctor: { select: { first_name: true, last_name: true } },
          },
          orderBy: { created_at: 'desc' },
          take: 5,
        }),
        this.prisma.client.labOrder.findMany({
          where: { tenant_id: tenantId, patient_id: patientId },
          include: {
            ordered_by: { select: { first_name: true, last_name: true } },
            results: true,
          },
          orderBy: { created_at: 'desc' },
          take: 5,
        }),
        this.prisma.client.appointment.count({
          where: { tenant_id: tenantId, patient_id: patientId, scheduled_at: { gte: new Date() } },
        }),
        this.prisma.client.prescription.count({
          where: { tenant_id: tenantId, patient_id: patientId, is_cancelled: false },
        }),
        this.prisma.client.labOrder.count({
          where: { tenant_id: tenantId, patient_id: patientId, status: 'COMPLETED' },
        }),
      ]);

      return {
        role,
        priority_items: priorityItems,
        my_upcoming_appointments: upcomingAppointments,
        my_prescriptions: prescriptions,
        my_lab_results: labOrders,
        upcoming_appointments_count: upcomingCount,
        active_prescriptions_count: activePrescriptionsCount,
        completed_labs_count: completedLabsCount,
      };
    }

    return { role, priority_items: priorityItems, error: 'Dashboard not defined for this role' };
  }

  async clinic(tenantId: string) {
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    const previousMonthStart = new Date(monthStart);
    previousMonthStart.setMonth(previousMonthStart.getMonth() - 1);

    const [patients, newPatientsThisMonth, newPatientsPreviousMonth, invoices, previousInvoices, prescriptions, labOrders, auditEvents, appointments, doctorWorkload] = await Promise.all([
      this.prisma.client.patient.count({ where: { tenant_id: tenantId } }),
      this.prisma.client.patient.count({ where: { tenant_id: tenantId, created_at: { gte: monthStart } } }),
      this.prisma.client.patient.count({ where: { tenant_id: tenantId, created_at: { gte: previousMonthStart, lt: monthStart } } }),
      this.prisma.client.invoice.findMany({
        where: { tenant_id: tenantId, created_at: { gte: monthStart } },
        select: { status: true, grand_total: true },
      }),
      this.prisma.client.invoice.findMany({
        where: { tenant_id: tenantId, created_at: { gte: previousMonthStart, lt: monthStart } },
        select: { status: true, grand_total: true },
      }),
      this.prisma.client.prescription.count({ where: { tenant_id: tenantId, created_at: { gte: monthStart } } }),
      this.prisma.client.labOrder.count({ where: { tenant_id: tenantId, created_at: { gte: monthStart } } }),
      this.prisma.client.auditLog.count({ where: { tenant_id: tenantId, created_at: { gte: monthStart } } }),
      this.prisma.client.appointment.groupBy({
        by: ['status'],
        where: { tenant_id: tenantId, scheduled_at: { gte: monthStart } },
        _count: { _all: true },
      }),
      this.prisma.client.appointment.groupBy({
        by: ['doctor_id'],
        where: { tenant_id: tenantId, scheduled_at: { gte: monthStart } },
        _count: { _all: true },
        orderBy: { _count: { doctor_id: 'desc' } },
        take: 5,
      }),
    ]);

    const paidRevenue = invoices
      .filter((invoice) => invoice.status === InvoiceStatus.PAID)
      .reduce((sum, invoice) => sum + Number(invoice.grand_total), 0);
    const previousPaidRevenue = previousInvoices
      .filter((invoice) => invoice.status === InvoiceStatus.PAID)
      .reduce((sum, invoice) => sum + Number(invoice.grand_total), 0);

    const doctorIds = doctorWorkload.map((entry) => entry.doctor_id);
    const doctors = await this.prisma.client.user.findMany({
      where: { id: { in: doctorIds } },
      select: { id: true, first_name: true, last_name: true },
    });
    const doctorsById = new Map(doctors.map((doctor) => [doctor.id, doctor]));

    return {
      month_start: monthStart.toISOString(),
      total_patients: patients,
      new_patients_this_month: newPatientsThisMonth,
      new_patients_previous_month: newPatientsPreviousMonth,
      invoices_created: invoices.length,
      paid_revenue: paidRevenue,
      previous_paid_revenue: previousPaidRevenue,
      open_revenue: invoices
        .filter((invoice) => invoice.status !== InvoiceStatus.PAID && invoice.status !== InvoiceStatus.CANCELLED)
        .reduce((sum, invoice) => sum + Number(invoice.grand_total), 0),
      prescriptions_created: prescriptions,
      lab_orders_created: labOrders,
      audit_events: auditEvents,
      appointment_statuses: appointments.map((entry) => ({
        status: entry.status,
        count: entry._count._all,
      })),
      doctor_workload: doctorWorkload.map((entry) => {
        const doctor = doctorsById.get(entry.doctor_id);
        return {
          doctor_id: entry.doctor_id,
          doctor_name: doctor ? `Dr. ${doctor.first_name} ${doctor.last_name}` : 'Unknown doctor',
          appointments: entry._count._all,
        };
      }),
    };
  }
}
