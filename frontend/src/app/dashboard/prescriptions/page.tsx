'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import apiClient from '@/lib/api-client';
import { unwrapList, isUuid } from '@/lib/api-helpers';
import { toast } from '@/store/use-toast-store';
import { AlertCircle, Loader2, Pill, ShieldCheck, Plus, X, Trash2, RotateCcw, FileDown } from 'lucide-react';
import Breadcrumbs from '@/components/ui/breadcrumbs';

export default function PrescriptionsPage() {
 const { t } = useTranslation();
 const [prescriptions, setPrescriptions] = useState<any[]>([]);
 const [patients, setPatients] = useState<any[]>([]);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState('');
 const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [repeatSource, setRepeatSource] = useState<any | null>(null);
  const [selectedPatient, setSelectedPatient] = useState('');
 const [items, setItems] = useState<any[]>([{ medication_name: '', dosage: '', frequency: '', duration_days: '', instructions: '' }]);

 async function loadPrescriptions() {
 try {
 setLoading(true);
 setError('');
 const res = await apiClient.get('/prescriptions');
 setPrescriptions(res.data?.data || res.data || []);
 } catch (err: any) {
 setError(err.response?.data?.message || t('prescriptions.failed_load'));
 } finally {
 setLoading(false);
 }
 }

 async function loadPatients() {
 try {
 const res = await apiClient.get('/patients', { params: { limit: 100 } });
 setPatients(unwrapList(res));
 } catch {
 // silently fail
 }
 }

 useEffect(() => {
 loadPrescriptions();
 loadPatients();
 }, []);

 const handleAddItem = () => {
 setItems([...items, { medication_name: '', dosage: '', frequency: '', duration_days: '', instructions: '' }]);
 };

 const handleRemoveItem = (idx: number) => {
 setItems(items.filter((_, i) => i !== idx));
 };

 const handleItemChange = (idx: number, field: string, value: string) => {
 const newItems = [...items];
 newItems[idx][field] = value;
 setItems(newItems);
 };


  const openRepeatPrescription = (rx: any) => {
    const repeatedItems = (rx.items || []).map((item: any) => ({
      medication_name: item.medication_name || '',
      active_ingredient: item.active_ingredient || '',
      dosage: item.dosage || '',
      frequency: item.frequency || '',
      duration_days: item.duration_days ? String(item.duration_days) : '',
      instructions: item.instructions || '',
    }));

    setRepeatSource(rx);
    setSelectedPatient(rx.patient_id || rx.patient?.id || '');
    setItems(repeatedItems.length > 0 ? repeatedItems : [{ medication_name: '', dosage: '', frequency: '', duration_days: '', instructions: '' }]);
    setIsModalOpen(true);
  };

  const closePrescriptionModal = () => {
    if (submitting) return;
    setIsModalOpen(false);
    setRepeatSource(null);
    setSelectedPatient('');
    setItems([{ medication_name: '', dosage: '', frequency: '', duration_days: '', instructions: '' }]);
  };

  const handleDownloadPdf = async (rx: any) => {
    try {
      const response = await apiClient.get(`/prescriptions/${rx.id}/pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `recete-${rx.id.slice(0, 8)}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('prescriptions.pdf_failed', 'Failed to download prescription PDF'));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiClient.delete(`/prescriptions/${id}`);
      setDeleteConfirm(null);
      loadPrescriptions();
      toast.success(t('prescriptions.delete_success'));
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('prescriptions.delete_failed'));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
 e.preventDefault();
 if (!isUuid(selectedPatient)) {
 toast.error(t('prescriptions.select_patient_error'));
 return;
 }
 if (items.some((item) => !item.medication_name.trim() || !item.dosage.trim() || !item.frequency.trim())) {
 toast.error(t('prescriptions.fill_medication_names_error'));
 return;
 }
 if (items.some((item) => !item.duration_days || Number(item.duration_days) < 1)) {
 toast.error(t('prescriptions.duration_required_error', 'Enter a valid duration in days for each medication'));
 return;
 }

 try {
 setSubmitting(true);
 const payload = {
 patient_id: selectedPatient,
 items: items.map((item) => ({
 medication_name: item.medication_name.trim(),
 dosage: item.dosage.trim(),
 frequency: item.frequency.trim(),
 duration_days: parseInt(String(item.duration_days), 10),
 instructions: item.instructions?.trim() || undefined,
 active_ingredient: item.active_ingredient?.trim() || undefined,
 })),
 };
 await apiClient.post('/prescriptions', payload);
 toast.success(repeatSource ? t('prescriptions.repeat_success') : t('prescriptions.create_success'), t('prescriptions.create_success_title'));
 setIsModalOpen(false);
 setRepeatSource(null);
 setSelectedPatient('');
 setItems([{ medication_name: '', dosage: '', frequency: '', duration_days: '', instructions: '' }]);
 loadPrescriptions();
 } catch (err: any) {
 toast.error(err.response?.data?.message || t('prescriptions.create_failed'));
 } finally {
 setSubmitting(false);
 }
 };

 return (
 <div className="space-y-6">
 <Breadcrumbs items={[{label: 'Prescriptions'}]} />
 <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
 <div>
 <h1 className="text-2xl font-bold text-slate-900 ">{t('prescriptions.title')}</h1>
 <p className="text-sm text-slate-500 mt-1">{t('prescriptions.subtitle')}</p>
 </div>
  <Link
  href="/dashboard/prescriptions/new"
  className="flex items-center gap-2 bg-gradient-to-r from-sky-500 to-teal-500 text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-lg shadow-indigo-500 hover:shadow-indigo-500 transition-all duration-300"
 >
  <Plus className="w-4 h-4" />
  {t('prescriptions.new_prescription')}
  </Link>
 </div>

 {error && (
 <div className="flex items-center gap-2 rounded-xl border border-red-500 bg-red-50 p-4 text-sm text-red-600">
 <AlertCircle className="h-4 w-4" />
 {error}
 </div>
 )}

 {loading ? (
 <div className="flex h-64 items-center justify-center">
 <Loader2 className="h-8 w-8 animate-spin text-sky-600" />
 </div>
 ) : prescriptions.length === 0 ? (
 <div className="rounded-2xl border border-slate-200/60 bg-white p-12 text-center text-sm text-slate-400 shadow-sm ">
 {t('prescriptions.no_prescriptions')}
 </div>
 ) : (
 <div className="overflow-x-auto rounded-2xl border border-slate-200/60 bg-white shadow-sm ">
 <table className="w-full text-sm">
 <thead className="bg-slate-50 text-left text-[10px] uppercase tracking-wider text-slate-500">
 <tr>
 <th className="px-5 py-3">{t('prescriptions.patient')}</th>
 <th className="px-5 py-3">{t('prescriptions.doctor')}</th>
 <th className="px-5 py-3">{t('prescriptions.items')}</th>
 <th className="px-5 py-3">{t('prescriptions.signed')}</th>
            <th className="px-5 py-3">{t('prescriptions.status')}</th>
            <th className="px-5 py-3 w-10" />
          </tr>
 </thead>
 <tbody className="divide-y divide-slate-100">
 {prescriptions.map((rx) => (
 <tr key={rx.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800">
 <td className="px-5 py-4 font-medium text-slate-900 ">{rx.patient?.full_name}</td>
 <td className="px-5 py-4 text-slate-500">Dr. {rx.doctor?.first_name} {rx.doctor?.last_name}</td>
 <td className="px-5 py-4 text-slate-500">
 <span className="inline-flex items-center gap-1">
 <Pill className="h-3.5 w-3.5" />
 {rx.items?.length || 0}
 </span>
 </td>
 <td className="px-5 py-4 text-slate-500">{rx.signed_at ? new Date(rx.signed_at).toLocaleString() : '-'}</td>
 <td className="px-5 py-4">
 <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold ${rx.is_cancelled ? 'bg-red-50 text-red-600' : 'bg-emerald-500 text-emerald-600'}`}>
 <ShieldCheck className="h-3 w-3" />
 {rx.is_cancelled ? t('prescriptions.cancelled') : t('prescriptions.active')}
 </span>
 </td>
 <td className="px-5 py-4 text-right">
 <div className="flex items-center justify-end gap-2">
 <button
 type="button"
 onClick={() => handleDownloadPdf(rx)}
 className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors"
 >
 <FileDown className="h-3.5 w-3.5" />
 PDF
 </button>
 <button
 type="button"
 onClick={() => openRepeatPrescription(rx)}
 className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 transition-colors"
 >
 <RotateCcw className="h-3.5 w-3.5" />
 {t('prescriptions.repeat')}
 </button>
 </div>
 </td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>
 )}

 {/* Create Prescription Modal */}
 {isModalOpen && (
 <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black backdrop-blur-sm overflow-y-auto">
 <div className="bg-white rounded-3xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl">
 <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100 sticky top-0 bg-white z-10">
 <h2 className="text-lg font-bold text-slate-900 ">{repeatSource ? t('prescriptions.repeat_prescription') : t('prescriptions.new_prescription')}</h2>
 <button onClick={closePrescriptionModal} className="text-slate-400 hover:text-slate-600 dark:hover:text-white transition-colors">
 <X className="w-5 h-5" />
 </button>
 </div>

 <form onSubmit={handleSubmit} className="p-6 space-y-6">
 {repeatSource && (
 <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-700">
 {t('prescriptions.repeat_notice', {
 date: repeatSource.signed_at ? new Date(repeatSource.signed_at).toLocaleDateString() : t('prescriptions.previous_visit'),
 })}
 </div>
 )}
 <div className="space-y-1.5">
 <label className="text-xs font-semibold text-slate-500">{t('prescriptions.patient_label')}</label>
 <select
 required
 value={selectedPatient}
 onChange={(e) => setSelectedPatient(e.target.value)}
 className="w-full rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 >
 <option value="">{t('prescriptions.select_patient')}</option>
 {patients.map((p) => (
 <option key={p.id} value={p.id}>{p.full_name} ({p.national_id || p.phone || t('prescriptions.no_id')})</option>
 ))}
 </select>
 </div>

 <div className="space-y-4">
 <div className="flex items-center justify-between">
 <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('prescriptions.medications')}</h3>
 <button
 type="button"
 onClick={handleAddItem}
 className="flex items-center gap-1 text-xs font-semibold text-sky-600 hover:text-sky-500"
 >
 <Plus className="w-3.5 h-3.5" />
 {t('prescriptions.add_medication')}
 </button>
 </div>

 {items.map((item, idx) => (
 <div key={idx} className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
 <div className="flex items-center justify-between">
 <span className="text-xs font-semibold text-slate-500">{t('prescriptions.medication_number', { number: idx + 1 })}</span>
 {items.length > 1 && (
 <button type="button" onClick={() => handleRemoveItem(idx)} className="text-red-500 hover:text-red-600">
 <Trash2 className="w-4 h-4" />
 </button>
 )}
 </div>
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <input
 type="text"
 placeholder={t('prescriptions.medication_name_placeholder')}
 required
 value={item.medication_name}
 onChange={(e) => handleItemChange(idx, 'medication_name', e.target.value)}
 className="w-full rounded-xl bg-white border border-slate-200 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 <input
 type="text"
 placeholder={t('prescriptions.dosage_placeholder')}
 required
 value={item.dosage}
 onChange={(e) => handleItemChange(idx, 'dosage', e.target.value)}
 className="w-full rounded-xl bg-white border border-slate-200 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 <input
 type="text"
 placeholder={t('prescriptions.frequency_placeholder')}
 required
 value={item.frequency}
 onChange={(e) => handleItemChange(idx, 'frequency', e.target.value)}
 className="w-full rounded-xl bg-white border border-slate-200 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 <input
 type="number"
 placeholder={t('prescriptions.duration_placeholder')}
 required
 min={1}
 value={item.duration_days}
 onChange={(e) => handleItemChange(idx, 'duration_days', e.target.value)}
 className="w-full rounded-xl bg-white border border-slate-200 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>
 <input
 type="text"
 placeholder={t('prescriptions.instructions_placeholder')}
 value={item.instructions}
 onChange={(e) => handleItemChange(idx, 'instructions', e.target.value)}
 className="w-full rounded-xl bg-white border border-slate-200 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>
 ))}
 </div>

 <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 ">
 <button
 type="button"
 onClick={closePrescriptionModal}
 className="px-5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
 >
 {t('prescriptions.cancel')}
 </button>
 <button
 type="submit"
 disabled={submitting}
 className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-teal-500 text-white text-sm font-semibold disabled:opacity-50 transition-all shadow-md"
 >
 {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
 {repeatSource ? t('prescriptions.repeat_prescription') : t('prescriptions.create_prescription')}
 </button>
 </div>
 </form>
 </div>
 </div>
      )}

      {/* Delete Confirmation */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 w-full max-w-sm shadow-xl">
            <h3 className="text-lg font-bold text-slate-900 mb-2">{t('prescriptions.delete_title')}</h3>
            <p className="text-sm text-slate-600 mb-6">{t('prescriptions.delete_confirm')}</p>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setDeleteConfirm(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors">
                {t('common.cancel')}
              </button>
              <button onClick={() => handleDelete(deleteConfirm)} className="px-4 py-2 rounded-xl bg-red-500 text-white text-sm font-semibold hover:bg-red-600 transition-colors">
                {t('common.delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
