import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CloudUpload,
  FileText,
  FolderOpen,
  RefreshCw,
  Search,
  ShieldCheck,
  Timer,
} from 'lucide-react';
import { useFirebaseAuth } from '../../context/FirebaseAuthContext';
import {
  clearCachedDriveAccessToken,
  connectGoogleDrive,
  getCachedDriveAccessToken,
  getCachedDriveAccountEmail,
} from '../../lib/firebase';
import {
  fetchAdminApplications,
  fetchAdminDocumentBlobUrl,
  triggerAdminDriveSync,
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
  const { user } = useFirebaseAuth();

  const [applications, setApplications] = useState<OnboardingApplication[]>([]);
  const [auditLogs, setAuditLogs] = useState<OnboardingAuditEntry[]>([]);
  const [masterFolderName, setMasterFolderName] = useState(
    'CYTITRUSTFUND CUSTOMER REGISTRATION RECORDS'
  );
  const [designatedAccount, setDesignatedAccount] = useState('cragedvs@gmail.com');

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

  const [driveEmail, setDriveEmail] = useState<string | null>(() => getCachedDriveAccountEmail());
  const [driveConnected, setDriveConnected] = useState<boolean>(() =>
    Boolean(getCachedDriveAccessToken())
  );
  const [driveConnecting, setDriveConnecting] = useState(false);
  const [driveSyncing, setDriveSyncing] = useState(false);

  const loadData = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const idToken = await user.getIdToken();
      const data = await fetchAdminApplications(idToken);
      setApplications(data.applications);
      setAuditLogs(data.auditLogs);
      setMasterFolderName(data.masterDriveFolderName);
      setDesignatedAccount(data.designatedDriveAccount);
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
    const poll = window.setInterval(() => {
      void loadData();
    }, 15000);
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

  // Load authenticated KYC document previews when selecting an application or its documents change
  useEffect(() => {
    let active = true;
    const urls: string[] = [];
    setDocPreviews({ front: null, back: null });

    async function loadDocs() {
      if (!user || !activeAppId) return;
      if (selectedFrontAt === null && selectedBackAt === null) return;
      const idToken = await user.getIdToken();
      const sides: Array<{ side: 'front' | 'back'; present: boolean }> = [
        { side: 'front', present: selectedFrontAt !== null },
        { side: 'back', present: selectedBackAt !== null },
      ];
      for (const { side, present } of sides) {
        if (!present) continue;
        try {
          const url = await fetchAdminDocumentBlobUrl(idToken, activeAppId, side);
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
  }, [activeAppId, selectedFrontAt, selectedBackAt, user]);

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

  const syncStats = useMemo(() => {
    let synced = 0;
    let queued = 0;
    let errored = 0;
    for (const a of applications) {
      if (a.driveSync.status === 'synced') synced += 1;
      else if (a.driveSync.status === 'error') errored += 1;
      else queued += 1;
    }
    return { synced, queued, errored };
  }, [applications]);

  async function handleSaveTimer(secondsToSave: number) {
    if (!user) return;
    setError(null);
    setNotice(null);
    setTimerSaving(true);
    try {
      const idToken = await user.getIdToken();
      const res = await updateAdminVerificationTimer(idToken, {
        verificationDurationSeconds: secondsToSave,
        recalculatePending,
      });
      setTimerSeconds(res.verificationDurationSeconds);
      setCustomSecondsInput(String(res.verificationDurationSeconds));
      setNotice(
        `Verification period updated to ${formatDurationLabel(res.verificationDurationSeconds)}${
          res.updatedPendingCount > 0
            ? ` and recalculated ${res.updatedPendingCount} pending application(s).`
            : '.'
        }`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save timer setting.');
    } finally {
      setTimerSaving(false);
    }
  }

  async function handleConnectDrive() {
    setError(null);
    setNotice(null);
    setDriveConnecting(true);
    try {
      const res = await connectGoogleDrive();
      setDriveConnected(true);
      setDriveEmail(res.email);
      setNotice(`Connected Google Drive as ${res.email}. Ready to sync customer records.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Drive connection cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg);
      }
    } finally {
      setDriveConnecting(false);
    }
  }

  function handleDisconnectDrive() {
    clearCachedDriveAccessToken();
    setDriveConnected(false);
    setDriveEmail(null);
    setNotice('Disconnected Google Drive session from memory.');
  }

  async function handleSyncDrive(targetAppId?: string) {
    if (!user) return;
    const driveToken = getCachedDriveAccessToken();
    if (!driveToken) {
      setError('Connect Google Drive first before syncing customer folders.');
      return;
    }
    setError(null);
    setNotice(null);
    setDriveSyncing(true);
    try {
      const idToken = await user.getIdToken();
      const res = await triggerAdminDriveSync(idToken, driveToken, targetAppId);
      if (res.failed > 0) {
        setError(
          `Synced ${res.synced}, failed ${res.failed}. Latest error: ${
            res.errors[0]?.error || 'Check Drive permissions.'
          }`
        );
      } else {
        setNotice(
          `Successfully synced ${res.synced} customer record folder(s) into "${masterFolderName}".`
        );
      }
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Drive sync failed.');
    } finally {
      setDriveSyncing(false);
    }
  }

  async function handleStatusChange(nextStatus: ApplicationStatus) {
    if (!user || !selectedApp) return;
    setError(null);
    setNotice(null);
    setStatusUpdating(true);
    try {
      const idToken = await user.getIdToken();
      await updateAdminApplicationStatus(idToken, selectedApp.appId, {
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
      {/* Notices */}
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

      {/* Top Grid: Configurable Verification Timer & Google Drive Sync */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Verification Timer Configuration */}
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
                  Server-side scheduler auto-approves completed pending applications after this window.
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
                Custom Seconds (10 – 604,800)
              </label>
              <input
                id="admin-custom-timer"
                type="number"
                min={10}
                max={604800}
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

        {/* Google Drive Sync Panel */}
        <section className="bg-[#111827] border border-[#1E293B] rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-md bg-[#1E293B] text-[#C5A46D] flex items-center justify-center shrink-0">
                <FolderOpen className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Google Drive Records Repository
                </h2>
                <p className="text-xs text-slate-400 font-mono truncate max-w-sm">
                  {masterFolderName}
                </p>
              </div>
            </div>
            <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap shrink-0">
              {designatedAccount}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="bg-[#0B111A] border border-[#1E293B] rounded-md p-2.5">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Synced</p>
              <p className="text-lg font-mono font-semibold text-emerald-400">{syncStats.synced}</p>
            </div>
            <div className="bg-[#0B111A] border border-[#1E293B] rounded-md p-2.5">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Queued</p>
              <p className="text-lg font-mono font-semibold text-amber-400">{syncStats.queued}</p>
            </div>
            <div className="bg-[#0B111A] border border-[#1E293B] rounded-md p-2.5">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Errors</p>
              <p className="text-lg font-mono font-semibold text-red-400">{syncStats.errored}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {driveConnected ? (
              <>
                <button
                  type="button"
                  disabled={driveSyncing}
                  onClick={() => void handleSyncDrive()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white disabled:opacity-50"
                >
                  <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{driveSyncing ? 'Syncing to Drive...' : 'Sync All Records to Drive'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDisconnectDrive}
                  className="px-3 py-2 rounded-md bg-[#0B111A] border border-[#1E293B] text-xs text-slate-300 hover:text-white"
                >
                  Disconnect ({driveEmail || 'Drive'})
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={driveConnecting}
                onClick={() => void handleConnectDrive()}
                className="inline-flex items-center gap-2.5 px-4 py-2 rounded-md bg-white text-[#1F2937] text-xs font-semibold hover:bg-slate-100 transition-colors border border-slate-300"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>{driveConnecting ? 'Connecting...' : 'Connect Google Drive'}</span>
              </button>
            )}
            <span className="text-[11px] text-slate-500">
              Passwords &amp; PINs are never uploaded to Drive.
            </span>
          </div>
        </section>
      </div>

      {/* Applications List + Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 bg-[#111827] border border-[#1E293B] rounded-lg flex flex-col overflow-hidden">
          <div className="p-4 border-b border-[#1E293B] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">
                Onboarding Applications ({filteredApps.length})
              </h2>
              <button
                type="button"
                onClick={() => void loadData()}
                className="p-1.5 rounded bg-[#0B111A] border border-[#1E293B] text-slate-400 hover:text-white"
                aria-label="Refresh applications"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, name, email, country..."
                className="w-full h-9 pl-9 pr-3 rounded-md bg-[#0B111A] border border-[#1E293B] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#38BDF8]"
              />
            </div>

            <HorizontalScrollRow tone="dark" scrollerClassName="gap-1.5 py-0.5">
              {STATUS_FILTERS.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded text-[11px] whitespace-nowrap shrink-0 ${
                    statusFilter === st
                      ? 'bg-[#2563EB] text-white font-semibold'
                      : 'bg-[#0B111A] text-slate-400 hover:text-white border border-[#1E293B]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </HorizontalScrollRow>
          </div>

          <div className="divide-y divide-[#1E293B] max-h-[520px] overflow-y-auto">
            {loading ? (
              <p className="p-6 text-xs text-slate-400">Loading applications...</p>
            ) : filteredApps.length === 0 ? (
              <p className="p-6 text-xs text-slate-400">
                No onboarding applications match the current filter.
              </p>
            ) : (
              filteredApps.map((app) => {
                const selected = app.appId === selectedAppId;
                return (
                  <button
                    key={app.appId}
                    type="button"
                    onClick={() => setSelectedAppId(app.appId)}
                    className={`w-full text-left p-4 transition-colors space-y-1.5 ${
                      selected ? 'bg-[#1E293B]' : 'hover:bg-[#0B111A]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white truncate">
                        {app.fullName}
                      </span>
                      <span className="font-mono text-[10px] text-[#C5A46D] shrink-0">
                        {app.appId}
                      </span>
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
                        Drive: {app.driveSync.status.toUpperCase()}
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
              <p className="text-sm font-semibold text-slate-300">
                Select an application to inspect
              </p>
              <p className="text-xs text-slate-500 max-w-sm">
                Review personal info, KYC documents, account configuration, Drive sync status, or update verification status manually.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1E293B] pb-4">
                <div>
                  <p className="font-mono text-[11px] text-[#C5A46D]">{selectedApp.appId}</p>
                  <h3 className="text-lg font-semibold text-white">{selectedApp.fullName}</h3>
                  <p className="text-xs text-slate-400">
                    {selectedApp.email} · {selectedApp.mobileCountryCode}{' '}
                    {selectedApp.mobileNumber}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!driveConnected || driveSyncing}
                  onClick={() => void handleSyncDrive(selectedApp.appId)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0B111A] border border-[#1E293B] text-xs font-semibold text-slate-200 hover:border-[#38BDF8] disabled:opacity-40"
                >
                  <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sync Folder</span>
                </button>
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
                      <p className="text-slate-200">
                        Nationality: {selectedApp.personalInfo.nationality}
                      </p>
                      <p className="text-slate-400">
                        {Object.values(selectedApp.personalInfo.address).join(', ')}
                      </p>
                    </>
                  ) : (
                    <p className="text-slate-500">Not yet submitted.</p>
                  )}
                </div>

                <div className="bg-[#0B111A] border border-[#1E293B] rounded-md p-3.5 space-y-1.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Account &amp; Security
                  </p>
                  <p className="text-slate-200">
                    {selectedApp.accountConfig?.accountType || 'Not configured'}
                    {selectedApp.accountConfig?.baseCurrency
                      ? ` (${selectedApp.accountConfig.baseCurrency})`
                      : ''}
                  </p>
                  <p className="text-slate-400">
                    Password: {selectedApp.security.passwordConfigured ? 'Configured (hashed)' : 'Pending'}
                  </p>
                  <p className="text-slate-400">
                    PIN: {selectedApp.security.pinConfigured ? 'Configured (hashed)' : 'Pending'}
                  </p>
                </div>
              </div>

              {/* KYC Documents */}
              <div className="space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Identity Documents (KYC)
                </p>
                {selectedApp.kyc ? (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-300">
                      {selectedApp.kyc.documentType} ·{' '}
                      <span className="font-mono">{selectedApp.kyc.documentNumber}</span> · Issued by{' '}
                      {selectedApp.kyc.issuingCountry}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(['front', 'back'] as const).map((side) => {
                        const doc =
                          side === 'front' ? selectedApp.kyc?.frontDoc : selectedApp.kyc?.backDoc;
                        const preview = docPreviews[side];
                        if (!doc) {
                          return (
                            <div
                              key={side}
                              className="p-3 rounded bg-[#0B111A] border border-[#1E293B] text-xs text-slate-500"
                            >
                              {side === 'front' ? 'Front' : 'Back'} side: not uploaded
                            </div>
                          );
                        }
                        return (
                          <div
                            key={side}
                            className="p-3 rounded bg-[#0B111A] border border-[#1E293B] space-y-2"
                          >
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
                              {formatBytes(doc.sizeBytes)}
                              {doc.driveFileId ? ' · Synced to Drive' : ' · Pending Drive sync'}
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

              {/* Manual Status Override */}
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

      {/* Audit Trail */}
      <section className="bg-[#111827] border border-[#1E293B] rounded-lg p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Clock className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
          <span>Recent Onboarding &amp; Sync Activity</span>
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
