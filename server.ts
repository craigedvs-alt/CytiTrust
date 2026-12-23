import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Local dev/preview storage mirroring Cloudflare D1 (JSON tables) + R2 (local object folder)
const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_PATH = path.resolve(DATA_DIR, 'cloudflare-local-db.json');
const LEGACY_ONBOARDING_PATH = path.resolve(DATA_DIR, 'onboarding-store.json');
const R2_DIR = path.resolve(DATA_DIR, 'r2-bucket');
fs.mkdirSync(R2_DIR, { recursive: true });

// Ephemeral in-memory fallback if SESSION_SECRET is unset
const SESSION_SECRET =
  (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim()) ||
  (process.env.ONBOARDING_SESSION_SECRET && process.env.ONBOARDING_SESSION_SECRET.trim()) ||
  crypto.randomBytes(32).toString('hex');

const DEFAULT_ADMIN_EMAIL = 'admin@cytitrustfund.local';
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_TX_AMOUNT = 100_000_000;
const MAX_BALANCE = 1_000_000_000;
const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.pdf']);
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'application/pdf']);

type Role = 'customer' | 'admin';
type CurrencyCode = 'USD' | 'EUR' | 'GBP';
type AccountStatus = 'active' | 'under_review' | 'restricted';
type TransactionDirection = 'credit' | 'debit';
type TransactionCategory = 'transfer' | 'deposit' | 'withdrawal' | 'adjustment' | 'fee';
type TransactionStatus = 'pending' | 'approved' | 'declined';
type OnboardingStage =
  | 'registration'
  | 'personal_information'
  | 'identity_verification'
  | 'account_configuration'
  | 'security_setup'
  | 'account_verification'
  | 'completed';
type ApplicationStatus =
  | 'APPLICATION STARTED'
  | 'INFORMATION SUBMITTED'
  | 'VERIFICATION PENDING'
  | 'UNDER REVIEW'
  | 'APPROVED'
  | 'REJECTED';

interface TokenPayload {
  sub: string;
  email: string;
  name: string;
  role: Role;
  scope: 'app' | 'onboarding';
  exp: number;
}

interface LocalUser {
  uid: string;
  email: string;
  fullName: string;
  role: Role;
  passwordHash: string;
  emailVerified: boolean;
  createdAt: number;
  updatedAt: number;
}

interface LocalBankAccount {
  uid: string;
  ownerName: string;
  ownerEmail: string;
  accountStatus: AccountStatus;
  accountNumberUsd: string;
  accountNumberEur: string;
  accountNumberGbp: string;
  balanceUsd: number;
  balanceEur: number;
  balanceGbp: number;
  riskNote: string;
  createdAt: number;
  updatedAt: number;
}

interface LocalTransaction {
  txId: string;
  ownerUid: string;
  ownerName: string;
  ownerEmail: string;
  currency: CurrencyCode;
  direction: TransactionDirection;
  amount: number;
  description: string;
  reference: string;
  category: TransactionCategory;
  status: TransactionStatus;
  initiatedBy: 'user' | 'admin';
  adminNote: string;
  effectiveDate: string;
  createdAt: number;
  updatedAt: number;
}

interface LocalChatThread {
  threadId: string;
  visitorUid: string;
  visitorName: string;
  visitorEmail: string;
  status: 'open' | 'resolved';
  lastMessageText: string;
  lastSenderRole: 'visitor' | 'admin';
  unreadForAdmin: number;
  unreadForVisitor: number;
  createdAt: number;
  updatedAt: number;
}

interface LocalChatMessage {
  messageId: string;
  threadId: string;
  senderUid: string;
  senderName: string;
  senderRole: 'visitor' | 'admin';
  text: string;
  createdAt: number;
}

interface LocalDoc {
  side: 'front' | 'back';
  r2Key: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: number;
}

interface LocalApplication {
  appId: string;
  email: string;
  fullName: string;
  mobileCountryCode: string;
  mobileNumber: string;
  countryOfResidence: string;
  currentStage: OnboardingStage;
  completedStages: OnboardingStage[];
  status: ApplicationStatus;
  accountStatus: ApplicationStatus;
  approvalType: 'DEMO APPROVAL' | null;
  statusNote: string;
  personalInfo: Record<string, unknown> | null;
  kyc: Record<string, unknown> | null;
  accountConfig: Record<string, unknown> | null;
  passwordHash: string | null;
  pinHash: string | null;
  securityUpdatedAt: number;
  demoAccount: {
    demoAccountNumber: string;
    demoIban: string;
    demoRoutingRef: string;
    demoCardLast4: string;
    demoCardExpiry: string;
    demoCardLabel: string;
    demoBalance: number;
    demoLedger: Array<{
      id: string;
      amount: number;
      currency: string;
      method: string;
      reference: string;
      createdAt: number;
    }>;
  } | null;
  documents: Partial<Record<'front' | 'back', LocalDoc>>;
  createdAt: number;
  updatedAt: number;
  submittedAt: number | null;
  verificationDurationSeconds: number | null;
  verificationDeadline: number | null;
  approvedAt: number | null;
}

interface AuditEntry {
  id: string;
  timestamp: number;
  actor: string;
  action: string;
  appId: string | null;
  detail: string;
}

interface LocalDB {
  users: Record<string, LocalUser>;
  bankAccounts: Record<string, LocalBankAccount>;
  transactions: Record<string, LocalTransaction>;
  chatThreads: Record<string, LocalChatThread>;
  chatMessages: Record<string, LocalChatMessage[]>;
  onboardingApplications: Record<string, LocalApplication>;
  settings: Record<string, string>;
  auditLogs: AuditEntry[];
}

const STARTER_BALANCES = {
  balanceUsd: 18450,
  balanceEur: 7240.5,
  balanceGbp: 5610.25,
};

function createEmptyDb(): LocalDB {
  return {
    users: {},
    bankAccounts: {},
    transactions: {},
    chatThreads: {},
    chatMessages: {},
    onboardingApplications: {},
    settings: { verification_duration_seconds: '21600' },
    auditLogs: [],
  };
}

function loadDb(): LocalDB {
  if (fs.existsSync(DB_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DB_PATH, 'utf8')) as Partial<LocalDB>;
      return {
        ...createEmptyDb(),
        ...parsed,
        settings: { verification_duration_seconds: '21600', ...(parsed.settings || {}) },
      };
    } catch {
      return createEmptyDb();
    }
  }
  const fresh = createEmptyDb();
  // Seed legacy onboarding apps metadata safely if present
  if (fs.existsSync(LEGACY_ONBOARDING_PATH)) {
    try {
      const legacy = JSON.parse(fs.readFileSync(LEGACY_ONBOARDING_PATH, 'utf8')) as {
        settings?: { verificationDurationSeconds?: number };
        applications?: Record<string, Record<string, unknown>>;
      };
      if (legacy.settings?.verificationDurationSeconds) {
        fresh.settings.verification_duration_seconds = String(legacy.settings.verificationDurationSeconds);
      }
    } catch {
      // ignore unreadable legacy store
    }
  }
  return fresh;
}

