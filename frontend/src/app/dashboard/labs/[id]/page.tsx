'use client';

import { useState, useEffect, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import apiClient from '@/lib/api-client';
import { toast } from '@/store/use-toast-store';
import Breadcrumbs from '@/components/ui/breadcrumbs';
import {
  ArrowLeft,
  FlaskConical,
  Loader2,
  Plus,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Beaker,
  FileDown,
} from 'lucide-react';

const STATUS_STYLES: Record<string, string> = {
  ORDERED: 'bg-sky-100 text-sky-700 border-sky-200',
  SAMPLE_COLLECTED: 'bg-amber-100 text-amber-700 border-amber-200',
  PROCESSING: 'bg-orange-100 text-orange-700 border-orange-200',
  COMPLETED: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  CANCELLED: 'bg-red-100 text-red-700 border-red-200',
};

const STATUS_FLOW = ['ORDERED', 'SAMPLE_COLLECTED', 'PROCESSING', 'COMPLETED'];

const NEXT_STATUS: Record<string, { status: string; labelKey: string }> = {
  ORDERED: { status: 'SAMPLE_COLLECTED', labelKey: 'labs.next_SAMPLE_COLLECTED' },
  SAMPLE_COLLECTED: { status: 'PROCESSING', labelKey: 'labs.next_PROCESSING' },
  PROCESSING: { status: 'COMPLETED', labelKey: 'labs.next_COMPLETED' },
};

export default function LabOrderDetailPage({
  params: paramsPromise,
}: {
  params: Promise<{ id: string }>;
}) {
  const params = use(paramsPromise);
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const lang = i18n.language?.startsWith('sq') ? 'sq' : 'en';

  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [showAddResult, setShowAddResult] = useState(false);
  const [newResult, setNewResult] = useState({
    test_name: '',
    value: '',
    unit: '',
    reference_range: '',
    is_abnormal: false,
  });
  const [submittingResult, setSubmittingResult] = useState(false);

  const [editingResultId, setEditingResultId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState({
    value: '',
    unit: '',
    reference_range: '',
    is_abnormal: false,
  });
  const [savingResult, setSavingResult] = useState(false);

  async function fetchOrder() {
    try {
      setLoading(true);
      setError('');
      const res = await apiClient.get(`/labs/orders/${params.id}`);
      setOrder(res.data?.data || res.data);
    } catch (err: any) {
      setError(err.response?.data?.message || t('labs.failed_load'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchOrder();
  }, [params.id, lang]);

  const handleStatusTransition = async () => {
    const next = NEXT_STATUS[order.status];
    if (!next) return;

    try {
      setUpdatingStatus(true);
      await apiClient.patch(`/labs/orders/${order.id}`, { status: next.status });
      toast.success(t('labs.status_update_success', 'Order status updated to {{status}}', { status: next.status.replace('_', ' ').toLowerCase() }));
      fetchOrder();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('labs.status_update_failed', 'Failed to update status'));
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleAddResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newResult.test_name.trim() || !newResult.value.trim()) {
      toast.error(t('labs.result_name_value_required', 'Test name and value are required'));
      return;
    }

    try {
      setSubmittingResult(true);
      await apiClient.post(`/labs/orders/${order.id}/results`, {
        test_name: newResult.test_name.trim(),
        value: newResult.value.trim(),
        unit: newResult.unit.trim() || undefined,
        reference_range: newResult.reference_range.trim() || undefined,
        is_abnormal: newResult.is_abnormal,
      });
      toast.success(t('labs.result_add_success', 'Lab result added successfully'));
      setNewResult({ test_name: '', value: '', unit: '', reference_range: '', is_abnormal: false });
      setShowAddResult(false);
      fetchOrder();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('labs.result_add_failed', 'Failed to add result'));
    } finally {
      setSubmittingResult(false);
    }
  };

  const handleStartEdit = (result: any) => {
    setEditingResultId(result.id);
    setEditValues({
      value: result.value === 'PENDING' ? '' : result.value,
      unit: result.unit || '',
      reference_range: result.reference_range || '',
      is_abnormal: result.is_abnormal || false,
    });
  };

  const handleSaveResult = async (resultId: string) => {
    if (!editValues.value.trim()) {
      toast.error(t('labs.value_required', 'Value is required'));
      return;
    }

    try {
      setSavingResult(true);
      await apiClient.patch(`/labs/orders/${order.id}/results/${resultId}`, {
        test_name: order.results.find((r: any) => r.id === resultId)?.test_name,
        value: editValues.value.trim(),
        unit: editValues.unit.trim() || undefined,
        reference_range: editValues.reference_range.trim() || undefined,
        is_abnormal: editValues.is_abnormal,
      });
      toast.success(t('labs.result_update_success', 'Result updated'));
      setEditingResultId(null);
      fetchOrder();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('labs.result_update_failed', 'Failed to update result'));
    } finally {
      setSavingResult(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!order?.id) return;

    try {
      const response = await apiClient.get(`/labs/orders/${order.id}/pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `lab-${order.id.slice(0, 8)}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('labs.pdf_failed', 'Failed to download lab PDF'));
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="w-8 h-8 text-sky-600 animate-spin" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="space-y-4">
        <Link
          href="/dashboard/labs"
          className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900 transition"
        >
          <ArrowLeft className="h-4 w-4" /> {t('common.back')}
        </Link>
        <div className="bg-red-50 border border-red-500 text-red-600 p-4 rounded-xl text-sm font-medium">
          {error || t('labs.not_found')}
        </div>
      </div>
    );
  }

  const results = order.results || [];
  const isPending = (r: any) => r.value === 'PENDING';
  const nextStep = NEXT_STATUS[order.status];

    <Breadcrumbs items={[{ label: t('labs.title'), href: '/dashboard/labs' }, { label: t('labs.detail_breadcrumb') }]} />
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <button
          onClick={() => router.back()}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2 rounded-xl hover:bg-slate-100 transition-colors"
        >
          <ArrowLeft className="w-4 h-4 text-slate-500" />
        </button>
        <div className="flex-1">
          <h1
            className="text-2xl font-bold text-slate-900"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            {t('labs.detail_title')}
          </h1>
          <p className="text-xs text-slate-500 font-mono">
            ID: {order.id}
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadPdf}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors"
        >
          <FileDown className="w-4 h-4" />
          PDF
        </button>
        {order.status && (
          <span
            className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${STATUS_STYLES[order.status] || STATUS_STYLES.ORDERED}`}
          >
            {t(`status.${order.status}`)}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200/60 p-6 shadow-sm">
            <div className="flex items-center gap-3 mb-5">
              <div className="h-10 w-10 rounded-xl bg-sky-50 flex items-center justify-center">
                <FlaskConical className="h-5 w-5 text-sky-600" />
              </div>
              <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                {t('labs.order_information')}
              </h2>
            </div>
            <div className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
              <span className="text-slate-500">
                {t('labs.patient')}:{' '}
                <strong className="text-slate-900">
                  {order.patient?.full_name || '-'}
                </strong>
              </span>
              <span className="text-slate-500">
                {t('labs.doctor')}:{' '}
                <strong className="text-slate-900">
                  Dr. {order.ordered_by?.first_name} {order.ordered_by?.last_name}
                </strong>
              </span>
              <span className="text-slate-500">
                {t('labs.date')}:{' '}
                <strong className="text-slate-900">
                  {order.created_at
                    ? new Date(order.created_at).toLocaleDateString(
                        lang === 'sq' ? 'sq-AL' : 'en-US',
                        { year: 'numeric', month: 'long', day: 'numeric' },
                      )
                    : '-'}
                </strong>
              </span>
              {order.notes && (
                <span className="text-slate-500">
                  {t('labs.notes_label')}: <strong className="text-slate-900">{order.notes}</strong>
                </span>
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/60 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <Beaker className="w-4 h-4 text-sky-500" />
                {t('labs.lab_results')} ({results.length})
              </h2>
              <button
                onClick={() => setShowAddResult(!showAddResult)}
                className="flex items-center gap-1.5 text-xs font-semibold text-sky-600 hover:text-sky-500 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('labs.add_result')}
              </button>
            </div>

            {showAddResult && (
              <div className="px-6 py-4 bg-sky-50/50 border-b border-sky-100">
                <form onSubmit={handleAddResult} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-slate-500">{t('labs.test_name_required')}</label>
                      <input
                        type="text"
                        required
                        value={newResult.test_name}
                        onChange={(e) =>
                          setNewResult({ ...newResult, test_name: e.target.value })
                        }
                        placeholder={t('labs.test_name_placeholder')}
                        className="mt-1 w-full rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-500">{t('labs.value_required_label')}</label>
                      <input
                        type="text"
                        required
                        value={newResult.value}
                        onChange={(e) =>
                          setNewResult({ ...newResult, value: e.target.value })
                        }
                        placeholder={t('labs.value_placeholder')}
                        className="mt-1 w-full rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-500">{t('labs.unit')}</label>
                      <input
                        type="text"
                        value={newResult.unit}
                        onChange={(e) =>
                          setNewResult({ ...newResult, unit: e.target.value })
                        }
                        placeholder={t('labs.unit_placeholder')}
                        className="mt-1 w-full rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-500">
                        {t('labs.reference_range')}
                      </label>
                      <input
                        type="text"
                        value={newResult.reference_range}
                        onChange={(e) =>
                          setNewResult({ ...newResult, reference_range: e.target.value })
                        }
                        placeholder={t('labs.reference_range_placeholder')}
                        className="mt-1 w-full rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="new-abnormal"
                      checked={newResult.is_abnormal}
                      onChange={(e) =>
                        setNewResult({ ...newResult, is_abnormal: e.target.checked })
                      }
                      className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    <label htmlFor="new-abnormal" className="text-xs font-semibold text-slate-500">
                      {t('labs.mark_abnormal')}
                    </label>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={submittingResult}
                      className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-teal-500 text-white text-xs font-semibold disabled:opacity-50 transition-all shadow-md"
                    >
                      {submittingResult && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      {t('labs.save_result')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddResult(false)}
                      className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                    >
                      {t('common.cancel')}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {results.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-400">
                {t('labs.no_results')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">{t('labs.test_name')}</th>
                      <th className="px-5 py-3">{t('labs.value')}</th>
                      <th className="px-5 py-3">{t('labs.unit')}</th>
                      <th className="px-5 py-3">{t('labs.reference_range')}</th>
                      <th className="px-5 py-3">{t('labs.status')}</th>
                      <th className="px-5 py-3 w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {results.map((result: any) => {
                      const pending = isPending(result);
                      const abnormal = result.is_abnormal && !pending;
                      const editing = editingResultId === result.id;

                      return (
                        <tr
                          key={result.id}
                          className={`hover:bg-slate-50/60 transition-colors ${
                            abnormal ? 'bg-red-50/40' : ''
                          }`}
                        >
                          <td className="px-5 py-3 font-medium text-slate-900">
                            <div className="flex items-center gap-2">
                              {abnormal && (
                                <AlertTriangle className="w-3.5 h-3.5 text-red-500 flex-shrink-0" />
                              )}
                              {result.test_name}
                            </div>
                          </td>
                          <td className="px-5 py-3">
                            {editing ? (
                              <input
                                type="text"
                                value={editValues.value}
                                onChange={(e) =>
                                  setEditValues({ ...editValues, value: e.target.value })
                                }
                                className="w-24 rounded-lg bg-white border border-slate-200 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                              />
                            ) : (
                              <span
                                className={`font-semibold ${
                                  abnormal
                                    ? 'text-red-600'
                                    : pending
                                      ? 'text-slate-400 italic'
                                      : 'text-slate-900'
                                }`}
                              >
                                {result.value}
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3 text-slate-500">
                            {editing ? (
                              <input
                                type="text"
                                value={editValues.unit}
                                onChange={(e) =>
                                  setEditValues({ ...editValues, unit: e.target.value })
                                }
                                className="w-20 rounded-lg bg-white border border-slate-200 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                              />
                            ) : (
                              result.unit || '-'
                            )}
                          </td>
                          <td className="px-5 py-3 text-slate-500">
                            {editing ? (
                              <input
                                type="text"
                                value={editValues.reference_range}
                                onChange={(e) =>
                                  setEditValues({
                                    ...editValues,
                                    reference_range: e.target.value,
                                  })
                                }
                                className="w-24 rounded-lg bg-white border border-slate-200 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                              />
                            ) : (
                              result.reference_range || '-'
                            )}
                          </td>
                          <td className="px-5 py-3">
                            {editing ? (
                              <label className="flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={editValues.is_abnormal}
                                  onChange={(e) =>
                                    setEditValues({
                                      ...editValues,
                                      is_abnormal: e.target.checked,
                                    })
                                  }
                                  className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                                />
                                <span className="text-[10px] font-semibold text-slate-500">
                                  {t('labs.abnormal')}
                                </span>
                              </label>
                            ) : pending ? (
                              <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-500">
                                {t('labs.pending')}
                              </span>
                            ) : abnormal ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-[10px] font-semibold text-red-600">
                                <AlertTriangle className="w-3 h-3" />
                                {t('labs.abnormal')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-semibold text-emerald-600">
                                <CheckCircle2 className="w-3 h-3" />
                                {t('labs.normal')}
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3">
                            {editing ? (
                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => handleSaveResult(result.id)}
                                  disabled={savingResult}
                                  className="p-1.5 rounded-lg bg-sky-50 text-sky-600 hover:bg-sky-100 transition-colors"
                                >
                                  {savingResult ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  onClick={() => setEditingResultId(null)}
                                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors text-xs"
                                >
                                  {t('common.cancel')}
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => handleStartEdit(result)}
                                className="p-1.5 rounded-lg hover:bg-sky-50 text-slate-400 hover:text-sky-600 transition-colors"
                                title={t('labs.edit_result')}
                              >
                                <svg
                                  className="w-3.5 h-3.5"
                                  fill="none"
                                  viewBox="0 0 24 24"
                                  stroke="currentColor"
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={2}
                                    d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                                  />
                                </svg>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200/60 p-6 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-4 flex items-center gap-2">
              {t('labs.status_progress')}
            </h2>
            <div className="space-y-1">
              {STATUS_FLOW.map((step, idx) => {
                const currentIdx = STATUS_FLOW.indexOf(order.status);
                const isCurrentOrPast = idx <= currentIdx;
                const isCurrent = step === order.status;

                return (
                  <div key={step} className="flex items-center gap-3">
                    <div className="flex flex-col items-center">
                      <div
                        className={`h-3 w-3 rounded-full border-2 transition-colors ${
                          isCurrent
                            ? 'bg-sky-500 border-sky-500'
                            : isCurrentOrPast
                              ? 'bg-emerald-500 border-emerald-500'
                              : 'bg-white border-slate-300'
                        }`}
                      />
                      {idx < STATUS_FLOW.length - 1 && (
                        <div
                          className={`w-0.5 h-6 ${
                            idx < currentIdx ? 'bg-emerald-500' : 'bg-slate-200'
                          }`}
                        />
                      )}
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        isCurrent
                          ? 'text-sky-600'
                          : isCurrentOrPast
                            ? 'text-emerald-600'
                            : 'text-slate-400'
                      }`}
                    >
                      {t(`status.${step}`)}
                    </span>
                    {isCurrent && (
                      <span className="text-[10px] text-sky-500 font-medium">({t('labs.current')})</span>
                    )}
                  </div>
                );
              })}
            </div>

            {nextStep && (
              <div className="mt-5 pt-4 border-t border-slate-100">
                <button
                  onClick={handleStatusTransition}
                  disabled={updatingStatus}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-teal-500 text-white text-xs font-semibold disabled:opacity-50 transition-all shadow-md hover:shadow-lg"
                >
                  {updatingStatus ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  {t(nextStep.labelKey)}
                </button>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/60 p-6 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-4">
              {t('labs.quick_stats')}
            </h2>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">{t('labs.total_tests')}</span>
                <span className="text-sm font-bold text-slate-900">{results.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">{t('labs.completed')}</span>
                <span className="text-sm font-bold text-emerald-600">
                  {results.filter((r: any) => !isPending(r)).length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">{t('labs.pending')}</span>
                <span className="text-sm font-bold text-amber-600">
                  {results.filter((r: any) => isPending(r)).length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">{t('labs.abnormal')}</span>
                <span className="text-sm font-bold text-red-600">
                  {results.filter((r: any) => r.is_abnormal && !isPending(r)).length}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
