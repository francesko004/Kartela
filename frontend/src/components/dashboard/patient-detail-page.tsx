'use client';

import { useState, useEffect, use } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/navigation';
import apiClient from '@/lib/api-client';
import { VitalsTrendChart } from '@/components/dashboard/vitals-trend-chart';
import { Heart, Thermometer, Activity, FileText, ArrowLeft, Plus, Loader2, AlertTriangle, Upload, Trash2, Download, File, Calendar, Pill, Receipt, Clock, Edit3, ShieldAlert, Stethoscope, History, FileDown } from 'lucide-react';
import Breadcrumbs from '@/components/ui/breadcrumbs';
import Modal from '@/components/ui/modal';
import { toast } from '@/store/use-toast-store';

const calculateAge = (dobString?: string) => {
 if (!dobString) return '-';
 const birthDate = new Date(dobString);
 const difference = Date.now() - birthDate.getTime();
 const ageDate = new Date(difference);
 return Math.abs(ageDate.getUTCFullYear() - 1970);
};

export default function PatientDetailPage({ params: paramsPromise }: { params: Promise<{ id: string }> }) {
 const params = use(paramsPromise);
 const { t, i18n } = useTranslation();
 const router = useRouter();
 const lang = i18n.language?.startsWith('sq') ? 'sq' : 'en';

 const [patient, setPatient] = useState<any>(null);
 const [timeline, setTimeline] = useState<any[]>([]);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState('');

 const fetchPatient = async () => {
 try {
 setLoading(true);
 setError('');
 const [patientRes, timelineRes] = await Promise.all([
 apiClient.get(`/patients/${params.id}`),
 apiClient.get(`/patients/${params.id}/timeline`),
 ]);
 setPatient(patientRes.data?.data || patientRes.data);
 setTimeline(timelineRes.data?.data || timelineRes.data || []);
 } catch (err: any) {
 setError(err.response?.data?.message || t('patient_file.fetch_failed'));
 } finally {
 setLoading(false);
 }
 };

 useEffect(() => {
 fetchPatient();
 }, [params.id]);

 if (loading) {
 return (
 <div className="flex h-64 items-center justify-center">
 <Loader2 className="w-8 h-8 text-sky-600 animate-spin" />
 </div>
 );
 }

 if (error || !patient) {
 return (
 <div className="bg-red-50 border border-red-500 text-red-600 p-4 rounded-xl text-sm font-medium">
 {error || t('patient_file.not_found')}
 </div>
 );
 }

 const vitalsSigns = patient.vital_signs || [];
 const vitalsData = vitalsSigns.map((v: any) => ({
 date: v.recorded_at ? new Date(v.recorded_at).toLocaleDateString(lang === 'sq' ? 'sq-AL' : 'en-US', { month: 'short', day: 'numeric' }) : '',
 systolic: v.systolic_bp || 0,
 diastolic: v.diastolic_bp || 0,
 heart_rate: v.heart_rate || 0,
 body_temp_c: v.body_temp_c || 0,
 })).reverse(); // left-to-right chronological order

 const latestVitals = vitalsSigns[0] || null;
 const maxBP = vitalsData.length > 0 ? Math.max(...vitalsData.map((v: any) => v.systolic), 140) : 140;
 const medicalInfo = patient.medical_info || {};
 const activeMedicationCount = medicalInfo.medications?.length || patient.prescriptions?.filter((p: any) => !p.is_cancelled).length || 0;

 const handleDownloadPatientSummaryPdf = async () => {
 try {
 const response = await apiClient.get(`/patients/${params.id}/summary.pdf`, { responseType: 'blob' });
 const url = URL.createObjectURL(response.data);
 const link = document.createElement('a');
 link.href = url;
 link.download = `kartela-${params.id.slice(0, 8)}.pdf`;
 document.body.appendChild(link);
 link.click();
 link.remove();
 URL.revokeObjectURL(url);
 } catch (err: any) {
 toast.error(err.response?.data?.message || t('patient_file.summary_pdf_failed', 'Failed to download patient summary PDF'));
 }
 };

 const handleDownloadSoapPdf = async (note: any) => {
 try {
 const response = await apiClient.get(`/emr/soap/${note.id}/pdf`, { responseType: 'blob' });
 const url = URL.createObjectURL(response.data);
 const link = document.createElement('a');
 link.href = url;
 link.download = `soap-${note.id.slice(0, 8)}.pdf`;
 document.body.appendChild(link);
 link.click();
 link.remove();
 URL.revokeObjectURL(url);
 } catch (err: any) {
 toast.error(err.response?.data?.message || t('patient_file.soap_pdf_failed', 'Failed to download SOAP PDF'));
 }
 };

 return (
 <div className="space-y-6">
 <Breadcrumbs items={[{ label: t('patient_file.patients'), href: '/dashboard/patients' }, { label: t('patient_file.patient_detail') }]} />
 {/* Back button & header */}
 <div className="flex items-center gap-3">
 <button onClick={() => router.back()} className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
 <ArrowLeft className="w-4 h-4 text-slate-500 dark:text-slate-400" />
 </button>
 <div>
 <h1 className="text-2xl font-bold text-slate-900 dark:text-white " style={{ fontFamily: 'var(--font-heading)' }}>
 {patient.full_name}
 </h1>
 <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">{t('patient_file.id')}: {patient.national_id || '-'}</p>
 </div>
 <button
  type="button"
  onClick={handleDownloadPatientSummaryPdf}
  className="ml-auto inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors"
 >
  <FileDown className="h-4 w-4" />
  PDF
 </button>
 </div>

 {/* Patient info banner */}
 <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 p-5 shadow-sm">
 <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
 <span className="text-slate-500 dark:text-slate-400">{t('patient_file.gender')}: <strong className="text-slate-900 dark:text-white ">{patient.gender}, {calculateAge(patient.date_of_birth)} {t('patients.age_years')}</strong></span>
 <span className="text-slate-500 dark:text-slate-400">{t('patient_file.allergies')}: <strong className="text-red-500">{(medicalInfo.allergies || []).join(', ') || t('common.none')}</strong></span>
 <span className="text-slate-500 dark:text-slate-400">{t('patient_file.insurance')}: <strong className="text-emerald-600">{patient.insurance_provider || 'FSDKSH'} ({t('patient_file.active')})</strong></span>
 <span className="text-slate-500 dark:text-slate-400">{t('patient_file.phone')}: <strong className="text-slate-900 dark:text-white ">{patient.phone || '-'}</strong></span>
 </div>
 </div>

 <MedicalSummary
 patientId={params.id}
 medicalInfo={medicalInfo}
 activeMedicationCount={activeMedicationCount}
 onSaved={fetchPatient}
 />

 <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
 {/* Vitals chart */}
 <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 p-5 shadow-sm">
 <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-4 flex items-center justify-between">
 {t('patient_file.vitals_chart')}
 {latestVitals && (latestVitals.systolic_bp > 140 || latestVitals.systolic_bp < 90) && (
 <span className="flex items-center gap-1 text-red-500 text-[10px] bg-red-50 px-2 py-1 rounded-full">
 <AlertTriangle className="w-3 h-3" />
 {t('patients.abnormal_bp')}
 </span>
 )}
 </h2>
 {vitalsData.length > 0 ? (
 <VitalsTrendChart data={vitalsData} />
 ) : (
 <div className="flex h-48 items-center justify-center text-xs text-slate-400">
 {t('patients.no_vitals')}
 </div>
 )}
 </div>

 {/* Quick vitals cards */}
 <div className="space-y-3">
 {[
 {
 icon: Heart,
 label: t('patients.blood_pressure'),
 value: latestVitals ? `${latestVitals.systolic_bp}/${latestVitals.diastolic_bp} mmHg` : '-',
 color: (latestVitals?.systolic_bp > 140 || latestVitals?.systolic_bp < 90) ? 'text-red-500' : 'text-slate-500 dark:text-slate-400',
 bg: (latestVitals?.systolic_bp > 140 || latestVitals?.systolic_bp < 90) ? 'bg-red-50' : 'bg-slate-100 dark:bg-slate-800 '
 },
 {
 icon: Activity,
 label: t('patients.heart_rate'),
 value: latestVitals?.heart_rate ? `${latestVitals.heart_rate} bpm` : '-',
 color: (latestVitals?.heart_rate > 100 || latestVitals?.heart_rate < 60) ? 'text-red-500' : 'text-sky-500',
 bg: (latestVitals?.heart_rate > 100 || latestVitals?.heart_rate < 60) ? 'bg-red-50' : 'bg-sky-500'
 },
 {
 icon: Thermometer,
 label: t('patients.temperature'),
 value: latestVitals?.body_temp_c ? `${latestVitals.body_temp_c}°C` : '-',
 color: (latestVitals?.body_temp_c > 38) ? 'text-red-500' : 'text-amber-500',
 bg: (latestVitals?.body_temp_c > 38) ? 'bg-red-50' : 'bg-amber-500'
 },
 {
 icon: Activity,
 label: t('patient_file.spo2'),
 value: latestVitals?.oxygen_saturation ? `${latestVitals.oxygen_saturation}%` : '-',
 color: 'text-emerald-500',
 bg: 'bg-emerald-500'
 },
 ].map((item, i) => {
 const Icon = item.icon;
 return (
 <div key={i} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 p-4 shadow-sm flex items-center gap-4 relative overflow-hidden">
 {/* Alert indicator if abnormal */}
 {(item.color === 'text-red-500') && (
 <div className="absolute top-2 right-2">
 <AlertTriangle className="w-3 h-3 text-red-500" />
 </div>
 )}
 <div className={`w-10 h-10 rounded-xl ${item.bg} flex items-center justify-center`}>
 <Icon className={`w-5 h-5 ${item.color}`} />
 </div>
 <div>
 <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider">{item.label}</p>
 <p className="text-lg font-bold text-slate-900 dark:text-white ">{item.value}</p>
 </div>
 </div>
 );
 })}
 </div>
 </div>

 {/* {t('patient_file.soap_notes')} history */}
 <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 shadow-sm overflow-hidden">
 <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
 <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
 <FileText className="w-4 h-4 text-sky-500" />
 {t('patient_file.soap_notes')}
 </h2>
 <button
 onClick={() => router.push(`/dashboard/patients/${params.id}/soap`)}
 className="flex items-center gap-1.5 text-xs font-semibold text-sky-600 hover:text-sky-500 transition-colors"
 >
 <Plus className="w-3.5 h-3.5" />
 {t('patients.new_note')}
 </button>
 </div>
 <div className="divide-y divide-slate-100">
 {patient.soap_notes && patient.soap_notes.length > 0 ? (
 patient.soap_notes.map((note: any) => (
 <div key={note.id} className="px-6 py-4 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer" onClick={() => router.push(`/dashboard/patients/${params.id}/soap`)}>
 <div className="flex items-center justify-between gap-3">
 <div>
 <p className="text-sm font-medium text-slate-900 dark:text-white ">{note.assessment || t('patient_file.no_assessment_recorded')}</p>
 <p className="text-xs text-slate-400 mt-1">
 {note.doctor ? `Dr. ${note.doctor.first_name} ${note.doctor.last_name}` : t('patients.unknown_doctor')} &middot; {note.created_at ? new Date(note.created_at).toLocaleDateString(lang === 'sq' ? 'sq-AL' : 'en-US') : ''}
 </p>
 </div>
 <button
  type="button"
  onClick={(event) => {
  event.stopPropagation();
  handleDownloadSoapPdf(note);
  }}
  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors"
 >
  <FileDown className="h-3.5 w-3.5" />
  PDF
 </button>
 </div>
 </div>
 ))
          ) : (
            <p className="px-6 py-8 text-center text-xs text-slate-400">
              {t('patients.no_soap_notes')}
            </p>
          )}
        </div>

        {/* Documents upload */}
        <DocumentsSection patientId={params.id} lang={lang} />
      </div>

      <PatientTimeline timeline={timeline} lang={lang} />
    </div>
  );
}