const store: LocalDB = loadDb();

function persistDb() {
  const tmp = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmp, DB_PATH);
}

function hashSecret(value: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(value, salt, 32).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifySecret(value: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const derived = crypto.scryptSync(value, parts[1], 32);
  const expected = Buffer.from(parts[2], 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signToken(payload: Omit<TokenPayload, 'exp'>): string {
  const full: TokenPayload = { ...payload, exp: Date.now() + TOKEN_TTL_MS };
  const body = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token: string | null): TokenPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed?.sub || !parsed?.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getBearer(req: Request): string | null {
  const h = req.header('Authorization') || '';
  if (!h.toLowerCase().startsWith('bearer ')) return null;
  return h.slice(7).trim() || null;
}

function roundMoney(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function genId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
}

function genRef(): string {
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const rand = crypto.randomInt(100000, 999999);
  return `CTF-${stamp}-${rand}`;
}

function deriveAccNo(seed: string, prefix: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const body = String(hash % 100_000_000).padStart(8, '0');
  return `${prefix}-${body.slice(0, 4)}-${body.slice(4, 8)}`;
}

function safeResolveR2(r2Key: string): string | null {
  const resolved = path.resolve(R2_DIR, r2Key);
  if (!resolved.startsWith(R2_DIR + path.sep)) return null;
  return resolved;
}

function addAudit(actor: string, action: string, appId: string | null, detail: string) {
  store.auditLogs.unshift({
    id: genId('aud'),
    timestamp: Date.now(),
    actor,
    action,
    appId,
    detail: detail.slice(0, 1000),
  });
  store.auditLogs = store.auditLogs.slice(0, 300);
}

function balanceKey(currency: CurrencyCode): 'balanceUsd' | 'balanceEur' | 'balanceGbp' {
  if (currency === 'EUR') return 'balanceEur';
  if (currency === 'GBP') return 'balanceGbp';
  return 'balanceUsd';
}

function signedDelta(direction: TransactionDirection, amount: number): number {
  return direction === 'credit' ? amount : -amount;
}

function toPublicApplication(app: LocalApplication) {
  if (app.status === 'VERIFICATION PENDING' && app.verificationDeadline && Date.now() >= app.verificationDeadline) {
    app.status = 'APPROVED';
    app.accountStatus = 'APPROVED';
    app.approvalType = 'DEMO APPROVAL';
    app.approvedAt = Date.now();
    app.currentStage = 'completed';
    if (!app.demoAccount) {
      app.demoAccount = {
        demoAccountNumber: deriveAccNo(app.appId, '8409'),
        demoIban: `GB29CYTI${String(Math.abs(app.appId.length * 7919) % 10000000000).padStart(10, '0')}`,
        demoRoutingRef: 'CYTIGB2LXXX',
        demoCardLast4: String((Date.now() % 9000) + 1000),
        demoCardExpiry: '12/30',
        demoCardLabel: 'Cytitrustfund Global Debit',
        demoBalance: 0,
        demoLedger: [],
      };
    }
    persistDb();
  }

  const remainingSeconds =
    app.status === 'VERIFICATION PENDING' && app.verificationDeadline
      ? Math.max(0, Math.ceil((app.verificationDeadline - Date.now()) / 1000))
      : 0;

  const frontDoc = app.documents.front
    ? { ...app.documents.front, storageProvider: 'cloudflare-r2' }
    : null;
  const backDoc = app.documents.back
    ? { ...app.documents.back, storageProvider: 'cloudflare-r2' }
    : null;

  return {
    appId: app.appId,
    email: app.email,
    fullName: app.fullName,
    mobileCountryCode: app.mobileCountryCode,
    mobileNumber: app.mobileNumber,
    countryOfResidence: app.countryOfResidence,
    currentStage: app.currentStage,
    completedStages: app.completedStages,
    status: app.status,
    accountStatus: app.accountStatus,
    approvalType: app.approvalType,
    statusNote: app.statusNote,
    personalInfo: app.personalInfo,
    kyc: app.kyc
      ? { ...app.kyc, frontDoc, backDoc }
      : frontDoc || backDoc
        ? {
            documentType: '',
            documentNumber: '',
            issueDate: '',
            expiryDate: '',
            issuingCountry: '',
            verificationStatus: 'VERIFICATION PENDING',
            frontDoc,
            backDoc,
          }
        : null,
    accountConfig: app.accountConfig,
    security: {
      passwordConfigured: Boolean(app.passwordHash),
      pinConfigured: Boolean(app.pinHash),
      updatedAt: app.securityUpdatedAt,
    },
    demoAccount: app.demoAccount,
    createdAt: app.createdAt,
    updatedAt: app.updatedAt,
    submittedAt: app.submittedAt,
    verificationDurationSeconds: app.verificationDurationSeconds,
    verificationDeadline: app.verificationDeadline,
    remainingSeconds,
    approvedAt: app.approvedAt,
    storage: {
      database: 'cloudflare-d1',
      files: 'cloudflare-r2',
      documentCount: (frontDoc ? 1 : 0) + (backDoc ? 1 : 0),
    },
  };
}

function constantTimeStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const FX_CURRENCIES = new Set(['USD', 'EUR', 'GBP', 'CHF', 'CAD', 'AUD', 'JPY']);
const FX_CACHE_TTL_MS = 10 * 60 * 1000;
const fxCache = new Map<string, { data: { base: string; rates: Record<string, number>; source: string; updatedAt: number }; expiresAt: number }>();

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const TURNSTILE_SECRET_RE = /^(0x4[A-Za-z0-9_-]{18,}|[123]x0{20}[A-Za-z]{2})$/;

function isValidTurnstileSecret(secret: string | undefined): secret is string {
  const cleaned = secret?.trim() || '';
  return TURNSTILE_SECRET_RE.test(cleaned);
}

function getIntegrationStatus() {
  return {
    email: {
      provider: 'Resend (Free tier)',
      configured: Boolean(process.env.RESEND_API_KEY?.trim()),
    },
    turnstile: {
      provider: 'Cloudflare Turnstile (Free)',
      configured: isValidTurnstileSecret(process.env.TURNSTILE_SECRET_KEY),
    },
    fx: {
      provider: 'ECB Frankfurter (Free, keyless)',
      configured: true,
    },
  };
}

async function sendEmailAlert(params: { to: string; subject: string; text: string; heading?: string; idempotencyKey?: string }): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() || 'Cytitrustfund Bank Plc <onboarding@resend.dev>';
  if (!apiKey || !params.to) return false;
  const heading = escapeHtml(params.heading || params.subject);
  const bodyHtml = escapeHtml(params.text).replace(/\n/g, '<br/>');
  const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;color:#102B50;border:1px solid #E2E7ED;border-radius:8px;overflow:hidden"><div style="background:#102B50;color:#fff;padding:16px 24px;font-weight:600">Cytitrustfund Bank Plc</div><div style="padding:24px;line-height:1.6"><h2 style="margin:0 0 12px;font-size:18px;color:#102B50">${heading}</h2><p style="margin:0;font-size:14px;color:#344054">${bodyHtml}</p></div></div>`;
  const headers: Record<string, string> = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
  if (params.idempotencyKey) {
    headers['Idempotency-Key'] = params.idempotencyKey.slice(0, 250);
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers,
      body: JSON.stringify({ from, to: [params.to], subject: params.subject, text: params.text, html }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function verifyTurnstile(token: unknown, remoteIp: string | undefined): Promise<boolean> {
  if (!isValidTurnstileSecret(process.env.TURNSTILE_SECRET_KEY)) return true;
  const secret = process.env.TURNSTILE_SECRET_KEY.trim();
  const cleaned = typeof token === 'string' ? token.trim() : '';
  if (!cleaned) return false;
  try {
    const form = new URLSearchParams({ secret, response: cleaned });
    if (remoteIp) form.set('remoteip', remoteIp);
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return Boolean(data.success);
  } catch {
    return false;
  }
}

async function fetchLiveFxRates(rawBase: string) {
  const base = rawBase.trim().toUpperCase();
  if (!FX_CURRENCIES.has(base)) {
    throw new Error('Unsupported base currency. Use USD, EUR, GBP, CHF, CAD, AUD, or JPY.');
  }
  const cached = fxCache.get(base);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  const targets = Array.from(FX_CURRENCIES).filter((c) => c !== base);
  const res = await fetch(`https://api.frankfurter.app/latest?from=${encodeURIComponent(base)}&to=${targets.join(',')}`);
  if (!res.ok) throw new Error('Live FX rate feed is temporarily unavailable.');
  const payload = (await res.json()) as { rates?: Record<string, number> };
  if (!payload.rates) throw new Error('Live FX rate feed returned invalid data.');

  const rates: Record<string, number> = {};
  for (const code of targets) {
    const val = Number(payload.rates[code]);
    if (Number.isFinite(val) && val > 0) rates[code] = val;
  }

  const result = { base, rates, source: 'ECB Frankfurter (free)', updatedAt: Date.now() };
  fxCache.set(base, { data: result, expiresAt: Date.now() + FX_CACHE_TTL_MS });
  return result;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      database: 'cloudflare-d1',
      storage: 'cloudflare-r2',
      mode: 'local-mirror',
      integrations: getIntegrationStatus(),
    });
  });

  app.get('/api/fx/rates', async (req: Request, res: Response) => {
    const base = String(req.query.base || 'USD');
    try {
      const data = await fetchLiveFxRates(base);
      return res.json(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch live FX rates.';
      return res.status(msg.startsWith('Unsupported base currency') ? 400 : 503).json({ error: msg });
    }
  });

  app.get('/api/admin/integrations/status', (req: Request, res: Response) => {
    const admin = verifyToken(getBearer(req));
    if (!admin || admin.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    return res.json({ integrations: getIntegrationStatus() });
  });

  // ── AUTH ───────────────────────────────────────────────────────────────────
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const envPass = process.env.ADMIN_PASSWORD?.trim();
    const storedHash = store.settings.admin_password_hash;
    const storedEmail = store.settings.admin_email || process.env.ADMIN_EMAIL?.trim() || DEFAULT_ADMIN_EMAIL;
    res.json({
      adminConfigured: Boolean(envPass || storedHash),
      adminEmailHint: envPass ? (process.env.ADMIN_EMAIL?.trim() || DEFAULT_ADMIN_EMAIL) : storedEmail,
      storageProvider: 'cloudflare-r2',
      databaseProvider: 'cloudflare-d1',
    });
  });

  app.post('/api/auth/register', async (req: Request, res: Response) => {
    if (!(await verifyTurnstile(req.body?.turnstileToken, req.ip))) {
      return res.status(403).json({ error: 'Security verification failed. Please retry the check.' });
    }
    const fullName = String(req.body?.fullName || '').trim().slice(0, 120);
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 254);
    const password = String(req.body?.password || '');
    if (fullName.length < 2) return res.status(400).json({ error: 'Enter your full name.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    if (Object.values(store.users).some((u) => u.email === email)) {
      return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    }

    const now = Date.now();
    const uid = genId('usr');
    store.users[uid] = {
      uid,
      email,
      fullName,
      role: 'customer',
      passwordHash: hashSecret(password),
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    };
    store.bankAccounts[uid] = {
      uid,
      ownerName: fullName,
      ownerEmail: email,
      accountStatus: 'active',
      accountNumberUsd: deriveAccNo(uid, '8401'),
      accountNumberEur: deriveAccNo(`${uid}:eur`, '9782'),
      accountNumberGbp: deriveAccNo(`${uid}:gbp`, '8263'),
      balanceUsd: STARTER_BALANCES.balanceUsd,
      balanceEur: STARTER_BALANCES.balanceEur,
      balanceGbp: STARTER_BALANCES.balanceGbp,
      riskNote: '',
      createdAt: now,
      updatedAt: now,
    };
    persistDb();
    const token = signToken({ sub: uid, email, name: fullName, role: 'customer', scope: 'app' });
    void sendEmailAlert({
      to: email,
      subject: 'Welcome to Cytitrustfund Bank Plc',
      heading: 'Your Account Is Ready',
      text: `Hello ${fullName},\n\nWelcome to Cytitrustfund Bank Plc. Your multi-currency USD, EUR, and GBP account portal is now active.`,
      idempotencyKey: `welcome-${uid}`,
    });
    return res.status(201).json({ token, user: { uid, email, fullName, role: 'customer', emailVerified: true } });
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    if (!(await verifyTurnstile(req.body?.turnstileToken, req.ip))) {
      return res.status(403).json({ error: 'Security verification failed. Please retry the check.' });
    }
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const user = Object.values(store.users).find((u) => u.email === email);
    if (!user || !verifySecret(password, user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const token = signToken({ sub: user.uid, email: user.email, name: user.fullName, role: user.role, scope: 'app' });
    return res.json({
      token,
      user: { uid: user.uid, email: user.email, fullName: user.fullName, role: user.role, emailVerified: true },
    });
  });

  app.post('/api/auth/admin/setup', (req: Request, res: Response) => {
    if (process.env.ADMIN_PASSWORD?.trim() || store.settings.admin_password_hash) {
      return res.status(403).json({ error: 'Administrator access has already been configured.' });
    }
    const email = String(req.body?.email || process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
    const fullName = String(req.body?.fullName || 'Bank Administrator').trim().slice(0, 120);
    const password = String(req.body?.password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ error: 'Enter a valid admin email.' });
    if (password.length < 8) return res.status(400).json({ error: 'Admin password must be at least 8 characters.' });

    store.settings.admin_password_hash = hashSecret(password);
    store.settings.admin_email = email;
    store.settings.admin_name = fullName;
    addAudit(email, 'ADMIN_INITIAL_CLAIM', null, 'Initial administrator credentials claimed.');
    persistDb();

    const uid = `admin_${crypto.createHash('sha256').update(email).digest('hex').slice(0, 12)}`;
    const token = signToken({ sub: uid, email, name: fullName, role: 'admin', scope: 'app' });
    return res.status(201).json({ token, user: { uid, email, fullName, role: 'admin', emailVerified: true } });
  });

  app.post('/api/auth/admin/login', (req: Request, res: Response) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const envPass = process.env.ADMIN_PASSWORD?.trim();
    const envEmail = (process.env.ADMIN_EMAIL?.trim() || DEFAULT_ADMIN_EMAIL).toLowerCase();

    let ok = false;
    let resolvedEmail = envEmail;
    const resolvedName = store.settings.admin_name || 'Bank Administrator';

    if (envPass) {
      ok = constantTimeStr(password, envPass);
      resolvedEmail = envEmail;
    } else {
      const storedHash = store.settings.admin_password_hash;
      const storedEmail = (store.settings.admin_email || envEmail).toLowerCase();
      if (!storedHash) {
        return res.status(409).json({ error: 'Admin password has not been set up yet. Complete first-run setup.' });
      }
      if (email && email !== storedEmail) {
        return res.status(401).json({ error: 'Invalid administrator credentials.' });
      }
      ok = verifySecret(password, storedHash);
      resolvedEmail = storedEmail;
    }

    if (!ok) return res.status(401).json({ error: 'Invalid administrator credentials.' });
    const uid = `admin_${crypto.createHash('sha256').update(resolvedEmail).digest('hex').slice(0, 12)}`;
    const token = signToken({ sub: uid, email: resolvedEmail, name: resolvedName, role: 'admin', scope: 'app' });
    return res.json({ token, user: { uid, email: resolvedEmail, fullName: resolvedName, role: 'admin', emailVerified: true } });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const payload = verifyToken(getBearer(req));
    if (!payload || payload.scope !== 'app') return res.status(401).json({ error: 'Authentication required.' });
    return res.json({
      user: { uid: payload.sub, email: payload.email, fullName: payload.name, role: payload.role, emailVerified: true },
    });
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // ── BANKING ────────────────────────────────────────────────────────────────
  app.get('/api/banking/my-account', (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.scope !== 'app') return res.status(401).json({ error: 'Authentication required.' });
    return res.json({ account: store.bankAccounts[session.sub] || null });
  });

  app.post('/api/banking/my-account/ensure', (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.scope !== 'app') return res.status(401).json({ error: 'Authentication required.' });
    if (!store.bankAccounts[session.sub]) {
      const now = Date.now();
      store.bankAccounts[session.sub] = {
        uid: session.sub,
        ownerName: session.name,
        ownerEmail: session.email,
        accountStatus: 'active',
        accountNumberUsd: deriveAccNo(session.sub, '8401'),
        accountNumberEur: deriveAccNo(`${session.sub}:eur`, '9782'),
        accountNumberGbp: deriveAccNo(`${session.sub}:gbp`, '8263'),
        balanceUsd: STARTER_BALANCES.balanceUsd,
        balanceEur: STARTER_BALANCES.balanceEur,
        balanceGbp: STARTER_BALANCES.balanceGbp,
        riskNote: '',
        createdAt: now,
        updatedAt: now,
      };
      persistDb();
    }
    return res.json({ account: store.bankAccounts[session.sub] });
  });

  app.get('/api/banking/my-transactions', (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.scope !== 'app') return res.status(401).json({ error: 'Authentication required.' });
    const rows = Object.values(store.transactions)
      .filter((t) => t.ownerUid === session.sub)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 100);
    return res.json({ transactions: rows });
  });

  app.post('/api/banking/transactions/request', (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.scope !== 'app') return res.status(401).json({ error: 'Authentication required.' });
    const currency = String(req.body?.currency) as CurrencyCode;
    const direction = String(req.body?.direction) as TransactionDirection;
    const category = String(req.body?.category) as TransactionCategory;
    const amount = roundMoney(Number(req.body?.amount));
    const description = String(req.body?.description || '').trim().slice(0, 240);
    const reference = String(req.body?.reference || genRef()).trim().slice(0, 120);
    const effectiveDate = String(req.body?.effectiveDate || new Date().toISOString().slice(0, 10)).slice(0, 40);

    if (!['USD', 'EUR', 'GBP'].includes(currency) || !['credit', 'debit'].includes(direction)) {
      return res.status(400).json({ error: 'Invalid transaction parameters.' });
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_TX_AMOUNT || !description) {
      return res.status(400).json({ error: 'Valid amount and description are required.' });
    }
    const txId = genId('tx');
    const now = Date.now();
    store.transactions[txId] = {
      txId,
      ownerUid: session.sub,
      ownerName: session.name,
      ownerEmail: session.email,
      currency,
      direction,
      amount,
      description,
      reference,
      category,
      status: 'pending',
      initiatedBy: 'user',
      adminNote: '',
      effectiveDate,
      createdAt: now,
      updatedAt: now,
    };
    persistDb();
    return res.status(201).json({ txId });
  });

  app.get('/api/banking/admin/accounts', (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    const accounts = Object.values(store.bankAccounts).sort((a, b) => b.updatedAt - a.updatedAt);
    return res.json({ accounts });
  });

  app.get('/api/banking/admin/transactions', (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    const transactions = Object.values(store.transactions).sort((a, b) => b.createdAt - a.createdAt);
    return res.json({ transactions });
  });

  app.post('/api/banking/admin/transactions/:txId/approve', async (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    const tx = store.transactions[String(req.params.txId)];
    if (!tx) return res.status(404).json({ error: 'Transaction not found.' });
    if (tx.status !== 'pending') return res.status(400).json({ error: 'Only pending transactions can be approved.' });
    const acc = store.bankAccounts[tx.ownerUid];
    if (!acc) return res.status(404).json({ error: 'Client bank account not found.' });
    const k = balanceKey(tx.currency);
    const next = roundMoney(acc[k] + signedDelta(tx.direction, tx.amount));
    if (next < 0) return res.status(400).json({ error: `Insufficient ${tx.currency} balance to approve this debit.` });
    if (next > MAX_BALANCE) return res.status(400).json({ error: 'Resulting balance exceeds account limit.' });
    acc[k] = next;
    acc.updatedAt = Date.now();
    tx.status = 'approved';
    tx.adminNote = String(req.body?.adminNote || '').trim().slice(0, 500);
    tx.updatedAt = Date.now();
    persistDb();
    if (acc.ownerEmail) {
      await sendEmailAlert({
        to: acc.ownerEmail,
        subject: `Transaction Approved — ${tx.currency} ${tx.amount.toFixed(2)}`,
        heading: 'Transaction Approved',
        text: `Hello ${acc.ownerName || 'Client'},\n\nYour ${tx.direction} transaction (${tx.reference || tx.txId}) for ${tx.currency} ${tx.amount.toFixed(2)} has been approved. Updated ${tx.currency} balance: ${next.toFixed(2)}.`,
        idempotencyKey: `tx-${tx.txId}-approved`,
      });
    }
    return res.json({ ok: true });
  });

  app.post('/api/banking/admin/transactions/:txId/decline', async (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    const tx = store.transactions[String(req.params.txId)];
    if (!tx) return res.status(404).json({ error: 'Transaction not found.' });
    if (tx.status !== 'pending') return res.status(400).json({ error: 'Only pending transactions can be declined.' });
    tx.status = 'declined';
    tx.adminNote = String(req.body?.adminNote || '').trim().slice(0, 500);
    tx.updatedAt = Date.now();
    persistDb();
    const acc = store.bankAccounts[tx.ownerUid];
    if (acc?.ownerEmail) {
      await sendEmailAlert({
        to: acc.ownerEmail,
        subject: `Transaction Declined — ${tx.currency} ${tx.amount.toFixed(2)}`,
        heading: 'Transaction Declined',
        text: `Hello ${acc.ownerName || 'Client'},\n\nYour transaction (${tx.reference || tx.txId}) for ${tx.currency} ${tx.amount.toFixed(2)} was declined.${tx.adminNote ? `\n\nReason: ${tx.adminNote}` : ''}`,
        idempotencyKey: `tx-${tx.txId}-declined`,
      });
    }
    return res.json({ ok: true });
  });

  app.post('/api/banking/admin/transactions', (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    const acc = store.bankAccounts[String(req.body?.ownerUid || '')];
    if (!acc) return res.status(404).json({ error: 'Client bank account not found.' });
    const currency = String(req.body?.currency) as CurrencyCode;
    const direction = String(req.body?.direction) as TransactionDirection;
    const category = String(req.body?.category) as TransactionCategory;
    const status: 'approved' | 'pending' = req.body?.status === 'pending' ? 'pending' : 'approved';
    const amount = roundMoney(Number(req.body?.amount));
    const description = String(req.body?.description || '').trim().slice(0, 240);
    if (!['USD', 'EUR', 'GBP'].includes(currency) || !Number.isFinite(amount) || amount <= 0 || !description) {
      return res.status(400).json({ error: 'Valid currency, amount, and description are required.' });
    }
    if (status === 'approved') {
      const k = balanceKey(currency);
      const next = roundMoney(acc[k] + signedDelta(direction, amount));
      if (next < 0) return res.status(400).json({ error: `Insufficient ${currency} balance for this debit.` });
      acc[k] = next;
      acc.updatedAt = Date.now();
    }
    const txId = genId('tx');
    const now = Date.now();
    store.transactions[txId] = {
      txId,
      ownerUid: acc.uid,
      ownerName: acc.ownerName,
      ownerEmail: acc.ownerEmail,
      currency,
      direction,
      amount,
      description,
      reference: String(req.body?.reference || genRef()).trim().slice(0, 120),
      category,
      status,
      initiatedBy: 'admin',
      adminNote: String(req.body?.adminNote || '').trim().slice(0, 500),
      effectiveDate: String(req.body?.effectiveDate || new Date().toISOString().slice(0, 10)).slice(0, 40),
      createdAt: now,
      updatedAt: now,
    };
    persistDb();
    return res.status(201).json({ txId });
  });

  app.put('/api/banking/admin/transactions/:txId', (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    const prev = store.transactions[String(req.params.txId)];
    if (!prev) return res.status(404).json({ error: 'Transaction not found.' });
    const acc = store.bankAccounts[prev.ownerUid];
    if (!acc) return res.status(404).json({ error: 'Client bank account not found.' });

    const currency = String(req.body?.currency) as CurrencyCode;
    const direction = String(req.body?.direction) as TransactionDirection;
    const amount = roundMoney(Number(req.body?.amount));
    const status = String(req.body?.status) as TransactionStatus;
    const balances: Record<CurrencyCode, number> = {
      USD: acc.balanceUsd,
      EUR: acc.balanceEur,
      GBP: acc.balanceGbp,
    };
    if (prev.status === 'approved') {
      balances[prev.currency] = roundMoney(balances[prev.currency] - signedDelta(prev.direction, prev.amount));
    }
    if (status === 'approved') {
      balances[currency] = roundMoney(balances[currency] + signedDelta(direction, amount));
    }
    for (const c of ['USD', 'EUR', 'GBP'] as CurrencyCode[]) {
      if (balances[c] < 0) return res.status(400).json({ error: `This update would make the ${c} balance negative.` });
    }
    acc.balanceUsd = balances.USD;
    acc.balanceEur = balances.EUR;
    acc.balanceGbp = balances.GBP;
    acc.updatedAt = Date.now();
    prev.currency = currency;
    prev.direction = direction;
    prev.amount = amount;
    prev.description = String(req.body?.description || '').trim().slice(0, 240);
    prev.reference = String(req.body?.reference || '').trim().slice(0, 120);
    prev.category = String(req.body?.category) as TransactionCategory;
    prev.status = status;
    prev.adminNote = String(req.body?.adminNote || '').trim().slice(0, 500);
    prev.effectiveDate = String(req.body?.effectiveDate || '').trim().slice(0, 40) || prev.effectiveDate;
    prev.updatedAt = Date.now();
    persistDb();
    return res.json({ ok: true });
  });

  app.delete('/api/banking/admin/transactions/:txId', (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    const txId = String(req.params.txId);
    const prev = store.transactions[txId];
    if (!prev) return res.status(404).json({ error: 'Transaction not found.' });
    if (prev.status === 'approved') {
      const acc = store.bankAccounts[prev.ownerUid];
      if (acc) {
        const k = balanceKey(prev.currency);
        const next = roundMoney(acc[k] - signedDelta(prev.direction, prev.amount));
        if (next < 0) return res.status(400).json({ error: `Cannot delete this approved credit because it would make the ${prev.currency} balance negative.` });
        acc[k] = next;
        acc.updatedAt = Date.now();
      }
    }
    delete store.transactions[txId];
    persistDb();
    return res.json({ ok: true });
  });

  app.patch('/api/banking/admin/accounts/:uid/monitoring', (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    const acc = store.bankAccounts[String(req.params.uid)];
    if (!acc) return res.status(404).json({ error: 'Account not found.' });
    acc.accountStatus = String(req.body?.accountStatus) as AccountStatus;
    acc.riskNote = String(req.body?.riskNote || '').trim().slice(0, 500);
    acc.updatedAt = Date.now();
    persistDb();
    return res.json({ ok: true });
  });

  // ── CHAT ───────────────────────────────────────────────────────────────────
  app.get('/api/chat/threads', (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.scope !== 'app') return res.status(401).json({ error: 'Authentication required.' });
    const threads = Object.values(store.chatThreads)
      .filter((t) => session.role === 'admin' || t.visitorUid === session.sub)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return res.json({ threads });
  });

  app.post('/api/chat/threads/message', (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.scope !== 'app') return res.status(401).json({ error: 'Authentication required.' });
    const text = String(req.body?.text || '').trim().slice(0, 2000);
    if (!text) return res.status(400).json({ error: 'Message cannot be empty.' });
    const now = Date.now();
    const existingId = req.body?.existingOpenThreadId ? String(req.body.existingOpenThreadId) : null;
    if (!existingId) {
      const threadId = genId('thr');
      store.chatThreads[threadId] = {
        threadId,
        visitorUid: session.sub,
        visitorName: session.name,
        visitorEmail: session.email,
        status: 'open',
        lastMessageText: text,
        lastSenderRole: 'visitor',
        unreadForAdmin: 1,
        unreadForVisitor: 0,
        createdAt: now,
        updatedAt: now,
      };
      store.chatMessages[threadId] = [
        { messageId: genId('msg'), threadId, senderUid: session.sub, senderName: session.name, senderRole: 'visitor', text, createdAt: now },
      ];
      persistDb();
      return res.status(201).json({ threadId });
    }
    const thread = store.chatThreads[existingId];
    if (!thread || thread.visitorUid !== session.sub) return res.status(404).json({ error: 'Thread not found.' });
    thread.lastMessageText = text;
    thread.lastSenderRole = 'visitor';
    thread.unreadForAdmin += 1;
    thread.unreadForVisitor = 0;
    thread.updatedAt = now;
    store.chatMessages[existingId] = [
      ...(store.chatMessages[existingId] || []),
      { messageId: genId('msg'), threadId: existingId, senderUid: session.sub, senderName: session.name, senderRole: 'visitor', text, createdAt: now },
    ];
    persistDb();
    return res.json({ threadId: existingId });
  });

  app.get('/api/chat/threads/:threadId/messages', (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.scope !== 'app') return res.status(401).json({ error: 'Authentication required.' });
    const thread = store.chatThreads[String(req.params.threadId)];
    if (!thread) return res.status(404).json({ error: 'Thread not found.' });
    if (session.role !== 'admin' && thread.visitorUid !== session.sub) return res.status(403).json({ error: 'Access denied.' });
    return res.json({ messages: store.chatMessages[thread.threadId] || [] });
  });

  app.post('/api/chat/threads/:threadId/read', (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.scope !== 'app') return res.status(401).json({ error: 'Authentication required.' });
    const thread = store.chatThreads[String(req.params.threadId)];
    if (thread && thread.visitorUid === session.sub) {
      thread.unreadForVisitor = 0;
      thread.updatedAt = Date.now();
      persistDb();
    }
    return res.json({ ok: true });
  });

  app.post('/api/chat/admin/threads/:threadId/reply', (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    const thread = store.chatThreads[String(req.params.threadId)];
    if (!thread) return res.status(404).json({ error: 'Thread not found.' });
    const text = String(req.body?.text || '').trim().slice(0, 2000);
    if (!text) return res.status(400).json({ error: 'Reply cannot be empty.' });
    const now = Date.now();
    thread.status = 'open';
    thread.lastMessageText = text;
    thread.lastSenderRole = 'admin';
    thread.unreadForAdmin = 0;
    thread.unreadForVisitor += 1;
    thread.updatedAt = now;
    store.chatMessages[thread.threadId] = [
      ...(store.chatMessages[thread.threadId] || []),
      { messageId: genId('msg'), threadId: thread.threadId, senderUid: session.sub, senderName: session.name, senderRole: 'admin', text, createdAt: now },
    ];
    persistDb();
    return res.json({ ok: true });
  });

  app.post('/api/chat/admin/threads/:threadId/read', (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    const thread = store.chatThreads[String(req.params.threadId)];
    if (thread) {
      thread.unreadForAdmin = 0;
      thread.updatedAt = Date.now();
      persistDb();
    }
    return res.json({ ok: true });
  });

  app.patch('/api/chat/admin/threads/:threadId/status', (req: Request, res: Response) => {
    const session = verifyToken(getBearer(req));
    if (!session || session.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    const thread = store.chatThreads[String(req.params.threadId)];
    if (thread) {
      thread.status = req.body?.status === 'resolved' ? 'resolved' : 'open';
      thread.unreadForAdmin = 0;
      thread.updatedAt = Date.now();
      persistDb();
    }
    return res.json({ ok: true });
  });

  // ── ONBOARDING + R2 MIRROR ─────────────────────────────────────────────────
  app.post('/api/onboarding/register', async (req: Request, res: Response) => {
    if (!(await verifyTurnstile(req.body?.turnstileToken, req.ip))) {
      return res.status(403).json({ error: 'Security verification failed. Please retry the check.' });
    }
    const fullName = String(req.body?.fullName || '').trim().slice(0, 120);
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 254);
    const mobileCountryCode = String(req.body?.mobileCountryCode || '+1').trim().slice(0, 10);
    const mobileNumber = String(req.body?.mobileNumber || '').replace(/[^\d]/g, '').slice(0, 20);
    const countryOfResidence = String(req.body?.countryOfResidence || '').trim().slice(0, 100);
    if (fullName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || mobileNumber.length < 6 || !countryOfResidence) {
      return res.status(400).json({ error: 'Please complete all required registration fields.' });
    }
    if (Object.values(store.onboardingApplications).some((a) => a.email === email)) {
      return res.status(409).json({
        error: 'An account application already exists for this email address. Please sign in to resume or track your application.',
      });
    }
    const seq = Object.keys(store.onboardingApplications).length + 1;
    const appId = `CTB-${new Date().getFullYear()}-${String(seq).padStart(5, '0')}`;
    const now = Date.now();
    const record: LocalApplication = {
      appId,
      email,
      fullName,
      mobileCountryCode,
      mobileNumber,
      countryOfResidence,
      currentStage: 'personal_information',
      completedStages: ['registration'],
      status: 'APPLICATION STARTED',
      accountStatus: 'APPLICATION STARTED',
      approvalType: null,
      statusNote: '',
      personalInfo: null,
      kyc: null,
      accountConfig: null,
      passwordHash: null,
      pinHash: null,
      securityUpdatedAt: 0,
      demoAccount: null,
      documents: {},
      createdAt: now,
      updatedAt: now,
      submittedAt: null,
      verificationDurationSeconds: null,
      verificationDeadline: null,
      approvedAt: null,
    };
    store.onboardingApplications[appId] = record;
    addAudit(email, 'APPLICATION_STARTED', appId, 'Registered onboarding profile.');
    persistDb();
    const token = signToken({ sub: appId, email, name: fullName, role: 'customer', scope: 'onboarding' });
    return res.status(201).json({ token, application: toPublicApplication(record), nextRoute: '/personal-information' });
  });

  app.post('/api/onboarding/login', async (req: Request, res: Response) => {
    if (!(await verifyTurnstile(req.body?.turnstileToken, req.ip))) {
      return res.status(403).json({ error: 'Security verification failed. Please retry the check.' });
    }
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const record = Object.values(store.onboardingApplications).find((a) => a.email === email);
    if (!record || !verifySecret(password, record.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const token = signToken({ sub: record.appId, email, name: record.fullName, role: 'customer', scope: 'onboarding' });
    return res.json({ token, application: toPublicApplication(record) });
  });

  app.post('/api/onboarding/logout', (_req: Request, res: Response) => res.json({ ok: true }));

  app.get('/api/onboarding/admin/applications', (req: Request, res: Response) => {
    const admin = verifyToken(getBearer(req));
    if (!admin || admin.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    const applications = Object.values(store.onboardingApplications)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(toPublicApplication);
    return res.json({
      applications,
      auditLogs: store.auditLogs,
      settings: {
        verificationDurationSeconds: Number(store.settings.verification_duration_seconds || 21600),
        updatedAt: Date.now(),
      },
      storageProvider: 'cloudflare-r2',
      bucketLabel: 'FILES_BUCKET (Cloudflare R2)',
    });
  });

  app.get('/api/onboarding/admin/settings', (req: Request, res: Response) => {
    const admin = verifyToken(getBearer(req));
    if (!admin || admin.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    return res.json({
      settings: {
        verificationDurationSeconds: Number(store.settings.verification_duration_seconds || 21600),
        updatedAt: Date.now(),
      },
    });
  });

  app.post('/api/onboarding/admin/settings', (req: Request, res: Response) => {
    const admin = verifyToken(getBearer(req));
    if (!admin || admin.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    const secs = Math.max(10, Math.min(60 * 60 * 24 * 30, Math.round(Number(req.body?.verificationDurationSeconds || 21600))));
    store.settings.verification_duration_seconds = String(secs);
    if (req.body?.recalculatePending) {
      const deadline = Date.now() + secs * 1000;
      for (const a of Object.values(store.onboardingApplications)) {
        if (a.status === 'VERIFICATION PENDING') {
          a.verificationDurationSeconds = secs;
          a.verificationDeadline = deadline;
          a.updatedAt = Date.now();
        }
      }
    }
    addAudit(admin.email, 'TIMER_UPDATED', null, `Verification timer set to ${secs}s.`);
    persistDb();
    return res.json({ settings: { verificationDurationSeconds: secs, updatedAt: Date.now() } });
  });

  app.get('/api/onboarding/admin/applications/:appId/document/:side', (req: Request, res: Response) => {
    const admin = verifyToken(getBearer(req));
    if (!admin || admin.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    const record = store.onboardingApplications[String(req.params.appId)];
    const side = req.params.side === 'back' ? 'back' : 'front';
    const doc = record?.documents?.[side];
    if (!doc) return res.status(404).json({ error: 'Document not found.' });
    const resolved = safeResolveR2(doc.r2Key);
    if (!resolved || !fs.existsSync(resolved)) return res.status(404).json({ error: 'File object missing.' });
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.sendFile(resolved);
  });

  app.post('/api/onboarding/admin/applications/:appId/status', async (req: Request, res: Response) => {
    const admin = verifyToken(getBearer(req));
    if (!admin || admin.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
    const record = store.onboardingApplications[String(req.params.appId)];
    if (!record) return res.status(404).json({ error: 'Application not found.' });
    const status = String(req.body?.status) as ApplicationStatus;
    const note = String(req.body?.note || '').trim().slice(0, 500);
    record.status = status;
    record.accountStatus = status;
    record.statusNote = note;
    record.updatedAt = Date.now();
    if (status === 'APPROVED') {
      record.approvalType = 'DEMO APPROVAL';
      record.approvedAt = record.approvedAt || Date.now();
      if (!record.demoAccount) {
        record.demoAccount = {
          demoAccountNumber: deriveAccNo(record.appId, '8409'),
          demoIban: `GB29CYTI${String(Math.abs(record.appId.length * 7919) % 10000000000).padStart(10, '0')}`,
          demoRoutingRef: 'CYTIGB2LXXX',
          demoCardLast4: String((Date.now() % 9000) + 1000),
          demoCardExpiry: '12/30',
          demoCardLabel: 'Cytitrustfund Global Debit',
          demoBalance: 0,
          demoLedger: [],
        };
      }
    }
    addAudit(admin.email, 'STATUS_UPDATED', record.appId, `Application marked ${status}. ${note}`);
    persistDb();
    const cfg = (record.accountConfig || {}) as { emailAlerts?: boolean };
    if (record.email && cfg.emailAlerts !== false) {
      await sendEmailAlert({
        to: record.email,
        subject: `Application Update (${record.appId}): ${status}`,
        heading: `Application Status: ${status}`,
        text: `Hello ${record.fullName},\n\nYour Cytitrustfund Bank Plc account application (${record.appId}) has been updated to: ${status}.${note ? `\n\nReviewer note: ${note}` : ''}`,
        idempotencyKey: `onb-${record.appId}-${status}-${record.updatedAt}`,
      });
    }
    return res.json({ application: toPublicApplication(record) });
  });

  function requireOnboarding(req: Request, res: Response): LocalApplication | null {
    const s = verifyToken(getBearer(req));
    if (!s || s.scope !== 'onboarding') {
      res.status(401).json({ error: 'Onboarding session required.' });
      return null;
    }
    const record = store.onboardingApplications[s.sub];
    if (!record) {
      res.status(404).json({ error: 'Application not found.' });
      return null;
    }
    return record;
  }

  app.get('/api/onboarding/me', (req: Request, res: Response) => {
    const record = requireOnboarding(req, res);
    if (!record) return;
    return res.json({ application: toPublicApplication(record) });
  });

  app.post('/api/onboarding/personal-information', (req: Request, res: Response) => {
    const record = requireOnboarding(req, res);
    if (!record) return;
    record.personalInfo = req.body;
    if (!record.completedStages.includes('personal_information')) record.completedStages.push('personal_information');
    record.currentStage = 'identity_verification';
    record.status = 'INFORMATION SUBMITTED';
    record.accountStatus = 'INFORMATION SUBMITTED';
    record.updatedAt = Date.now();
    persistDb();
    return res.json({ application: toPublicApplication(record), nextRoute: '/identity-verification' });
  });

  app.post('/api/onboarding/identity-verification/upload', (req: Request, res: Response) => {
    const record = requireOnboarding(req, res);
    if (!record) return;
    const side: 'front' | 'back' = req.body?.side === 'back' ? 'back' : 'front';
    const originalName = String(req.body?.fileName || 'document.png').slice(0, 180);
    const mimeType = String(req.body?.mimeType || 'image/png').toLowerCase();
    const b64 = String(req.body?.dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
    const ext = path.extname(originalName).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.has(mimeType)) {
      return res.status(400).json({ error: 'Only JPG, PNG, and PDF files are permitted.' });
    }
    const bytes = Buffer.from(b64, 'base64');
    if (bytes.length === 0 || bytes.length > MAX_UPLOAD_BYTES) {
      return res.status(400).json({ error: 'File must be between 1 byte and 5 MB.' });
    }
    const safeApp = record.appId.replace(/[^a-zA-Z0-9_-]/g, '');
    const r2Key = `kyc/${safeApp}/${side}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
    const fullPath = safeResolveR2(r2Key);
    if (!fullPath) return res.status(400).json({ error: 'Invalid upload path.' });
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, bytes);

    record.documents[side] = {
      side,
      r2Key,
      originalName,
      mimeType,
      sizeBytes: bytes.length,
      uploadedAt: Date.now(),
    };
    record.updatedAt = Date.now();
    addAudit(record.email, 'DOCUMENT_UPLOADED_R2', record.appId, `Uploaded ${side} ID document.`);
    persistDb();
    return res.json({ application: toPublicApplication(record) });
  });

  app.delete('/api/onboarding/identity-verification/upload/:side', (req: Request, res: Response) => {
    const record = requireOnboarding(req, res);
    if (!record) return;
    const side: 'front' | 'back' = req.params.side === 'back' ? 'back' : 'front';
    const prev = record.documents[side];
    if (prev) {
      const resolved = safeResolveR2(prev.r2Key);
      if (resolved && fs.existsSync(resolved)) fs.unlinkSync(resolved);
      delete record.documents[side];
      record.updatedAt = Date.now();
      persistDb();
    }
    return res.json({ application: toPublicApplication(record) });
  });

  app.get('/api/onboarding/identity-verification/document/:side', (req: Request, res: Response) => {
    const record = requireOnboarding(req, res);
    if (!record) return;
    const side: 'front' | 'back' = req.params.side === 'back' ? 'back' : 'front';
    const doc = record.documents[side];
    if (!doc) return res.status(404).json({ error: 'Document not found.' });
    const resolved = safeResolveR2(doc.r2Key);
    if (!resolved || !fs.existsSync(resolved)) return res.status(404).json({ error: 'File object missing.' });
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.sendFile(resolved);
  });

  app.post('/api/onboarding/identity-verification', (req: Request, res: Response) => {
    const record = requireOnboarding(req, res);
    if (!record) return;
    record.kyc = { ...req.body, verificationStatus: 'VERIFICATION PENDING' };
    if (!record.completedStages.includes('identity_verification')) record.completedStages.push('identity_verification');
    record.currentStage = 'account_configuration';
    record.updatedAt = Date.now();
    persistDb();
    return res.json({ application: toPublicApplication(record), nextRoute: '/account-configuration' });
  });

  app.post('/api/onboarding/account-configuration', (req: Request, res: Response) => {
    const record = requireOnboarding(req, res);
    if (!record) return;
    record.accountConfig = { ...req.body, acceptedTermsAt: Date.now() };
    if (!record.completedStages.includes('account_configuration')) record.completedStages.push('account_configuration');
    record.currentStage = 'security_setup';
    record.updatedAt = Date.now();
    persistDb();
    return res.json({ application: toPublicApplication(record), nextRoute: '/security-setup' });
  });

  app.post('/api/onboarding/security-setup', async (req: Request, res: Response) => {
    const record = requireOnboarding(req, res);
    if (!record) return;
    const password = String(req.body?.password || '');
    const pin = String(req.body?.pin || '');
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    if (!/^\d{4,6}$/.test(pin)) return res.status(400).json({ error: 'Security PIN must be 4 to 6 digits.' });
    const secs = Number(store.settings.verification_duration_seconds || 21600);
    const now = Date.now();
    record.passwordHash = hashSecret(password);
    record.pinHash = hashSecret(pin);
    record.securityUpdatedAt = now;
    if (!record.completedStages.includes('security_setup')) record.completedStages.push('security_setup');
    record.currentStage = 'account_verification';
    record.status = 'VERIFICATION PENDING';
    record.accountStatus = 'VERIFICATION PENDING';
    record.submittedAt = now;
    record.verificationDurationSeconds = secs;
    record.verificationDeadline = now + secs * 1000;
    record.updatedAt = now;
    addAudit(record.email, 'APPLICATION_SUBMITTED', record.appId, 'Security credentials set and queued for review.');
    persistDb();
    const cfg = (record.accountConfig || {}) as { emailAlerts?: boolean };
    if (record.email && cfg.emailAlerts !== false) {
      await sendEmailAlert({
        to: record.email,
        subject: `Application Received — ${record.appId}`,
        heading: 'Onboarding Application Submitted',
        text: `Hello ${record.fullName},\n\nWe have received your Cytitrustfund Bank Plc onboarding application (${record.appId}). It is now queued for verification review.`,
        idempotencyKey: `onb-${record.appId}-submitted`,
      });
    }
    return res.json({ application: toPublicApplication(record), nextRoute: '/account-verification' });
  });

  app.post('/api/onboarding/complete-verification-screen', (req: Request, res: Response) => {
    const record = requireOnboarding(req, res);
    if (!record) return;
    if (!record.completedStages.includes('account_verification')) record.completedStages.push('account_verification');
    record.updatedAt = Date.now();
    persistDb();
    return res.json({ application: toPublicApplication(record) });
  });

  app.post('/api/onboarding/fund-demo', (req: Request, res: Response) => {
    const record = requireOnboarding(req, res);
    if (!record) return;
    if (record.status !== 'APPROVED') return res.status(400).json({ error: 'Funding is available once approved.' });
    const amount = roundMoney(Number(req.body?.amount));
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
      return res.status(400).json({ error: 'Enter a valid amount between 0.01 and 1,000,000.00.' });
    }
    const baseCurrency = String((record.accountConfig as { baseCurrency?: string } | null)?.baseCurrency || 'USD');
    if (!record.demoAccount) {
      record.demoAccount = {
        demoAccountNumber: deriveAccNo(record.appId, '8409'),
        demoIban: '',
        demoRoutingRef: 'CYTIGB2LXXX',
        demoCardLast4: '4821',
        demoCardExpiry: '12/30',
        demoCardLabel: 'Cytitrustfund Global Debit',
        demoBalance: 0,
        demoLedger: [],
      };
    }
    record.demoAccount.demoBalance = roundMoney(record.demoAccount.demoBalance + amount);
    record.demoAccount.demoLedger.unshift({
      id: genId('fd'),
      amount,
      currency: baseCurrency,
      method: String(req.body?.method || 'Bank Transfer').slice(0, 80),
      reference: genRef(),
      createdAt: Date.now(),
    });
    record.updatedAt = Date.now();
    persistDb();
    return res.json({ application: toPublicApplication(record) });
  });

  // Mount Vite in dev or static dist in production
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cytitrustfund Bank Plc server listening on http://localhost:${PORT} (zero-Firebase D1/R2 API mirror)`);
  });
}

void startServer();
