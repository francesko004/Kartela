'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import apiClient from '@/lib/api-client';
import { AlertCircle, ClipboardList, FileText, FlaskConical, Loader2, Receipt, ShieldCheck, Users, CalendarCheck, TrendingUp, UserRound } from 'lucide-react';
import Breadcrumbs from '@/components/ui/breadcrumbs';
import { AlertBanner, MetricCard, PageHeader, PageShell } from '@/components/dashboard/pro-shell';


function percentChange(current: number, previous: number) {
 if (previous === 0) return current > 0 ? 100 : 0;
 return Math.round(((current - previous) / previous) * 100);
}

function money(value: number) {
 return `Lek ${Number(value || 0).toLocaleString()}`;
}

function translatedStatus(t: ReturnType<typeof useTranslation>['t'], status?: string) {
 return status ? t(`status.${status}` as any, status.replace('_', ' ')) : '-';
}

export default function ReportsPage() {
 const { t, i18n } = useTranslation();
 const lang = i18n.language?.startsWith('sq') ? 'sq' : 'en';
 const [report, setReport] = useState<any>(null);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState('');

 useEffect(() => {
 async function loadReport() {
 try {
 setLoading(true);
 setError('');
 const res = await apiClient.get('/reports/clinic');
 setReport(res.data);
 } catch (err: any) {
 setError(err.response?.data?.message || t('reports.failed_load'));
 } finally {
 setLoading(false);
 }
 }
 loadReport();
 }, []);

 const cards = [
 { key: 'total_patients', labelKey: 'reports.total_patients', icon: Users },
 { key: 'new_patients_this_month', labelKey: 'reports.new_patients', icon: UserRound },
 { key: 'invoices_created', labelKey: 'reports.invoices_month', icon: Receipt },
 { key: 'paid_revenue', labelKey: 'reports.paid_revenue', icon: FileText, money: true },
 { key: 'open_revenue', labelKey: 'reports.open_revenue', icon: ClipboardList, money: true },
 { key: 'prescriptions_created', labelKey: 'reports.prescriptions_count', icon: FileText },
 { key: 'lab_orders_created', labelKey: 'reports.lab_orders_count', icon: FlaskConical },
 { key: 'audit_events', labelKey: 'reports.audit_events', icon: ShieldCheck },
 ];

 const revenueChange = report ? percentChange(report.paid_revenue, report.previous_paid_revenue) : 0;
 const patientChange = report ? percentChange(report.new_patients_this_month, report.new_patients_previous_month) : 0;
 const appointmentTotal = report?.appointment_statuses?.reduce((sum: number, item: any) => sum + item.count, 0) || 0;

 if (loading) {
 return (
 <div className="flex h-64 items-center justify-center">
 <Loader2 className="h-8 w-8 animate-spin text-sky-600" />
 </div>
 );
 }

 return (
 <PageShell>
 <Breadcrumbs items={[{ label: t('reports.title') }]} />
 <PageHeader
 title={t('reports.title')}
 description={t('reports.subtitle')}
 eyebrow={t('reports.executive_overview', 'Executive overview')}
 />

 {error && (
 <AlertBanner>
 <span className="inline-flex items-center gap-2"><AlertCircle className="h-4 w-4" />{error}</span>
 </AlertBanner>
 )}

 {report && (
 <div className="space-y-6">
 <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
 <div className="rounded-2xl border border-slate-200/60 bg-white dark:bg-slate-900 p-5 shadow-sm">
 <div className="flex items-start justify-between">
 <div>
 <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t('reports.revenue_trend')}</p>
 <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">{money(report.paid_revenue)}</p>
 <p className={`mt-1 text-xs font-semibold ${revenueChange >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{t('reports.vs_previous_month', { change: `${revenueChange >= 0 ? '+' : ''}${revenueChange}` })}</p>
 </div>
 <TrendingUp className="h-8 w-8 text-emerald-500" />
 </div>
 </div>
 <div className="rounded-2xl border border-slate-200/60 bg-white dark:bg-slate-900 p-5 shadow-sm">
 <div className="flex items-start justify-between">
 <div>
 <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t('reports.patient_growth')}</p>
 <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">{report.new_patients_this_month || 0}</p>
 <p className={`mt-1 text-xs font-semibold ${patientChange >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{t('reports.vs_previous_month', { change: `${patientChange >= 0 ? '+' : ''}${patientChange}` })}</p>
 </div>
 <Users className="h-8 w-8 text-sky-500" />
 </div>
 </div>
 <div className="rounded-2xl border border-slate-200/60 bg-white dark:bg-slate-900 p-5 shadow-sm">
 <div className="flex items-start justify-between">
 <div>
 <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t('reports.appointments_this_month')}</p>
 <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">{appointmentTotal}</p>
 <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('reports.across_all_statuses')}</p>
 </div>
 <CalendarCheck className="h-8 w-8 text-indigo-500" />
 </div>
 </div>
 </div>

 <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
 {cards.map((card, index) => {
 const value = report[card.key] ?? 0;
 const tones = ['sky', 'emerald', 'amber', 'violet'] as const;
 return (
 <MetricCard
 key={card.key}
 label={t(card.labelKey)}
 value={card.money ? money(value) : Number(value).toLocaleString()}
 icon={card.icon}
 tone={tones[index % tones.length]}
 />
 );
 })}
 </div>

 <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
 <section className="rounded-2xl border border-slate-200/60 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
 <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-white">{t('reports.appointment_status_mix')}</h2>
 <div className="mt-4 space-y-3">
 {(report.appointment_statuses || []).map((item: any) => {
 const pct = appointmentTotal ? Math.round((item.count / appointmentTotal) * 100) : 0;
 return (
 <div key={item.status}>
 <div className="mb-1 flex items-center justify-between text-xs">
 <span className="font-semibold text-slate-700 dark:text-slate-300">{translatedStatus(t, item.status)}</span>
 <span className="text-slate-500">{item.count} ({pct}%)</span>
 </div>
 <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
 <div className="h-full rounded-full bg-sky-500" style={{ width: `${pct}%` }} />
 </div>
 </div>
 );
 })}
 {(!report.appointment_statuses || report.appointment_statuses.length === 0) && <p className="text-sm text-slate-500">{t('reports.no_appointments_month')}</p>}
 </div>
 </section>

 <section className="rounded-2xl border border-slate-200/60 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
 <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-white">{t('reports.doctor_workload')}</h2>
 <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
 {(report.doctor_workload || []).map((doctor: any) => (
 <div key={doctor.doctor_id} className="flex items-center justify-between py-3">
 <div>
 <p className="text-sm font-semibold text-slate-900 dark:text-white">{doctor.doctor_name}</p>
 <p className="text-xs text-slate-500 dark:text-slate-400">{t('reports.scheduled_appointments_month')}</p>
 </div>
 <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300">{doctor.appointments}</span>
 </div>
 ))}
 {(!report.doctor_workload || report.doctor_workload.length === 0) && <p className="py-4 text-sm text-slate-500">{t('reports.no_doctor_appointments_month')}</p>}
 </div>
 </section>
 </div>
 </div>
 )}
 </PageShell>
 );
}
