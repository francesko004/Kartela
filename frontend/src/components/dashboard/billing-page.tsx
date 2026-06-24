'use client';

import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import apiClient from '@/lib/api-client';
import { toast } from '@/store/use-toast-store';
import Breadcrumbs from '@/components/ui/breadcrumbs';
import ConfirmDialog from '@/components/ui/confirm-dialog';
import {
  Receipt,
  Plus,
  Trash2,
  CheckCircle,
  ExternalLink,
  Loader2,
  User,
  Activity,
  CreditCard,
  Banknote,
  DollarSign,
  AlertCircle,
  Download,
  Printer,
} from 'lucide-react';

export default function BillingPage() {
 const { t, i18n } = useTranslation();
 const lang = i18n.language?.startsWith('sq') ? 'sq' : 'en';

 const [patients, setPatients] = useState<any[]>([]);
 const [invoices, setInvoices] = useState<any[]>([]);
 const [loadingInvoices, setLoadingInvoices] = useState(true);
 const [statusFilter, setStatusFilter] = useState<'ALL' | 'PAID' | 'VOIDED' | 'DRAFT'>('ALL');

 // Form states
 const [selectedPatientId, setSelectedPatientId] = useState('');
 const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'CARD' | 'BANK_TRANSFER'>('CASH');

 // Item list builders
  const [items, setItems] = useState<any[]>([]);
 const [itemName, setItemName] = useState('');
 const [itemQty, setItemQty] = useState('1');
 const [itemPrice, setItemPrice] = useState('');

 // Fiskalizimi Result States
 const [fiscalizing, setFiscalizing] = useState(false);
 const [fiscalSuccess, setFiscalSuccess] = useState(false);
 const [nslfCode, setNslfCode] = useState('');
 const [nivfCode, setNivfCode] = useState('');
 const [verificationUrl, setVerificationUrl] = useState('');
 const [invoiceNum, setInvoiceNum] = useState('');
 const [invoiceTotal, setInvoiceTotal] = useState(0);
 const [fiscalInvoiceId, setFiscalInvoiceId] = useState('');

 // Status/Error
 const [errorMsg, setErrorMsg] = useState('');
 const [draftSuccess, setDraftSuccess] = useState(false);
 const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingThermal, setDownloadingThermal] = useState(false);
 const [voidingId, setVoidingId] = useState<string | null>(null);
 const [voidConfirmId, setVoidConfirmId] = useState<string | null>(null);

 const handleVoid = async (id: string) => {
   try {
     setVoidingId(id);
     setErrorMsg('');
     await apiClient.post(`/billing/invoices/${id}/void`);
     toast.success(t('billing_desk.void_success', 'Invoice voided successfully'));
     setVoidConfirmId(null);
     
     const iRes = await apiClient.get('/billing/invoices');
     setInvoices(iRes.data?.data || iRes.data || []);
   } catch (err: any) {
     setErrorMsg(err.response?.data?.message || t('billing_desk.failed_void'));
   } finally {
     setVoidingId(null);
   }
 };

 // Fetch initial data
 useEffect(() => {
 async function loadData() {
 try {
 const pRes = await apiClient.get('/patients');
 setPatients(pRes.data?.data || pRes.data || []);
 } catch (err) {
 setErrorMsg(t('billing_desk.failed_load_patients'));
 setPatients([]);
 }

 try {
 const iRes = await apiClient.get('/billing/invoices');
 setInvoices(iRes.data?.data || iRes.data || []);
 } catch (err) {
 setErrorMsg(t('billing_desk.failed_load_invoices'));
 setInvoices([]);
 } finally {
 setLoadingInvoices(false);
 }
 }
 loadData();
 }, []);

 // Recalculate invoice details
 const subtotal = items.reduce((acc, curr) => acc + curr.quantity * curr.unit_price, 0);
 const vatAmount = 0.0; // medical exempt
 const grandTotal = subtotal + vatAmount;

 const filteredInvoices = invoices.filter((inv) => {
   if (statusFilter === 'ALL') return true;
   if (statusFilter === 'VOIDED') return inv.fiscal_code?.startsWith('VOID_');
   if (statusFilter === 'DRAFT') return inv.status === 'DRAFT';
   return inv.status === statusFilter && !inv.fiscal_code?.startsWith('VOID_');
 });

 // Add Item to Builder
 const handleAddItem = () => {
 if (!itemName.trim() || !itemPrice.trim()) return;
 setItems([
 ...items,
 {
 service_name: itemName,
 quantity: parseInt(itemQty) || 1,
 unit_price: parseFloat(itemPrice) || 0,
 },
 ]);
 setItemName('');
 setItemQty('1');
 setItemPrice('');
 };

 // Remove Item from Builder
 const handleRemoveItem = (idx: number) => {
 setItems(items.filter((_, i) => i !== idx));
 };

 // Download Invoice PDF
 const handleDownloadPdf = async (invoiceId: string) => {
   setDownloadingPdf(true);
   try {
     const response = await apiClient.get(`/billing/invoices/${invoiceId}/pdf`, {
       responseType: 'blob',
     });
     const blob = new Blob([response.data], { type: 'application/pdf' });
     const url = window.URL.createObjectURL(blob);
     // Use programmatic anchor download instead of window.open to avoid
     // popup blockers and ensure the file is downloaded rather than previewed.
     const link = document.createElement('a');
     link.href = url;
     link.download = `invoice-${invoiceId}.pdf`;
     document.body.appendChild(link);
     link.click();
     document.body.removeChild(link);
     // Revoke after a short delay — the download has already started.
     setTimeout(() => window.URL.revokeObjectURL(url), 5000);
   } catch (err: any) {
     setErrorMsg(err.response?.data?.message || t('billing_desk.failed_download_pdf'));
   } finally {
     setDownloadingPdf(false);
   }
 };

 // Download Thermal Receipt (80mm)
 const handleDownloadThermal = async (invoiceId: string) => {
   setDownloadingThermal(true);
   try {
     const response = await apiClient.get(`/billing/invoices/${invoiceId}/receipt?format=thermal`, {
       responseType: 'blob',
     });
     const blob = new Blob([response.data], { type: 'application/pdf' });
     const url = window.URL.createObjectURL(blob);
     const link = document.createElement('a');
     link.href = url;
     link.download = `receipt-${invoiceId}.pdf`;
     document.body.appendChild(link);
     link.click();
     document.body.removeChild(link);
     setTimeout(() => window.URL.revokeObjectURL(url), 5000);
   } catch (err: any) {
     setErrorMsg(err.response?.data?.message || t('billing_desk.failed_download_pdf'));
   } finally {
   setDownloadingThermal(false);
  }
 };

 // Submit and Fiscalize invoice
 const handleFiscalize = async () => {
 if (!selectedPatientId) {
 setErrorMsg(t('billing_desk.select_patient_error'));
 return;
 }
 if (items.length === 0) {
 setErrorMsg(t('billing_desk.need_one_item'));
 return;
 }

 setFiscalizing(true);
 setErrorMsg('');
 setFiscalSuccess(false);

 try {
 // 1. Create invoice in DRAFT state
 const draftRes = await apiClient.post('/billing/invoices', {
 patient_id: selectedPatientId,
 items,
 payment_method: paymentMethod,
 });

 const draftInvoiceId = draftRes.data.id;

 // 2. Perform local fiscalization transaction
 const fiscalRes = await apiClient.post(`/billing/invoices/${draftInvoiceId}/fiscalize`, {
 payment_method: paymentMethod,
 });

 // Update success states
 setFiscalSuccess(true);
 setNslfCode(fiscalRes.data.fiscal_code); // NSLF
 setNivfCode(fiscalRes.data.nivf); // NIVF
 setVerificationUrl(fiscalRes.data.verification_url);
 setInvoiceNum(fiscalRes.data.invoice_number);
 setInvoiceTotal(fiscalRes.data.grand_total);
 setFiscalInvoiceId(draftInvoiceId);

 // Refresh invoice list
 try {
 const iRes = await apiClient.get('/billing/invoices');
 setInvoices(iRes.data?.data || iRes.data || []);
 } catch (err) {
 setErrorMsg(t('billing_desk.refresh_error'));
 }

 // Reset invoice builder form
 setSelectedPatientId('');
 setItems([]);

 } catch (err: any) {
 setErrorMsg(err.response?.data?.message || 'Fiscalization transaction failed.');
 } finally {
 setFiscalizing(false);
 }
 };

 <Breadcrumbs items={[{label: "Billing"}]} />
 return (
 <div className="space-y-6 max-w-7xl mx-auto">
  <ConfirmDialog
   isOpen={Boolean(voidConfirmId)}
   onClose={() => setVoidConfirmId(null)}
   onConfirm={() => voidConfirmId && handleVoid(voidConfirmId)}
   title={t('billing_desk.void_invoice_title', 'Void invoice')}
   message={t('billing_desk.void_confirm', 'Are you sure you want to void this invoice? A negative correction invoice will be generated and declared to the DPT.')}
   confirmLabel={t('billing_desk.void', 'Void')}
   cancelLabel={t('common.cancel', 'Cancel')}
   loading={Boolean(voidingId)}
  />
 {/* Title */}
 <div>
 <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 uppercase tracking-tight">
 {t('nav.billing')}
 </h1>
 <p className="text-xs text-slate-500 dark:text-slate-400">
 {t('billing_desk.page_subtitle')}
 </p>
 </div>

 {errorMsg && (
 <div className="bg-red-50 dark:bg-red-950/20 border border-red-500 text-red-600 dark:text-red-400 p-4 rounded-xl text-sm font-medium flex items-center gap-2">
 <AlertCircle className="w-4 h-4 flex-shrink-0" />
 <span>{errorMsg}</span>
 </div>
 )}

 {/* Fiscal Success Panel */}
 {fiscalSuccess && (
 <div className="bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 p-6 rounded-2xl space-y-4 shadow-sm relative overflow-hidden">
 <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/5 rounded-full blur-2xl" />
 
 <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-emerald-500/15 pb-4">
 <div className="flex items-center gap-2.5">
 <CheckCircle className="w-6 h-6 text-emerald-500" />
 <div>
 <h3 className="font-bold text-sm uppercase tracking-wide">{t('billing_desk.fiscal_success')}</h3>
 <p className="text-xs text-slate-400 mt-0.5">{t('billing_desk.invoice_declared')}</p>
 </div>
 </div>
 <button
  onClick={() => handleDownloadPdf(fiscalInvoiceId)}
  disabled={downloadingPdf}
  className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-sm transition-all disabled:opacity-50"
  >
  {downloadingPdf ? (
   <Loader2 className="w-3.5 h-3.5 animate-spin" />
  ) : (
   <Download className="w-3.5 h-3.5" />
  )}
  {t('billing_desk.print_invoice')}
  </button>
 </div>

 <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
 <div>
 <p className="text-slate-400 dark:text-slate-500 uppercase tracking-wider text-[10px] font-semibold">{t('billing_desk.invoice_number')}</p>
 <p className="font-mono text-sm font-bold text-slate-800 dark:text-slate-200 mt-0.5">{invoiceNum}</p>
 </div>
 <div>
 <p className="text-slate-400 dark:text-slate-500 uppercase tracking-wider text-[10px] font-semibold">{t('billing_desk.total')}</p>
 <p className="font-mono text-sm font-bold text-slate-800 dark:text-slate-200 mt-0.5">Lek {invoiceTotal.toLocaleString()}</p>
 </div>
 <div>
 <p className="text-slate-400 dark:text-slate-500 uppercase tracking-wider text-[10px] font-semibold">{t('billing_desk.payment_method_label')}</p>
 <p className="font-mono text-sm font-bold text-slate-800 dark:text-slate-200 mt-0.5">{paymentMethod}</p>
 </div>
 </div>

 <div className="pt-2 space-y-2 text-xs border-t border-emerald-500/15">
 <div>
 <p className="text-slate-400 dark:text-slate-500 font-semibold">{t('billing_desk.nslf')} (NSLF / Issuer UUID):</p>
 <p className="font-mono text-[10px] bg-slate-900 dark:bg-black p-2 rounded-lg text-slate-400 select-all overflow-x-auto">{nslfCode}</p>
 </div>
 <div>
 <p className="text-slate-400 dark:text-slate-500 font-semibold">NIVF (Invoice Hash):</p>
 <p className="font-mono text-[10px] bg-slate-900 dark:bg-black p-2 rounded-lg text-slate-400 select-all overflow-x-auto">{nivfCode}</p>
 </div>
 <div>
 <p className="text-slate-400 dark:text-slate-500 font-semibold">{t('billing_desk.verify_url')} (DPT Verification Portal):</p>
 <a
 href={verificationUrl}
 target="_blank"
 rel="noreferrer"
 className="inline-flex items-center gap-1 text-sky-500 hover:text-sky-400 hover:underline font-mono text-[10px] break-all mt-1"
 >
 {verificationUrl}
 <ExternalLink className="w-3 h-3 flex-shrink-0" />
 </a>
 </div>
 </div>
 </div>
 )}

 {/* Main Content Layout */}
 <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
 
 {/* Left 2 Columns - Invoice Creator Form */}
 <div className="lg:col-span-2 space-y-6">
 <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 dark:border-white/5 p-5 shadow-sm space-y-5">
 <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2">
 <Receipt className="w-4 h-4 text-sky-500" />
 {t('billing_desk.title')}
 </h2>

 {/* Patient Selection */}
 <div className="w-full sm:w-80">
 <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
 {t('billing_desk.select_patient')}
 </label>
 <select
 value={selectedPatientId}
 onChange={(e) => setSelectedPatientId(e.target.value)}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-white/10 px-4 py-2.5 text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500"
 >
 <option value="">{t('billing_desk.select_patient_placeholder')}</option>
 {patients.map((p) => (
 <option key={p.id} value={p.id} className="dark:bg-slate-900">
 {p.full_name} ({p.national_id})
 </option>
 ))}
 </select>
 </div>

 {/* Invoicing items draft builder */}
 <div className="space-y-3">
 <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
 {t('billing_desk.add_items')}
 </h3>
 
 <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
 <div className="sm:col-span-2">
 <input
 type="text"
 value={itemName}
 onChange={(e) => setItemName(e.target.value)}
 placeholder={t('billing_desk.service_name_placeholder')}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-white/10 px-4 py-2.5 text-sm text-slate-700 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>
 <div>
 <input
 type="number"
 value={itemPrice}
 onChange={(e) => setItemPrice(e.target.value)}
 placeholder={t('billing_desk.price_lek')}
 className="w-full rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-white/10 px-4 py-2.5 text-sm text-slate-700 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
 />
 </div>
 <button
 type="button"
 onClick={handleAddItem}
 disabled={!itemName.trim() || !itemPrice}
 className="flex items-center justify-center gap-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold py-2.5 transition-colors disabled:opacity-50"
 >
 <Plus className="w-4 h-4" />
 {t('billing_desk.add_item_btn')}
 </button>
 </div>
 </div>

 {/* Added Items List */}
 {items.length > 0 ? (
 <div className="overflow-x-auto rounded-xl border border-slate-200/60 dark:border-white/5">
 <table className="w-full text-sm text-left">
 <thead className="bg-slate-50 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 text-xs uppercase">
 <tr>
 <th className="px-4 py-2.5">{t('billing_desk.service_item')}</th>
 <th className="px-4 py-2.5 text-center">{t('billing_desk.qty')}</th>
 <th className="px-4 py-2.5 text-right">{t('billing_desk.unit_price')}</th>
 <th className="px-4 py-2.5 text-right">{t('billing_desk.total')}</th>
 <th className="px-4 py-2.5"></th>
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-100 dark:divide-white/5">
 {items.map((it, idx) => (
 <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/20">
 <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">{it.service_name}</td>
 <td className="px-4 py-3 text-center text-slate-600 dark:text-slate-300">{it.quantity}</td>
 <td className="px-4 py-3 text-right text-slate-600 dark:text-slate-300">Lek {it.unit_price.toLocaleString()}</td>
 <td className="px-4 py-3 text-right font-semibold text-slate-900 dark:text-slate-100">Lek {(it.quantity * it.unit_price).toLocaleString()}</td>
 <td className="px-4 py-3 text-center">
 <button
 type="button"
 onClick={() => handleRemoveItem(idx)}
 className="text-red-500 hover:text-red-600 p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
 >
 <Trash2 className="w-4 h-4" />
 </button>
 </td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>
 ) : (
 <p className="text-xs text-slate-400 dark:text-slate-500 py-4 text-center">
 {t('billing_desk.no_items')}
 </p>
 )}

 {/* Calculations Breakdown */}
 <div className="border-t border-slate-100 dark:border-white/5 pt-4 space-y-2 text-sm text-right">
 <div className="flex justify-between sm:justify-end gap-12 text-slate-500 dark:text-slate-400">
 <span>{t('billing_desk.subtotal')}:</span>
 <span className="font-mono text-slate-900 dark:text-slate-100">Lek {subtotal.toLocaleString()}</span>
 </div>
 <div className="flex justify-between sm:justify-end gap-12 text-slate-500 dark:text-slate-400">
 <span>{t('billing_desk.vat_rate')}:</span>
 <span className="font-mono text-slate-900 dark:text-slate-100">0.0%</span>
 </div>
 <div className="flex justify-between sm:justify-end gap-12 text-lg font-bold text-slate-900 dark:text-slate-100 pt-2 border-t border-slate-100 dark:border-white/5">
 <span>{t('billing_desk.grand_total')}:</span>
 <span className="font-mono text-emerald-500 dark:text-emerald-400">Lek {grandTotal.toLocaleString()}</span>
 </div>
 </div>

 {/* Invoicing Action Footer */}
 <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-t border-slate-100 dark:border-white/5 pt-4">
 
 {/* Payment Method radios */}
 <div className="space-y-1.5">
 <span className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">{t('billing_desk.payment_method')}</span>
 <div className="flex items-center gap-3">
 {[
 { key: 'CASH', label: t('billing_desk.cash'), icon: Banknote },
 { key: 'CARD', label: t('billing_desk.card'), icon: CreditCard },
 { key: 'BANK_TRANSFER', label: t('billing_desk.bank'), icon: DollarSign },
 ].map((method) => {
 const Icon = method.icon;
 const isSelected = paymentMethod === method.key;
 return (
 <button
 key={method.key}
 type="button"
 onClick={() => setPaymentMethod(method.key as any)}
 className={`
 flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all duration-200
 ${isSelected 
 ? 'bg-sky-500/10 text-sky-500 border-sky-500/30 shadow-sm'
 : 'bg-white dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-slate-800'
 }
 `}
 >
 <Icon className="w-3.5 h-3.5" />
 {method.label}
 </button>
 );
 })}
 </div>
 </div>

 {/* Fiscalization Declaring Button */}
 <button
 onClick={handleFiscalize}
 disabled={fiscalizing || !selectedPatientId || items.length === 0}
 className="flex items-center gap-2 bg-gradient-to-r from-sky-500 to-teal-500 hover:from-indigo-500 hover:to-emerald-500 text-white px-6 py-3 rounded-xl text-xs font-bold shadow-lg shadow-indigo-500 hover:shadow-indigo-500 transition-all duration-300 disabled:opacity-50 w-full sm:w-auto justify-center"
 >
 {fiscalizing ? (
 <>
 <Loader2 className="w-4 h-4 animate-spin" />
 {t('common.loading_contacting_dpt')}
 </>
 ) : (
 <>
 <CheckCircle className="w-4 h-4" />
 {t('billing_desk.fiscalize_btn')}
 </>
 )}
 </button>
 </div>
 </div>
 </div>

 {/* Right 1 Column - Invoices Registry */}
 <div className="space-y-6">
 <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/60 dark:border-white/5 p-5 shadow-sm space-y-4">
 <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2">
 <Receipt className="w-4 h-4 text-emerald-500" />
 {t('billing_desk.invoices_registry')}
 </h2>

 {/* Filter Tabs */}
 <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-800/40 rounded-xl">
    {[
      { key: 'ALL', label: t('billing_desk.filter_all', 'All') },
      { key: 'PAID', label: t('billing_desk.filter_paid', 'Paid') },
      { key: 'VOIDED', label: t('billing_desk.filter_voided', 'Voided') },
      { key: 'DRAFT', label: t('billing_desk.filter_draft', 'Draft') },
    ].map((tab) => {
      const isSelected = statusFilter === tab.key;
      return (
        <button
          key={tab.key}
          type="button"
          onClick={() => setStatusFilter(tab.key as any)}
          className={`
            flex-1 py-1 text-[10px] font-bold rounded-lg uppercase tracking-wider transition-all duration-200
            ${isSelected 
              ? 'bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 shadow-sm'
              : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
            }
          `}
        >
          {tab.label}
        </button>
      );
    })}
  </div>
 
 {loadingInvoices ? (
 <div className="flex justify-center py-6">
 <Loader2 className="w-6 h-6 text-sky-500 animate-spin" />
 </div>
 ) : filteredInvoices.length === 0 ? (
 <p className="text-xs text-slate-400 dark:text-slate-500 py-4 text-center">
 {t('billing_desk.no_invoices')}
 </p>
 ) : (
 <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
 {filteredInvoices.map((inv) => (
 <div
 key={inv.id}
 className="p-3.5 rounded-xl border border-slate-100 dark:border-white/5 hover:border-slate-200 dark:hover:border-white/10 bg-slate-50 dark:bg-slate-800/20 space-y-2 cursor-pointer transition-all"
 >
 <div className="flex items-center justify-between text-xs">
 <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
 {inv.invoice_number || 'DRAFT'}
 </span>
 <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${
   inv.fiscal_code?.startsWith('VOID_')
     ? 'bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-400'
     : inv.status === 'PAID'
     ? 'bg-emerald-500/10 text-emerald-500'
     : 'bg-amber-500/10 text-amber-500'
 }`}>
   {inv.fiscal_code?.startsWith('VOID_') ? 'VOIDED' : inv.status}
 </span>
 </div>

 <div className="text-xs">
 <p className="font-semibold text-slate-700 dark:text-slate-300">{inv.patient?.full_name}</p>
 <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
 {new Date(inv.created_at).toLocaleDateString(lang === 'sq' ? 'sq-AL' : 'en-US')}
 </p>
 </div>

 <div className="flex justify-between items-center text-xs pt-1.5 border-t border-slate-100 dark:border-white/5">
  <span className="text-slate-400 dark:text-slate-500">{t('billing_desk.total')}:</span>
  <span className="font-mono font-bold text-slate-800 dark:text-slate-200">Lek {inv.grand_total.toLocaleString()}</span>
 </div>

  {inv.fiscal_code && (
   <div className="text-[9px] font-mono text-slate-400 dark:text-slate-500 break-all select-all pt-1 bg-slate-900/5 dark:bg-white/5 p-1.5 rounded-lg">
   NSLF: {inv.fiscal_code.slice(0, 18)}...
   </div>
  )}

  <div className="flex gap-2 mt-2">
    <button
     onClick={() => handleDownloadPdf(inv.id)}
     disabled={downloadingPdf}
     className="flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-[10px] font-semibold transition-all disabled:opacity-50"
    >
     {downloadingPdf ? (
      <Loader2 className="w-3 h-3 animate-spin" />
     ) : (
      <Download className="w-3 h-3" />
     )}
     PDF
    </button>

    {inv.fiscal_code && !inv.fiscal_code.startsWith('VOID_') && (
     <button
      onClick={() => handleDownloadThermal(inv.id)}
      disabled={downloadingThermal}
      className="flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 bg-sky-50 dark:bg-sky-950/20 hover:bg-sky-100 dark:hover:bg-sky-900/30 text-sky-600 dark:text-sky-400 border border-sky-100 dark:border-sky-900/30 rounded-xl text-[10px] font-semibold transition-all disabled:opacity-50"
     >
      {downloadingThermal ? (
       <Loader2 className="w-3 h-3 animate-spin" />
      ) : (
       <Printer className="w-3 h-3" />
      )}
      80mm
     </button>
    )}

    {inv.status === 'PAID' && inv.grand_total > 0 && (!inv.fiscal_code || !inv.fiscal_code.startsWith('VOID_')) && (
      <button
       onClick={() => setVoidConfirmId(inv.id)}
       disabled={voidingId === inv.id}
       className="flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 bg-red-50 dark:bg-red-950/20 hover:bg-red-100 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400 border border-red-100 dark:border-red-900/30 rounded-xl text-[10px] font-semibold transition-all disabled:opacity-50"
      >
       {voidingId === inv.id ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
       ) : (
        <Trash2 className="w-3 h-3" />
       )}
       {t('billing_desk.void')}
      </button>
    )}
  </div>
  </div>
  ))}
  </div>
  )}
  </div>
  </div>
  </div>
  </div>
  );
}
