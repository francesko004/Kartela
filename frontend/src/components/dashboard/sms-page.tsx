'use client';

import { useState, useEffect, Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import apiClient from '@/lib/api-client';
import { useSessionStore } from '@/store/use-session-store';
import { toast } from '@/store/use-toast-store';
import {
  MessageSquare,
  CheckCircle,
  XCircle,
  Clock,
  Loader2,
  AlertCircle,
  Send,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { AlertBanner, MetricCard, PageHeader, PageShell, SectionCard } from '@/components/dashboard/pro-shell';

interface SmsStats {
  total: number;
  delivered: number;
  failed: number;
  pending: number;
}

interface SmsLog {
  id: string;
  phone: string;
  message: string;
  status: 'PENDING' | 'SENT' | 'DELIVERED' | 'FAILED';
  provider: string;
  created_at: string;
}

interface SmsLogsResponse {
  data: SmsLog[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

const STATUS_STYLES: Record<string, string> = {
  PENDING: 'bg-yellow-100 text-yellow-700',
  SENT: 'bg-blue-100 text-blue-700',
  DELIVERED: 'bg-emerald-100 text-emerald-700',
  FAILED: 'bg-red-100 text-red-700',
};

const MAX_MESSAGE_LENGTH = 1600;

export default function SmsPage() {
  const { t } = useTranslation();
  const { user } = useSessionStore();
  const [stats, setStats] = useState<SmsStats>({ total: 0, delivered: 0, failed: 0, pending: 0 });
  const [statsLoading, setStatsLoading] = useState(true);
  const [logs, setLogs] = useState<SmsLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [limit] = useState(20);
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchStats();
  }, []);

  useEffect(() => {
    fetchLogs();
  }, [page]);

  async function fetchStats() {
    try {
      setStatsLoading(true);
      const res = await apiClient.get('/sms/stats');
      const d = res.data;
      setStats({
        total: d.total ?? 0,
        delivered: d.by_status?.DELIVERED ?? d.delivered ?? 0,
        failed: d.by_status?.FAILED ?? d.failed ?? 0,
        pending: d.by_status?.PENDING ?? d.pending ?? 0,
      });
    } catch {
      // Stats endpoint may not be available yet
    } finally {
      setStatsLoading(false);
    }
  }

  async function fetchLogs() {
    try {
      setLogsLoading(true);
      const res = await apiClient.get('/sms/logs', { params: { page, limit } });
      const body: SmsLogsResponse = res.data;
      setLogs(body.data);
      setTotalPages(body.totalPages || 1);
    } catch {
      setLogs([]);
    } finally {
      setLogsLoading(false);
    }
  }

  function validatePhone(value: string): boolean {
    return /^\+[1-9]\d{6,14}$/.test(value);
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (!validatePhone(phone)) {
      setError(t('sms.invalid_phone', 'Phone must be in E.164 format (e.g. +355691234567)'));
      return;
    }

    if (message.trim().length === 0) {
      setError(t('sms.empty_message', 'Message cannot be empty'));
      return;
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      setError(t('sms.message_too_long', `Message must be ${MAX_MESSAGE_LENGTH} characters or less`));
      return;
    }

    try {
      setSending(true);
      await apiClient.post('/sms/send', { phone, message: message.trim() });
      toast.success(t('sms.send_success', 'SMS sent successfully'));
      setPhone('');
      setMessage('');
      fetchLogs();
      fetchStats();
    } catch (err: any) {
      const msg = err.response?.data?.message || t('sms.send_failed', 'Failed to send SMS');
      toast.error(msg);
      setError(msg);
    } finally {
      setSending(false);
    }
  }

  const statCards = [
    { key: 'total', label: t('sms.total_sent', 'Total Sent'), value: stats.total, icon: MessageSquare, color: 'bg-blue-500', bg: 'bg-blue-50' },
    { key: 'delivered', label: t('sms.delivered', 'Delivered'), value: stats.delivered, icon: CheckCircle, color: 'bg-emerald-500', bg: 'bg-emerald-50' },
    { key: 'failed', label: t('sms.failed', 'Failed'), value: stats.failed, icon: XCircle, color: 'bg-red-500', bg: 'bg-red-50' },
    { key: 'pending', label: t('sms.pending', 'Pending'), value: stats.pending, icon: Clock, color: 'bg-yellow-500', bg: 'bg-yellow-50' },
  ];

  return (
    <PageShell>
      <PageHeader
        title={t('sms.title', 'SMS Management')}
        description={t('sms.subtitle', 'Send SMS messages and view history')}
        eyebrow={t('sms.messaging_center', 'Messaging center')}
      />

      {error && (
        <AlertBanner>
          <span className="inline-flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" />{error}</span>
        </AlertBanner>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <MetricCard
              key={card.key}
              label={card.label}
              value={statsLoading ? <Loader2 className="h-5 w-5 animate-spin text-slate-300" /> : (card.value ?? 0).toLocaleString()}
              icon={Icon}
              tone={card.key === 'delivered' ? 'emerald' : card.key === 'failed' ? 'rose' : card.key === 'pending' ? 'amber' : 'sky'}
            />
          );
        })}
      </div>

      {/* Send SMS Form */}
      <SectionCard title={t('sms.send_sms', 'Send SMS')} icon={Send}>
        <form onSubmit={handleSend} className="space-y-4 max-w-lg">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              {t('sms.phone', 'Phone Number')}
            </label>
            <input
              type="tel"
              placeholder="+355691234567"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="pro-input w-full"
            />
            <p className="mt-1 text-xs text-slate-400">{t('sms.phone_hint', 'E.164 format, e.g. +355691234567')}</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              {t('sms.message', 'Message')}
            </label>
            <textarea
              rows={4}
              maxLength={MAX_MESSAGE_LENGTH}
              placeholder={t('sms.message_placeholder', 'Type your message...')}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="pro-input w-full resize-none"
            />
            <p className="mt-1 text-xs text-slate-400 text-right">
              {message.length}/{MAX_MESSAGE_LENGTH}
            </p>
          </div>
          <button
            type="submit"
            disabled={sending}
            className="pro-button-primary disabled:opacity-50"
          >
            {sending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('sms.sending', 'Sending...')}
              </>
            ) : (
              <>
                <Send className="h-4 w-4" />
                {t('sms.send_btn', 'Send')}
              </>
            )}
          </button>
        </form>
      </SectionCard>

      {/* SMS Logs Table */}
      <SectionCard className="p-0">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-900">
            <MessageSquare className="h-4 w-4 text-sky-600" />
            {t('sms.history', 'SMS History')}
          </h2>
        </div>

        {logsLoading ? (
          <div className="flex h-40 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-sky-600" />
          </div>
        ) : logs.length === 0 ? (
          <div className="flex h-40 items-center justify-center text-sm text-slate-400">
            {t('sms.no_logs', 'No SMS logs found')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">{t('sms.col_phone', 'Phone')}</th>
                  <th className="px-5 py-3">{t('sms.col_message', 'Message')}</th>
                  <th className="px-5 py-3">{t('sms.col_status', 'Status')}</th>
                  <th className="px-5 py-3">{t('sms.col_provider', 'Provider')}</th>
                  <th className="px-5 py-3">{t('sms.col_date', 'Date')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <Fragment key={log.id}>
                    <tr
                      className="cursor-pointer transition hover:bg-slate-50"
                      onClick={() => setExpandedRow(expandedRow === log.id ? null : log.id)}
                    >
                      <td className="px-5 py-3 font-medium text-slate-900">{log.phone}</td>
                      <td className="px-5 py-3 text-slate-600 max-w-[200px] truncate">
                        {log.message.length > 50 ? log.message.slice(0, 50) + '...' : log.message}
                      </td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-semibold ${STATUS_STYLES[log.status] || 'bg-slate-100 text-slate-600'}`}>
                          {log.status}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-slate-500">{log.provider || '-'}</td>
                      <td className="px-5 py-3 text-slate-500">
                        {new Date(log.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-5 py-3">
                        {expandedRow === log.id ? (
                          <ChevronUp className="h-4 w-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-slate-400" />
                        )}
                      </td>
                    </tr>
                    {expandedRow === log.id && (
                      <tr>
                        <td colSpan={6} className="px-5 py-4 bg-slate-50">
                          <p className="text-sm font-medium text-slate-700 mb-1">{t('sms.full_message', 'Full Message:')}</p>
                          <p className="text-sm text-slate-600 whitespace-pre-wrap">{log.message}</p>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3">
            <p className="text-xs text-slate-500">
              {t('sms.page_info', 'Page {{page}} of {{total}}', { page, total: totalPages })}
            </p>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-30"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </SectionCard>
    </PageShell>
  );
}
