'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import apiClient from '@/lib/api-client';
import { Search, Plus, UserCircle, Phone, Shield, Loader2, X, Pencil, Trash2 } from 'lucide-react';
import Breadcrumbs from '@/components/ui/breadcrumbs';

export default function PatientsPage() {
 const { t, i18n } = useTranslation();
 const router = useRouter();
 const [search, setSearch] = useState('');
 const [patients, setPatients] = useState<any[]>([]);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState('');
 const lang = i18n.language?.startsWith('sq') ? 'sq' : 'en';

 // Modal State
 const [isModalOpen, setIsModalOpen] = useState(false);
 const [formData, setFormData] = useState({
 full_name: '',
 date_of_birth: '',
 gender: 'Male',
 national_id: '',
 passport_number: '',
 phone: '',
 email: '',
 address: '',
 insurance_provider: '',
 insurance_policy_number: '',
 emergency_name: '',
 emergency_phone: '',
 emergency_relation: '',
 });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [editingPatient, setEditingPatient] = useState<any>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  // Pagination
  const PAGE_SIZE = 25;
  const [currentPage, setCurrentPage] = useState(1);

 // Fetch Patients Function
 async function fetchPatients() {
 try {
 setLoading(true);
 setError('');
 const res = await apiClient.get('/patients', {
 params: search ? { search } : {},
 });
 setPatients(res.data?.data || res.data || []);
 } catch (err: any) {
 setError(err.response?.data?.message || t('patients.failed_fetch'));
 } finally {
 setLoading(false);
 }
 }

 useEffect(() => {
 const timer = setTimeout(() => {
 fetchPatients();
 }, 300); // 300ms debounce for typing

 return () => clearTimeout(timer);
 }, [search]);

  // Reset to page 1 when search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [search]);

  // Pagination computation
  const totalPages = Math.ceil(patients.length / PAGE_SIZE);
  const startIdx = (currentPage - 1) * PAGE_SIZE;
  const endIdx = startIdx + PAGE_SIZE;
  const paginatedPatients = patients.slice(startIdx, endIdx);

  const openEditModal = (patient: any) => {
    setEditingPatient(patient);
    setFormData({
      full_name: patient.full_name || '',
      date_of_birth: patient.date_of_birth ? patient.date_of_birth.split('T')[0] : '',
      gender: patient.gender || 'Male',
      national_id: patient.national_id || '',
      passport_number: patient.passport_number || '',
      phone: patient.phone || '',
      email: patient.email || '',
      address: patient.address || '',
      insurance_provider: patient.insurance_provider || '',
      insurance_policy_number: patient.insurance_policy_number || '',
      emergency_name: patient.emergency_name || '',
      emergency_phone: patient.emergency_phone || '',
      emergency_relation: patient.emergency_relation || '',
    });
    setSubmitError('');
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingPatient(null);
    setSubmitError('');
  };

  const handleDelete = async (id: string) => {
    try {
      await apiClient.delete(`/patients/${id}`);
      setDeleteConfirm(null);
      fetchPatients();
    } catch (err: any) {
      setError(err.response?.data?.message || t('patients.failed_delete'));
    }
  };

  // Form Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      setSubmitError('');

      const payload = {
        full_name: formData.full_name,
        date_of_birth: formData.date_of_birth || undefined,
        gender: formData.gender,
        national_id: formData.national_id || undefined,
        passport_number: formData.passport_number || undefined,
        phone: formData.phone || undefined,
        email: formData.email || undefined,
        address: formData.address || undefined,
        insurance_provider: formData.insurance_provider || undefined,
        insurance_policy_number: formData.insurance_policy_number || undefined,
        emergency_name: formData.emergency_name || undefined,
        emergency_phone: formData.emergency_phone || undefined,
        emergency_relation: formData.emergency_relation || undefined,
      };

      if (editingPatient) {
        await apiClient.patch(`/patients/${editingPatient.id}`, payload);
      } else {
        const res = await apiClient.post('/patients', payload);
        if (res.data?.id) {
          router.push(`/dashboard/patients/${res.data.id}`);
        }
      }

      closeModal();
      fetchPatients();
    } catch (err: any) {
      setSubmitError(
        err.response?.data?.message ||
        (Array.isArray(err.response?.data?.message) ? err.response.data.message.join(', ') : '') ||
        t('patients.failed_save')
      );
    } finally {
      setSubmitting(false);
    }
  };

 const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
 setFormData({
 ...formData,
 [e.target.name]: e.target.value,
 });
 };

 return (
 <div className="space-y-6">
 <Breadcrumbs items={[{ label: t('nav.patients') }]} />
 <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
 <div>
 <h1 className="text-2xl font-bold text-slate-900 dark:text-white " style={{ fontFamily: 'var(--font-heading)' }}>
 {t('nav.patients')}
 </h1>
 <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
 {t('patients.patients_count', { count: patients.length })}
 </p>
 </div>

        <Link
          href="/dashboard/patients/new"
          className="flex items-center gap-2 bg-gradient-to-r from-sky-500 to-teal-500 text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-lg shadow-sky-300/30 hover:shadow-sky-400/40 transition-all duration-300"
        >
          <Plus className="w-4 h-4" />
          {t('patients.add_patient')}
        </Link>
 </div>

 {/* Search bar */}
 <div className="relative">
 <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
 <input
 type="text"
 value={search}
 onChange={(e) => setSearch(e.target.value)}
 placeholder={t('patients.search_placeholder')}
 className="w-full sm:w-96 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 pl-11 pr-4 py-3 text-sm text-slate-700 dark:text-slate-300 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 transition-all"
 />
 </div>

 {error && (
 <div className="bg-red-50 border border-red-500 text-red-600 p-4 rounded-xl text-sm font-medium">
 {error}
 </div>
 )}

 {loading ? (
 <div className="flex h-64 items-center justify-center">
 <Loader2 className="w-8 h-8 text-sky-600 animate-spin" />
 </div>
 ) : patients.length === 0 ? (
 <div className="bg-white dark:bg-slate-900 border border-slate-200/60 rounded-2xl p-12 text-center text-slate-400 shadow-sm">
 {t('patients.no_patients')}
 </div>
 ) : (
 /* Patient cards grid */
 <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
 {paginatedPatients.map((patient) => (
 <div
          key={patient.id}
          className="group bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 p-5 shadow-sm hover:shadow-md transition-all duration-300"
        >
          <div className="flex items-start gap-4">
            <div onClick={() => router.push(`/dashboard/patients/${patient.id}`)} className="w-12 h-12 rounded-xl bg-gradient-to-br from-sky-100 to-teal-100 flex items-center justify-center flex-shrink-0 cursor-pointer">
              <UserCircle className="w-6 h-6 text-sky-600" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 onClick={() => router.push(`/dashboard/patients/${patient.id}`)} className="font-semibold text-slate-900 dark:text-white cursor-pointer hover:text-sky-600 transition-colors">
                {patient.full_name}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">{patient.national_id || '-'}</p>
              <div className="flex items-center gap-3 mt-3 text-xs text-slate-400">
                <span className="flex items-center gap-1">
                  <Phone className="w-3 h-3" />
                  {patient.phone || '-'}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <Shield className="w-2.5 h-2.5" />
                  {patient.insurance_provider || 'FSDKSH'}
                </span>
                <span className="text-[10px] text-slate-400">
                  {patient.gender} &middot; {patient.date_of_birth ? patient.date_of_birth.split('T')[0] : (patient.dob || '-')}
                </span>
              </div>
            </div>
            <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
              <button
                onClick={(e) => { e.stopPropagation(); openEditModal(patient); }}
                className="p-1.5 rounded-lg hover:bg-sky-50 text-slate-400 hover:text-sky-600 transition-colors"
                title={t('patients.edit_patient')}
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); setDeleteConfirm(patient.id); }}
                className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors"
                title={t('patients.delete_patient')}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
 ))}
 </div>
 )}

 {patients.length > 0 && totalPages > 1 && (
   <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 shadow-sm">
     <p className="text-sm text-slate-500 dark:text-slate-400">
       {t('patients.pagination_showing', { start: startIdx + 1, end: Math.min(endIdx, patients.length), total: patients.length })}
     </p>
     <div className="flex gap-2">
       <button disabled={currentPage === 1} onClick={() => setCurrentPage(p => p - 1)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
         {t('common.previous')}
       </button>
       <span className="px-4 py-2 text-sm font-semibold text-slate-600 dark:text-slate-400">
         {t('patients.pagination_page', { page: currentPage, total: totalPages })}
       </span>
       <button disabled={currentPage === totalPages} onClick={() => setCurrentPage(p => p + 1)} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
         {t('common.next')}
       </button>
     </div>
   </div>
 )}

 {/* Add Patient Modal */}
 {isModalOpen && (
 <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black backdrop-blur-sm overflow-y-auto">
 <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-700 w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl">
 {/* Modal Header */}
 <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100 sticky top-0 bg-white dark:bg-slate-900 z-10">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white" style={{ fontFamily: 'var(--font-heading)' }}>
            {editingPatient ? t('patients.edit_patient') : t('patients.register_title')}
          </h2>
          <button
            onClick={closeModal}
            className="text-slate-400 hover:text-slate-600 transition-colors"
          >
 <X className="w-5 h-5" />
 </button>
 </div>

 {/* Modal Form */}
 <form onSubmit={handleSubmit} className="p-6 space-y-6">
 {submitError && (
 <div className="bg-red-50 border border-red-500 text-red-600 p-4 rounded-xl text-sm font-medium">
 {submitError}
 </div>
 )}

 {/* Section 1: Demographics */}
 <div>
 <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
 {t('patients.personal_details')}
 </h3>
 <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
 <div className="space-y-1.5">
 <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
 {t('patients.full_name')}
 </label>
 <input
 type="text"
 name="full_name"
 required
 value={formData.full_name}
 onChange={handleChange}
 placeholder={t('patients.full_name_placeholder')}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>

 <div className="space-y-1.5">
 <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
 {t('patients.date_of_birth')}
 </label>
 <input
 type="date"
 name="date_of_birth"
 required
 value={formData.date_of_birth}
 onChange={handleChange}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>

 <div className="space-y-1.5">
 <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
 {t('patients.gender')}
 </label>
 <select
 name="gender"
 required
 value={formData.gender}
 onChange={handleChange}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 >
 <option value="Male">{t('patients.gender_male')}</option>
 <option value="Female">{t('patients.gender_female')}</option>
 <option value="Other">{t('patients.gender_other')}</option>
 </select>
 </div>
 </div>
 </div>

 {/* Section 2: Contact & Identification */}
 <div>
 <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
 {t('patients.identification_contact')}
 </h3>
 <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
 <div className="space-y-1.5">
 <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
 {t('patients.national_id')}
 </label>
 <input
 type="text"
 name="national_id"
 value={formData.national_id}
 onChange={handleChange}
 placeholder={t('patients.national_id_placeholder')}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>

 <div className="space-y-1.5">
 <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
 {t('patients.passport_number')}
 </label>
 <input
 type="text"
 name="passport_number"
 value={formData.passport_number}
 onChange={handleChange}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>

 <div className="space-y-1.5">
 <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
 {t('patients.phone')}
 </label>
 <input
 type="text"
 name="phone"
 value={formData.phone}
 onChange={handleChange}
 placeholder="+355..."
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>

 <div className="space-y-1.5">
 <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
 {t('patients.email')}
 </label>
 <input
 type="email"
 name="email"
 value={formData.email}
 onChange={handleChange}
 placeholder={t('patients.email_placeholder')}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>
 </div>

 <div className="mt-4 space-y-1.5">
 <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
 {t('patients.address')}
 </label>
 <textarea
 name="address"
 rows={2}
 value={formData.address}
 onChange={handleChange}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 resize-none"
 />
 </div>
 </div>

 {/* Section 3: Insurance & Emergency */}
 <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
 <div>
 <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
 {t('patients.health_insurance')}
 </h3>
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
 <div className="space-y-1.5">
 <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
 {t('patients.insurance_provider')}
 </label>
 <input
 type="text"
 name="insurance_provider"
 value={formData.insurance_provider}
 onChange={handleChange}
 placeholder={t('patients.insurance_provider_placeholder')}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>

 <div className="space-y-1.5">
 <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
 {t('patients.insurance_policy')}
 </label>
 <input
 type="text"
 name="insurance_policy_number"
 value={formData.insurance_policy_number}
 onChange={handleChange}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>
 </div>
 </div>

 <div>
 <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
 {t('patients.emergency_contact')}
 </h3>
 <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
 <div className="space-y-1.5">
 <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
 {t('patients.emergency_name')}
 </label>
 <input
 type="text"
 name="emergency_name"
 value={formData.emergency_name}
 onChange={handleChange}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>

 <div className="space-y-1.5">
 <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
 {t('patients.emergency_relation')}
 </label>
 <input
 type="text"
 name="emergency_relation"
 value={formData.emergency_relation}
 onChange={handleChange}
 placeholder={t('patients.emergency_relation_placeholder')}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>

 <div className="space-y-1.5">
 <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
 {t('patients.emergency_phone')}
 </label>
 <input
 type="text"
 name="emergency_phone"
 value={formData.emergency_phone}
 onChange={handleChange}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>
 </div>
 </div>
 </div>

 {/* Modal Actions */}
 <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 ">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-teal-500 hover:from-sky-600 hover:to-teal-600 text-white text-sm font-semibold disabled:opacity-50 transition-all shadow-md"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {editingPatient ? t('common.save') : t('patients.register_patient')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 w-full max-w-sm shadow-xl">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">{t('patients.delete_patient')}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">{t('patients.delete_confirm')}</p>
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
 </div>
 );
}
