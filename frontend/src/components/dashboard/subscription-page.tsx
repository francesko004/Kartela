'use client';

import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import apiClient from '@/lib/api-client';
import { toast } from '@/store/use-toast-store';
import { CreditCard, CheckCircle, AlertCircle, Loader2, Calendar, Users, HardDrive, Sparkles, Zap, Crown, Building, FileText, TrendingUp } from 'lucide-react';

const FEATURE_ICONS: Record<string, any> = {
 emr: Sparkles,
 appointments: Calendar,
 billing: CreditCard,
 prescriptions: Zap,
 lab: Building,
 imaging: Crown,
 telemedicine: Zap,
 reports: Sparkles,
 ai_assist: Sparkles,
 api_access: Zap,
 dedicated_support: Crown,
 sla: CheckCircle,
};


function usagePercent(used: number, limit: number) {
 if (!limit || limit <= 0) return 0;
 return Math.min(100, Math.round((used / limit) * 100));
}

function usageTone(percent: number) {
 if (percent >= 100) return 'bg-red-500 text-red-600 border-red-200';
 if (percent >= 85) return 'bg-amber-500 text-amber-600 border-amber-200';
 return 'bg-emerald-500 text-emerald-600 border-emerald-200';
}

function UsageCard({
 icon: Icon,
 label,
 used,
 limit,
 suffix = '',
 unlimitedLabel,
 limitReachedLabel,
 closeToLimitLabel,
 percentUsedLabel,
}: {
 icon: any;
 label: string;
 used: number;
 limit: number;
 suffix?: string;
 unlimitedLabel: string;
 limitReachedLabel: string;
 closeToLimitLabel: string;
 percentUsedLabel: string;
}) {
 const percent = usagePercent(used, limit);
 const tone = usageTone(percent);
 return (
 <div className="rounded-2xl border border-slate-200/60 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
 <div className="flex items-start justify-between gap-3">
 <div>
 <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</p>
 <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
 {used.toLocaleString()}{suffix} <span className="text-sm font-medium text-slate-400">/ {limit ? limit.toLocaleString() + suffix : unlimitedLabel}</span>
 </p>
 </div>
 <div className={`flex h-10 w-10 items-center justify-center rounded-xl border ${tone.replace('bg-', 'bg-').replace('text-', 'text-')}/10`}>
 <Icon className={`h-5 w-5 ${tone.split(' ')[1]}`} />
 </div>
 </div>
 <div className="mt-4 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
 <div className={`h-full rounded-full ${tone.split(' ')[0]}`} style={{ width: `${percent}%` }} />
 </div>
 <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
 {percent >= 100 ? limitReachedLabel : percent >= 85 ? closeToLimitLabel : percentUsedLabel}
 </p>
 </div>
 );
}

const STATUS_STYLES: Record<string, string> = {
 ACTIVE: 'bg-emerald-500 text-emerald-600 border-emerald-500',
 TRIAL: 'bg-amber-500 text-amber-600 border-amber-500',
 PAST_DUE: 'bg-red-50 text-red-600 border-red-500',
 CANCELLED: 'bg-slate-500 text-slate-600 dark:text-slate-400 border-slate-500',
 EXPIRED: 'bg-red-50 text-red-600 border-red-500',
};

