import { useEffect, useState } from 'react';
import { CheckCircle2, ServerCrash } from 'lucide-react';
import {
  bankingApi,
  getBankingApiBaseUrl,
  type AuthUserSummary,
} from '../../lib/bankingApi';

interface AdminSettingsViewProps {
  authUser: AuthUserSummary;
}

export function AdminSettingsView({ authUser }: AdminSettingsViewProps) {
  const [healthStatus, setHealthStatus] = useState<'checking' | 'ok' | 'error'>('checking');
  const [healthMessage, setHealthMessage] = useState('');

  useEffect(() => {
    let active = true;
    bankingApi
      .checkHealth()
      .then((res) => {
        if (!active) return;
        setHealthStatus('ok');
        setHealthMessage(`${res.service} · Simulation Mode: ${res.simulation ? 'Enabled' : 'No'}`);
      })
      .catch((err) => {
        if (!active) return;
        setHealthStatus('error');
        setHealthMessage(err instanceof Error ? err.message : 'API unreachable.');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 max-w-4xl">
      <div className="bg-[#111827] border border-[#1E293B] rounded-md p-5 space-y-3">
        <h2 className="text-sm font-semibold text-white">Authenticated Staff Session</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <p className="text-slate-400">Name</p>
            <p className="text-white font-semibold mt-0.5">{authUser.full_name || '—'}</p>
          </div>
          <div>
            <p className="text-slate-400">Email</p>
            <p className="font-mono text-white mt-0.5">{authUser.email}</p>
          </div>
          <div>
            <p className="text-slate-400">Assigned Banking Role</p>
            <p className="text-[#38BDF8] font-semibold mt-0.5">{authUser.role_display}</p>
          </div>
          <div>
            <p className="text-slate-400">Django API Endpoint</p>
            <p className="font-mono text-slate-200 mt-0.5">{getBankingApiBaseUrl()}</p>
          </div>
        </div>
      </div>

      <div className="bg-[#111827] border border-[#1E293B] rounded-md p-5 space-y-3">
        <h2 className="text-sm font-semibold text-white">Backend Connectivity Diagnostics</h2>
        {healthStatus === 'checking' ? (
          <p className="text-xs text-slate-400">Checking Django REST API health...</p>
        ) : healthStatus === 'ok' ? (
          <div className="flex items-center gap-2 text-xs text-emerald-400">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{healthMessage}</span>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-red-300">
            <ServerCrash className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{healthMessage}</span>
          </div>
        )}
      </div>

      <div className="bg-[#111827] border border-[#1E293B] rounded-md p-5 space-y-2 text-xs text-slate-400">
        <h2 className="text-sm font-semibold text-white">Academic Simulation Controls</h2>
        <p className="leading-relaxed">
          Cytitrustfund Bank Plc is an academic software engineering simulation. Supported currencies are restricted to USD, EUR, and GBP. Balances derive strictly from immutable double-entry PostgreSQL ledger records, and financial adjustments enforce maker-checker separation between initiation and approval.
        </p>
      </div>
    </div>
  );
}