const splitList = (value: string) => value.split('\n').map((item) => item.trim()).filter(Boolean);

function MedicalSummary({ patientId, medicalInfo, activeMedicationCount, onSaved }: { patientId: string; medicalInfo: any; activeMedicationCount: number; onSaved: () => Promise<void> }) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    allergies: '',
    chronic_diseases: '',
    medications: '',
    surgeries: '',
    vaccinations: '',
    family_history: '',
  });

  const openEditor = () => {
    setForm({
      allergies: (medicalInfo.allergies || []).join('\n'),
      chronic_diseases: (medicalInfo.chronic_diseases || []).join('\n'),
      medications: (medicalInfo.medications || []).join('\n'),
      surgeries: (medicalInfo.surgeries || []).join('\n'),
      vaccinations: (medicalInfo.vaccinations || []).join('\n'),
      family_history: medicalInfo.family_history || '',
    });
    setIsOpen(true);
  };

  const saveMedicalInfo = async () => {
    setSaving(true);
    try {
      await apiClient.patch(`/patients/${patientId}/medical-info`, {
        allergies: splitList(form.allergies),
        chronic_diseases: splitList(form.chronic_diseases),
        medications: splitList(form.medications),
        surgeries: splitList(form.surgeries),
        vaccinations: splitList(form.vaccinations),
        family_history: form.family_history.trim(),
      });
      await onSaved();
      toast.success(t('patient_file.summary_updated'));
      setIsOpen(false);
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('patient_file.summary_update_failed'));
    } finally {
      setSaving(false);
    }
  };

  const summaryCards = [
    { icon: ShieldAlert, label: t('patient_file.allergies'), value: (medicalInfo.allergies || []).join(', ') || t('patient_file.none_recorded'), tone: 'text-red-600', bg: 'bg-red-50 dark:bg-red-950/40' },
    { icon: Stethoscope, label: t('patient_file.chronic_conditions'), value: (medicalInfo.chronic_diseases || []).join(', ') || t('patient_file.none_recorded'), tone: 'text-indigo-600', bg: 'bg-indigo-50 dark:bg-indigo-950/40' },
    { icon: Pill, label: t('patient_file.current_medications'), value: (medicalInfo.medications || []).join(', ') || t('patient_file.active_prescriptions', { count: activeMedicationCount }), tone: 'text-violet-600', bg: 'bg-violet-50 dark:bg-violet-950/40' },
    { icon: History, label: t('patient_file.family_history'), value: medicalInfo.family_history || t('patient_file.not_recorded'), tone: 'text-amber-600', bg: 'bg-amber-50 dark:bg-amber-950/40' },
  ];

  return (
    <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between mb-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">{t('patient_file.medical_summary')}</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('patient_file.medical_summary_desc')}</p>
        </div>
        <button onClick={openEditor} className="min-h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-sky-50 px-4 py-2 text-sm font-semibold text-sky-700 hover:bg-sky-100 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-900/60 transition-colors">
          <Edit3 className="h-4 w-4" />
          {t('patient_file.edit_summary')}
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="rounded-2xl border border-slate-100 dark:border-slate-800 p-4">
              <div className={`h-10 w-10 rounded-xl ${card.bg} ${card.tone} flex items-center justify-center mb-3`}>
                <Icon className="h-5 w-5" />
              </div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{card.label}</p>
              <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white line-clamp-3">{card.value}</p>
            </div>
          );
        })}
      </div>
      <Modal isOpen={isOpen} onClose={() => !saving && setIsOpen(false)} title={t('patient_file.edit_medical_summary')} maxWidth="max-w-3xl">
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              ['allergies', t('patient_file.allergies'), t('patient_file.allergy_placeholder')],
              ['chronic_diseases', t('patient_file.chronic_conditions'), t('patient_file.condition_placeholder')],
              ['medications', t('patient_file.current_medications'), t('patient_file.medication_placeholder')],
              ['surgeries', t('patient_file.surgeries'), t('patient_file.surgery_placeholder')],
              ['vaccinations', t('patient_file.vaccinations'), t('patient_file.vaccination_placeholder')],
            ].map(([key, label, placeholder]) => (
              <label key={key} className="block">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</span>
                <textarea value={(form as any)[key]} onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))} placeholder={placeholder} rows={4} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              </label>
            ))}
            <label className="block md:col-span-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('patient_file.family_history')}</span>
              <textarea value={form.family_history} onChange={(e) => setForm((prev) => ({ ...prev, family_history: e.target.value }))} placeholder={t('patient_file.family_history_placeholder')} rows={3} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            </label>
          </div>
          <div className="flex justify-end gap-3 border-t border-slate-100 dark:border-slate-800 pt-4">
            <button onClick={() => setIsOpen(false)} disabled={saving} className="min-h-11 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">{t('common.cancel')}</button>
            <button onClick={saveMedicalInfo} disabled={saving} className="min-h-11 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-60 inline-flex items-center gap-2">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {t('patient_file.save_summary')}
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}

