import { useCallback, useEffect, useState } from 'react';
import { Search, ShieldAlert } from 'lucide-react';
import { bankingApi, type AuditLogRecord, type BankRole } from '../../lib/bankingApi';

interface AdminAuditLogsViewProps {
  role: BankRole;
}

export function AdminAuditLogsView({ role }: AdminAuditLogsViewProps) {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [search, setSearch] = useState('');
  const [targetType, setTargetType] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canViewAudit = role === 'auditor' || role === 'operations_admin' || role === 'super_admin';

  const loadLogs = useCallback(async () => {
    if (!canViewAudit) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await bankingApi.listAuditLogs({
        search: search.trim() || undefined,
        target_type: targetType || undefined,
      });
      setLogs(res.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [canViewAudit, search, targetType]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  if (!canViewAudit) {
    return (
      <div className="flex-1 p-6">
        <div className="max-w-lg bg-[#111827] border border-[#1E293B] rounded-md p-6 space-y-2">
          <div className="flex items-center gap-2 text-amber-300 text-sm font-semibold">
            <ShieldAlert className="w-4 h-4" aria-hidden="true" />
            <span>Audit Access Restricted</span>
          </div>
          <p className="text-xs text-slate-400">
            Immutable audit logs are accessible only to Auditors, Operations Administrators, and the Client Super Administrator.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 p-4 sm:p-6 space-y-4 overflow-hidden">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative w-full sm:w-72">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search action, actor email, target..."
            className="w-full h-9 pl-9 pr-3 rounded-md bg-[#111827] border border-[#1E293B] text-xs text-white"
          />
        </div>
        <select
          aria-label="Filter by target entity"
          value={targetType}
          onChange={(e) => setTargetType(e.target.value)}
          className="h-9 px-3 rounded-md bg-[#111827] border border-[#1E293B] text-xs text-white"
        >
          <option value="">All Entities</option>
          <option value="Transaction">Transaction</option>
          <option value="BankAccount">BankAccount</option>
          <option value="CustomerProfile">CustomerProfile</option>
          <option value="User">User / Staff</option>
        </select>
      </div>

      {error && (
        <div className="p-3 rounded-md bg-red-950/60 border border-red-900/70 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="flex-1 bg-[#111827] border border-[#1E293B] rounded-md overflow-auto">
        {loading ? (
          <div className="p-6 text-xs text-slate-400">Loading immutable audit trail...</div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">No audit records found.</div>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#0F172A] border-b border-[#1E293B] text-slate-400">
                <th className="py-2.5 px-4">Timestamp (UTC)</th>
                <th className="py-2.5 px-4">Actor</th>
                <th className="py-2.5 px-4">Action</th>
                <th className="py-2.5 px-4">Target</th>
                <th className="py-2.5 px-4">Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B]">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-[#0F172A]/60 align-top">
                  <td className="py-2.5 px-4 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <p className="font-mono text-white">{log.actor_email || 'system'}</p>
                    <p className="text-[11px] text-slate-400">{log.actor_role}</p>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#38BDF8] whitespace-nowrap">
                    {log.action}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-300 whitespace-nowrap">
                    {log.target_type} · {log.target_id.slice(0, 8)}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-slate-400 max-w-md break-all">
                    {JSON.stringify(log.metadata)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
