import { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import {
  bankingApi,
  formatMoneyString,
  type ReportSummaryResponse,
} from '../../lib/bankingApi';

export function AdminReportsView() {
  const [summary, setSummary] = useState<ReportSummaryResponse | null>(null);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [currency, setCurrency] = useState('');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await bankingApi.getReportSummary({
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        currency: currency || undefined,
      });
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate summary report.');
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, currency]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  async function handleExportCsv() {
    setExporting(true);
    setError(null);
    try {
      await bankingApi.downloadTransactionsCsv({
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        currency: currency || undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV export failed.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">From Date</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-9 px-3 rounded bg-[#111827] border border-[#1E293B] text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">To Date</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-9 px-3 rounded bg-[#111827] border border-[#1E293B] text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Currency</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="h-9 px-3 rounded bg-[#111827] border border-[#1E293B] text-xs text-white"
            >
              <option value="">All (USD / EUR / GBP)</option>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
              <option value="GBP">GBP</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => void loadReports()}
            className="h-9 px-3 rounded bg-[#1E293B] text-xs font-semibold text-slate-200 hover:bg-slate-700 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Apply</span>
          </button>
        </div>

        <button
          type="button"
          disabled={exporting}
          onClick={() => void handleExportCsv()}
          className="h-9 px-4 rounded bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white inline-flex items-center gap-2 disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{exporting ? 'Exporting CSV...' : 'Export Transactions CSV'}</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-md bg-red-950/60 border border-red-900/70 text-xs text-red-300">
          {error}
        </div>
      )}

      {summary && (
        <div className="bg-[#111827] border border-[#1E293B] rounded-md overflow-auto">
          <div className="px-4 py-3 border-b border-[#1E293B]">
            <h3 className="text-sm font-semibold text-white">
              Currency-Segregated Financial Report
            </h3>
            <p className="text-[11px] text-slate-400">
              Each currency is aggregated independently from posted PostgreSQL ledger records.
            </p>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#0F172A] border-b border-[#1E293B] text-slate-400">
                <th className="py-2.5 px-4">Currency</th>
                <th className="py-2.5 px-4">Accounts (Act/Frz/Cls)</th>
                <th className="py-2.5 px-4 text-right">Total Customer Balance</th>
                <th className="py-2.5 px-4 text-right">Posted Credits</th>
                <th className="py-2.5 px-4 text-right">Posted Debits</th>
                <th className="py-2.5 px-4 text-right">Customer Transfers</th>
                <th className="py-2.5 px-4 text-right">Tx Status (Post/Pend/Rej)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]">
              {summary.currency_summaries.map((row) => (
                <tr key={row.currency} className="hover:bg-[#0F172A]/60">
                  <td className="py-3 px-4 font-mono font-bold text-[#38BDF8]">{row.currency}</td>
                  <td className="py-3 px-4 font-mono text-slate-300">
                    {row.total_accounts} ({row.active_accounts}/{row.frozen_accounts}/{row.closed_accounts})
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold text-white">
                    {formatMoneyString(row.total_customer_balance, row.currency)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-emerald-400">
                    {formatMoneyString(row.posted_admin_credits_volume, row.currency)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-amber-300">
                    {formatMoneyString(row.posted_admin_debits_volume, row.currency)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-200">
                    {formatMoneyString(row.posted_customer_transfers_volume, row.currency)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-300">
                    {row.posted_count} / {row.pending_count} / {row.rejected_count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
