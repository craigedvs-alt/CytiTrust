import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  RefreshCw,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import {
  bankingApi,
  formatMoneyString,
  type AdminTransactionRecord,
  type ReportSummaryResponse,
} from '../../lib/bankingApi';

interface AdminDashboardViewProps {
  onNavigate: (moduleId: string) => void;
}

export function AdminDashboardView({ onNavigate }: AdminDashboardViewProps) {
  const [summary, setSummary] = useState<ReportSummaryResponse | null>(null);
  const [recentTx, setRecentTx] = useState<AdminTransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadDashboard() {
    setLoading(true);
    setError(null);
    try {
      const [rep, txs] = await Promise.all([
        bankingApi.getReportSummary(),
        bankingApi.listAdminTransactions({ page: 1 }),
      ]);
      setSummary(rep);
      setRecentTx(txs.results.slice(0, 6));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
  }, []);

  if (loading && !summary) {
    return (
      <div className="flex-1 p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-md bg-[#111827] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Institutional Overview</h2>
          <p className="text-xs text-slate-400">
            Live balances and ledger volumes grouped separately across USD, EUR, and GBP.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadDashboard()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-200 bg-[#111827] border border-[#1E293B] rounded-md hover:bg-[#1E293B] disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-md bg-red-950/50 border border-red-900/70 text-xs text-red-300 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {summary && (
        <>
          {/* Core Operational Counters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#111827] border border-[#1E293B] rounded-md p-4">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                <span>Registered Customers</span>
                <Users className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
              </div>
              <p className="text-2xl font-bold font-mono tabular-nums text-white">
                {summary.customers.total}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                {summary.customers.active} active · {summary.customers.inactive} inactive
              </p>
            </div>

            <div className="bg-[#111827] border border-[#1E293B] rounded-md p-4">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                <span>Customer Accounts</span>
                <Wallet className="w-4 h-4 text-[#C5A46D]" aria-hidden="true" />
              </div>
              <p className="text-2xl font-bold font-mono tabular-nums text-white">
                {summary.accounts.total}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                {summary.accounts.active} active · {summary.accounts.frozen} frozen ·{' '}
                {summary.accounts.closed} closed
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('approvals')}
              className="text-left bg-[#111827] border border-[#1E293B] hover:border-amber-500/40 rounded-md p-4 transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                <span>Pending Approvals</span>
                <Clock className="w-4 h-4 text-amber-400" aria-hidden="true" />
              </div>
              <p className="text-2xl font-bold font-mono tabular-nums text-amber-300">
                {summary.transactions.pending}
              </p>
              <p className="text-[11px] text-slate-400 mt-1 inline-flex items-center gap-1">
                <span>Open approval queue</span>
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </p>
            </button>

            <div className="bg-[#111827] border border-[#1E293B] rounded-md p-4">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                <span>Posted Ledger Entries</span>
                <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              </div>
              <p className="text-2xl font-bold font-mono tabular-nums text-emerald-400">
                {summary.transactions.posted}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                {summary.transactions.rejected} rejected · {summary.transactions.reversed} reversed
              </p>
            </div>
          </div>

          {/* Strictly Segregated Currency Totals */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-400 mb-3">
              Segregated Holdings by Currency (Never Combined)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {summary.currency_summaries.map((cur) => (
                <div
                  key={cur.currency}
                  className="bg-[#111827] border border-[#1E293B] rounded-md p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">
                      {cur.currency} Holdings
                    </span>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#0B111A] border border-[#1E293B] text-[#38BDF8]">
                      {cur.currency}
                    </span>
                  </div>
                  <p className="text-xl font-bold font-mono tabular-nums text-white">
                    {formatMoneyString(cur.total_customer_balance, cur.currency)}
                  </p>
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#1E293B] text-[11px] text-slate-400">
                    <div>
                      Accounts:{' '}
                      <span className="text-slate-200 font-mono">{cur.total_accounts}</span>
                    </div>
                    <div>
                      Pending:{' '}
                      <span className="text-amber-300 font-mono">{cur.pending_count}</span>
                    </div>
                    <div>
                      Credits:{' '}
                      <span className="text-emerald-400 font-mono">
                        {formatMoneyString(cur.posted_admin_credits_volume, cur.currency)}
                      </span>
                    </div>
                    <div>
                      Debits:{' '}
                      <span className="text-slate-200 font-mono">
                        {formatMoneyString(cur.posted_admin_debits_volume, cur.currency)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Transactions */}
          <div className="bg-[#111827] border border-[#1E293B] rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E293B] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Recent Ledger Activity</h3>
              <button
                type="button"
                onClick={() => onNavigate('transactions')}
                className="text-xs font-semibold text-[#38BDF8] hover:text-white"
              >
                View All Transactions →
              </button>
            </div>
            {recentTx.length === 0 ? (
              <div className="p-6 text-xs text-slate-400 text-center">
                No transactions recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#0F172A] border-b border-[#1E293B] text-slate-400">
                      <th className="py-2.5 px-4">Reference</th>
                      <th className="py-2.5 px-4">Type</th>
                      <th className="py-2.5 px-4">Flow</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B]">
                    {recentTx.map((tx) => (
                      <tr key={tx.id} className="hover:bg-[#0F172A]/60">
                        <td className="py-2.5 px-4 font-mono text-white whitespace-nowrap">
                          {tx.reference}
                        </td>
                        <td className="py-2.5 px-4 text-slate-300 whitespace-nowrap">
                          {tx.transaction_type_display}
                        </td>
                        <td className="py-2.5 px-4 text-slate-300">
                          <span className="font-mono text-slate-400">
                            {tx.source_account_number}
                          </span>{' '}
                          →{' '}
                          <span className="font-mono text-slate-200">
                            {tx.destination_account_number}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              tx.status === 'posted'
                                ? 'text-emerald-400'
                                : tx.status === 'pending'
                                  ? 'text-amber-300'
                                  : tx.status === 'rejected' || tx.status === 'failed'
                                    ? 'text-red-400'
                                    : 'text-slate-400'
                            }`}
                          >
                            {tx.status_display}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-white whitespace-nowrap">
                          {formatMoneyString(tx.amount, tx.currency)} {tx.currency}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
