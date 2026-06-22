'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import apiClient from '@/lib/api-client';
import { useSessionStore } from '@/store/use-session-store';
import { toast } from '@/store/use-toast-store';
import Breadcrumbs from '@/components/ui/breadcrumbs';
import {
  AlertCircle,
  Loader2,
  ScanLine,
  Plus,
  X,
  Trash2,
  Eye,
  CheckCircle,
  Ban,
  ChevronLeft,
  ChevronRight,
  Search,
  ExternalLink,
  Ruler,
  Compass,
  RotateCcw,
  Info,
  Sliders,
  ZoomIn,
  ZoomOut,
  Move,
  Activity,
  Circle
} from 'lucide-react';

const MODALITIES = ['XRAY', 'CT', 'MRI', 'ULTRASOUND', 'ECG', 'ENDOSCOPY'] as const;

const STATUS_STYLES: Record<string, string> = {
  ORDERED: 'bg-blue-50 text-blue-700 border border-blue-200',
  SCHEDULED: 'bg-yellow-50 text-yellow-700 border border-yellow-200',
  IN_PROGRESS: 'bg-amber-50 text-amber-700 border border-amber-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  CANCELLED: 'bg-red-50 text-red-700 border border-red-200',
};

const MODALITY_STYLES: Record<string, string> = {
  XRAY: 'bg-indigo-50 text-indigo-700 border border-indigo-200',
  CT: 'bg-violet-50 text-violet-700 border border-violet-200',
  MRI: 'bg-cyan-50 text-cyan-700 border border-cyan-200',
  ULTRASOUND: 'bg-teal-50 text-teal-700 border border-teal-200',
  ECG: 'bg-rose-50 text-rose-700 border border-rose-200',
  ENDOSCOPY: 'bg-orange-50 text-orange-700 border border-orange-200',
};

function translatedStatus(t: ReturnType<typeof useTranslation>['t'], status?: string) {
  return status ? t(`status.${status}` as any, status) : '-';
}