function PatientTimeline({ timeline, lang }: { timeline: any[]; lang: string }) {
  const { t } = useTranslation();
  const formatDate = (value: string) => new Date(value).toLocaleString(lang === 'sq' ? 'sq-AL' : 'en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const typeConfig: Record<string, { icon: any; label: string; color: string; bg: string }> = {
    appointment: { icon: Calendar, label: t('patient_file.timeline_appointment'), color: 'text-sky-600', bg: 'bg-sky-50 dark:bg-sky-950/40' },
    soap_note: { icon: FileText, label: t('patient_file.timeline_clinical_note'), color: 'text-indigo-600', bg: 'bg-indigo-50 dark:bg-indigo-950/40' },
    prescription: { icon: Pill, label: t('patient_file.timeline_prescription'), color: 'text-violet-600', bg: 'bg-violet-50 dark:bg-violet-950/40' },
    invoice: { icon: Receipt, label: t('patient_file.timeline_invoice'), color: 'text-emerald-600', bg: 'bg-emerald-50 dark:bg-emerald-950/40' },
    document: { icon: File, label: t('patient_file.timeline_document'), color: 'text-amber-600', bg: 'bg-amber-50 dark:bg-amber-950/40' },
  };

  return (
    <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
            <Clock className="w-4 h-4 text-sky-500" />
            {t('patient_file.patient_timeline')}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('patient_file.timeline_desc')}</p>
        </div>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('patient_file.events_count', { count: timeline.length })}</span>
      </div>

      {timeline.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <Clock className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-sm font-medium text-slate-900 dark:text-white">{t('patient_file.no_timeline_events')}</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('patient_file.timeline_empty_desc')}</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {timeline.map((event) => {
            const config = typeConfig[event.type] || typeConfig.document;
            const Icon = config.icon;
            return (
              <div key={event.id} className="px-6 py-4 flex gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors">
                <div className={`mt-1 h-10 w-10 rounded-xl ${config.bg} ${config.color} flex items-center justify-center flex-shrink-0`}>
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{event.title}</p>
                    <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {config.label}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 line-clamp-2">{event.description}</p>
                  <p className="mt-2 text-xs text-slate-400">{formatDate(event.occurred_at)}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function DocumentsSection({ patientId, lang }: { patientId: string; lang: string }) {
  const { t } = useTranslation();
  const [docs, setDocs] = useState<any[]>([]);
  const [uploading, setUploading] = useState(false);

  const loadDocs = async () => {
    try {
      const res = await apiClient.get('/documents', { params: { patient_id: patientId } });
      setDocs(res.data?.data || res.data || []);
    } catch (err: any) {
    }
  };

  useEffect(() => { loadDocs(); }, [patientId]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('patient_id', patientId);
      form.append('category', 'OTHER');
      await apiClient.post('/documents', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      loadDocs();
    } catch (err: any) {
    }
    setUploading(false);
    e.target.value = '';
  };

  const handleDelete = async (id: string) => {
    try {
      await apiClient.delete(`/documents/${id}`);
      loadDocs();
    } catch (err: any) {
    }
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wide">{t('patient_file.documents')}</h3>
        <label className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${uploading ? 'bg-slate-100 dark:bg-slate-800 text-slate-400' : 'bg-sky-50 text-sky-600 hover:bg-sky-100'}`}>
          {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
          {t('patient_file.upload')}
          <input type="file" className="hidden" onChange={handleUpload} accept=".jpg,.jpeg,.png,.webp,.pdf" disabled={uploading} />
        </label>
      </div>
      {docs.length === 0 ? (
        <p className="px-6 py-8 text-center text-xs text-slate-400">{t('patient_file.no_documents')}</p>
      ) : (
        <div className="divide-y divide-slate-50">
          {docs.map((doc: any) => (
            <div key={doc.id} className="px-6 py-3 flex items-center justify-between hover:bg-slate-50/50 transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                <File className="w-4 h-4 text-slate-400 flex-shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm text-slate-700 dark:text-slate-300 truncate">{doc.file_name}</p>
                  <p className="text-[10px] text-slate-400">{formatSize(doc.size_bytes)} &middot; {doc.category} &middot; {new Date(doc.created_at).toLocaleDateString(lang === 'sq' ? 'sq-AL' : 'en-US')}</p>
                </div>
              </div>
              <div className="flex gap-1 flex-shrink-0">
                <button
                  onClick={async () => {
                    try {
                      const res = await apiClient.get(`/documents/${doc.id}/download`, { responseType: 'blob' });
                      const url = URL.createObjectURL(res.data);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = doc.file_name;
                      a.click();
                      URL.revokeObjectURL(url);
                    } catch (err: any) {
                    }
                  }}
                  className="p-1.5 rounded-lg hover:bg-sky-50 text-slate-400 hover:text-sky-600 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleDelete(doc.id)}
                  className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
