import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Database,
  FileText,
  HardDrive,
  RefreshCw,
  Search,
  ShieldCheck,
  Timer,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  fetchIntegrationsStatus,
  getAppSessionToken,
  type IntegrationsStatusResponse,
} from '../../lib/cloudflareClient';
import {
  fetchAdminApplications,
  fetchAdminDocumentBlobUrl,
  updateAdminApplicationStatus,
  updateAdminVerificationTimer,
  type ApplicationStatus,
  type OnboardingApplication,
  type OnboardingAuditEntry,
} from '../../lib/onboardingApi';
import { formatBytes, formatDurationLabel } from '../../data/internationalData';
import { HorizontalScrollRow } from '../HorizontalScrollRow';

const TIMER_PRESETS = [
  { label: '30 seconds', seconds: 30 },
  { label: '1 minute', seconds: 60 },
  { label: '5 minutes', seconds: 300 },
  { label: '1 hour', seconds: 3600 },
  { label: '6 hours', seconds: 21600 },
];

const STATUS_FILTERS: Array<'ALL' | ApplicationStatus> = [
  'ALL',
  'VERIFICATION PENDING',
  'UNDER REVIEW',
  'APPROVED',
  'REJECTED',
  'APPLICATION STARTED',
];

export function OnboardingAdminView() {
  const { user } = useAuth();

  const [applications, setApplications] = useState<OnboardingApplication[]>([]);
  const [auditLogs, setAuditLogs] = useState<OnboardingAuditEntry[]>([]);
  const [bucketLabel, setBucketLabel] = useState('FILES_BUCKET (Cloudflare R2)');
  const [integrations, setIntegrations] = useState<IntegrationsStatusResponse['integrations'] | null>(null);

  const [timerSeconds, setTimerSeconds] = useState(21600);
  const [customSecondsInput, setCustomSecondsInput] = useState('21600');
  const [recalculatePending, setRecalculatePending] = useState(true);
  const [timerSaving, setTimerSaving] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ApplicationStatus>('ALL');
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState('');
  const [statusUpdating, setStatusUpdating] = useState(false);

  const [docPreviews, setDocPreviews] = useState<{ front: string | null; back: string | null }>({
    front: null,
    back: null,
  });

  const loadData = useCallback(async () => {
    const token = getAppSessionToken();
    if (!user || !token) return;
    setError(null);
    try {
      const [data, intStatus] = await Promise.all([
        fetchAdminApplications(token),
        fetchIntegrationsStatus().catch(() => null),
      ]);
      setApplications(data.applications);
      setAuditLogs(data.auditLogs);
      if (data.bucketLabel) setBucketLabel(data.bucketLabel);
      if (intStatus) setIntegrations(intStatus.integrations);
      setTimerSeconds(data.settings.verificationDurationSeconds);
      setCustomSecondsInput(String(data.settings.verificationDurationSeconds));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load onboarding records.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadData();
    const poll = window.setInterval(() => void loadData(), 15000);
    return () => window.clearInterval(poll);
  }, [loadData]);

  const selectedApp = useMemo(
    () => applications.find((a) => a.appId === selectedAppId) ?? null,
    [applications, selectedAppId]
  );

  const activeAppId = selectedApp?.appId ?? null;
  const selectedStatusNote = selectedApp?.statusNote ?? '';
  const selectedFrontAt = selectedApp?.kyc?.frontDoc?.uploadedAt ?? null;
  const selectedBackAt = selectedApp?.kyc?.backDoc?.uploadedAt ?? null;

  useEffect(() => {
    setStatusNote(selectedStatusNote);
  }, [activeAppId, selectedStatusNote]);

  useEffect(() => {
    let active = true;
    const urls: string[] = [];
    setDocPreviews({ front: null, back: null });

    async function loadDocs() {
      const token = getAppSessionToken();
      if (!token || !activeAppId) return;
      if (selectedFrontAt === null && selectedBackAt === null) return;
      const sides: Array<{ side: 'front' | 'back'; present: boolean }> = [
        { side: 'front', present: selectedFrontAt !== null },
        { side: 'back', present: selectedBackAt !== null },
      ];
      for (const { side, present } of sides) {
        if (!present) continue;
        try {
          const url = await fetchAdminDocumentBlobUrl(token, activeAppId, side);
          if (active) {
            urls.push(url);
            setDocPreviews((prev) => ({ ...prev, [side]: url }));
          } else {
            URL.revokeObjectURL(url);
          }
        } catch {
          // ignore unavailable previews
        }
      }
    }

    void loadDocs();
    return () => {
      active = false;
      for (const u of urls) URL.revokeObjectURL(u);
    };
  }, [activeAppId, selectedFrontAt, selectedBackAt]);

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return applications.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.appId.toLowerCase().includes(q) ||
        a.fullName.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.countryOfResidence.toLowerCase().includes(q)
      );
    });
  }, [applications, searchQuery, statusFilter]);

  const storageStats = useMemo(() => {
    let documents = 0;
    let pending = 0;
    let approved = 0;
    for (const a of applications) {
      if (a.kyc?.frontDoc) documents += 1;
      if (a.kyc?.backDoc) documents += 1;
      if (a.status === 'APPROVED') approved += 1;
      else if (a.status === 'VERIFICATION PENDING' || a.status === 'UNDER REVIEW') pending += 1;
    }
    return { documents, pending, approved };
  }, [applications]);

  async function handleSaveTimer(secondsToSave: number) {
    const token = getAppSessionToken();
    if (!token) return;
    setError(null);
    setNotice(null);
    setTimerSaving(true);
    try {
      const res = await updateAdminVerificationTimer(token, {
        verificationDurationSeconds: secondsToSave,
        recalculatePending,
      });
      setTimerSeconds(res.settings.verificationDurationSeconds);
      setCustomSecondsInput(String(res.settings.verificationDurationSeconds));
      setNotice(
        `Verification duration updated to ${formatDurationLabel(res.settings.verificationDurationSeconds)}.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save timer setting.');
    } finally {
      setTimerSaving(false);
    }
  }

  async function handleStatusChange(nextStatus: ApplicationStatus) {
    const token = getAppSessionToken();
    if (!token || !selectedApp) return;
    setError(null);
    setNotice(null);
    setStatusUpdating(true);
    try {
      await updateAdminApplicationStatus(token, selectedApp.appId, {
        status: nextStatus,
        note: statusNote.trim(),
      });
      setNotice(`Updated ${selectedApp.appId} status to ${nextStatus}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    } finally {
      setStatusUpdating(false);
    }
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-[#0B111A] text-slate-100">
      {error && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-md bg-red-950/50 border border-red-900/60 text-xs text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-md bg-emerald-950/40 border border-emerald-800/50 text-xs text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* Top Grid: Timer Config & Cloudflare D1/R2 Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <section className="bg-[#111827] border border-[#1E293B] rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-md bg-[#1E293B] text-[#38BDF8] flex items-center justify-center shrink-0">
                <Timer className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Verification Duration Configuration
                </h2>
                <p className="text-xs text-slate-400">
                  Pending applications auto-approve once this countdown window completes.
                </p>
              </div>
            </div>
            <span className="font-mono text-xs text-[#C5A46D] whitespace-nowrap shrink-0">
              {formatDurationLabel(timerSeconds)}
            </span>
          </div>

          <HorizontalScrollRow tone="dark" scrollerClassName="gap-2 py-0.5">
            {TIMER_PRESETS.map((preset) => {
              const active = timerSeconds === preset.seconds;
              return (
                <button
                  key={preset.seconds}
                  type="button"
                  disabled={timerSaving}
                  onClick={() => {
                    setCustomSecondsInput(String(preset.seconds));
                    void handleSaveTimer(preset.seconds);
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
                    active
                      ? 'bg-[#2563EB] border-[#2563EB] text-white'
                      : 'bg-[#0B111A] border-[#1E293B] text-slate-300 hover:border-[#38BDF8]/60 hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </HorizontalScrollRow>

          <div className="flex flex-col sm:flex-row sm:items-end gap-3 pt-1">
            <div className="flex-1 space-y-1">
              <label
                htmlFor="admin-custom-timer"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400"
              >
                Custom Seconds (10 – 2,592,000)
              </label>
              <input
                id="admin-custom-timer"
                type="number"
                min={10}
                max={2592000}
                value={customSecondsInput}
                onChange={(e) => setCustomSecondsInput(e.target.value)}
                className="w-full h-9 px-3 rounded-md bg-[#0B111A] border border-[#1E293B] font-mono text-xs text-white focus:outline-none focus:border-[#38BDF8]"
              />
            </div>

            <button
              type="button"
              disabled={timerSaving}
              onClick={() => void handleSaveTimer(Number(customSecondsInput))}
              className="h-9 px-4 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {timerSaving ? 'Saving...' : 'Save Timer Setting'}
            </button>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={recalculatePending}
              onChange={(e) => setRecalculatePending(e.target.checked)}
              className="accent-[#2563EB]"
            />
            <span>Recalculate deadlines for currently VERIFICATION PENDING applications</span>
          </label>
        </section>

        <section className="bg-[#111827] border border-[#1E293B] rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-md bg-[#1E293B] text-[#C5A46D] flex items-center justify-center shrink-0">
                <Database className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Cloudflare D1 &amp; R2 Storage
                </h2>
                <p className="text-xs text-slate-400 font-mono truncate max-w-sm">
                  {bucketLabel}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0B111A] border border-[#1E293B] text-xs text-slate-300 hover:text-white"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="bg-[#0B111A] border border-[#1E293B] rounded-md p-2.5">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Approved</p>
              <p className="text-lg font-mono font-semibold text-emerald-400">{storageStats.approved}</p>
            </div>
            <div className="bg-[#0B111A] border border-[#1E293B] rounded-md p-2.5">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Pending</p>
              <p className="text-lg font-mono font-semibold text-amber-400">{storageStats.pending}</p>
            </div>
            <div className="bg-[#0B111A] border border-[#1E293B] rounded-md p-2.5">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">R2 Files</p>
              <p className="text-lg font-mono font-semibold text-[#38BDF8]">{storageStats.documents}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400 bg-[#0B111A] border border-[#1E293B] rounded-md px-3 py-2.5">
            <HardDrive className="w-4 h-4 text-[#C5A46D] shrink-0" aria-hidden="true" />
            <span>
              Customer profiles and audit history are saved in <strong className="text-slate-200">Cloudflare D1</strong>. Uploaded KYC files are stored privately in <strong className="text-slate-200">Cloudflare R2</strong>.
            </span>
          </div>

          {integrations && integrations.fx && integrations.turnstile && integrations.email && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              {[
                { label: 'FX Rates', meta: integrations.fx },
                { label: 'Bot Protection', meta: integrations.turnstile },
                { label: 'Email Alerts', meta: integrations.email },
              ].map((item) => (
                <div
                  key={item.label}
                  className="bg-[#0B111A] border border-[#1E293B] rounded-md px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wider text-slate-500">{item.label}</p>
                    <p className="text-[11px] text-slate-300 truncate">{item.meta.provider}</p>
                  </div>
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      item.meta.configured ? 'bg-emerald-400' : 'bg-slate-600'
                    }`}
                    title={item.meta.configured ? 'Active' : 'Optional secret not set'}
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Applications List + Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 bg-[#111827] border border-[#1E293B] rounded-lg overflow-hidden flex flex-col">
          <div className="p-4 border-b border-[#1E293B] space-y-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, email, or App ID..."
                className="w-full h-9 pl-9 pr-3 rounded-md bg-[#0B111A] border border-[#1E293B] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#38BDF8]"
              />
            </div>
            <HorizontalScrollRow tone="dark" scrollerClassName="gap-1.5">
              {STATUS_FILTERS.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded text-[10px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    statusFilter === st
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-[#0B111A] text-slate-400 hover:text-white border border-[#1E293B]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </HorizontalScrollRow>
          </div>

          <div className="divide-y divide-[#1E293B] max-h-[540px] overflow-y-auto">
            {loading ? (
              <p className="p-6 text-xs text-slate-500 text-center">Loading applications from D1...</p>
            ) : filteredApps.length === 0 ? (
              <p className="p-6 text-xs text-slate-500 text-center">No matching onboarding applications.</p>
            ) : (
              filteredApps.map((app) => {
                const selected = app.appId === selectedAppId;
                return (
                  <button
                    key={app.appId}
                    type="button"
                    onClick={() => setSelectedAppId(app.appId)}
                    className={`w-full text-left p-4 space-y-1 transition-colors ${
                      selected ? 'bg-[#1E293B]/80' : 'hover:bg-[#1E293B]/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white truncate">{app.fullName}</span>
                      <span className="font-mono text-[10px] text-[#C5A46D] shrink-0">{app.appId}</span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate">
                      {app.email} · {app.countryOfResidence}
                    </p>
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span
                        className={`font-semibold ${
                          app.status === 'APPROVED'
                            ? 'text-emerald-400'
                            : app.status === 'REJECTED'
                              ? 'text-red-400'
                              : 'text-amber-400'
                        }`}
                      >
                        {app.status}
                      </span>
                      <span className="font-mono text-slate-500">
                        R2: {((app.kyc?.frontDoc ? 1 : 0) + (app.kyc?.backDoc ? 1 : 0))} doc(s)
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        <section className="lg:col-span-7 bg-[#111827] border border-[#1E293B] rounded-lg p-5 space-y-5">
          {!selectedApp ? (
            <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center space-y-2">
              <ShieldCheck className="w-8 h-8 text-slate-600" aria-hidden="true" />
              <p className="text-sm font-semibold text-slate-300">Select an application to inspect</p>
              <p className="text-xs text-slate-500 max-w-sm">
                Review applicant details, preview KYC documents stored in Cloudflare R2, or update verification status.
              </p>
            </div>
          ) : (
            <>
              <div className="border-b border-[#1E293B] pb-4">
                <p className="font-mono text-[11px] text-[#C5A46D]">{selectedApp.appId}</p>
                <h3 className="text-lg font-semibold text-white">{selectedApp.fullName}</h3>
                <p className="text-xs text-slate-400">
                  {selectedApp.email} · {selectedApp.mobileCountryCode} {selectedApp.mobileNumber}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="bg-[#0B111A] border border-[#1E293B] rounded-md p-3.5 space-y-1.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Personal Information
                  </p>
                  {selectedApp.personalInfo ? (
                    <>
                      <p className="text-slate-200">
                        DOB: <span className="font-mono">{selectedApp.personalInfo.dateOfBirth}</span>
                      </p>
                      <p className="text-slate-200">Nationality: {selectedApp.personalInfo.nationality}</p>
                      <p className="text-slate-400">
                        {Object.values(selectedApp.personalInfo.address || {})
                          .filter(Boolean)
                          .join(', ')}
                      </p>
                    </>
                  ) : (
                    <p className="text-slate-500">Not submitted yet.</p>
                  )}
                </div>

                <div className="bg-[#0B111A] border border-[#1E293B] rounded-md p-3.5 space-y-1.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Account Configuration
                  </p>
                  {selectedApp.accountConfig ? (
                    <>
                      <p className="text-slate-200">{selectedApp.accountConfig.accountType}</p>
                      <p className="text-slate-200 font-mono">
                        Base: {selectedApp.accountConfig.baseCurrency}
                      </p>
                      {selectedApp.accountConfig.additionalCurrencies.length > 0 && (
                        <p className="text-slate-400 font-mono">
                          Extra: {selectedApp.accountConfig.additionalCurrencies.join(', ')}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-slate-500">Not configured yet.</p>
                  )}
                </div>
              </div>

              {/* KYC Documents from Cloudflare R2 */}
              <div className="space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Identity Documents (Cloudflare R2)
                </p>
                {selectedApp.kyc ? (
                  <div className="space-y-3">
                    <div className="text-xs text-slate-300 flex flex-wrap gap-x-5 gap-y-1">
                      <span>Type: <strong>{selectedApp.kyc.documentType || '—'}</strong></span>
                      <span>No: <strong className="font-mono">{selectedApp.kyc.documentNumber || '—'}</strong></span>
                      <span>Issuer: <strong>{selectedApp.kyc.issuingCountry || '—'}</strong></span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(['front', 'back'] as const).map((side) => {
                        const doc = side === 'front' ? selectedApp.kyc?.frontDoc : selectedApp.kyc?.backDoc;
                        const preview = docPreviews[side];
                        if (!doc) {
                          return (
                            <div
                              key={side}
                              className="p-4 rounded bg-[#0B111A] border border-dashed border-[#1E293B] text-center text-[11px] text-slate-500"
                            >
                              No {side} document uploaded
                            </div>
                          );
                        }
                        return (
                          <div key={side} className="p-3 rounded bg-[#0B111A] border border-[#1E293B] space-y-2">
                            {preview && doc.mimeType.startsWith('image/') ? (
                              <img
                                src={preview}
                                alt={`${side} document`}
                                className="w-full h-28 object-contain rounded bg-slate-950"
                              />
                            ) : (
                              <div className="h-28 flex flex-col items-center justify-center text-slate-400 gap-1">
                                <FileText className="w-5 h-5" />
                                <span className="text-[11px]">PDF Document</span>
                              </div>
                            )}
                            <p className="text-[11px] text-slate-200 truncate">{doc.originalName}</p>
                            <p className="text-[10px] font-mono text-slate-500">
                              {formatBytes(doc.sizeBytes)} · Stored in Cloudflare R2
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">KYC stage not yet completed.</p>
                )}
              </div>

              <div className="pt-4 border-t border-[#1E293B] space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Update Verification Status
                </p>
                <input
                  type="text"
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder="Optional administrator note..."
                  className="w-full h-9 px-3 rounded-md bg-[#0B111A] border border-[#1E293B] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#38BDF8]"
                />
                <HorizontalScrollRow tone="dark" scrollerClassName="gap-2 py-0.5">
                  {(
                    [
                      'VERIFICATION PENDING',
                      'UNDER REVIEW',
                      'APPROVED',
                      'REJECTED',
                    ] as ApplicationStatus[]
                  ).map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={statusUpdating}
                      onClick={() => void handleStatusChange(st)}
                      className={`px-3 py-1.5 rounded text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        st === 'APPROVED'
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          : st === 'REJECTED'
                            ? 'bg-red-700 hover:bg-red-600 text-white'
                            : 'bg-[#1E293B] hover:bg-slate-700 text-slate-200'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </HorizontalScrollRow>
              </div>
            </>
          )}
        </section>
      </div>

      <section className="bg-[#111827] border border-[#1E293B] rounded-lg p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Clock className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
          <span>Recent Onboarding &amp; Storage Activity</span>
        </div>
        <div className="divide-y divide-[#1E293B] max-h-56 overflow-y-auto text-xs">
          {auditLogs.length === 0 ? (
            <p className="py-3 text-slate-500">No onboarding activity recorded yet.</p>
          ) : (
            auditLogs.slice(0, 20).map((entry) => (
              <div key={entry.id} className="py-2 flex flex-wrap items-baseline justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-mono text-[#C5A46D] mr-2">{entry.action}</span>
                  <span className="text-slate-300">{entry.detail}</span>
                </div>
                <span className="font-mono text-[10px] text-slate-500 whitespace-nowrap shrink-0">
                  {new Date(entry.timestamp).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