export default function ImagingPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language?.startsWith('sq') ? 'sq' : 'en';
  const { user } = useSessionStore();

  const [orders, setOrders] = useState<any[]>([]);
  const [patients, setPatients] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [filterModality, setFilterModality] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const limit = 15;

  // Create modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [selectedPatient, setSelectedPatient] = useState('');
  const [selectedModality, setSelectedModality] = useState('');
  const [bodyPart, setBodyPart] = useState('');
  const [notes, setNotes] = useState('');
  const [patientSearch, setPatientSearch] = useState('');

  // Detail view
  const [selectedOrder, setSelectedOrder] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Complete modal
  const [isCompleteOpen, setIsCompleteOpen] = useState(false);
  const [completePacsUid, setCompletePacsUid] = useState('');
  const [completePacsUrl, setCompletePacsUrl] = useState('');

  // Delete confirm
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  // DICOM viewer
  const [dicomUrl, setDicomUrl] = useState<string | null>(null);

  async function loadOrders() {
    try {
      setLoading(true);
      setError('');
      const params: any = { page, limit };
      if (filterModality) params.modality = filterModality;
      if (filterStatus) params.status = filterStatus;
      const res = await apiClient.get('/imaging', { params });
      const data = res.data;
      setOrders(data.data || data || []);
      if (data.meta) {
        setTotalPages(data.meta.totalPages || 1);
        setTotal(data.meta.total || 0);
      }
    } catch (err: any) {
      setError(err.response?.data?.message || t('imaging.load_error', 'Failed to load imaging orders'));
    } finally {
      setLoading(false);
    }
  }

  async function loadPatients() {
    try {
      const res = await apiClient.get('/patients', { params: patientSearch ? { search: patientSearch } : {} });
      setPatients(res.data?.data || res.data || []);
    } catch {
      // silent
    }
  }

  useEffect(() => {
    loadOrders();
  }, [page, filterModality, filterStatus, lang]);

  useEffect(() => {
    if (isCreateOpen) {
      loadPatients();
    }
  }, [patientSearch, isCreateOpen]);

  useEffect(() => {
    const timer = setTimeout(() => loadPatients(), 300);
    return () => clearTimeout(timer);
  }, [patientSearch]);

  const filteredPatients = patients.filter((p: any) =>
    !patientSearch || p.full_name?.toLowerCase().includes(patientSearch.toLowerCase()) || p.national_id?.toLowerCase().includes(patientSearch.toLowerCase())
  );

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPatient || !selectedModality || !bodyPart.trim()) {
      setSubmitError(t('imaging.fill_required', 'Please fill all required fields'));
      return;
    }
    try {
      setSubmitting(true);
      setSubmitError('');
      await apiClient.post('/imaging', {
        patient_id: selectedPatient,
        modality: selectedModality,
        body_part: bodyPart.trim(),
        notes: notes.trim() || undefined,
      });
      toast.success(t('imaging.create_success', 'Imaging order created successfully'));
      setIsCreateOpen(false);
      setSelectedPatient('');
      setSelectedModality('');
      setBodyPart('');
      setNotes('');
      setPatientSearch('');
      loadOrders();
    } catch (err: any) {
      setSubmitError(
        err.response?.data?.message ||
        (Array.isArray(err.response?.data?.message) ? err.response.data.message.join(', ') : '') ||
        t('imaging.create_error', 'Failed to create imaging order')
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await apiClient.delete(`/imaging/${id}`);
      setDeleteConfirm(null);
      setSelectedOrder(null);
      toast.success(t('imaging.delete_success', 'Imaging order deleted'));
      loadOrders();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('imaging.delete_error', 'Failed to delete order'));
    }
  }

  async function handleCancel(id: string) {
    try {
      await apiClient.post(`/imaging/${id}/cancel`);
      toast.success(t('imaging.cancel_success', 'Imaging order cancelled'));
      setSelectedOrder(null);
      loadOrders();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('imaging.cancel_error', 'Failed to cancel order'));
    }
  }

  async function handleComplete(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedOrder) return;
    if (!completePacsUid.trim() || !completePacsUrl.trim()) {
      setSubmitError(t('imaging.pacs_required', 'PACS Study UID and URL are required'));
      return;
    }
    try {
      setSubmitting(true);
      setSubmitError('');
      await apiClient.post(`/imaging/${selectedOrder.id}/complete`, {
        pacs_study_uid: completePacsUid.trim(),
        pacs_url: completePacsUrl.trim(),
      });
      toast.success(t('imaging.complete_success', 'Imaging order completed'));
      setIsCompleteOpen(false);
      setCompletePacsUid('');
      setCompletePacsUrl('');
      setSelectedOrder(null);
      loadOrders();
    } catch (err: any) {
      setSubmitError(err.response?.data?.message || t('imaging.complete_error', 'Failed to complete order'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleViewDetail(order: any) {
    try {
      setDetailLoading(true);
      setSelectedOrder(order);
      const res = await apiClient.get(`/imaging/${order.id}`);
      setSelectedOrder(res.data);
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('imaging.load_error', 'Failed to load order'));
    } finally {
      setDetailLoading(false);
    }
  }

    <Breadcrumbs items={[{ label: t('imaging.title') }]} />
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white" style={{ fontFamily: 'var(--font-heading)' }}>
            {t('imaging.title', 'Imaging / PACS')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {t('imaging.subtitle', 'Manage imaging orders and PACS studies')}
          </p>
        </div>
        <button
          onClick={() => setIsCreateOpen(true)}
          className="flex items-center gap-2 bg-gradient-to-r from-sky-500 to-teal-500 text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-lg shadow-sky-300/30 hover:shadow-sky-400/40 transition-all duration-300"
        >
          <Plus className="w-4 h-4" />
          {t('imaging.new_order', 'New Imaging Order')}
        </button>
      </div>

      {/* Error banner */}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500 bg-red-50 p-4 text-sm text-red-600">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          {error}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder={t('imaging.search_placeholder', 'Search by patient name...')}
            className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 pl-10 pr-4 py-2.5 text-sm text-slate-700 dark:text-slate-300 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 transition-all"
          />
        </div>
        <select
          value={filterModality}
          onChange={(e) => { setFilterModality(e.target.value); setPage(1); }}
          className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500"
        >
          <option value="">{t('imaging.all_modalities', 'All Modalities')}</option>
          {MODALITIES.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <select
          value={filterStatus}
          onChange={(e) => { setFilterStatus(e.target.value); setPage(1); }}
          className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500"
        >
          <option value="">{t('imaging.all_statuses', 'All Statuses')}</option>
          <option value="ORDERED">{t('status.ORDERED', 'Ordered')}</option>
          <option value="SCHEDULED">{t('status.SCHEDULED', 'Scheduled')}</option>
          <option value="IN_PROGRESS">{t('status.IN_PROGRESS', 'In Progress')}</option>
          <option value="COMPLETED">{t('status.COMPLETED', 'Completed')}</option>
          <option value="CANCELLED">{t('status.CANCELLED', 'Cancelled')}</option>
        </select>
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-sky-600" />
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/60 bg-white dark:bg-slate-900 p-12 text-center text-sm text-slate-400 shadow-sm">
          {t('imaging.no_orders', 'No imaging orders found')}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200/60 bg-white dark:bg-slate-900 shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900 text-left text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3">{t('imaging.patient', 'Patient')}</th>
                  <th className="px-5 py-3">{t('imaging.modality', 'Modality')}</th>
                  <th className="px-5 py-3">{t('imaging.body_part', 'Body Part')}</th>
                  <th className="px-5 py-3">{t('imaging.ordered_by', 'Ordered By')}</th>
                  <th className="px-5 py-3">{t('imaging.status', 'Status')}</th>
                  <th className="px-5 py-3">{t('imaging.date', 'Date')}</th>
                  <th className="px-5 py-3 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((order) => (
                  <tr
                    key={order.id}
                    className="hover:bg-slate-50/60 cursor-pointer transition-colors"
                    onClick={() => handleViewDetail(order)}
                  >
                    <td className="px-5 py-4 font-medium text-slate-900 dark:text-white">
                      {order.patient?.full_name || '-'}
                    </td>
                    <td className="px-5 py-4">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${MODALITY_STYLES[order.modality] || 'bg-gray-50 dark:bg-gray-900 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700'}`}>
                        {order.modality}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-slate-600 dark:text-slate-400">{order.body_part}</td>
                    <td className="px-5 py-4 text-slate-500 dark:text-slate-400">
                      {order.ordered_by?.first_name} {order.ordered_by?.last_name}
                    </td>
                    <td className="px-5 py-4">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${STATUS_STYLES[order.status] || STATUS_STYLES.ORDERED}`}>
                        {translatedStatus(t, order.status)}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-slate-500 dark:text-slate-400">
                      {order.created_at
                        ? new Date(order.created_at).toLocaleDateString(lang === 'sq' ? 'sq-AL' : 'en-US')
                        : '-'}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleViewDetail(order)}
                          className="p-1.5 rounded-lg hover:bg-sky-50 text-sky-500 hover:text-sky-600 transition-colors"
                          title={t('imaging.view', 'View')}
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-5 py-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('imaging.pagination_info', { page, totalPages, total })}
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage(Math.max(1, page - 1))}
                  disabled={page <= 1}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs text-slate-600 dark:text-slate-400 font-medium">
                  {page} / {totalPages}
                </span>
                <button
                  onClick={() => setPage(Math.min(totalPages, page + 1))}
                  disabled={page >= totalPages}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create Order Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-700 w-full max-w-lg shadow-2xl">
            <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white" style={{ fontFamily: 'var(--font-heading)' }}>
                {t('imaging.new_order', 'New Imaging Order')}
              </h2>
              <button onClick={() => setIsCreateOpen(false)} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-6 space-y-5">
              {submitError && (
                <div className="bg-red-50 border border-red-500 text-red-600 p-4 rounded-xl text-sm font-medium">
                  {submitError}
                </div>
              )}

              {/* Patient search & select */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {t('imaging.patient_label', 'Patient')} <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                  placeholder={t('imaging.search_patient', 'Search patient by name or ID...')}
                  className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <select
                  required
                  value={selectedPatient}
                  onChange={(e) => { setSelectedPatient(e.target.value); setPatientSearch(''); }}
                  className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="">{t('imaging.select_patient', 'Select a patient')}</option>
                  {filteredPatients.map((p: any) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.national_id || p.phone || '-'})
                    </option>
                  ))}
                </select>
              </div>

              {/* Modality */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {t('imaging.modality_label', 'Modality')} <span className="text-red-500">*</span>
                </label>
                <select
                  required
                  value={selectedModality}
                  onChange={(e) => setSelectedModality(e.target.value)}
                  className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="">{t('imaging.select_modality', 'Select modality')}</option>
                  {MODALITIES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>

              {/* Body Part */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {t('imaging.body_part_label', 'Body Part')} <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={bodyPart}
                  onChange={(e) => setBodyPart(e.target.value)}
                  placeholder={t('imaging.body_part_placeholder', 'e.g. Chest, Knee, Abdomen')}
                  className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              {/* Notes */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {t('imaging.notes_label', 'Notes')}
                </label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                  placeholder={t('imaging.notes_placeholder', 'Optional clinical notes...')}
                  className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-teal-500 text-white text-sm font-semibold disabled:opacity-50 transition-all shadow-md"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {t('imaging.create_order', 'Create Order')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail View Modal */}
      {selectedOrder && !isCompleteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-700 w-full max-w-lg shadow-2xl">
            <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white" style={{ fontFamily: 'var(--font-heading)' }}>
                {t('imaging.order_detail', 'Imaging Order Detail')}
              </h2>
              <button onClick={() => setSelectedOrder(null)} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            {detailLoading ? (
              <div className="flex h-48 items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-sky-600" />
              </div>
            ) : (
              <div className="p-6 space-y-5">
                {/* Patient & Status */}
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {selectedOrder.patient?.full_name || '-'}
                    </p>
                    {selectedOrder.patient?.date_of_birth && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {t('imaging.dob')}: {new Date(selectedOrder.patient.date_of_birth).toLocaleDateString(lang === 'sq' ? 'sq-AL' : 'en-US')}
                        {selectedOrder.patient.gender ? ` · ${selectedOrder.patient.gender}` : ''}
                      </p>
                    )}
                  </div>
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${STATUS_STYLES[selectedOrder.status] || STATUS_STYLES.ORDERED}`}>
                    {translatedStatus(t, selectedOrder.status)}
                  </span>
                </div>

                {/* Info grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">{t('imaging.modality', 'Modality')}</p>
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${MODALITY_STYLES[selectedOrder.modality] || ''}`}>
                      {selectedOrder.modality}
                    </span>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">{t('imaging.body_part', 'Body Part')}</p>
                    <p className="text-sm text-slate-700 dark:text-slate-300">{selectedOrder.body_part}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">{t('imaging.ordered_by', 'Ordered By')}</p>
                    <p className="text-sm text-slate-700 dark:text-slate-300">
                      Dr. {selectedOrder.ordered_by?.first_name} {selectedOrder.ordered_by?.last_name}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-0.5">{t('imaging.order_date', 'Order Date')}</p>
                    <p className="text-sm text-slate-700 dark:text-slate-300">
                      {selectedOrder.created_at
                        ? new Date(selectedOrder.created_at).toLocaleDateString(lang === 'sq' ? 'sq-AL' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' })
                        : '-'}
                    </p>
                  </div>
                </div>

                {/* PACS Info */}
                {selectedOrder.pacs_study_uid && (
                  <div className="bg-slate-50 dark:bg-slate-900 rounded-xl p-4 space-y-2">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">PACS</p>
                    <div className="grid grid-cols-1 gap-2">
                      <div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{t('imaging.study_uid')}</p>
                        <p className="text-xs text-slate-700 dark:text-slate-300 font-mono break-all">{selectedOrder.pacs_study_uid}</p>
                      </div>
                      {selectedOrder.pacs_url && (
                        <div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{t('imaging.pacs_url')}</p>
                          <p className="text-xs text-slate-700 dark:text-slate-300 font-mono break-all">{selectedOrder.pacs_url}</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Notes */}
                {selectedOrder.notes && selectedOrder.notes.split('###ANNOTATIONS###')[0].trim() && (
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">{t('imaging.notes_label', 'Notes')}</p>
                    <p className="text-sm text-slate-600 dark:text-slate-400 whitespace-pre-wrap">
                      {selectedOrder.notes.split('###ANNOTATIONS###')[0].trim()}
                    </p>
                  </div>
                )}

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-4 border-t border-slate-100">
                  {/* View DICOM */}
                  {selectedOrder.status === 'COMPLETED' && selectedOrder.pacs_url && (
                    <button
                      onClick={() => setDicomUrl(selectedOrder.pacs_url)}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 text-sm font-semibold hover:bg-indigo-100 transition-colors"
                    >
                      <ExternalLink className="w-4 h-4" />
                      {t('imaging.view_dicom', 'View DICOM')}
                    </button>
                  )}

                  {/* Complete */}
                  {selectedOrder.status !== 'COMPLETED' && selectedOrder.status !== 'CANCELLED' && (
                    <button
                      onClick={() => { setIsCompleteOpen(true); setCompletePacsUid(''); setCompletePacsUrl(''); setSubmitError(''); }}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-sm font-semibold hover:bg-emerald-100 transition-colors"
                    >
                      <CheckCircle className="w-4 h-4" />
                      {t('imaging.complete', 'Complete')}
                    </button>
                  )}

                  {/* Cancel */}
                  {selectedOrder.status !== 'COMPLETED' && selectedOrder.status !== 'CANCELLED' && (
                    <button
                      onClick={() => handleCancel(selectedOrder.id)}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 text-sm font-semibold hover:bg-amber-100 transition-colors"
                    >
                      <Ban className="w-4 h-4" />
                      {t('imaging.cancel', 'Cancel')}
                    </button>
                  )}

                  {/* Delete */}
                  {selectedOrder.status === 'ORDERED' && (
                    <button
                      onClick={() => setDeleteConfirm(selectedOrder.id)}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-50 text-red-700 border border-red-200 text-sm font-semibold hover:bg-red-100 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                      {t('imaging.delete', 'Delete')}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Complete Order Modal */}
      {isCompleteOpen && selectedOrder && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-700 w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white" style={{ fontFamily: 'var(--font-heading)' }}>
                {t('imaging.complete_order', 'Complete Imaging Order')}
              </h2>
              <button onClick={() => setIsCompleteOpen(false)} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleComplete} className="p-6 space-y-4">
              {submitError && (
                <div className="bg-red-50 border border-red-500 text-red-600 p-4 rounded-xl text-sm font-medium">
                  {submitError}
                </div>
              )}

              <p className="text-sm text-slate-600 dark:text-slate-400">
                {t('imaging.complete_description', 'Provide the PACS integration details to mark this order as completed.')}
              </p>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {t('imaging.pacs_study_uid')} <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={completePacsUid}
                  onChange={(e) => setCompletePacsUid(e.target.value)}
                  placeholder={t('imaging.pacs_study_uid_placeholder')}
                  className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-3 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {t('imaging.pacs_url')} <span className="text-red-500">*</span>
                </label>
                <input
                  type="url"
                  required
                  value={completePacsUrl}
                  onChange={(e) => setCompletePacsUrl(e.target.value)}
                  placeholder={t('imaging.pacs_url_placeholder')}
                  className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-3 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCompleteOpen(false)}
                  className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-semibold disabled:opacity-50 transition-all shadow-md"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {t('imaging.mark_completed', 'Mark as Completed')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 w-full max-w-sm shadow-xl">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">{t('imaging.delete_title', 'Delete Imaging Order')}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">
              {t('imaging.delete_confirm', 'Are you sure you want to delete this imaging order? This action cannot be undone.')}
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={() => handleDelete(deleteConfirm)}
                className="px-4 py-2 rounded-xl bg-red-500 text-white text-sm font-semibold hover:bg-red-600 transition-colors"
              >
                {t('common.delete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DICOM Viewer Modal */}
      {dicomUrl && (
        <DicomViewerModal
          onClose={() => { setDicomUrl(null); loadOrders(); }}
          order={selectedOrder}
        />
      )}
    </div>
  );
}

const DicomViewerModal = ({ onClose, order }: { onClose: () => void; order: any }) => {
  const { t } = useTranslation();
  const [zoom, setZoom] = useState(1.0);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [windowWidth, setWindowWidth] = useState(250);
  const [windowLevel, setWindowLevel] = useState(120);
  const [invert, setInvert] = useState(false);
  const [activeTool, setActiveTool] = useState<'pan' | 'measure' | 'angle'>('pan');
  const [measurements, setMeasurements] = useState<any[]>([]);
  const [anglePoints, setAnglePoints] = useState<any[]>([]);
  const [activeSlice, setActiveSlice] = useState(6);
  const [showOverlays, setShowOverlays] = useState(true);
  const [hoverInfo, setHoverInfo] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (order?.notes && order.notes.includes('###ANNOTATIONS###')) {
      try {
        const parts = order.notes.split('###ANNOTATIONS###');
        const serialized = parts[parts.length - 1];
        const parsed = JSON.parse(serialized);
        if (parsed.measurements) setMeasurements(parsed.measurements);
        if (parsed.anglePoints) setAnglePoints(parsed.anglePoints);
        if (parsed.activeSlice) setActiveSlice(parsed.activeSlice);
      } catch (e) {
        
      }
    }
  }, [order?.id]);

  const handleSave = async () => {
    try {
      setSaving(true);
      const plainNotes = order?.notes ? order.notes.split('###ANNOTATIONS###')[0] : '';
      const annotationsPayload = JSON.stringify({ measurements, anglePoints, activeSlice });
      const notesWithAnnotations = `${plainNotes}###ANNOTATIONS###${annotationsPayload}`;
      
      await apiClient.patch(`/imaging/${order.id}`, {
        notes: notesWithAnnotations,
      });
      
      toast.success(t('imaging.save_success', 'Workstation annotations saved successfully'));
    } catch (e: any) {
      toast.error(e.response?.data?.message || t('imaging.save_error', 'Failed to save annotations'));
    } finally {
      setSaving(false);
    }
  };

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDraggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0 });

  const handleReset = () => {
    setZoom(1.0);
    setPanX(0);
    setPanY(0);
    setWindowWidth(order?.modality === 'MRI' ? 120 : 250);
    setWindowLevel(order?.modality === 'MRI' ? 60 : 120);
    setInvert(false);
    setMeasurements([]);
    setAnglePoints([]);
    setActiveSlice(6);
  };

  const applyPreset = (presetName: string) => {
    switch (presetName) {
      case 'bone':
        setWindowWidth(2000);
        setWindowLevel(500);
        break;
      case 'lung':
        setWindowWidth(1500);
        setWindowLevel(-600);
        break;
      case 'brain':
        setWindowWidth(80);
        setWindowLevel(40);
        break;
      case 'soft_tissue':
      default:
        setWindowWidth(350);
        setWindowLevel(40);
        break;
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(canvas.width / 2 + panX, canvas.height / 2 + panY);
    ctx.scale(zoom, zoom);

    const cx = 0;
    const cy = 0;
    const size = 130;

    const getTissueColor = (value: number) => {
      let gray = Math.round(((value - (windowLevel - windowWidth / 2)) / windowWidth) * 255);
      gray = Math.max(0, Math.min(255, gray));
      if (invert) gray = 255 - gray;
      return `rgb(${gray}, ${gray}, ${gray})`;
    };

    const modality = order?.modality || 'MRI';

    if (modality === 'MRI') {
      ctx.strokeStyle = getTissueColor(240);
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(cx, cy, size, size * 1.25, 0, 0, 2 * Math.PI);
      ctx.stroke();

      ctx.fillStyle = getTissueColor(110);
      ctx.beginPath();
      ctx.ellipse(cx, cy, size - 8, (size - 8) * 1.25, 0, 0, 2 * Math.PI);
      ctx.fill();

      ctx.strokeStyle = getTissueColor(80);
      ctx.lineWidth = 1.5;
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 16) {
        const rx = (size - 8) * Math.cos(angle);
        const ry = (size - 8) * 1.25 * Math.sin(angle);
        ctx.beginPath();
        ctx.moveTo(cx + rx * 0.95, cy + ry * 0.95);
        ctx.quadraticCurveTo(cx + rx * 0.8, cy + ry * 0.8, cx + rx * 0.65, cy + ry * 0.65);
        ctx.stroke();
      }

      const vScale = Math.sin((activeSlice / 12) * Math.PI);
      if (vScale > 0.05) {
        ctx.fillStyle = getTissueColor(25);
        ctx.beginPath();
        ctx.moveTo(cx - 2, cy - 15 * vScale);
        ctx.bezierCurveTo(cx - 25 * vScale, cy - 35 * vScale, cx - 40 * vScale, cy - 5 * vScale, cx - 8 * vScale, cy + 25 * vScale);
        ctx.bezierCurveTo(cx - 4 * vScale, cy + 5 * vScale, cx - 3 * vScale, cy - 5 * vScale, cx - 2, cy - 15 * vScale);
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(cx + 2, cy - 15 * vScale);
        ctx.bezierCurveTo(cx + 25 * vScale, cy - 35 * vScale, cx + 40 * vScale, cy - 5 * vScale, cx + 8 * vScale, cy + 25 * vScale);
        ctx.bezierCurveTo(cx + 4 * vScale, cy + 5 * vScale, cx + 3 * vScale, cy - 5 * vScale, cx + 2, cy - 15 * vScale);
        ctx.fill();
      }
    } else if (modality === 'CT') {
      ctx.fillStyle = getTissueColor(40);
      ctx.beginPath();
      ctx.ellipse(cx, cy, size * 1.35, size * 1.05, 0, 0, 2 * Math.PI);
      ctx.fill();
      ctx.strokeStyle = getTissueColor(95);
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = getTissueColor(235);
      ctx.beginPath();
      ctx.arc(cx, cy + size * 0.75, 18, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillRect(cx - 30, cy + size * 0.72, 60, 6);

      ctx.fillStyle = getTissueColor(15);
      ctx.beginPath();
      ctx.arc(cx, cy + size * 0.75, 7, 0, 2 * Math.PI);
      ctx.fill();

      ctx.strokeStyle = getTissueColor(220);
      ctx.lineWidth = 3;
      for (let i = -50; i < 70; i += 20) {
        ctx.beginPath();
        ctx.arc(cx - size * 0.8, cy + i, 50, -Math.PI / 4, Math.PI / 4);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + size * 0.8, cy + i, 50, Math.PI - Math.PI / 4, Math.PI + Math.PI / 4);
        ctx.stroke();
      }

      ctx.fillStyle = getTissueColor(12);
      ctx.beginPath();
      ctx.ellipse(cx - 48, cy - 10, 42, 65, -Math.PI / 18, 0, 2 * Math.PI);
      ctx.ellipse(cx + 48, cy - 10, 42, 65, Math.PI / 18, 0, 2 * Math.PI);
      ctx.fill();

      const hScale = Math.sin((activeSlice / 12) * Math.PI);
      ctx.fillStyle = getTissueColor(125);
      ctx.beginPath();
      ctx.ellipse(cx - 10 * hScale, cy + 10 * hScale, 30 * hScale, 40 * hScale, Math.PI / 6, 0, 2 * Math.PI);
      ctx.fill();
    } else if (modality === 'XRAY') {
      ctx.fillStyle = getTissueColor(25);
      ctx.beginPath();
      ctx.ellipse(cx - 45, cy, 38, 90, 0, 0, 2 * Math.PI);
      ctx.ellipse(cx + 45, cy, 38, 90, 0, 0, 2 * Math.PI);
      ctx.fill();

      ctx.fillStyle = getTissueColor(210);
      for (let i = -100; i < 110; i += 18) {
        ctx.fillRect(cx - 6, cy + i, 12, 10);
      }

      ctx.strokeStyle = getTissueColor(185);
      ctx.lineWidth = 4;
      for (let i = -70; i < 90; i += 18) {
        ctx.beginPath();
        ctx.ellipse(cx - 50, cy + i, 45, 12, Math.PI / 12, 0, Math.PI);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(cx + 50, cy + i, 45, 12, -Math.PI / 12, 0, Math.PI);
        ctx.stroke();
      }

      ctx.strokeStyle = getTissueColor(220);
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx - 85, cy - 85);
      ctx.quadraticCurveTo(cx - 40, cy - 90, cx - 5, cy - 75);
      ctx.moveTo(cx + 85, cy - 85);
      ctx.quadraticCurveTo(cx + 40, cy - 90, cx + 5, cy - 75);
      ctx.stroke();

      ctx.fillStyle = getTissueColor(170);
      ctx.beginPath();
      ctx.ellipse(cx - 15, cy + 25, 32, 45, Math.PI / 6, 0, 2 * Math.PI);
      ctx.fill();
    } else if (modality === 'ULTRASOUND') {
      const startAngle = Math.PI / 3;
      const endAngle = Math.PI * 2 / 3;
      const fanRadius = 240;

      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 100);
      ctx.arc(cx, cy - 100, fanRadius, startAngle, endAngle);
      ctx.lineTo(cx, cy - 100);
      ctx.stroke();

      ctx.fillStyle = getTissueColor(15);
      ctx.beginPath();
      ctx.moveTo(cx, cy - 100);
      ctx.arc(cx, cy - 100, fanRadius, startAngle, endAngle);
      ctx.fill();

      ctx.fillStyle = getTissueColor(120);
      ctx.beginPath();
      ctx.ellipse(cx - 10, cy + 40, 25, 15, Math.PI / 4, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = getTissueColor(22);
      ctx.beginPath();
      ctx.ellipse(cx - 5, cy + 45, 10, 6, Math.PI / 4, 0, 2 * Math.PI);
      ctx.fill();
    } else if (modality === 'ECG') {
      const gridColor = invert ? 'rgba(0, 100, 0, 0.18)' : 'rgba(239, 68, 68, 0.15)';
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 0.5;
      for (let x = -250; x < 250; x += 10) {
        ctx.beginPath();
        ctx.moveTo(x, -200);
        ctx.lineTo(x, 200);
        ctx.stroke();
      }
      for (let y = -200; y < 200; y += 10) {
        ctx.beginPath();
        ctx.moveTo(-250, y);
        ctx.lineTo(250, y);
        ctx.stroke();
      }

      ctx.lineWidth = 1.5;
      ctx.strokeStyle = invert ? 'rgba(0, 100, 0, 0.4)' : 'rgba(239, 68, 68, 0.35)';
      for (let x = -250; x < 250; x += 50) {
        ctx.beginPath();
        ctx.moveTo(x, -200);
        ctx.lineTo(x, 200);
        ctx.stroke();
      }
      for (let y = -200; y < 200; y += 50) {
        ctx.beginPath();
        ctx.moveTo(-250, y);
        ctx.lineTo(250, y);
        ctx.stroke();
      }

      ctx.strokeStyle = invert ? '#000000' : '#10b981';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      let isFirst = true;
      for (let x = -240; x < 240; x++) {
        const phase = (x + 240) % 120;
        let yVal = 0;
        if (phase >= 10 && phase < 20) {
          yVal = -Math.sin(((phase - 10) / 10) * Math.PI) * 8;
        } else if (phase >= 25 && phase < 28) {
          yVal = 4;
        } else if (phase >= 28 && phase < 34) {
          yVal = -45 * Math.sin(((phase - 28) / 6) * Math.PI);
        } else if (phase >= 34 && phase < 38) {
          yVal = 10 * Math.sin(((phase - 34) / 4) * Math.PI);
        } else if (phase >= 55 && phase < 75) {
          yVal = -Math.sin(((phase - 55) / 20) * Math.PI) * 15;
        }
        if (isFirst) {
          ctx.moveTo(x, yVal);
          isFirst = false;
        } else {
          ctx.lineTo(x, yVal);
        }
      }
      ctx.stroke();
    } else {
      ctx.fillStyle = '#000000';
      ctx.fillRect(-250, -200, 500, 400);

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 140, 0, 2 * Math.PI);
      ctx.clip();

      ctx.fillStyle = getTissueColor(130);
      ctx.fillRect(-150, -150, 300, 300);

      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-100, -80);
      ctx.bezierCurveTo(-60, -30, -20, -50, cx, cy);
      ctx.bezierCurveTo(40, 50, 80, 20, 100, 80);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(80, -90);
      ctx.bezierCurveTo(40, -40, cx, -20, cx - 10, cy + 10);
      ctx.stroke();

      ctx.restore();

      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, 140, 0, 2 * Math.PI);
      ctx.stroke();
    }

    ctx.restore();

    measurements.forEach((m, i) => {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(m.start.x, m.start.y);
      ctx.lineTo(m.end.x, m.end.y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(m.start.x, m.start.y, 3, 0, 2 * Math.PI);
      ctx.arc(m.end.x, m.end.y, 3, 0, 2 * Math.PI);
      ctx.fill();

      const dx = m.end.x - m.start.x;
      const dy = m.end.y - m.start.y;
      const distancePx = Math.sqrt(dx * dx + dy * dy);
      const distanceMm = (distancePx * 0.15).toFixed(1);
      
      ctx.font = '10px monospace';
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(`M${i + 1}: ${distanceMm} mm`, (m.start.x + m.end.x) / 2 + 5, (m.start.y + m.end.y) / 2 - 5);
    });

    if (anglePoints.length > 0) {
      ctx.strokeStyle = '#e11d48';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(anglePoints[0].x, anglePoints[0].y);
      for (let i = 1; i < anglePoints.length; i++) {
        ctx.lineTo(anglePoints[i].x, anglePoints[i].y);
      }
      ctx.stroke();

      ctx.fillStyle = '#e11d48';
      anglePoints.forEach((p) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, 2 * Math.PI);
        ctx.fill();
      });

      if (anglePoints.length === 3) {
        const p1 = anglePoints[0];
        const p2 = anglePoints[1];
        const p3 = anglePoints[2];

        const v1x = p1.x - p2.x;
        const v1y = p1.y - p2.y;
        const v2x = p3.x - p2.x;
        const v2y = p3.y - p2.y;

        const dot = v1x * v2x + v1y * v2y;
        const len1 = Math.sqrt(v1x * v1x + v1y * v1y);
        const len2 = Math.sqrt(v2x * v2x + v2y * v2y);

        if (len1 > 0 && len2 > 0) {
          const angleRad = Math.acos(dot / (len1 * len2));
          const angleDeg = ((angleRad * 180) / Math.PI).toFixed(1);
          ctx.font = '10px monospace';
          ctx.fillStyle = '#e11d48';
          ctx.fillText(`A: ${angleDeg}°`, p2.x + 10, p2.y + 10);
        }
      }
    }
  }, [zoom, panX, panY, windowWidth, windowLevel, invert, measurements, anglePoints, activeSlice, order]);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (activeTool === 'pan') {
      isDraggingRef.current = true;
      dragStartRef.current = { x: e.clientX, y: e.clientY };
    } else if (activeTool === 'measure') {
      isDraggingRef.current = true;
      dragStartRef.current = { x, y };
    } else if (activeTool === 'angle') {
      if (anglePoints.length >= 3) {
        setAnglePoints([{ x, y }]);
      } else {
        setAnglePoints([...anglePoints, { x, y }]);
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    setHoverInfo({ x: Math.round(x), y: Math.round(y) });

    if (!isDraggingRef.current) return;

    if (activeTool === 'pan') {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      setPanX((prev) => prev + dx);
      setPanY((prev) => prev + dy);
      dragStartRef.current = { x: e.clientX, y: e.clientY };
    } else if (activeTool === 'measure') {
      const currentStart = dragStartRef.current;
      setMeasurements((prev) => {
        const other = prev.filter((m) => m.id !== 'preview');
        return [...other, { id: 'preview', start: currentStart, end: { x, y } }];
      });
    }
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    isDraggingRef.current = false;
    if (activeTool === 'measure') {
      setMeasurements((prev) => {
        const preview = prev.find((m) => m.id === 'preview');
        const other = prev.filter((m) => m.id !== 'preview');
        if (preview) {
          const dx = preview.end.x - preview.start.x;
          const dy = preview.end.y - preview.start.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist > 5) {
            return [...other, { id: `rule-${Date.now()}`, start: preview.start, end: preview.end }];
          }
        }
        return other;
      });
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const scaleFactor = 1.05;
    if (e.deltaY < 0) {
      setZoom((z) => Math.min(5.0, z * scaleFactor));
    } else {
      setZoom((z) => Math.max(0.4, z / scaleFactor));
    }
  };

  const formattedDate = order?.created_at
    ? new Date(order.created_at).toLocaleDateString()
    : '—';

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div className="bg-slate-950 rounded-3xl border border-slate-800 w-full max-w-5xl h-[85vh] flex flex-col shadow-2xl overflow-hidden text-slate-200">
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <ScanLine className="w-5 h-5 text-sky-500 animate-pulse" />
            <div>
              <h2 className="text-sm font-bold tracking-wider text-slate-100">
                KARTELA.AL PACS WORKSTATION v2.1
              </h2>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                Study UID: {order?.pacs_study_uid || 'STUB-PACS-UID-09X'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold border border-slate-700">
              {order?.modality || 'MRI'} Study
            </span>
            <button onClick={onClose} className="rounded-lg min-w-[44px] min-h-[44px] flex items-center justify-center p-1.5 hover:bg-slate-800 text-slate-400 hover:text-white transition-colors">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 flex overflow-hidden">
          <div className="w-64 bg-slate-900 border-r border-slate-800 p-4 flex flex-col justify-between overflow-y-auto">
            <div className="space-y-6">
              <div className="bg-slate-950 rounded-xl p-3 border border-slate-800 space-y-1.5 font-mono text-[11px]">
                <p className="text-slate-500 dark:text-slate-400 uppercase text-[9px] font-bold tracking-wider">{t('imaging.patient_information')}</p>
                <p className="font-bold text-slate-200 truncate">{order?.patient?.full_name?.toUpperCase() || 'ANONYMOUS'}</p>
                <p>NID: {order?.patient?.national_id || 'N/A'}</p>
                <p>GENDER: {order?.patient?.gender || 'N/A'}</p>
                <p>DOB: {order?.patient?.date_of_birth ? new Date(order.patient.date_of_birth).toLocaleDateString() : 'N/A'}</p>
              </div>

              <div className="space-y-2">
                <p className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 tracking-wider">{t('imaging.active_tools')}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    onClick={() => setActiveTool('pan')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold border transition-all ${
                      activeTool === 'pan'
                        ? 'bg-sky-500 text-sky-950 border-sky-400 shadow-lg shadow-sky-500/10'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-800'
                    }`}
                  >
                    <Move className="w-3.5 h-3.5" />
                    Pan & Zoom
                  </button>
                  <button
                    onClick={() => setActiveTool('measure')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold border transition-all ${
                      activeTool === 'measure'
                        ? 'bg-sky-500 text-sky-950 border-sky-400 shadow-lg shadow-sky-500/10'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-800'
                    }`}
                  >
                    <Ruler className="w-3.5 h-3.5" />
                    Measure
                  </button>
                  <button
                    onClick={() => setActiveTool('angle')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold border transition-all col-span-2 ${
                      activeTool === 'angle'
                        ? 'bg-rose-600 text-white border-rose-500 shadow-lg shadow-rose-600/10'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-800'
                    }`}
                  >
                    <Compass className="w-3.5 h-3.5" />
                    Cobb&apos;s Angle
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                <p className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 tracking-wider">{t('imaging.window_leveling')}</p>
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-[10px] font-mono text-slate-400 mb-1">
                      <span>{t('imaging.window_width')}</span>
                      <span>{windowWidth} HU</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={4000}
                      value={windowWidth}
                      onChange={(e) => setWindowWidth(parseInt(e.target.value))}
                      className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-sky-500"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] font-mono text-slate-400 mb-1">
                      <span>{t('imaging.window_level')}</span>
                      <span>{windowLevel} HU</span>
                    </div>
                    <input
                      type="range"
                      min={-1000}
                      max={1000}
                      value={windowLevel}
                      onChange={(e) => setWindowLevel(parseInt(e.target.value))}
                      className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-sky-500"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs py-1">
                    <span className="text-slate-400">{t('imaging.invert_palette')}</span>
                    <input
                      type="checkbox"
                      checked={invert}
                      onChange={(e) => setInvert(e.target.checked)}
                      className="w-4 h-4 text-sky-600 bg-slate-850 rounded border-slate-700 focus:ring-sky-500"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs py-1">
                    <span className="text-slate-400">{t('imaging.display_hud_overlays')}</span>
                    <input
                      type="checkbox"
                      checked={showOverlays}
                      onChange={(e) => setShowOverlays(e.target.checked)}
                      className="w-4 h-4 text-sky-600 bg-slate-850 rounded border-slate-700 focus:ring-sky-500"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 tracking-wider">{t('imaging.presets')}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <button
                    onClick={() => applyPreset('soft_tissue')}
                    className="py-1.5 px-2 bg-slate-950 border border-slate-800 rounded text-[10px] font-mono text-slate-300 hover:bg-slate-850"
                  >
                    Soft Tissue
                  </button>
                  <button
                    onClick={() => applyPreset('bone')}
                    className="py-1.5 px-2 bg-slate-950 border border-slate-800 rounded text-[10px] font-mono text-slate-300 hover:bg-slate-850"
                  >
                    Bone Window
                  </button>
                  <button
                    onClick={() => applyPreset('lung')}
                    className="py-1.5 px-2 bg-slate-950 border border-slate-800 rounded text-[10px] font-mono text-slate-300 hover:bg-slate-850"
                  >
                    Lung Window
                  </button>
                  <button
                    onClick={() => applyPreset('brain')}
                    className="py-1.5 px-2 bg-slate-950 border border-slate-800 rounded text-[10px] font-mono text-slate-300 hover:bg-slate-850"
                  >
                    Brain Window
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-800 space-y-2">
              <button
                onClick={handleSave}
                disabled={saving}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-sky-950 rounded-xl text-xs font-semibold transition-colors"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle className="w-3.5 h-3.5" />
                )}
                Save Workstation
              </button>
              <button
                onClick={handleReset}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-slate-950 border border-slate-800 text-slate-300 rounded-xl text-xs font-semibold hover:bg-slate-800 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Viewport
              </button>
            </div>
          </div>

          <div className="flex-1 bg-black flex flex-col relative justify-center items-center overflow-hidden">
            <canvas
              ref={canvasRef}
              width={560}
              height={440}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onWheel={handleWheel}
              className="bg-black select-none max-w-full max-h-full"
            />

            {showOverlays && (
              <>
                <div className="absolute top-4 left-4 font-mono text-[10px] text-emerald-400 space-y-0.5 pointer-events-none text-shadow leading-tight">
                  <p>PATIENT: {order?.patient?.full_name?.toUpperCase() || 'ANONYMOUS'}</p>
                  <p>DOB: {order?.patient?.date_of_birth ? new Date(order.patient.date_of_birth).toLocaleDateString() : 'N/A'}</p>
                  <p>SEX: {order?.patient?.gender || 'N/A'}</p>
                  <p>ID: {order?.patient?.national_id || 'N/A'}</p>
                </div>

                <div className="absolute top-4 right-4 font-mono text-[10px] text-emerald-400 text-right space-y-0.5 pointer-events-none text-shadow leading-tight">
                  <p>CLINIC: KARTELA.AL CLOUD</p>
                  <p>MODALITY: {order?.modality || 'MRI'}</p>
                  <p>STUDY DATE: {formattedDate}</p>
                  <p>ACQUISITION: STAGING SERVER</p>
                </div>

                <div className="absolute bottom-4 left-4 font-mono text-[10px] text-emerald-400 space-y-0.5 pointer-events-none text-shadow leading-tight">
                  <p>WL: {windowLevel} / WW: {windowWidth}</p>
                  <p>ZOOM: {Math.round(zoom * 100)}%</p>
                  <p>TOOL: {activeTool.toUpperCase()}</p>
                  {hoverInfo && <p>X: {hoverInfo.x} Y: {hoverInfo.y}</p>}
                </div>

                <div className="absolute bottom-4 right-4 font-mono text-[10px] text-emerald-400 text-right space-y-0.5 pointer-events-none text-shadow leading-tight">
                  <p>SLICE: {order?.modality === 'XRAY' ? '1 / 1' : `${activeSlice} / 12`}</p>
                  <p>CALIB: 0.15 mm/px</p>
                  <p>FPS: STATIC FRAME</p>
                  <p>COMPRESSION: LOSSLESS</p>
                </div>
              </>
            )}
          </div>

          {order?.modality !== 'XRAY' && (
            <div className="w-32 bg-slate-900 border-l border-slate-800 p-3 flex flex-col items-center justify-start overflow-y-auto">
              <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-3 tracking-wider text-center">{t('imaging.slices_grid')}</p>
              <div className="w-full space-y-3">
                {Array.from({ length: 12 }).map((_, idx) => {
                  const sliceNum = idx + 1;
                  const isActive = activeSlice === sliceNum;
                  return (
                    <button
                      key={sliceNum}
                      onClick={() => setActiveSlice(sliceNum)}
                      className={`w-full aspect-[4/3] rounded-lg bg-black border transition-all flex flex-col items-center justify-between p-1.5 hover:border-sky-500/50 ${
                        isActive ? 'border-sky-500 ring-1 ring-sky-500' : 'border-slate-850'
                      }`}
                    >
                      <div className="w-full flex-1 flex items-center justify-center">
                        {order?.modality === 'MRI' ? (
                          <Circle className={`w-6 h-6 ${isActive ? 'text-sky-400' : 'text-slate-600 dark:text-slate-400'}`} />
                        ) : order?.modality === 'ECG' ? (
                          <Activity className={`w-6 h-6 ${isActive ? 'text-emerald-400' : 'text-slate-600 dark:text-slate-400'}`} />
                        ) : (
                          <ScanLine className={`w-6 h-6 ${isActive ? 'text-violet-400' : 'text-slate-600 dark:text-slate-400'}`} />
                        )}
                      </div>
                      <span className="font-mono text-[9px] text-slate-400">SL {sliceNum}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
