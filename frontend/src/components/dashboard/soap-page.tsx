'use client';

import { useState, useEffect, use } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import apiClient from '@/lib/api-client';
import { useForm } from 'react-hook-form';
import { ICD10_DATABASE } from '@/lib/icd10-database';
import Breadcrumbs from '@/components/ui/breadcrumbs';
import {
 ArrowLeft,
 Sparkles,
 Heart,
 Thermometer,
 Scale,
 Activity,
 Plus,
 Trash2,
 AlertTriangle,
 CheckCircle,
 HelpCircle,
 FileText,
 Pill,
 Loader2,
 Search,
} from 'lucide-react';



export default function SoapNotePage({ params: paramsPromise }: { params: Promise<{ id: string }> }) {
 const params = use(paramsPromise);
 const { t, i18n } = useTranslation();
 const router = useRouter();
 const lang = i18n.language?.startsWith('sq') ? 'sq' : 'en';

 const form = useForm({
 defaultValues: {
 subjective: '',
 objective: '',
 assessment: '',
 plan: '',
 followUpDate: '',
 }
 });

 const [patient, setPatient] = useState<any>(null);
 const [loadingPatient, setLoadingPatient] = useState(true);
 const [patientError, setPatientError] = useState('');

 const [subjective, setSubjective] = useState('');
 const [objective, setObjective] = useState('');
 const [assessment, setAssessment] = useState('');
 const [plan, setPlan] = useState('');
 const [followUpDate, setFollowUpDate] = useState('');

 // Vitals Fields
 const [weightKg, setWeightKg] = useState('');
 const [heightCm, setHeightCm] = useState('');
 const [systolicBp, setSystolicBp] = useState('');
 const [diastolicBp, setDiastolicBp] = useState('');
 const [heartRate, setHeartRate] = useState('');
 const [bodyTempC, setBodyTempC] = useState('');
 const [oxygenSaturation, setOxygenSaturation] = useState('');

 // ICD-10 Search & Selected Diagnoses
 const [icdSearch, setIcdSearch] = useState('');
 const [selectedDiagnoses, setSelectedDiagnoses] = useState<any[]>([]);

 // Prescriptions List
 const [prescriptions, setPrescriptions] = useState<any[]>([]);
 // Current Prescription item draft
 const [medName, setMedName] = useState('');
 const [activeIng, setActiveIng] = useState('');
 const [dosage, setDosage] = useState('');
 const [frequency, setFrequency] = useState('');
 const [duration, setDuration] = useState('');
 const [instructions, setInstructions] = useState('');

 // AI Assist States
 const [bulletPoints, setBulletPoints] = useState('');
 const [generatingSoap, setGeneratingSoap] = useState(false);
 const [translating, setTranslating] = useState(false);
 const [interactionChecking, setInteractionChecking] = useState(false);
 const [interactionWarnings, setInteractionWarnings] = useState<string[]>([]);
 const [interactionSafe, setInteractionSafe] = useState<boolean | null>(null);

 // Submission Statuses
 const [savingNote, setSavingNote] = useState(false);
 const [soapSuccess, setSoapSuccess] = useState(false);
 const [prescriptionSuccess, setPrescriptionSuccess] = useState(false);
 const [vitalsSuccess, setVitalsSuccess] = useState(false);
 const [errorMsg, setErrorMsg] = useState('');

 // Load patient
 useEffect(() => {
 async function load() {
 try {
 setPatientError('');
 const res = await apiClient.get(`/patients/${params.id}`);
 setPatient(res.data?.data || res.data);
 } catch (err: any) {
 setPatientError(err.response?.data?.message || t('soap.not_found'));
 } finally {
 setLoadingPatient(false);
 }
 }
 load();
 }, [params.id, lang]);

 // Handle AI Generate SOAP from bullet points
 const handleAiGenerateSoap = async () => {
 if (!bulletPoints.trim()) return;
 setGeneratingSoap(true);
 setErrorMsg('');
 try {
 const res = await apiClient.post('/ai/generate-soap', { bullet_points: bulletPoints });
 setSubjective((res.data?.data || res.data).subjective);
 setObjective((res.data?.data || res.data).objective);
 setAssessment((res.data?.data || res.data).assessment);
 setPlan((res.data?.data || res.data).plan);
 } catch (err: any) {
 setErrorMsg(err.response?.data?.message || t('soap.failed_generate'));
 } finally {
 setGeneratingSoap(false);
 }
 };

 // Handle AI Translate Note
 const handleAiTranslate = async (target: 'sq' | 'en') => {
 setTranslating(true);
 setErrorMsg('');
 try {
 const parts = [
 { label: 'S', value: subjective, setter: setSubjective },
 { label: 'O', value: objective, setter: setObjective },
 { label: 'A', value: assessment, setter: setAssessment },
 { label: 'P', value: plan, setter: setPlan },
 ];

 for (const part of parts) {
 if (part.value.trim()) {
 const res = await apiClient.post('/ai/translate', {
 text: part.value,
 target_lang: target,
 patient_name: patient.full_name,
 national_id: patient.national_id,
 phone: patient.phone,
 });
 part.setter((res.data?.data || res.data).translated_text);
 }
 }
 } catch (err: any) {
 setErrorMsg(err.response?.data?.message || t('soap.failed_translate'));
 } finally {
 setTranslating(false);
 }
 };

 // Add prescription item draft to list
 const handleAddMedication = () => {
 if (!medName.trim() || !dosage.trim() || !frequency.trim() || !duration.trim()) return;
 const item = {
 medication_name: medName,
 active_ingredient: activeIng || undefined,
 dosage,
 frequency,
 duration_days: parseInt(duration) || 1,
 instructions: instructions || undefined,
 };
 const updated = [...prescriptions, item];
 setPrescriptions(updated);

 // Reset fields
 setMedName('');
 setActiveIng('');
 setDosage('');
 setFrequency('');
 setDuration('');
 setInstructions('');

 // Trigger AI drug interaction check
 checkDrugInteractions(updated);
 };

 // Remove prescription item
 const handleRemoveMedication = (idx: number) => {
 const updated = prescriptions.filter((_, i) => i !== idx);
 setPrescriptions(updated);
 checkDrugInteractions(updated);
 };

 // AI drug-drug interaction check
 const checkDrugInteractions = async (medsList: any[]) => {
 if (medsList.length === 0) {
 setInteractionWarnings([]);
 setInteractionSafe(null);
 return;
 }
 setInteractionChecking(true);
 try {
 const names = medsList.map((m) => m.medication_name);
 const res = await apiClient.post('/ai/check-prescriptions', { medications: names });
 setInteractionWarnings(res.data.warnings || []);
 setInteractionSafe(res.data.safe);
  } catch (err) {
  } finally {
 setInteractionChecking(false);
 }
 };

 // Save Vitals, SOAP note, and Prescription
 const handleSaveEMRCard = async () => {
 setErrorMsg('');
 if (!subjective.trim() || !objective.trim() || !assessment.trim() || !plan.trim()) {
 setErrorMsg(t('soap.all_fields_required'));
 return;
 }
 setSavingNote(true);
 let soapId = '';

 try {
 // 1. Save vital signs if filled
 if (weightKg || heightCm || systolicBp || diastolicBp || heartRate || bodyTempC || oxygenSaturation) {
 await apiClient.post(`/patients/${params.id}/vitals`, {
 weight_kg: weightKg ? parseFloat(weightKg) : undefined,
 height_cm: heightCm ? parseFloat(heightCm) : undefined,
 systolic_bp: systolicBp ? parseInt(systolicBp) : undefined,
 diastolic_bp: diastolicBp ? parseInt(diastolicBp) : undefined,
 heart_rate: heartRate ? parseInt(heartRate) : undefined,
 body_temp_c: bodyTempC ? parseFloat(bodyTempC) : undefined,
 oxygen_saturation: oxygenSaturation ? parseInt(oxygenSaturation) : undefined,
 });
 setVitalsSuccess(true);
 }

 // 2. Save SOAP Note
 const soapRes = await apiClient.post('/emr/soap', {
 patient_id: params.id,
 subjective,
 objective,
 assessment,
 plan,
 follow_up_date: followUpDate || undefined,
 diagnoses: selectedDiagnoses.map((d) => ({
 icd10_code: d.code,
 description: d.description,
 })),
 });
 soapId = soapRes.data.id;
 setSoapSuccess(true);

 // 3. Save prescription if items exist
 if (prescriptions.length > 0) {
 await apiClient.post('/prescriptions', {
 patient_id: params.id,
 soap_note_id: soapId,
 items: prescriptions,
 });
 setPrescriptionSuccess(true);
 }

 // Show success, wait 1.5s, then redirect back to patient details
 setTimeout(() => {
 router.push(`/dashboard/patients/${params.id}`);
 }, 1500);

 } catch (err: any) {
 setErrorMsg(err.response?.data?.message || t('soap.failed_save'));
 setSavingNote(false);
 }
 };

 // Search filter for ICD-10 list
 const filteredIcd = ICD10_DATABASE.filter(
 (item) =>
 item.code.toLowerCase().includes(icdSearch.toLowerCase()) ||
 item.description.toLowerCase().includes(icdSearch.toLowerCase()) ||
 item.descriptionSq.toLowerCase().includes(icdSearch.toLowerCase())
 );

 const addDiagnosis = (item: any) => {
 if (selectedDiagnoses.some((d) => d.code === item.code)) return;
 setSelectedDiagnoses([...selectedDiagnoses, item]);
 setIcdSearch('');
 };

 const removeDiagnosis = (code: string) => {
 setSelectedDiagnoses(selectedDiagnoses.filter((d) => d.code !== code));
 };

 if (loadingPatient) {
 return (
 <div className="flex h-64 items-center justify-center">
 <Loader2 className="w-8 h-8 text-sky-600 animate-spin" />
 </div>
 );
 }

 if (patientError || !patient) {
 return (
 <div className="rounded-2xl border border-red-500 bg-red-50 p-8 text-center">
 <p className="text-red-600 font-medium">{patientError || t('soap.not_loaded')}</p>
 <button onClick={() => router.push('/dashboard/patients')} className="mt-4 text-sm text-sky-600 hover:underline">
 {t('patients.back_to_patients')}
 </button>
 </div>
 );
 }

 <Breadcrumbs items={[{label: "Patients", href: "/dashboard/patients"}, {label: "SOAP"}]} />
 return (
 <div className="space-y-6 max-w-7xl mx-auto">
 {/* Back & Title */}
 <div className="flex items-center gap-3">
 <button
 onClick={() => router.push(`/dashboard/patients/${params.id}`)}
 className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/60 hover:bg-slate-100 transition-colors"
 >
 <ArrowLeft className="w-4 h-4 text-slate-500 dark:text-slate-400" />
 </button>
 <div>
 <h1 className="text-2xl font-bold text-slate-900 dark:text-white uppercase tracking-tight">
 {t('patient_file.soap_editor')}
 </h1>
 <p className="text-xs text-slate-500 dark:text-slate-400">
 {t('soap.title')}:{' '}
 <strong className="text-slate-700 dark:text-slate-300">{patient.full_name}</strong>
 </p>
 </div>
 </div>

 {/* Patient Mini Banner */}
 <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 p-4 shadow-sm flex flex-wrap gap-x-8 gap-y-2 text-xs">
 <span className="text-slate-500 dark:text-slate-400">
 {t('patient_file.national_id')}:{' '}
 <strong className="text-slate-900 dark:text-white ">{patient.national_id}</strong>
 </span>
 <span className="text-slate-500 dark:text-slate-400">
 {t('patient_file.dob')}:{' '}
 <strong className="text-slate-900 dark:text-white ">{patient.date_of_birth?.split('T')[0] || patient.dob}</strong>
 </span>
 <span className="text-slate-500 dark:text-slate-400">
 {t('patient_file.gender')}:{' '}
 <strong className="text-slate-900 dark:text-white ">{patient.gender}</strong>
 </span>
 <span className="text-slate-500 dark:text-slate-400">
 {t('patient_file.allergies')}:{' '}
 <strong className="text-red-500 font-semibold">
 {patient.medical_info?.allergies?.join(', ') || patient.allergies?.join(', ') || t('common.none')}
 </strong>
 </span>
 </div>

 {errorMsg && (
 <div className="bg-red-50 border border-red-500 text-red-600 p-4 rounded-xl text-sm font-medium flex items-center gap-2">
 <AlertTriangle className="w-4 h-4 flex-shrink-0" />
 <span>{errorMsg}</span>
 </div>
 )}

 {soapSuccess && (
 <div className="bg-emerald-500 border border-emerald-500 text-emerald-600 p-4 rounded-xl text-sm font-medium flex flex-col gap-2">
 <div className="flex items-center gap-2">
 <CheckCircle className="w-5 h-5 flex-shrink-0" />
 <span className="font-bold">SUKSES: Te dhenat u ruajten me sukses</span>
 </div>
 <p className="text-xs text-slate-500 dark:text-slate-400 pl-7">
 {vitalsSuccess && '✓ Shenjat vitale u regjistruan.'}{' '}
 {soapSuccess && '✓ Kartela EMR SOAP u krijua.'}{' '}
 {prescriptionSuccess && '✓ Receta digjitale u nënshkrua me sukses.'}
 </p>
 </div>
 )}

 {/* Main Grid: EMR Editor Left, AI Help Right */}
 <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
 
 {/* Left Side - EMR Editor */}
 <div className="lg:col-span-2 space-y-6">
 
 {/* Section 1: Objective Vitals Logging */}
 <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 p-5 shadow-sm space-y-4">
 <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
 <Activity className="w-4 h-4 text-sky-500" />
 {t('soap.vitals_entry')}
 </h2>
 <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
 <div>
 <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
 {t('soap.weight_kg')}
 </label>
 <input
 type="number"
 step="0.1"
 value={weightKg}
 onChange={(e) => setWeightKg(e.target.value)}
 placeholder="75.5"
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>

 <div>
 <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
 {t('soap.height_cm')}
 </label>
 <input
 type="number"
 value={heightCm}
 onChange={(e) => setHeightCm(e.target.value)}
 placeholder="178"
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>

 <div>
 <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
 SYS / DIA (mmHg)
 </label>
 <div className="flex items-center gap-1">
 <input
 type="number"
 value={systolicBp}
 onChange={(e) => setSystolicBp(e.target.value)}
 placeholder="120"
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-2 text-sm text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 text-center"
 />
 <span className="text-slate-400">/</span>
 <input
 type="number"
 value={diastolicBp}
 onChange={(e) => setDiastolicBp(e.target.value)}
 placeholder="80"
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-2 text-sm text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 text-center"
 />
 </div>
 </div>

 <div>
 <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
 {t('soap.pulse_bpm')}
 </label>
 <input
 type="number"
 value={heartRate}
 onChange={(e) => setHeartRate(e.target.value)}
 placeholder="72"
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>

 <div>
 <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
 {t('soap.temp_c')}
 </label>
 <input
 type="number"
 step="0.1"
 value={bodyTempC}
 onChange={(e) => setBodyTempC(e.target.value)}
 placeholder="36.6"
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>

 <div>
 <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
 SpO2 (%)
 </label>
 <input
 type="number"
 value={oxygenSaturation}
 onChange={(e) => setOxygenSaturation(e.target.value)}
 placeholder="98"
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>
 </div>
 </div>

 {/* Section 2: SOAP Text Fields */}
 <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 p-5 shadow-sm space-y-4">
 <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
 <FileText className="w-4 h-4 text-sky-500" />
 {t('patient_file.soap_editor')}
 </h2>

 {/* Subjective */}
 <div>
 <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
 {t('patient_file.subjective')}
 </label>
 <textarea
 rows={3}
 value={subjective}
 onChange={(e) => setSubjective(e.target.value)}
 placeholder={t('soap.subjective_placeholder')}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-3 text-sm text-slate-700 dark:text-slate-300 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>

 {/* Objective */}
 <div>
 <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
 {t('patient_file.objective')}
 </label>
 <textarea
 rows={3}
 value={objective}
 onChange={(e) => setObjective(e.target.value)}
 placeholder={t('soap.objective_placeholder')}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-3 text-sm text-slate-700 dark:text-slate-300 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>

 {/* Assessment & ICD-10 lookup */}
 <div className="space-y-3">
 <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-0">
 {t('patient_file.assessment')}
 </label>

 {/* ICD-10 Search Input */}
 <div className="relative">
 <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
 <input
 type="text"
 value={icdSearch}
 onChange={(e) => setIcdSearch(e.target.value)}
 placeholder={t('soap.search_icd10')}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 pl-10 pr-4 py-2.5 text-sm text-slate-700 dark:text-slate-300 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
 />

 {icdSearch.trim().length > 0 && (
 <div className="absolute left-0 right-0 mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-50 max-h-60 overflow-y-auto">
 {filteredIcd.length === 0 ? (
 <p className="p-3 text-xs text-slate-500 dark:text-slate-400 text-center">
 {t('soap.no_codes_found')}
 </p>
 ) : (
 filteredIcd.map((item) => (
 <button
 key={item.code}
 type="button"
 onClick={() => addDiagnosis(item)}
 className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 flex justify-between gap-4 border-b border-slate-100"
 >
 <span className="font-semibold text-sky-600 ">{item.code}</span>
 <span className="flex-1 truncate">{lang === 'sq' ? item.descriptionSq : item.description}</span>
 </button>
 ))
 )}
 </div>
 )}
 </div>

 {/* Selected diagnoses badges list */}
 {selectedDiagnoses.length > 0 && (
 <div className="flex flex-wrap gap-2 py-1">
 {selectedDiagnoses.map((diag) => (
 <span
 key={diag.code}
 className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-sky-500 text-sky-600 border border-indigo-500"
 >
 <strong className="font-mono">{diag.code}:</strong>
 <span>{lang === 'sq' ? diag.descriptionSq : diag.description}</span>
 <button
 type="button"
 onClick={() => removeDiagnosis(diag.code)}
 className="text-sky-400 hover:text-sky-600 transition-colors ml-0.5"
 >
 <Trash2 className="w-3.5 h-3.5" />
 </button>
 </span>
 ))}
 </div>
 )}

 <textarea
 rows={3}
 value={assessment}
 onChange={(e) => setAssessment(e.target.value)}
 placeholder={t('soap.assessment_placeholder')}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-3 text-sm text-slate-700 dark:text-slate-300 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>

 {/* Plan */}
 <div>
 <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
 {t('patient_file.plan')}
 </label>
 <textarea
 rows={3}
 value={plan}
 onChange={(e) => setPlan(e.target.value)}
 placeholder={t('soap.plan_placeholder')}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-3 text-sm text-slate-700 dark:text-slate-300 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>

 {/* Follow Up Date */}
 <div className="w-full sm:w-64">
 <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
 {t('soap.follow_up_date')}
 </label>
 <input
 type="date"
 value={followUpDate}
 onChange={(e) => setFollowUpDate(e.target.value)}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>
 </div>

 {/* Section 3: Prescription Composer */}
 <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 p-5 shadow-sm space-y-4">
 <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
 <Pill className="w-4 h-4 text-sky-500" />
 {t('soap.prescription_composer')}
 </h2>

 {/* Medication drafting form */}
 <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 ">
 <div>
 <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">
 {t('soap.medication_name')}
 </label>
 <input
 type="text"
 value={medName}
 onChange={(e) => setMedName(e.target.value)}
 placeholder={t('soap.medication_name_placeholder')}
 className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-300 focus:ring-2 focus:ring-sky-500 focus:outline-none"
 />
 </div>

 <div>
 <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">
 {t('soap.active_ingredient')}
 </label>
 <input
 type="text"
 value={activeIng}
 onChange={(e) => setActiveIng(e.target.value)}
 placeholder={t('soap.active_ingredient_placeholder')}
 className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-300 focus:ring-2 focus:ring-sky-500 focus:outline-none"
 />
 </div>

 <div>
 <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">
 {t('soap.dosage')}
 </label>
 <input
 type="text"
 value={dosage}
 onChange={(e) => setDosage(e.target.value)}
 placeholder={t('soap.dosage_placeholder')}
 className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-300 focus:ring-2 focus:ring-sky-500 focus:outline-none"
 />
 </div>

 <div>
 <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">
 {t('soap.frequency')}
 </label>
 <input
 type="text"
 value={frequency}
 onChange={(e) => setFrequency(e.target.value)}
 placeholder={t('soap.frequency_placeholder')}
 className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-300 focus:ring-2 focus:ring-sky-500 focus:outline-none"
 />
 </div>

 <div>
 <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">
 {t('soap.duration_days')}
 </label>
 <input
 type="number"
 value={duration}
 onChange={(e) => setDuration(e.target.value)}
 placeholder={t('soap.duration_placeholder')}
 className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-300 focus:ring-2 focus:ring-sky-500 focus:outline-none"
 />
 </div>

 <div>
 <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">
 {t('soap.usage_instructions')}
 </label>
 <input
 type="text"
 value={instructions}
 onChange={(e) => setInstructions(e.target.value)}
 placeholder={t('soap.instructions_placeholder')}
 className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-300 focus:ring-2 focus:ring-sky-500 focus:outline-none"
 />
 </div>

 <div className="sm:col-span-3 flex justify-end pt-2">
 <button
 type="button"
 onClick={handleAddMedication}
 disabled={!medName || !dosage || !frequency || !duration}
 className="flex items-center gap-1.5 text-xs font-semibold px-4 py-2 bg-sky-500 hover:bg-sky-500 disabled:opacity-50 text-white rounded-xl transition-all shadow-sm"
 >
 <Plus className="w-3.5 h-3.5" />
 {t('soap.add_to_prescription')}
 </button>
 </div>
 </div>

 {/* Prescriptions List Table */}
 {prescriptions.length > 0 && (
 <div className="overflow-x-auto rounded-xl border border-slate-200/60 ">
 <table className="w-full text-sm text-left">
 <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 text-xs uppercase">
 <tr>
 <th className="px-4 py-2.5">{t('soap.medication')}</th>
 <th className="px-4 py-2.5">{t('soap.dose_freq')}</th>
 <th className="px-4 py-2.5">{t('soap.duration')}</th>
 <th className="px-4 py-2.5 text-right"></th>
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-100">
 {prescriptions.map((m, idx) => (
 <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800">
 <td className="px-4 py-3">
 <p className="font-semibold text-slate-900 dark:text-white ">{m.medication_name}</p>
 {m.active_ingredient && <p className="text-[10px] text-slate-400 font-mono">({m.active_ingredient})</p>}
 </td>
 <td className="px-4 py-3">
 <p className="text-slate-700 dark:text-slate-300">{m.dosage}</p>
 <p className="text-xs text-slate-400">{m.frequency}</p>
 </td>
 <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
 {m.duration_days} {t('soap.days')}
 </td>
 <td className="px-4 py-3 text-right">
 <button
 type="button"
 onClick={() => handleRemoveMedication(idx)}
 className="text-red-500 hover:text-red-600 p-1.5 rounded-lg hover:bg-red-50 transition-colors"
 aria-label={t('soap.remove_medication', 'Remove medication')}
 title={t('soap.remove_medication', 'Remove medication')}
 >
 <Trash2 className="w-4 h-4" />
 </button>
 </td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>
 )}
 </div>

 {/* Submit Button */}
 <div className="flex justify-end gap-4">
 <button
 onClick={() => router.push(`/dashboard/patients/${params.id}`)}
 className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
 >
 {t('common.cancel')}
 </button>
 <button
 onClick={handleSaveEMRCard}
 disabled={savingNote || !subjective.trim() || !objective.trim() || !assessment.trim() || !plan.trim()}
 className="flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-sky-500 to-teal-500 text-white rounded-xl text-sm font-bold shadow-lg shadow-indigo-500 hover:shadow-indigo-500 transition-all duration-300 disabled:opacity-50"
 >
 {savingNote ? (
 <>
 <Loader2 className="w-4 h-4 animate-spin" />
 {t('common.loading_saving')}
 </>
 ) : (
 <>
 <CheckCircle className="w-4 h-4" />
 {t('patient_file.save_emr')}
 </>
 )}
 </button>
 </div>

 </div>

 {/* Right Side - AI Helper Panel */}
 <div className="space-y-6">
 
 {/* AI Bullet to SOAP generator */}
 <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 p-5 shadow-sm space-y-4 relative overflow-hidden">
 <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-br from-indigo-500 to-purple-600 opacity-5 rounded-bl-full" />
 <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
 <Sparkles className="w-4 h-4 text-purple-500" />
 {t('soap.bullet_generator')}
 </h2>
 <p className="text-xs text-slate-400">
 {t('soap.bullet_desc')}
 </p>
 <textarea
 rows={4}
 value={bulletPoints}
 onChange={(e) => setBulletPoints(e.target.value)}
 placeholder={t('soap.bullet_example')}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-300 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500"
 />
 <button
 onClick={handleAiGenerateSoap}
 disabled={generatingSoap || !bulletPoints.trim()}
 className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white py-2.5 rounded-xl text-xs font-bold shadow-md shadow-indigo-500 hover:shadow-indigo-500 disabled:opacity-50 transition-all duration-300"
 >
 {generatingSoap ? (
 <>
 <Loader2 className="w-4 h-4 animate-spin" />
 {t('common.loading_generating')}
 </>
 ) : (
 <>
 <Sparkles className="w-3.5 h-3.5" />
 {t('soap.generate_btn')}
 </>
 )}
 </button>
 </div>

 {/* AI Translation Support */}
 <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 p-5 shadow-sm space-y-4">
 <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
 <HelpCircle className="w-4 h-4 text-sky-500" />
 {t('patient_file.translation_support')}
 </h2>
 <p className="text-xs text-slate-400">
 {t('soap.translate_desc')}
 </p>
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <button
 type="button"
 onClick={() => handleAiTranslate('en')}
 disabled={translating || (!subjective && !objective && !assessment && !plan)}
 className="flex items-center justify-center gap-1.5 px-3 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-semibold disabled:opacity-50 transition-colors"
 >
 {translating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
 🇬🇧 English
 </button>
 <button
 type="button"
 onClick={() => handleAiTranslate('sq')}
 disabled={translating || (!subjective && !objective && !assessment && !plan)}
 className="flex items-center justify-center gap-1.5 px-3 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-semibold disabled:opacity-50 transition-colors"
 >
 {translating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
 🇦🇱 Shqip
 </button>
 </div>
 </div>

 {/* Drug interaction warning banner */}
 <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 p-5 shadow-sm space-y-4">
 <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
 <AlertTriangle className="w-4 h-4 text-amber-500" />
 {t('soap.drug_interactions')}
 </h2>
 
 {interactionChecking && (
 <div className="flex items-center gap-2 text-xs text-slate-400 py-2">
 <Loader2 className="w-4 h-4 animate-spin text-sky-500" />
 <span>{t('common.loading_verifying')}</span>
 </div>
 )}

 {!interactionChecking && interactionWarnings.length > 0 && (
 <div className="space-y-2.5">
 {interactionWarnings.map((warn, idx) => (
 <div key={idx} className="bg-red-50 border border-red-500 text-red-600 p-3 rounded-xl text-xs flex gap-2">
 <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
 <span>{warn}</span>
 </div>
 ))}
 </div>
 )}

 {!interactionChecking && interactionSafe === true && (
 <div className="bg-emerald-500 border border-emerald-500 text-emerald-600 p-3 rounded-xl text-xs flex items-center gap-2">
 <CheckCircle className="w-4 h-4 flex-shrink-0" />
 <span>{t('soap.no_interactions')}</span>
 </div>
 )}

 {prescriptions.length === 0 && (
 <p className="text-xs text-slate-500 dark:text-slate-400">
 {t('soap.interactions_hint')}
 </p>
 )}
 </div>

 </div>

 </div>
 </div>
 );
}