export default function SubscriptionPage() {
 const { t } = useTranslation();
 const [plans, setPlans] = useState<any[]>([]);
 const [subscription, setSubscription] = useState<any>(null);
 const [usage, setUsage] = useState<any>(null);
 const [loading, setLoading] = useState(true);
 const [processing, setProcessing] = useState(false);
 const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
 const [interval, setInterval] = useState<'monthly' | 'yearly'>('monthly');

 useEffect(() => {
 async function loadData() {
 try {
 setLoading(true);
 const [plansRes, subRes, usageRes] = await Promise.all([
 apiClient.get('/subscription/plans'),
 apiClient.get('/subscription'),
 apiClient.get('/subscription/usage'),
 ]);
 setPlans(plansRes.data?.data || plansRes.data || []);
 setSubscription(subRes.data?.data || subRes.data || null);
 setUsage(usageRes.data?.data || usageRes.data || null);
 } catch (err: any) {
 toast.error(err.response?.data?.message || t('subscription.failed_load'));
 } finally {
 setLoading(false);
 }
 }
 loadData();
 }, []);

 const handleSubscribe = async (planId: string) => {
 try {
 setProcessing(true);
 const res = await apiClient.post('/subscription', {
 plan_id: planId,
 interval,
 });
    toast.success(t('subscription.create_success'));
    setSubscription(res.data?.data || res.data);
    setSelectedPlan(null);
 } catch (err: any) {
 toast.error(err.response?.data?.message || t('subscription.create_failed'));
 } finally {
 setProcessing(false);
 }
 };

 const handlePayment = async () => {
 if (!subscription) return;
 try {
 setProcessing(true);
    const res = await apiClient.post(`/subscription/${subscription.id}/pay`);
    const data = res.data?.data || res.data;
    if (data.order_id) {
      const pokpayEnv = process.env.NEXT_PUBLIC_POKPAY_ENV || 'staging';
      const checkoutUrl = pokpayEnv === 'production'
        ? `https://checkout.pokpay.io/${data.order_id}`
        : `https://checkout-staging.pokpay.io/${data.order_id}`;
      window.location.href = checkoutUrl;
    } else {
      toast.error(t('subscription.payment_order_failed'));
    }
 } catch (err: any) {
 toast.error(err.response?.data?.message || t('subscription.payment_init_failed'));
 } finally {
 setProcessing(false);
 }
 };

 if (loading) {
 return (
 <div className="flex h-64 items-center justify-center">
 <Loader2 className="w-8 h-8 text-sky-600 animate-spin" />
 </div>
 );
 }

 return (
 <div className="space-y-6 max-w-7xl mx-auto">
 {/* Header */}
 <div>
 <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
 <CreditCard className="w-6 h-6 text-sky-500" />
 {t('subscription.title', 'Subscription')}
 </h1>
 <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
 {t('subscription.subtitle', 'Manage your clinic subscription and billing')}
 </p>
 </div>

 {/* Current Subscription */}
 {subscription && (
 <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 p-6 shadow-sm">
 <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
 <div className="flex items-center gap-4">
 <div className="w-12 h-12 rounded-xl bg-sky-500 flex items-center justify-center">
 <Crown className="w-6 h-6 text-white" />
 </div>
 <div>
 <h2 className="text-lg font-bold text-slate-900 dark:text-white ">
 {subscription.plan?.display_name_en || subscription.plan?.name} Plan
 </h2>
 <div className="flex items-center gap-3 mt-1">
 <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${STATUS_STYLES[subscription.status] || STATUS_STYLES.TRIAL}`}>
 {subscription.status}
 </span>
 <span className="text-xs text-slate-500 dark:text-slate-400">
 {subscription.interval === 'yearly' ? t('subscription.billed_yearly') : t('subscription.billed_monthly')}
 </span>
 </div>
 </div>
 </div>
 <div className="text-right">
 <p className="text-2xl font-bold text-slate-900 dark:text-white ">
 Lek {subscription.amount?.toLocaleString()}
 </p>
 <p className="text-xs text-slate-500 dark:text-slate-400">
 {subscription.interval === 'yearly' ? t('subscription.per_year') : t('subscription.per_month')}
 </p>
 </div>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6 pt-6 border-t border-slate-100 ">
 <div className="flex items-center gap-3">
 <Calendar className="w-4 h-4 text-slate-400" />
 <div>
 <p className="text-xs text-slate-500 dark:text-slate-400">{t('subscription.current_period')}</p>
 <p className="text-sm font-medium text-slate-900 dark:text-white ">
 {new Date(subscription.current_period_start).toLocaleDateString()} - {new Date(subscription.current_period_end).toLocaleDateString()}
 </p>
 </div>
 </div>
 <div className="flex items-center gap-3">
 <Users className="w-4 h-4 text-slate-400" />
 <div>
 <p className="text-xs text-slate-500 dark:text-slate-400">{t('subscription.max_users')}</p>
 <p className="text-sm font-medium text-slate-900 dark:text-white ">
 {subscription.plan?.max_users || t('subscription.unlimited')}
 </p>
 </div>
 </div>
 <div className="flex items-center gap-3">
 <HardDrive className="w-4 h-4 text-slate-400" />
 <div>
 <p className="text-xs text-slate-500 dark:text-slate-400">{t('subscription.storage')}</p>
 <p className="text-sm font-medium text-slate-900 dark:text-white ">
 {subscription.plan?.max_storage_mb ? `${subscription.plan.max_storage_mb} MB` : t('subscription.unlimited')}
 </p>
 </div>
 </div>
 </div>

 {subscription.status === 'TRIAL' && (
 <div className="mt-6 pt-4 border-t border-slate-100 ">
 <button
 onClick={handlePayment}
 disabled={processing}
 className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-sky-500 to-teal-500 hover:from-indigo-500 hover:to-emerald-500 text-white rounded-xl text-sm font-bold shadow-lg shadow-indigo-500 transition-all disabled:opacity-50"
 >
 {processing && <Loader2 className="w-4 h-4 animate-spin" />}
 <CreditCard className="w-4 h-4" />
 {t('subscription.pay_now')}
 </button>
 </div>
 )}
 </div>
 )}

 {/* No Active Subscription */}
 {!subscription && (
 <div className="bg-amber-500 border border-amber-500 rounded-xl p-4 flex items-center gap-3">
 <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0" />
 <p className="text-sm text-amber-700">
 {t('subscription.no_subscription')}
 </p>
 </div>
 )}

 {usage && (
 <section className="space-y-4">
 <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
 <div>
 <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
 <TrendingUp className="h-5 w-5 text-sky-500" />
 {t('subscription.plan_usage')}
 </h2>
 <p className="text-sm text-slate-500 dark:text-slate-400">
 {t('subscription.plan_usage_desc', { plan: usage.plan?.display_name_en || usage.plan?.name || t('subscription.free') })}
 </p>
 </div>
 <span className="inline-flex w-fit rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
 {usage.subscription_status}
 </span>
 </div>
 <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
 <UsageCard icon={Users} label={t('subscription.users')} used={usage.usage.users} limit={usage.limits.users} unlimitedLabel={t('subscription.unlimited')} limitReachedLabel={t('subscription.limit_reached')} closeToLimitLabel={t('subscription.close_to_limit')} percentUsedLabel={t('subscription.percent_used', { percent: usagePercent(usage.usage.users, usage.limits.users) })} />
 <UsageCard icon={Users} label={t('subscription.patients')} used={usage.usage.patients} limit={usage.limits.patients} unlimitedLabel={t('subscription.unlimited')} limitReachedLabel={t('subscription.limit_reached')} closeToLimitLabel={t('subscription.close_to_limit')} percentUsedLabel={t('subscription.percent_used', { percent: usagePercent(usage.usage.patients, usage.limits.patients) })} />
 <UsageCard icon={HardDrive} label={t('subscription.storage')} used={usage.usage.storage_mb} limit={usage.limits.storage_mb} suffix=" MB" unlimitedLabel={t('subscription.unlimited')} limitReachedLabel={t('subscription.limit_reached')} closeToLimitLabel={t('subscription.close_to_limit')} percentUsedLabel={t('subscription.percent_used', { percent: usagePercent(usage.usage.storage_mb, usage.limits.storage_mb) })} />
 </div>
 <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
 <div className="rounded-2xl border border-slate-200/60 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
 <Calendar className="h-5 w-5 text-sky-500" />
 <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-slate-500">{t('subscription.appointments_this_month')}</p>
 <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{usage.usage.appointments_this_month}</p>
 </div>
 <div className="rounded-2xl border border-slate-200/60 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
 <CreditCard className="h-5 w-5 text-emerald-500" />
 <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-slate-500">{t('subscription.invoices_this_month')}</p>
 <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{usage.usage.invoices_this_month}</p>
 </div>
 <div className="rounded-2xl border border-slate-200/60 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
 <FileText className="h-5 w-5 text-amber-500" />
 <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-slate-500">{t('subscription.documents')}</p>
 <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{usage.usage.documents}</p>
 </div>
 </div>
 </section>
 )}

 {/* Billing Interval Toggle */}
 <div className="flex items-center justify-center gap-2">
 <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 ">
 <button
 onClick={() => setInterval('monthly')}
 className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
 interval === 'monthly' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400'
 }`}
 >
 {t('subscription.monthly')}
 </button>
 <button
 onClick={() => setInterval('yearly')}
 className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
 interval === 'yearly' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400'
 }`}
 >
 {t('subscription.yearly')} <span className="text-xs text-emerald-500 font-bold">-20%</span>
 </button>
 </div>
 </div>

 {/* Plans Grid */}
 <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
 {plans.map((plan) => {
 const isCurrent = subscription?.plan_id === plan.id;
 const price = interval === 'yearly' ? plan.price_yearly : plan.price_monthly;
 const features = plan.features || {};

 return (
 <div
 key={plan.id}
 className={`relative rounded-2xl border p-5 shadow-sm transition-all ${
 isCurrent
 ? 'border-indigo-500 bg-sky-500/5'
 : 'border-slate-200/60 bg-white dark:bg-slate-900 hover:border-indigo-300:border-indigo-500'
 }`}
 >
 {isCurrent && (
 <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-sky-500 text-white text-xs font-bold rounded-full">
 {t('subscription.current')}
 </div>
 )}

 <div className="mb-4">
 <h3 className="text-lg font-bold text-slate-900 dark:text-white ">{plan.display_name_en || plan.name}</h3>
 <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{plan.display_name_sq}</p>
 </div>

 <div className="mb-4">
 <p className="text-3xl font-bold text-slate-900 dark:text-white ">
 {price === 0 ? t('subscription.free') : `Lek ${price.toLocaleString()}`}
 </p>
 <p className="text-xs text-slate-500 dark:text-slate-400">
 {price === 0 ? '' : interval === 'yearly' ? t('subscription.per_year') : t('subscription.per_month')}
 </p>
 </div>

 <div className="space-y-2 mb-6">
 <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
 <Users className="w-3.5 h-3.5" />
 <span>{t('subscription.users_count', { count: plan.max_users })}</span>
 </div>
 <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
 <HardDrive className="w-3.5 h-3.5" />
 <span>{t('subscription.storage_count', { count: plan.max_storage_mb })}</span>
 </div>
 <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
 <Users className="w-3.5 h-3.5" />
 <span>{t('subscription.patients_count', { count: plan.max_patients })}</span>
 </div>
 </div>

 <div className="space-y-1.5 mb-6">
 {Object.entries(features).map(([key, value]) => {
 const Icon = FEATURE_ICONS[key] || CheckCircle;
 return (
 <div key={key} className="flex items-center gap-2 text-xs">
 {value ? (
 <CheckCircle className="w-3.5 h-3.5 text-emerald-500" />
 ) : (
 <AlertCircle className="w-3.5 h-3.5 text-slate-400" />
 )}
 <span className={value ? 'text-slate-700 dark:text-slate-300' : 'text-slate-400 line-through'}>
 {key.replace(/_/g, ' ')}
 </span>
 </div>
 );
 })}
 </div>

 {!isCurrent && (
 <button
 onClick={() => handleSubscribe(plan.id)}
 disabled={processing}
 className="w-full py-2.5 rounded-xl border border-indigo-500 text-sky-600 text-sm font-semibold hover:bg-sky-500 transition-colors disabled:opacity-50"
 >
 {processing && selectedPlan === plan.id ? (
 <span className="flex items-center justify-center gap-2">
 <Loader2 className="w-4 h-4 animate-spin" />
 {t('subscription.processing')}
 </span>
 ) : (
 t('subscription.subscribe')
 )}
 </button>
 )}
 </div>
 );
 })}
 </div>
 </div>
 );
}
