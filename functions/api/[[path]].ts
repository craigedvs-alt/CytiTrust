// Cytitrustfund Bank Plc — Native Cloudflare Pages Functions Backend
// Powered exclusively by Cloudflare D1 (SQL database) and Cloudflare R2 (file storage).
// Zero Firebase or external database dependencies.

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: boolean }>;
  run(): Promise<{ success: boolean; meta?: { changes?: number } }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<T[]>;
}

interface R2ObjectBody {
  body: ReadableStream | null;
  httpMetadata?: {
    contentType?: string;
    contentDisposition?: string;
  };
  size: number;
  writeHttpMetadata(headers: Headers): void;
}

interface R2Bucket {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | ReadableStream | string | Blob,
    options?: {
      httpMetadata?: {
        contentType?: string;
        contentDisposition?: string;
      };
    }
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectBody | null>;
  delete(keys: string | string[]): Promise<void>;
}

interface Env {
  DB: D1Database;
  FILES_BUCKET: R2Bucket;
  SESSION_SECRET?: string;
  ADMIN_PASSWORD?: string;
  ADMIN_EMAIL?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  TURNSTILE_SECRET_KEY?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
  params: { path?: string | string[] };
}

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

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_TX_AMOUNT = 100_000_000;
const MAX_BALANCE = 1_000_000_000;
const DEFAULT_ADMIN_EMAIL = 'admin@cytitrustfund.local';
const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.pdf']);
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'application/pdf']);
const VALID_CURRENCIES = new Set<CurrencyCode>(['USD', 'EUR', 'GBP']);
const VALID_DIRECTIONS = new Set<TransactionDirection>(['credit', 'debit']);
const VALID_CATEGORIES = new Set<TransactionCategory>([
  'transfer',
  'deposit',
  'withdrawal',
  'adjustment',
  'fee',
]);
const VALID_ACCOUNT_STATUSES = new Set<AccountStatus>(['active', 'under_review', 'restricted']);
const VALID_TX_STATUSES = new Set<TransactionStatus>(['pending', 'approved', 'declined']);

const STARTER_BALANCES = {
  balanceUsd: 0,
  balanceEur: 0,
  balanceGbp: 0,
};


let ephemeralSessionSecret: string | null = null;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function getSessionSecret(env: Env): string {
  const configured = env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) return configured;
  if (!ephemeralSessionSecret) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    ephemeralSessionSecret = bytesToHex(bytes);
  }
  return ephemeralSessionSecret;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim();
  if (clean.length % 2 !== 0) return new Uint8Array(new ArrayBuffer(0));
  const buf = new ArrayBuffer(clean.length / 2);
  const out = new Uint8Array(buf);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function base64UrlEncode(input: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < input.length; i += 1) {
    binary += String.fromCharCode(input[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hashSecret(value: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(value),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256' },
    key,
    256
  );
  return `pbkdf2$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}

async function verifySecret(value: string, stored: string | null | undefined): Promise<boolean> {
  if (!stored) return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const salt = hexToBytes(parts[1]);
  const expectedHex = parts[2];
  if (!salt.length || !expectedHex) return false;

  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(value),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256' },
    key,
    256
  );
  return constantTimeEqual(bytesToHex(new Uint8Array(bits)), expectedHex);
}

async function signToken(payload: Omit<TokenPayload, 'exp'>, env: Env): Promise<string> {
  const full: TokenPayload = { ...payload, exp: Date.now() + TOKEN_TTL_MS };
  const body = base64UrlEncode(textEncoder.encode(JSON.stringify(full)));
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(getSessionSecret(env)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, textEncoder.encode(body)));
  return `${body}.${base64UrlEncode(sig)}`;
}

async function verifyToken(token: string | null, env: Env): Promise<TokenPayload | null> {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(getSessionSecret(env)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const expected = base64UrlEncode(
    new Uint8Array(await crypto.subtle.sign('HMAC', key, textEncoder.encode(body)))
  );
  if (!constantTimeEqual(sig, expected)) return null;

  try {
    const parsed = JSON.parse(textDecoder.decode(base64UrlDecode(body))) as TokenPayload;
    if (!parsed?.sub || !parsed?.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getBearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization') || '';
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  return header.slice(7).trim() || null;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function errorResponse(message: string, status = 400): Response {
  return jsonResponse({ error: message }, status);
}

function roundMoney(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

function generateRef(): string {
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const rand = crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000;
  return `CTF-${stamp}-${rand}`;
}

function deriveAccountNumber(seed: string, prefix: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const body = String(hash % 100_000_000).padStart(8, '0');
  return `${prefix}-${body.slice(0, 4)}-${body.slice(4, 8)}`;
}
async function logCardEvent(
  db: D1Database,
  cardId: string,
  _uid: string,
  eventType: string,
  actor: string,
  detail: string
): Promise<void> {
  await db
    .prepare(
      'INSERT INTO card_events (event_id, card_id, event_type, actor, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .bind(generateId('cev'), cardId, eventType, actor, detail.slice(0, 500), Date.now())
    .run();
}

function luhnCheckDigit(partial: string): number {
  let sum = 0;
  let double = true;
  for (let i = partial.length - 1; i >= 0; i -= 1) {
    let d = partial.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return (10 - (sum % 10)) % 10;
}

function generatePan(): string {
  let body = '5399'; // 16-digit PAN, Luhn-valid
  const rnd = crypto.getRandomValues(new Uint8Array(11));
  for (let i = 0; i < 11; i += 1) body += String(rnd[i] % 10);
  return body + String(luhnCheckDigit(body));
}

const CYTITRUST_SORT_CODE = '00-42-17';
const CYTITRUST_IE_BANK_CODE = 'CYTI';
const CYTITRUST_IE_SORT_CODE = '990001';
const CYTITRUST_BIC = 'CYTIIE2D';

function abaCheckDigit(first8: string): number {
  const weights = [3, 7, 1, 3, 7, 1, 3, 7];
  let sum = 0;
  for (let i = 0; i < 8; i += 1) {
    sum += (first8.charCodeAt(i) - 48) * weights[i];
  }
  return (10 - (sum % 10)) % 10;
}

function randomDigits(count: number): string {
  const rnd = crypto.getRandomValues(new Uint8Array(count));
  let out = '';
  for (let i = 0; i < count; i += 1) out += String(rnd[i] % 10);
  return out;
}

function generateRoutingNumber(): string {
  const body = '99' + randomDigits(6);
  return body + String(abaCheckDigit(body));
}

function generateUsAccountNumber(): string {
  return randomDigits(10);
}

function generateGbAccountNumber(): string {
  const d = randomDigits(8);
  return `${d.slice(0, 4)} ${d.slice(4)}`;
}

function ibanCheckDigits(countryCode: string, bban: string): string {
  const rearranged = `${bban}${countryCode}00`;
  let remainder = 0;
  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    const expanded = code >= 65 && code <= 90 ? String(code - 55) : ch;
    for (const digit of expanded) {
      remainder = (remainder * 10 + (digit.charCodeAt(0) - 48)) % 97;
    }
  }
  return String(98 - remainder).padStart(2, '0');
}

function generateIbanEur(): string {
  const bban = CYTITRUST_IE_BANK_CODE + CYTITRUST_IE_SORT_CODE + randomDigits(8);
  return `IE${ibanCheckDigits('IE', bban)}${bban}`;
}

function formatIban(iban: string): string {
  return iban.replace(/(.{4})/g, '$1 ').trim();
}

async function assignAccountDetails(db: D1Database, uid: string): Promise<void> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const accountNumberUsd = generateUsAccountNumber();
    const routingNumberUsd = generateRoutingNumber();
    const accountNumberGbp = generateGbAccountNumber();
    const ibanEur = generateIbanEur();

    const clash = await db
      .prepare(
        `SELECT uid FROM bank_accounts
          WHERE uid <> ?
            AND (account_number_usd = ?
              OR routing_number_usd = ?
              OR account_number_gbp = ?
              OR iban_eur = ?)
          LIMIT 1`
      )
      .bind(uid, accountNumberUsd, routingNumberUsd, accountNumberGbp, ibanEur)
      .first<{ uid: string }>();
    if (clash) continue;

    await db
      .prepare(
        `UPDATE bank_accounts
            SET account_number_usd = ?,
                routing_number_usd = ?,
                account_number_gbp = ?,
                sort_code_gbp = ?,
                iban_eur = ?
          WHERE uid = ?`
      )
      .bind(
        accountNumberUsd,
        routingNumberUsd,
        accountNumberGbp,
        CYTITRUST_SORT_CODE,
        ibanEur,
        uid
      )
      .run();
    return;
  }
  throw new Error('Could not allocate a unique account number');
}

async function ensureEurIban(
  db: D1Database,
  uid: string,
  current: string | null | undefined
): Promise<string> {
  if (current && current.trim()) return current.trim();

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const ibanEur = generateIbanEur();
    const clash = await db
      .prepare('SELECT uid FROM bank_accounts WHERE uid <> ? AND iban_eur = ? LIMIT 1')
      .bind(uid, ibanEur)
      .first<{ uid: string }>();
    if (clash) continue;

    await db
      .prepare('UPDATE bank_accounts SET iban_eur = ? WHERE uid = ?')
      .bind(ibanEur, uid)
      .run();
    return ibanEur;
  }
  throw new Error('Could not allocate a unique IBAN');
}


async function provisionCustomerAccount(
  db: D1Database,
  email: string,
  fullName: string,
  passwordHash: string | null
): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return;
  const existing = await db
    .prepare('SELECT uid FROM users WHERE email = ?')
    .bind(normalized)
    .first<{ uid: string }>();
  if (existing) return;

  const now = Date.now();
  const uid = generateId('usr');
  const name = fullName || 'Customer';
  await db.batch([
    db
      .prepare(
        'INSERT INTO users (uid, email, full_name, role, password_hash, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)'
      )
      .bind(uid, normalized, name, 'customer', passwordHash, now, now),
    db
      .prepare(
        `INSERT INTO bank_accounts
         (uid, owner_name, owner_email, account_status, account_number_usd, account_number_eur, account_number_gbp, balance_usd, balance_eur, balance_gbp, risk_note, created_at, updated_at)
         VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, '', ?, ?)`
      )
      .bind(
        uid, name, normalized,
        deriveAccountNumber(uid, '8401'),
        deriveAccountNumber(`${uid}:eur`, '9782'),
        deriveAccountNumber(`${uid}:gbp`, '8263'),
        STARTER_BALANCES.balanceUsd,
        STARTER_BALANCES.balanceEur,
        STARTER_BALANCES.balanceGbp,
        now, now
      ),
  ]);    await assignAccountDetails(db, uid);

}

function sanitizeFileExt(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

function sanitizeSafeSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '');
}

async function readJsonBody<T = Record<string, unknown>>(request: Request): Promise<T> {
  const text = await request.text();
  if (!text) return {} as T;
  return JSON.parse(text) as T;
}

async function getSetting(db: D1Database, key: string): Promise<string | null> {
  const row = await db
    .prepare('SELECT setting_value FROM admin_settings WHERE setting_key = ?')
    .bind(key)
    .first<{ setting_value: string }>();
  return row ? row.setting_value : null;
}

async function setSetting(db: D1Database, key: string, value: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO admin_settings (setting_key, setting_value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at`
    )
    .bind(key, value, Date.now())
    .run();
}

async function appendAudit(
  db: D1Database,
  actor: string,
  action: string,
  appId: string | null,
  detail: string
): Promise<void> {
  await db
    .prepare(
      'INSERT INTO audit_logs (id, timestamp, actor, action, app_id, detail) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .bind(generateId('aud'), Date.now(), actor, action, appId, detail.slice(0, 1000))
    .run();
}


function mapAccountRow(row: Record<string, unknown>) {
  return {
    uid: String(row.uid),
    ownerName: String(row.owner_name),
    ownerEmail: String(row.owner_email),
    accountStatus: String(row.account_status) as AccountStatus,
    accountNumberUsd: String(row.account_number_usd),
    routingNumberUsd: String(row.routing_number_usd || ''),
    accountNumberEur: String(row.account_number_eur),
    ibanEur: String(row.iban_eur || ''),
    bicEur: CYTITRUST_BIC,
    accountNumberGbp: String(row.account_number_gbp),
    sortCodeGbp: String(row.sort_code_gbp || CYTITRUST_SORT_CODE),
    balanceUsd: Number(row.balance_usd),
    balanceEur: Number(row.balance_eur),
    balanceGbp: Number(row.balance_gbp),
    riskNote: String(row.risk_note || ''),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}


function mapTransactionRow(row: Record<string, unknown>) {
  return {
    txId: String(row.tx_id),
    ownerUid: String(row.owner_uid),
    ownerName: String(row.owner_name),
    ownerEmail: String(row.owner_email),
    currency: String(row.currency) as CurrencyCode,
    direction: String(row.direction) as TransactionDirection,
    amount: Number(row.amount),
    description: String(row.description),
    reference: String(row.reference),
    category: String(row.category) as TransactionCategory,
    status: String(row.status) as TransactionStatus,
    initiatedBy: String(row.initiated_by) as 'user' | 'admin',
    adminNote: String(row.admin_note || ''),
    effectiveDate: String(row.effective_date),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function mapThreadRow(row: Record<string, unknown>) {
  return {
    threadId: String(row.thread_id),
    visitorUid: String(row.visitor_uid),
    visitorName: String(row.visitor_name),
    visitorEmail: String(row.visitor_email),
    status: String(row.status) as 'open' | 'resolved',
    lastMessageText: String(row.last_message_text),
    lastSenderRole: String(row.last_sender_role) as 'visitor' | 'admin',
    unreadForAdmin: Number(row.unread_for_admin),
    unreadForVisitor: Number(row.unread_for_visitor),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function mapMessageRow(row: Record<string, unknown>) {
  return {
    messageId: String(row.message_id),
    threadId: String(row.thread_id),
    senderUid: String(row.sender_uid),
    senderName: String(row.sender_name),
    senderRole: String(row.sender_role) as 'visitor' | 'admin',
    text: String(row.text),
    createdAt: Number(row.created_at),
  };
}

async function buildPublicApplication(db: D1Database, row: Record<string, unknown>) {
  const appId = String(row.app_id);
  const docsResult = await db
    .prepare('SELECT side, original_name, mime_type, size_bytes, uploaded_at, r2_key FROM onboarding_documents WHERE app_id = ?')
    .bind(appId)
    .all<Record<string, unknown>>();

  let frontDoc: Record<string, unknown> | null = null;
  let backDoc: Record<string, unknown> | null = null;
  for (const d of docsResult.results || []) {
    const meta = {
      side: String(d.side),
      originalName: String(d.original_name),
      mimeType: String(d.mime_type),
      sizeBytes: Number(d.size_bytes),
      uploadedAt: Number(d.uploaded_at),
      storageProvider: 'cloudflare-r2',
      r2Key: String(d.r2_key),
    };
    if (meta.side === 'front') frontDoc = meta;
    if (meta.side === 'back') backDoc = meta;
  }

  let status = String(row.status) as ApplicationStatus;
  let accountStatus = String(row.account_status) as ApplicationStatus;
  let approvalType = (row.approval_type ? String(row.approval_type) : null) as 'DEMO APPROVAL' | null;
  let approvedAt = row.approved_at ? Number(row.approved_at) : null;
  const verificationDeadline = row.verification_deadline ? Number(row.verification_deadline) : null;
  let demoAccount = row.demo_account_json ? JSON.parse(String(row.demo_account_json)) : null;

  // Auto-approve once configured verification countdown finishes
  if (status === 'VERIFICATION PENDING' && verificationDeadline && Date.now() >= verificationDeadline) {
    status = 'APPROVED';
    accountStatus = 'APPROVED';
    approvalType = 'DEMO APPROVAL';
    approvedAt = Date.now();
    if (!demoAccount) {
      demoAccount = {
        demoAccountNumber: deriveAccountNumber(appId, '8409'),
        demoIban: `GB29CYTI${String(Math.abs(appId.length * 7919) % 10000000000).padStart(10, '0')}`,
        demoRoutingRef: 'CYTIGB2LXXX',
        demoCardLast4: String((Date.now() % 9000) + 1000),
        demoCardExpiry: '12/30',
        demoCardLabel: 'Cytitrustfund Global Debit',
        demoBalance: 0,
        demoLedger: [],
      };
    }
    await db
      .prepare(
        `UPDATE onboarding_applications
         SET status = ?, account_status = ?, approval_type = ?, approved_at = ?, demo_account_json = ?, current_stage = 'completed', updated_at = ?
         WHERE app_id = ?`
      )
            .bind(status, accountStatus, approvalType, approvedAt, JSON.stringify(demoAccount), Date.now(), appId)
      .run();

    await provisionCustomerAccount(
      db,
      String(row.email),
      String(row.full_name),
      row.password_hash ? String(row.password_hash) : null
    );
  }

  const remainingSeconds =

    status === 'VERIFICATION PENDING' && verificationDeadline
      ? Math.max(0, Math.ceil((verificationDeadline - Date.now()) / 1000))
      : 0;

  const rawKyc = row.kyc_json ? (JSON.parse(String(row.kyc_json)) as Record<string, unknown>) : null;
  const kyc = rawKyc
    ? {
        documentType: String(rawKyc.documentType || ''),
        documentNumber: String(rawKyc.documentNumber || ''),
        issueDate: String(rawKyc.issueDate || ''),
        expiryDate: String(rawKyc.expiryDate || ''),
        issuingCountry: String(rawKyc.issuingCountry || ''),
        verificationStatus: String(rawKyc.verificationStatus || 'VERIFICATION PENDING'),
        frontDoc,
        backDoc,
      }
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
      : null;

  return {
    appId,
    email: String(row.email),
    fullName: String(row.full_name),
    mobileCountryCode: String(row.mobile_country_code),
    mobileNumber: String(row.mobile_number),
    countryOfResidence: String(row.country_of_residence),
    currentStage: String(row.current_stage) as OnboardingStage,
    completedStages: JSON.parse(String(row.completed_stages_json || '["registration"]')) as OnboardingStage[],
    status,
    accountStatus,
    approvalType,
    statusNote: String(row.status_note || ''),
    personalInfo: row.personal_info_json ? JSON.parse(String(row.personal_info_json)) : null,
    kyc,
    accountConfig: row.account_config_json ? JSON.parse(String(row.account_config_json)) : null,
    security: {
      passwordConfigured: Boolean(row.password_hash),
      pinConfigured: Boolean(row.pin_hash),
      updatedAt: Number(row.security_updated_at || 0),
    },
    demoAccount,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    submittedAt: row.submitted_at ? Number(row.submitted_at) : null,
    verificationDurationSeconds: row.verification_duration_seconds
      ? Number(row.verification_duration_seconds)
      : null,
    verificationDeadline,
    remainingSeconds,
    approvedAt,
    storage: {
      database: 'cloudflare-d1',
      files: 'cloudflare-r2',
      documentCount: (frontDoc ? 1 : 0) + (backDoc ? 1 : 0),
    },
  };
}

function getBalanceCol(currency: CurrencyCode): 'balance_usd' | 'balance_eur' | 'balance_gbp' {
  if (currency === 'EUR') return 'balance_eur';
  if (currency === 'GBP') return 'balance_gbp';
  return 'balance_usd';
}

function signedDelta(direction: TransactionDirection, amount: number): number {
  return direction === 'credit' ? amount : -amount;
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

function getIntegrationStatus(env: Env) {
  return {
    email: {
      provider: 'Resend (Free tier)',
      configured: Boolean(env.RESEND_API_KEY?.trim()),
    },
    turnstile: {
      provider: 'Cloudflare Turnstile (Free)',
      configured: isValidTurnstileSecret(env.TURNSTILE_SECRET_KEY),
    },
    fx: {
      provider: 'ECB Frankfurter (Free, keyless)',
      configured: true,
    },
  };
}

async function sendEmailAlert(
  env: Env,
  params: { to: string; subject: string; text: string; heading?: string; idempotencyKey?: string }
): Promise<boolean> {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim() || 'Cytitrustfund Bank Plc <onboarding@resend.dev>';
  if (!apiKey || !params.to) return false;

  const heading = escapeHtml(params.heading || params.subject);
  const bodyHtml = escapeHtml(params.text).replace(/\n/g, '<br/>');
  const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;color:#102B50;border:1px solid #E2E7ED;border-radius:8px;overflow:hidden"><div style="background:#102B50;color:#fff;padding:16px 24px;font-weight:600">Cytitrustfund Bank Plc</div><div style="padding:24px;line-height:1.6"><h2 style="margin:0 0 12px;font-size:18px;color:#102B50">${heading}</h2><p style="margin:0;font-size:14px;color:#344054">${bodyHtml}</p></div></div>`;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
  if (params.idempotencyKey) {
    headers['Idempotency-Key'] = params.idempotencyKey.slice(0, 250);
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: params.subject,
        text: params.text,
        html,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function verifyTurnstile(env: Env, token: unknown, remoteIp: string | null): Promise<boolean> {
  if (!isValidTurnstileSecret(env.TURNSTILE_SECRET_KEY)) return true;
  const secret = env.TURNSTILE_SECRET_KEY.trim();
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

async function fetchLiveFxRates(
  rawBase: string
): Promise<{ base: string; rates: Record<string, number>; source: string; updatedAt: number }> {
  const base = rawBase.trim().toUpperCase();
  if (!FX_CURRENCIES.has(base)) {
    throw new Error('Unsupported base currency. Use USD, EUR, GBP, CHF, CAD, AUD, or JPY.');
  }

  const cached = fxCache.get(base);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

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

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const db = env.DB;
  const bucket = env.FILES_BUCKET;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const method = request.method.toUpperCase();

  if (!db) {
    return errorResponse('Cloudflare D1 database binding (DB) is not configured.', 500);
  }

  try {
    // ── HEALTH ───────────────────────────────────────────────────────────────
    if (method === 'GET' && path === '/api/health') {
      return jsonResponse({
        ok: true,
        database: 'cloudflare-d1',
        storage: bucket ? 'cloudflare-r2' : 'missing',
        integrations: getIntegrationStatus(env),
      });
    }

    if (method === 'GET' && path === '/api/fx/rates') {
      const base = url.searchParams.get('base') || 'USD';
      try {
        const data = await fetchLiveFxRates(base);
        return jsonResponse(data);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to fetch live FX rates.';
        const status = msg.startsWith('Unsupported base currency') ? 400 : 503;
        return errorResponse(msg, status);
      }
    }

    if (method === 'GET' && path === '/api/admin/integrations/status') {
      const admin = await verifyToken(getBearerToken(request), env);
      if (!admin || admin.role !== 'admin') return errorResponse('Administrator access required.', 403);
      return jsonResponse({ integrations: getIntegrationStatus(env) });
    }

    // ── AUTH (D1-backed Email/Password + First-run Admin Setup) ─────────────
    if (method === 'GET' && path === '/api/auth/status') {
      const envAdminPass = env.ADMIN_PASSWORD?.trim();
      const storedAdminHash = await getSetting(db, 'admin_password_hash');
      const storedAdminEmail = (await getSetting(db, 'admin_email')) || env.ADMIN_EMAIL?.trim() || DEFAULT_ADMIN_EMAIL;
      return jsonResponse({
        adminConfigured: Boolean(envAdminPass || storedAdminHash),
        adminEmailHint: envAdminPass ? (env.ADMIN_EMAIL?.trim() || DEFAULT_ADMIN_EMAIL) : storedAdminEmail,
        storageProvider: 'cloudflare-r2',
        databaseProvider: 'cloudflare-d1',
      });
    }

    if (method === 'POST' && path === '/api/auth/register') {
      const body = await readJsonBody<{ fullName?: string; email?: string; password?: string; turnstileToken?: string }>(request);
      const turnstileOk = await verifyTurnstile(env, body.turnstileToken, request.headers.get('CF-Connecting-IP'));
      if (!turnstileOk) return errorResponse('Security verification failed. Please retry the check.', 403);
      const fullName = String(body.fullName || '').trim().slice(0, 120);
      const email = String(body.email || '').trim().toLowerCase().slice(0, 254);
      const password = String(body.password || '');

      if (fullName.length < 2) return errorResponse('Enter your full name.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return errorResponse('Enter a valid email address.');
      if (password.length < 8) return errorResponse('Password must be at least 8 characters.');

      const existing = await db.prepare('SELECT uid FROM users WHERE email = ?').bind(email).first();
      if (existing) return errorResponse('An account with this email already exists. Please sign in.', 409);

      const now = Date.now();
      const uid = generateId('usr');
      const pwHash = await hashSecret(password);

      await db.batch([
        db
          .prepare(
            'INSERT INTO users (uid, email, full_name, role, password_hash, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)'
          )
          .bind(uid, email, fullName, 'customer', pwHash, now, now),
        db
          .prepare(
            `INSERT INTO bank_accounts
             (uid, owner_name, owner_email, account_status, account_number_usd, account_number_eur, account_number_gbp, balance_usd, balance_eur, balance_gbp, risk_note, created_at, updated_at)
             VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, '', ?, ?)`
          )
          .bind(
            uid,
            fullName,
            email,
            deriveAccountNumber(uid, '8401'),
            deriveAccountNumber(`${uid}:eur`, '9782'),
            deriveAccountNumber(`${uid}:gbp`, '8263'),
            STARTER_BALANCES.balanceUsd,
            STARTER_BALANCES.balanceEur,
            STARTER_BALANCES.balanceGbp,
            now,
            now
          ),
      ]);    await assignAccountDetails(db, uid);


      const token = await signToken({ sub: uid, email, name: fullName, role: 'customer', scope: 'app' }, env);
      void sendEmailAlert(env, {
        to: email,
        subject: 'Welcome to Cytitrustfund Bank Plc',
        heading: 'Your Account Is Ready',
        text: `Hello ${fullName},\n\nWelcome to Cytitrustfund Bank Plc. Your multi-currency USD, EUR, and GBP account portal is now active.`,
        idempotencyKey: `welcome-${uid}`,
      });
      return jsonResponse({
        token,
        user: { uid, email, fullName, role: 'customer', emailVerified: true },
      }, 201);
    }

    if (method === 'POST' && path === '/api/auth/login') {
      const body = await readJsonBody<{ email?: string; password?: string; turnstileToken?: string }>(request);
      const turnstileOk = await verifyTurnstile(env, body.turnstileToken, request.headers.get('CF-Connecting-IP'));
      if (!turnstileOk) return errorResponse('Security verification failed. Please retry the check.', 403);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!email || !password) return errorResponse('Email and password are required.');

      const userRow = await db
        .prepare('SELECT uid, email, full_name, role, password_hash, email_verified FROM users WHERE email = ?')
        .bind(email)
        .first<Record<string, unknown>>();

      if (!userRow || !(await verifySecret(password, String(userRow.password_hash || '')))) {
        return errorResponse('Invalid email or password.', 401);
      }

      const uid = String(userRow.uid);
      const role = String(userRow.role) as Role;
      const fullName = String(userRow.full_name);
      const token = await signToken({ sub: uid, email: String(userRow.email), name: fullName, role, scope: 'app' }, env);
      return jsonResponse({
        token,
        user: { uid, email: String(userRow.email), fullName, role, emailVerified: Boolean(userRow.email_verified) },
      });
    }

    if (method === 'POST' && path === '/api/auth/admin/setup') {
      const envAdminPass = env.ADMIN_PASSWORD?.trim();
      const existingHash = await getSetting(db, 'admin_password_hash');
      if (envAdminPass || existingHash) {
        return errorResponse('Administrator access has already been configured.', 403);
      }

      const body = await readJsonBody<{ email?: string; password?: string; fullName?: string }>(request);
      const email = String(body.email || env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
      const fullName = String(body.fullName || 'Bank Administrator').trim().slice(0, 120);
      const password = String(body.password || '');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return errorResponse('Enter a valid admin email.');
      if (password.length < 8) return errorResponse('Admin password must be at least 8 characters.');

      const hash = await hashSecret(password);
      await setSetting(db, 'admin_password_hash', hash);
      await setSetting(db, 'admin_email', email);
      await setSetting(db, 'admin_name', fullName);
      await appendAudit(db, email, 'ADMIN_INITIAL_CLAIM', null, 'Initial administrator credentials claimed in Cloudflare D1.');

      const uid = `admin_${bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256', textEncoder.encode(email)))).slice(0, 12)}`;
      const token = await signToken({ sub: uid, email, name: fullName, role: 'admin', scope: 'app' }, env);
      return jsonResponse({
        token,
        user: { uid, email, fullName, role: 'admin', emailVerified: true },
      }, 201);
    }

    if (method === 'POST' && path === '/api/auth/admin/login') {
      const body = await readJsonBody<{ email?: string; password?: string }>(request);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!password) return errorResponse('Enter your administrator password.');

      const envAdminPass = env.ADMIN_PASSWORD?.trim();
      const envAdminEmail = (env.ADMIN_EMAIL?.trim() || DEFAULT_ADMIN_EMAIL).toLowerCase();
      let ok = false;
      let resolvedEmail = email || envAdminEmail;
      let resolvedName = 'Bank Administrator';

      if (envAdminPass) {
        ok = constantTimeEqual(password, envAdminPass);
        resolvedEmail = envAdminEmail;
      } else {
        const storedHash = await getSetting(db, 'admin_password_hash');
        const storedEmail = ((await getSetting(db, 'admin_email')) || envAdminEmail).toLowerCase();
        resolvedName = (await getSetting(db, 'admin_name')) || 'Bank Administrator';
        if (!storedHash) {
          return errorResponse('Admin password has not been set up yet. Complete first-run setup.', 409);
        }
        if (email && email !== storedEmail) {
          return errorResponse('Invalid administrator credentials.', 401);
        }
        ok = await verifySecret(password, storedHash);
        resolvedEmail = storedEmail;
      }

      if (!ok) return errorResponse('Invalid administrator credentials.', 401);

      const uid = `admin_${bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256', textEncoder.encode(resolvedEmail)))).slice(0, 12)}`;
      const token = await signToken({ sub: uid, email: resolvedEmail, name: resolvedName, role: 'admin', scope: 'app' }, env);
      return jsonResponse({
        token,
        user: { uid, email: resolvedEmail, fullName: resolvedName, role: 'admin', emailVerified: true },
      });
    }

    if (method === 'GET' && path === '/api/auth/me') {
      const payload = await verifyToken(getBearerToken(request), env);
      if (!payload || payload.scope !== 'app') return errorResponse('Authentication required.', 401);
      return jsonResponse({
        user: {
          uid: payload.sub,
          email: payload.email,
          fullName: payload.name,
          role: payload.role,
          emailVerified: true,
        },
      });
    }

    if (method === 'POST' && path === '/api/auth/logout') {
      return jsonResponse({ ok: true });
    }

    // ── BANKING (D1-backed Accounts & Transactions) ──────────────────────────
    if (path.startsWith('/api/banking/')) {
      const session = await verifyToken(getBearerToken(request), env);
      if (!session || session.scope !== 'app') return errorResponse('Authentication required.', 401);

      if (method === 'GET' && path === '/api/banking/my-account') {
        const row = await db.prepare('SELECT * FROM bank_accounts WHERE uid = ?').bind(session.sub).first<Record<string, unknown>>();
        return jsonResponse({ account: row ? mapAccountRow(row) : null });
      }

      if (method === 'POST' && path === '/api/banking/my-account/ensure') {
        let row = await db.prepare('SELECT * FROM bank_accounts WHERE uid = ?').bind(session.sub).first<Record<string, unknown>>();
        if (!row) {
          const now = Date.now();
          await db
            .prepare(
              `INSERT INTO bank_accounts
               (uid, owner_name, owner_email, account_status, account_number_usd, account_number_eur, account_number_gbp, balance_usd, balance_eur, balance_gbp, risk_note, created_at, updated_at)
               VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, '', ?, ?)`
            )
            .bind(
              session.sub,
              session.name,
              session.email,
              deriveAccountNumber(session.sub, '8401'),
              deriveAccountNumber(`${session.sub}:eur`, '9782'),
              deriveAccountNumber(`${session.sub}:gbp`, '8263'),
              STARTER_BALANCES.balanceUsd,
              STARTER_BALANCES.balanceEur,
              STARTER_BALANCES.balanceGbp,
              now,
              now
            )
            .run();
                      await assignAccountDetails(db, session.sub);

          row = await db.prepare('SELECT * FROM bank_accounts WHERE uid = ?').bind(session.sub).first<Record<string, unknown>>();
        }
        return jsonResponse({ account: row ? mapAccountRow(row) : null });
      }

      if (method === 'GET' && path === '/api/banking/my-transactions') {
        const res = await db
          .prepare('SELECT * FROM transactions WHERE owner_uid = ? ORDER BY created_at DESC LIMIT 100')
          .bind(session.sub)
          .all<Record<string, unknown>>();
        return jsonResponse({ transactions: (res.results || []).map(mapTransactionRow) });
      }

      if (method === 'POST' && path === '/api/banking/transactions/request') {
        const body = await readJsonBody<{
          currency?: CurrencyCode;
          direction?: TransactionDirection;
          amount?: number;
          description?: string;
          reference?: string;
          category?: TransactionCategory;
          effectiveDate?: string;
        }>(request);

        const currency = body.currency as CurrencyCode;
        const direction = body.direction as TransactionDirection;
        const category = body.category as TransactionCategory;
        const amount = roundMoney(Number(body.amount));
        const description = String(body.description || '').trim().slice(0, 240);
        const reference = String(body.reference || generateRef()).trim().slice(0, 120);
        const effectiveDate = String(body.effectiveDate || new Date().toISOString().slice(0, 10)).slice(0, 40);

        if (!VALID_CURRENCIES.has(currency)) return errorResponse('Invalid currency.');
        if (!VALID_DIRECTIONS.has(direction)) return errorResponse('Invalid direction.');
        if (!VALID_CATEGORIES.has(category)) return errorResponse('Invalid category.');
        if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_TX_AMOUNT) {
          return errorResponse('Amount must be between 0.01 and 100,000,000.00.');
        }
        if (!description) return errorResponse('Transaction description is required.');

        const txId = generateId('tx');
        const now = Date.now();
        await db
          .prepare(
            `INSERT INTO transactions
             (tx_id, owner_uid, owner_name, owner_email, currency, direction, amount, description, reference, category, status, initiated_by, admin_note, effective_date, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'user', '', ?, ?, ?)`
          )
          .bind(
            txId,
            session.sub,
            session.name,
            session.email,
            currency,
            direction,
            amount,
            description,
            reference,
            category,
            effectiveDate,
            now,
            now
          )
          .run();

        return jsonResponse({ txId }, 201);
      }

      // Admin-only banking routes
      if (session.role !== 'admin') return errorResponse('Administrator access required.', 403);

      if (method === 'GET' && path === '/api/banking/admin/accounts') {
        const res = await db.prepare('SELECT * FROM bank_accounts ORDER BY updated_at DESC LIMIT 200').all<Record<string, unknown>>();
        return jsonResponse({ accounts: (res.results || []).map(mapAccountRow) });
      }

      if (method === 'GET' && path === '/api/banking/admin/transactions') {
        const res = await db.prepare('SELECT * FROM transactions ORDER BY created_at DESC LIMIT 250').all<Record<string, unknown>>();
        return jsonResponse({ transactions: (res.results || []).map(mapTransactionRow) });
      }

      const approveMatch = path.match(/^\/api\/banking\/admin\/transactions\/([^/]+)\/approve$/);
      if (method === 'POST' && approveMatch) {
        const txId = decodeURIComponent(approveMatch[1]);
        const body = await readJsonBody<{ adminNote?: string }>(request);
        const adminNote = String(body.adminNote || '').trim().slice(0, 500);

        const tx = await db.prepare('SELECT * FROM transactions WHERE tx_id = ?').bind(txId).first<Record<string, unknown>>();
        if (!tx) return errorResponse('Transaction not found.', 404);
        if (String(tx.status) !== 'pending') return errorResponse('Only pending transactions can be approved.');

        const acc = await db.prepare('SELECT * FROM bank_accounts WHERE uid = ?').bind(String(tx.owner_uid)).first<Record<string, unknown>>();
        if (!acc) return errorResponse('Client bank account not found.', 404);

        const col = getBalanceCol(String(tx.currency) as CurrencyCode);
        const nextBalance = roundMoney(Number(acc[col]) + signedDelta(String(tx.direction) as TransactionDirection, Number(tx.amount)));
        if (nextBalance < 0) return errorResponse(`Insufficient ${String(tx.currency)} balance to approve this debit.`);
        if (nextBalance > MAX_BALANCE) return errorResponse('Resulting balance exceeds account limit.');

        const now = Date.now();
        await db.batch([
          db.prepare(`UPDATE bank_accounts SET ${col} = ?, updated_at = ? WHERE uid = ?`).bind(nextBalance, now, String(tx.owner_uid)),
          db.prepare("UPDATE transactions SET status = 'approved', admin_note = ?, updated_at = ? WHERE tx_id = ?").bind(adminNote, now, txId),
        ]);
        
        if (acc.owner_email) {
          await sendEmailAlert(env, {
            to: String(acc.owner_email),
            subject: `Transaction Approved — ${String(tx.currency)} ${Number(tx.amount).toFixed(2)}`,
            heading: 'Transaction Approved',
            text: `Hello ${String(acc.owner_name || 'Client')},\n\nYour ${String(tx.direction)} transaction (${String(tx.reference || txId)}) for ${String(tx.currency)} ${Number(tx.amount).toFixed(2)} has been approved. Updated ${String(tx.currency)} balance: ${nextBalance.toFixed(2)}.`,
            idempotencyKey: `tx-${txId}-approved`,
          });
        }
        return jsonResponse({ ok: true });
      }

      const declineMatch = path.match(/^\/api\/banking\/admin\/transactions\/([^/]+)\/decline$/);
      if (method === 'POST' && declineMatch) {
        const txId = decodeURIComponent(declineMatch[1]);
        const body = await readJsonBody<{ adminNote?: string }>(request);
        const adminNote = String(body.adminNote || '').trim().slice(0, 500);
        const tx = await db.prepare('SELECT status, owner_uid, currency, amount, reference FROM transactions WHERE tx_id = ?').bind(txId).first<Record<string, unknown>>();
        if (!tx) return errorResponse('Transaction not found.', 404);
        if (String(tx.status) !== 'pending') return errorResponse('Only pending transactions can be declined.');

        await db
          .prepare("UPDATE transactions SET status = 'declined', admin_note = ?, updated_at = ? WHERE tx_id = ?")
          .bind(adminNote, Date.now(), txId)
          .run();
        const acc = await db.prepare('SELECT owner_email, owner_name FROM bank_accounts WHERE uid = ?').bind(String(tx.owner_uid)).first<{ owner_email?: string; owner_name?: string }>();
        if (acc?.owner_email) {
          await sendEmailAlert(env, {
            to: acc.owner_email,
            subject: `Transaction Declined — ${String(tx.currency)} ${Number(tx.amount).toFixed(2)}`,
            heading: 'Transaction Declined',
            text: `Hello ${acc.owner_name || 'Client'},\n\nYour transaction (${String(tx.reference || txId)}) for ${String(tx.currency)} ${Number(tx.amount).toFixed(2)} was declined.${adminNote ? `\n\nReason: ${adminNote}` : ''}`,
            idempotencyKey: `tx-${txId}-declined`,
          });
        }
        return jsonResponse({ ok: true });
      }

      if (method === 'POST' && path === '/api/banking/admin/transactions') {
        const body = await readJsonBody<{
          ownerUid?: string;
          currency?: CurrencyCode;
          direction?: TransactionDirection;
          amount?: number;
          description?: string;
          reference?: string;
          category?: TransactionCategory;
          status?: 'approved' | 'pending';
          adminNote?: string;
          effectiveDate?: string;
        }>(request);

        const ownerUid = String(body.ownerUid || '');
        const currency = body.currency as CurrencyCode;
        const direction = body.direction as TransactionDirection;
        const category = body.category as TransactionCategory;
        const status = body.status === 'pending' ? 'pending' : 'approved';
        const amount = roundMoney(Number(body.amount));
        const description = String(body.description || '').trim().slice(0, 240);
        const reference = String(body.reference || generateRef()).trim().slice(0, 120);
        const adminNote = String(body.adminNote || '').trim().slice(0, 500);
        const effectiveDate = String(body.effectiveDate || new Date().toISOString().slice(0, 10)).slice(0, 40);

        if (!VALID_CURRENCIES.has(currency) || !VALID_DIRECTIONS.has(direction) || !VALID_CATEGORIES.has(category)) {
          return errorResponse('Invalid transaction parameters.');
        }
        if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_TX_AMOUNT || !description) {
          return errorResponse('Valid amount and description are required.');
        }

        const acc = await db.prepare('SELECT * FROM bank_accounts WHERE uid = ?').bind(ownerUid).first<Record<string, unknown>>();
        if (!acc) return errorResponse('Client bank account not found.', 404);

        const txId = generateId('tx');
        const now = Date.now();
        const stmts: D1PreparedStatement[] = [];

        if (status === 'approved') {
          const col = getBalanceCol(currency);
          const nextBalance = roundMoney(Number(acc[col]) + signedDelta(direction, amount));
          if (nextBalance < 0) return errorResponse(`Insufficient ${currency} balance for this debit.`);
          if (nextBalance > MAX_BALANCE) return errorResponse('Resulting balance exceeds account limit.');
          stmts.push(db.prepare(`UPDATE bank_accounts SET ${col} = ?, updated_at = ? WHERE uid = ?`).bind(nextBalance, now, ownerUid));
        }

        stmts.push(
          db
            .prepare(
              `INSERT INTO transactions
               (tx_id, owner_uid, owner_name, owner_email, currency, direction, amount, description, reference, category, status, initiated_by, admin_note, effective_date, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'admin', ?, ?, ?, ?)`
            )
            .bind(
              txId,
              ownerUid,
              String(acc.owner_name),
              String(acc.owner_email),
              currency,
              direction,
              amount,
              description,
              reference,
              category,
              status,
              adminNote,
              effectiveDate,
              now,
              now
            )
        );

        await db.batch(stmts);
        return jsonResponse({ txId }, 201);
      }

      const txEditMatch = path.match(/^\/api\/banking\/admin\/transactions\/([^/]+)$/);
      if (txEditMatch && method === 'PUT') {
        const txId = decodeURIComponent(txEditMatch[1]);
        const body = await readJsonBody<{
          currency?: CurrencyCode;
          direction?: TransactionDirection;
          amount?: number;
          description?: string;
          reference?: string;
          category?: TransactionCategory;
          status?: TransactionStatus;
          adminNote?: string;
          effectiveDate?: string;
        }>(request);

        const prev = await db.prepare('SELECT * FROM transactions WHERE tx_id = ?').bind(txId).first<Record<string, unknown>>();
        if (!prev) return errorResponse('Transaction not found.', 404);
        const acc = await db.prepare('SELECT * FROM bank_accounts WHERE uid = ?').bind(String(prev.owner_uid)).first<Record<string, unknown>>();
        if (!acc) return errorResponse('Client bank account not found.', 404);

        const currency = body.currency as CurrencyCode;
        const direction = body.direction as TransactionDirection;
        const category = body.category as TransactionCategory;
        const status = body.status as TransactionStatus;
        const amount = roundMoney(Number(body.amount));
        const description = String(body.description || '').trim().slice(0, 240);
        const reference = String(body.reference || '').trim().slice(0, 120);
        const adminNote = String(body.adminNote || '').trim().slice(0, 500);
        const effectiveDate = String(body.effectiveDate || '').trim().slice(0, 40) || new Date().toISOString().slice(0, 10);

        if (!VALID_CURRENCIES.has(currency) || !VALID_DIRECTIONS.has(direction) || !VALID_CATEGORIES.has(category) || !VALID_TX_STATUSES.has(status)) {
          return errorResponse('Invalid transaction update fields.');
        }
        if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_TX_AMOUNT || !description || !reference) {
          return errorResponse('Valid amount, description, and reference are required.');
        }

        const balances: Record<CurrencyCode, number> = {
          USD: Number(acc.balance_usd),
          EUR: Number(acc.balance_eur),
          GBP: Number(acc.balance_gbp),
        };
        if (String(prev.status) === 'approved') {
          const prevCur = String(prev.currency) as CurrencyCode;
          balances[prevCur] = roundMoney(balances[prevCur] - signedDelta(String(prev.direction) as TransactionDirection, Number(prev.amount)));
        }
        if (status === 'approved') {
          balances[currency] = roundMoney(balances[currency] + signedDelta(direction, amount));
        }
        for (const c of ['USD', 'EUR', 'GBP'] as CurrencyCode[]) {
          if (balances[c] < 0) return errorResponse(`This update would make the ${c} balance negative.`);
          if (balances[c] > MAX_BALANCE) return errorResponse(`Resulting ${c} balance exceeds limit.`);
        }

        const now = Date.now();
        await db.batch([
          db
            .prepare('UPDATE bank_accounts SET balance_usd = ?, balance_eur = ?, balance_gbp = ?, updated_at = ? WHERE uid = ?')
            .bind(balances.USD, balances.EUR, balances.GBP, now, String(prev.owner_uid)),
          db
            .prepare(
              `UPDATE transactions
               SET currency = ?, direction = ?, amount = ?, description = ?, reference = ?, category = ?, status = ?, admin_note = ?, effective_date = ?, updated_at = ?
               WHERE tx_id = ?`
            )
            .bind(currency, direction, amount, description, reference, category, status, adminNote, effectiveDate, now, txId),
        ]);
        return jsonResponse({ ok: true });
      }

      if (txEditMatch && method === 'DELETE') {
        const txId = decodeURIComponent(txEditMatch[1]);
        const prev = await db.prepare('SELECT * FROM transactions WHERE tx_id = ?').bind(txId).first<Record<string, unknown>>();
        if (!prev) return errorResponse('Transaction not found.', 404);

        const stmts: D1PreparedStatement[] = [];
        if (String(prev.status) === 'approved') {
          const acc = await db.prepare('SELECT * FROM bank_accounts WHERE uid = ?').bind(String(prev.owner_uid)).first<Record<string, unknown>>();
          if (acc) {
            const col = getBalanceCol(String(prev.currency) as CurrencyCode);
            const nextBalance = roundMoney(Number(acc[col]) - signedDelta(String(prev.direction) as TransactionDirection, Number(prev.amount)));
            if (nextBalance < 0) return errorResponse(`Cannot delete this approved credit because it would make the ${String(prev.currency)} balance negative.`);
            stmts.push(db.prepare(`UPDATE bank_accounts SET ${col} = ?, updated_at = ? WHERE uid = ?`).bind(nextBalance, Date.now(), String(prev.owner_uid)));
          }
        }
        stmts.push(db.prepare('DELETE FROM transactions WHERE tx_id = ?').bind(txId));
        await db.batch(stmts);
        return jsonResponse({ ok: true });
      }

      const monMatch = path.match(/^\/api\/banking\/admin\/accounts\/([^/]+)\/monitoring$/);
      if (monMatch && method === 'PATCH') {
        const uid = decodeURIComponent(monMatch[1]);
        const body = await readJsonBody<{ accountStatus?: AccountStatus; riskNote?: string }>(request);
        const accountStatus = body.accountStatus as AccountStatus;
        if (!VALID_ACCOUNT_STATUSES.has(accountStatus)) return errorResponse('Invalid account status.');
        const riskNote = String(body.riskNote || '').trim().slice(0, 500);
        await db
          .prepare('UPDATE bank_accounts SET account_status = ?, risk_note = ?, updated_at = ? WHERE uid = ?')
          .bind(accountStatus, riskNote, Date.now(), uid)
          .run();
        return jsonResponse({ ok: true });
      }
    }

    // ── LIVE SUPPORT CHAT (D1-backed) ────────────────────────────────────────
    if (path.startsWith('/api/chat/')) {
      const session = await verifyToken(getBearerToken(request), env);
      if (!session || session.scope !== 'app') return errorResponse('Authentication required.', 401);

      if (method === 'GET' && path === '/api/chat/threads') {
        const res =
          session.role === 'admin'
            ? await db.prepare('SELECT * FROM chat_threads ORDER BY updated_at DESC LIMIT 100').all<Record<string, unknown>>()
            : await db
                .prepare('SELECT * FROM chat_threads WHERE visitor_uid = ? ORDER BY updated_at DESC LIMIT 20')
                .bind(session.sub)
                .all<Record<string, unknown>>();
        return jsonResponse({ threads: (res.results || []).map(mapThreadRow) });
      }

      if (method === 'POST' && path === '/api/chat/threads/message') {
        const body = await readJsonBody<{ existingOpenThreadId?: string | null; text?: string }>(request);
        const text = String(body.text || '').trim().slice(0, 2000);
        if (!text) return errorResponse('Message cannot be empty.');

        const now = Date.now();
        const existingId = body.existingOpenThreadId ? String(body.existingOpenThreadId) : null;
        if (!existingId) {
          const threadId = generateId('thr');
          const msgId = generateId('msg');
          await db.batch([
            db
              .prepare(
                `INSERT INTO chat_threads
                 (thread_id, visitor_uid, visitor_name, visitor_email, status, last_message_text, last_sender_role, unread_for_admin, unread_for_visitor, created_at, updated_at)
                 VALUES (?, ?, ?, ?, 'open', ?, 'visitor', 1, 0, ?, ?)`
              )
              .bind(threadId, session.sub, session.name, session.email, text, now, now),
            db
              .prepare(
                'INSERT INTO chat_messages (message_id, thread_id, sender_uid, sender_name, sender_role, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
              )
              .bind(msgId, threadId, session.sub, session.name, 'visitor', text, now),
          ]);
          return jsonResponse({ threadId }, 201);
        }

        const thread = await db
          .prepare('SELECT visitor_uid FROM chat_threads WHERE thread_id = ?')
          .bind(existingId)
          .first<{ visitor_uid: string }>();
        if (!thread || thread.visitor_uid !== session.sub) return errorResponse('Thread not found.', 404);

        const msgId = generateId('msg');
        await db.batch([
          db
            .prepare(
              `UPDATE chat_threads
               SET last_message_text = ?, last_sender_role = 'visitor', unread_for_admin = unread_for_admin + 1, unread_for_visitor = 0, updated_at = ?
               WHERE thread_id = ?`
            )
            .bind(text, now, existingId),
          db
            .prepare(
              'INSERT INTO chat_messages (message_id, thread_id, sender_uid, sender_name, sender_role, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
            )
            .bind(msgId, existingId, session.sub, session.name, 'visitor', text, now),
        ]);
        return jsonResponse({ threadId: existingId });
      }

      const msgsMatch = path.match(/^\/api\/chat\/threads\/([^/]+)\/messages$/);
      if (method === 'GET' && msgsMatch) {
        const threadId = decodeURIComponent(msgsMatch[1]);
        const thread = await db
          .prepare('SELECT visitor_uid FROM chat_threads WHERE thread_id = ?')
          .bind(threadId)
          .first<{ visitor_uid: string }>();
        if (!thread) return errorResponse('Thread not found.', 404);
        if (session.role !== 'admin' && thread.visitor_uid !== session.sub) {
          return errorResponse('Access denied.', 403);
        }
        const res = await db
          .prepare('SELECT * FROM chat_messages WHERE thread_id = ? ORDER BY created_at ASC LIMIT 200')
          .bind(threadId)
          .all<Record<string, unknown>>();
        return jsonResponse({ messages: (res.results || []).map(mapMessageRow) });
      }

      const readVisitorMatch = path.match(/^\/api\/chat\/threads\/([^/]+)\/read$/);
      if (method === 'POST' && readVisitorMatch) {
        const threadId = decodeURIComponent(readVisitorMatch[1]);
        await db
          .prepare('UPDATE chat_threads SET unread_for_visitor = 0, updated_at = ? WHERE thread_id = ? AND visitor_uid = ?')
          .bind(Date.now(), threadId, session.sub)
          .run();
        return jsonResponse({ ok: true });
      }

      if (session.role !== 'admin') return errorResponse('Administrator access required.', 403);

      const adminReplyMatch = path.match(/^\/api\/chat\/admin\/threads\/([^/]+)\/reply$/);
      if (method === 'POST' && adminReplyMatch) {
        const threadId = decodeURIComponent(adminReplyMatch[1]);
        const body = await readJsonBody<{ text?: string }>(request);
        const text = String(body.text || '').trim().slice(0, 2000);
        if (!text) return errorResponse('Reply cannot be empty.');
        const now = Date.now();
        const msgId = generateId('msg');
        await db.batch([
          db
            .prepare(
              `UPDATE chat_threads
               SET status = 'open', last_message_text = ?, last_sender_role = 'admin', unread_for_admin = 0, unread_for_visitor = unread_for_visitor + 1, updated_at = ?
               WHERE thread_id = ?`
            )
            .bind(text, now, threadId),
          db
            .prepare(
              'INSERT INTO chat_messages (message_id, thread_id, sender_uid, sender_name, sender_role, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
            )
            .bind(msgId, threadId, session.sub, session.name || 'Support Admin', 'admin', text, now),
        ]);
        return jsonResponse({ ok: true });
      }

      const adminReadMatch = path.match(/^\/api\/chat\/admin\/threads\/([^/]+)\/read$/);
      if (method === 'POST' && adminReadMatch) {
        const threadId = decodeURIComponent(adminReadMatch[1]);
        await db
          .prepare('UPDATE chat_threads SET unread_for_admin = 0, updated_at = ? WHERE thread_id = ?')
          .bind(Date.now(), threadId)
          .run();
        return jsonResponse({ ok: true });
      }

      const adminStatusMatch = path.match(/^\/api\/chat\/admin\/threads\/([^/]+)\/status$/);
      if (method === 'PATCH' && adminStatusMatch) {
        const threadId = decodeURIComponent(adminStatusMatch[1]);
        const body = await readJsonBody<{ status?: 'open' | 'resolved' }>(request);
        const status = body.status === 'resolved' ? 'resolved' : 'open';
        await db
          .prepare('UPDATE chat_threads SET status = ?, unread_for_admin = 0, updated_at = ? WHERE thread_id = ?')
          .bind(status, Date.now(), threadId)
          .run();
        return jsonResponse({ ok: true });
      }
    }

    // ── ONBOARDING + CLOUDFLARE R2 STORAGE ───────────────────────────────────
    if (path.startsWith('/api/onboarding/')) {
      if (method === 'POST' && path === '/api/onboarding/register') {
        const body = await readJsonBody<{
          fullName?: string;
          email?: string;
          mobileCountryCode?: string;
          mobileNumber?: string;
          countryOfResidence?: string;
          turnstileToken?: string;
        }>(request);

        const turnstileOk = await verifyTurnstile(env, body.turnstileToken, request.headers.get('CF-Connecting-IP'));
        if (!turnstileOk) return errorResponse('Security verification failed. Please retry the check.', 403);

        const fullName = String(body.fullName || '').trim().slice(0, 120);
        const email = String(body.email || '').trim().toLowerCase().slice(0, 254);
        const mobileCountryCode = String(body.mobileCountryCode || '+1').trim().slice(0, 10);
        const mobileNumber = String(body.mobileNumber || '').replace(/[^\d]/g, '').slice(0, 20);
        const countryOfResidence = String(body.countryOfResidence || '').trim().slice(0, 100);

        if (fullName.length < 2) return errorResponse('Enter your full legal name.');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return errorResponse('Enter a valid email address.');
        if (mobileNumber.length < 6) return errorResponse('Enter a valid mobile number.');
        if (!countryOfResidence) return errorResponse('Select your country of residence.');

        const existing = await db.prepare('SELECT app_id FROM onboarding_applications WHERE email = ?').bind(email).first();
        if (existing) {
          return errorResponse(
            'An account application already exists for this email address. Please sign in to resume or track your application.',
            409
          );
        }

        const countRow = await db.prepare('SELECT COUNT(*) AS cnt FROM onboarding_applications').first<{ cnt: number }>();
        const seq = Number(countRow?.cnt || 0) + 1;
        const appId = `CTB-${new Date().getFullYear()}-${String(seq).padStart(5, '0')}`;
        const now = Date.now();

        await db
          .prepare(
            `INSERT INTO onboarding_applications
             (app_id, email, full_name, mobile_country_code, mobile_number, country_of_residence, current_stage, completed_stages_json, status, account_status, status_note, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 'personal_information', '["registration"]', 'APPLICATION STARTED', 'APPLICATION STARTED', '', ?, ?)`
          )
          .bind(appId, email, fullName, mobileCountryCode, mobileNumber, countryOfResidence, now, now)
          .run();

        await appendAudit(db, email, 'APPLICATION_STARTED', appId, 'Registered onboarding profile in Cloudflare D1.');

        const row = await db.prepare('SELECT * FROM onboarding_applications WHERE app_id = ?').bind(appId).first<Record<string, unknown>>();
        const token = await signToken({ sub: appId, email, name: fullName, role: 'customer', scope: 'onboarding' }, env);
        return jsonResponse({
          token,
          application: row ? await buildPublicApplication(db, row) : null,
          nextRoute: '/personal-information',
        }, 201);
      }

      if (method === 'POST' && path === '/api/onboarding/login') {
        const body = await readJsonBody<{ email?: string; password?: string; turnstileToken?: string }>(request);
        const turnstileOk = await verifyTurnstile(env, body.turnstileToken, request.headers.get('CF-Connecting-IP'));
        if (!turnstileOk) return errorResponse('Security verification failed. Please retry the check.', 403);
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const row = await db.prepare('SELECT * FROM onboarding_applications WHERE email = ?').bind(email).first<Record<string, unknown>>();
        if (!row) return errorResponse('Invalid email or password.', 401);
        if (!(await verifySecret(password, row.password_hash ? String(row.password_hash) : null))) {
          return errorResponse('Invalid email or password.', 401);
        }
        const appId = String(row.app_id);
        const token = await signToken({ sub: appId, email, name: String(row.full_name), role: 'customer', scope: 'onboarding' }, env);
        return jsonResponse({
          token,
          application: await buildPublicApplication(db, row),
        });
      }

      if (method === 'POST' && path === '/api/onboarding/logout') {
        return jsonResponse({ ok: true });
      }

      // Admin onboarding routes
      if (path.startsWith('/api/onboarding/admin/')) {
        const admin = await verifyToken(getBearerToken(request), env);
        if (!admin || admin.role !== 'admin') return errorResponse('Administrator access required.', 403);

        if (method === 'GET' && path === '/api/onboarding/admin/applications') {
          const appsRes = await db.prepare('SELECT * FROM onboarding_applications ORDER BY updated_at DESC LIMIT 200').all<Record<string, unknown>>();
          const logsRes = await db.prepare('SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 150').all<Record<string, unknown>>();
          const timerStr = await getSetting(db, 'verification_duration_seconds');
          const verificationDurationSeconds = Number(timerStr || 21600);
          const applications = await Promise.all((appsRes.results || []).map((r) => buildPublicApplication(db, r)));
          return jsonResponse({
            applications,
            auditLogs: (logsRes.results || []).map((l) => ({
              id: String(l.id),
              timestamp: Number(l.timestamp),
              actor: String(l.actor),
              action: String(l.action),
              appId: l.app_id ? String(l.app_id) : null,
              detail: String(l.detail),
            })),
            settings: { verificationDurationSeconds, updatedAt: Date.now() },
            storageProvider: 'cloudflare-r2',
            bucketLabel: 'FILES_BUCKET (Cloudflare R2)',
          });
        }

        if (method === 'GET' && path === '/api/onboarding/admin/settings') {
          const timerStr = await getSetting(db, 'verification_duration_seconds');
          return jsonResponse({
            settings: { verificationDurationSeconds: Number(timerStr || 21600), updatedAt: Date.now() },
          });
        }

        if (method === 'POST' && path === '/api/onboarding/admin/settings') {
          const body = await readJsonBody<{ verificationDurationSeconds?: number; recalculatePending?: boolean }>(request);
          const secs = Math.max(10, Math.min(60 * 60 * 24 * 30, Math.round(Number(body.verificationDurationSeconds || 21600))));
          await setSetting(db, 'verification_duration_seconds', String(secs));
          if (body.recalculatePending) {
            const newDeadline = Date.now() + secs * 1000;
            await db
              .prepare("UPDATE onboarding_applications SET verification_duration_seconds = ?, verification_deadline = ?, updated_at = ? WHERE status = 'VERIFICATION PENDING'")
              .bind(secs, newDeadline, Date.now())
              .run();
          }
          await appendAudit(db, admin.email, 'TIMER_UPDATED', null, `Verification timer set to ${secs}s.`);
          return jsonResponse({ settings: { verificationDurationSeconds: secs, updatedAt: Date.now() } });
        }

        const docMatch = path.match(/^\/api\/onboarding\/admin\/applications\/([^/]+)\/document\/(front|back)$/);
        if (method === 'GET' && docMatch) {
          if (!bucket) return errorResponse('Cloudflare R2 bucket (FILES_BUCKET) is not configured.', 500);
          const appId = decodeURIComponent(docMatch[1]);
          const side = docMatch[2];
          const docRow = await db
            .prepare('SELECT r2_key, mime_type, original_name FROM onboarding_documents WHERE app_id = ? AND side = ?')
            .bind(appId, side)
            .first<{ r2_key: string; mime_type: string; original_name: string }>();
          if (!docRow) return errorResponse('Document not found in R2.', 404);
          const obj = await bucket.get(docRow.r2_key);
          if (!obj || !obj.body) return errorResponse('File object missing from Cloudflare R2.', 404);
          const headers = new Headers();
          obj.writeHttpMetadata(headers);
          headers.set('Content-Type', docRow.mime_type || 'application/octet-stream');
          headers.set('Cache-Control', 'private, no-store');
          return new Response(obj.body, { status: 200, headers });
        }

        const statusMatch = path.match(/^\/api\/onboarding\/admin\/applications\/([^/]+)\/status$/);
        if (method === 'POST' && statusMatch) {
          const appId = decodeURIComponent(statusMatch[1]);
          const body = await readJsonBody<{ status?: ApplicationStatus; note?: string }>(request);
          const status = body.status as ApplicationStatus;
          const note = String(body.note || '').trim().slice(0, 500);
          const row = await db.prepare('SELECT * FROM onboarding_applications WHERE app_id = ?').bind(appId).first<Record<string, unknown>>();
          if (!row) return errorResponse('Application not found.', 404);

          const now = Date.now();
          let approvedAt = row.approved_at ? Number(row.approved_at) : null;
          let approvalType = row.approval_type ? String(row.approval_type) : null;
          let demoAccount = row.demo_account_json ? JSON.parse(String(row.demo_account_json)) : null;

          if (status === 'APPROVED') {
            approvedAt = approvedAt || now;
            approvalType = 'DEMO APPROVAL';
            if (!demoAccount) {
              demoAccount = {
                demoAccountNumber: deriveAccountNumber(appId, '8409'),
                demoIban: `GB29CYTI${String(Math.abs(appId.length * 7919) % 10000000000).padStart(10, '0')}`,
                demoRoutingRef: 'CYTIGB2LXXX',
                demoCardLast4: String((now % 9000) + 1000),
                demoCardExpiry: '12/30',
                demoCardLabel: 'Cytitrustfund Global Debit',
                demoBalance: 0,
                demoLedger: [],
              };
            }
          }

          await db
            .prepare(
              `UPDATE onboarding_applications
               SET status = ?, account_status = ?, status_note = ?, approval_type = ?, approved_at = ?, demo_account_json = ?, updated_at = ?
               WHERE app_id = ?`
            )
            .bind(status, status, note, approvalType, approvedAt, demoAccount ? JSON.stringify(demoAccount) : null, now, appId)
            .run();

                   await appendAudit(db, admin.email, 'STATUS_UPDATED', appId, `Application marked ${status}. ${note}`);
          const appEmail = String(row.email || '');
          const appFullName = String(row.full_name || 'Applicant');

          if (status === 'APPROVED') {
            await provisionCustomerAccount(
              db,
              appEmail,
              appFullName,
              row.password_hash ? String(row.password_hash) : null
            );
          }

          const accountCfg = row.account_config_json ? JSON.parse(String(row.account_config_json)) as { emailAlerts?: boolean } : {};

          if (appEmail && accountCfg.emailAlerts !== false) {
            await sendEmailAlert(env, {
              to: appEmail,
              subject: `Application Update (${appId}): ${status}`,
              heading: `Application Status: ${status}`,
              text: `Hello ${appFullName},\n\nYour Cytitrustfund Bank Plc account application (${appId}) has been updated to: ${status}.${note ? `\n\nReviewer note: ${note}` : ''}`,
              idempotencyKey: `onb-${appId}-${status}-${now}`,
            });
          }
          const updated = await db.prepare('SELECT * FROM onboarding_applications WHERE app_id = ?').bind(appId).first<Record<string, unknown>>();
          return jsonResponse({ application: updated ? await buildPublicApplication(db, updated) : null });
        }

        return errorResponse('Admin onboarding endpoint not found.', 404);
      }

      // Customer onboarding session routes
      const onbSession = await verifyToken(getBearerToken(request), env);
      if (!onbSession || onbSession.scope !== 'onboarding') return errorResponse('Onboarding session required.', 401);
      const appId = onbSession.sub;

      const currentRow = await db.prepare('SELECT * FROM onboarding_applications WHERE app_id = ?').bind(appId).first<Record<string, unknown>>();
      if (!currentRow) return errorResponse('Application not found.', 404);

      if (method === 'GET' && path === '/api/onboarding/me') {
        return jsonResponse({ application: await buildPublicApplication(db, currentRow) });
      }

      if (method === 'POST' && path === '/api/onboarding/personal-information') {
        const body = await readJsonBody<Record<string, unknown>>(request);
        const completed = new Set<OnboardingStage>(JSON.parse(String(currentRow.completed_stages_json || '["registration"]')));
        completed.add('personal_information');
        await db
          .prepare(
            `UPDATE onboarding_applications
             SET personal_info_json = ?, current_stage = 'identity_verification', completed_stages_json = ?, status = 'INFORMATION SUBMITTED', account_status = 'INFORMATION SUBMITTED', updated_at = ?
             WHERE app_id = ?`
          )
          .bind(JSON.stringify(body), JSON.stringify(Array.from(completed)), Date.now(), appId)
          .run();
        const updated = await db.prepare('SELECT * FROM onboarding_applications WHERE app_id = ?').bind(appId).first<Record<string, unknown>>();
        return jsonResponse({ application: updated ? await buildPublicApplication(db, updated) : null, nextRoute: '/identity-verification' });
      }

      if (method === 'POST' && path === '/api/onboarding/identity-verification/upload') {
        if (!bucket) return errorResponse('Cloudflare R2 storage bucket (FILES_BUCKET) is not configured.', 500);
        const contentType = request.headers.get('Content-Type') || '';
        let side: 'front' | 'back' = 'front';
        let originalName = 'document.png';
        let mimeType = 'image/png';
        let fileBytes: Uint8Array;

        if (contentType.includes('multipart/form-data')) {
          const form = await request.formData();
          const sideVal = form.get('side');
          side = sideVal === 'back' ? 'back' : 'front';
          const file = form.get('file');
          if (!(file instanceof File)) return errorResponse('Select a valid file to upload.');
          originalName = file.name;
          mimeType = file.type;
          fileBytes = new Uint8Array(await file.arrayBuffer());
        } else {
          const body = await readJsonBody<{ side?: string; fileName?: string; mimeType?: string; dataBase64?: string }>(request);
          side = body.side === 'back' ? 'back' : 'front';
          originalName = String(body.fileName || 'document.png');
          mimeType = String(body.mimeType || 'image/png');
          const b64 = String(body.dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
          const binary = atob(b64);
          fileBytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i += 1) fileBytes[i] = binary.charCodeAt(i);
        }

        const ext = sanitizeFileExt(originalName);
        if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.has(mimeType.toLowerCase())) {
          return errorResponse('Only JPG, PNG, and PDF files are permitted.');
        }
        if (fileBytes.byteLength === 0 || fileBytes.byteLength > MAX_UPLOAD_BYTES) {
          return errorResponse('File must be between 1 byte and 5 MB.');
        }

        // Remove previous R2 object for same side if replaced
        const prevDoc = await db
          .prepare('SELECT r2_key FROM onboarding_documents WHERE app_id = ? AND side = ?')
          .bind(appId, side)
          .first<{ r2_key: string }>();
        if (prevDoc?.r2_key) {
          await bucket.delete(prevDoc.r2_key).catch(() => {});
        }

        const r2Key = `kyc/${sanitizeSafeSegment(appId)}/${side}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}${ext}`;
        await bucket.put(r2Key, fileBytes, {
          httpMetadata: {
            contentType: mimeType,
            contentDisposition: `inline; filename="${originalName.replace(/["\\\r\n]/g, '')}"`,
          },
        });

        const now = Date.now();
        await db
          .prepare(
            `INSERT INTO onboarding_documents (id, app_id, side, r2_key, original_name, mime_type, size_bytes, uploaded_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(app_id, side) DO UPDATE SET
               r2_key = excluded.r2_key,
               original_name = excluded.original_name,
               mime_type = excluded.mime_type,
               size_bytes = excluded.size_bytes,
               uploaded_at = excluded.uploaded_at`
          )
          .bind(generateId('doc'), appId, side, r2Key, originalName.slice(0, 180), mimeType, fileBytes.byteLength, now)
          .run();

        await appendAudit(db, onbSession.email, 'DOCUMENT_UPLOADED_R2', appId, `Uploaded ${side} ID document to Cloudflare R2.`);
        const updated = await db.prepare('SELECT * FROM onboarding_applications WHERE app_id = ?').bind(appId).first<Record<string, unknown>>();
        return jsonResponse({ application: updated ? await buildPublicApplication(db, updated) : null });
      }

      const delDocMatch = path.match(/^\/api\/onboarding\/identity-verification\/upload\/(front|back)$/);
      if (method === 'DELETE' && delDocMatch) {
        const side = delDocMatch[1];
        const prevDoc = await db
          .prepare('SELECT r2_key FROM onboarding_documents WHERE app_id = ? AND side = ?')
          .bind(appId, side)
          .first<{ r2_key: string }>();
        if (prevDoc?.r2_key && bucket) {
          await bucket.delete(prevDoc.r2_key).catch(() => {});
        }
        await db.prepare('DELETE FROM onboarding_documents WHERE app_id = ? AND side = ?').bind(appId, side).run();
        const updated = await db.prepare('SELECT * FROM onboarding_applications WHERE app_id = ?').bind(appId).first<Record<string, unknown>>();
        return jsonResponse({ application: updated ? await buildPublicApplication(db, updated) : null });
      }

      const getDocMatch = path.match(/^\/api\/onboarding\/identity-verification\/document\/(front|back)$/);
      if (method === 'GET' && getDocMatch) {
        if (!bucket) return errorResponse('Cloudflare R2 storage bucket (FILES_BUCKET) is not configured.', 500);
        const side = getDocMatch[1];
        const docRow = await db
          .prepare('SELECT r2_key, mime_type FROM onboarding_documents WHERE app_id = ? AND side = ?')
          .bind(appId, side)
          .first<{ r2_key: string; mime_type: string }>();
        if (!docRow) return errorResponse('Document not found.', 404);
        const obj = await bucket.get(docRow.r2_key);
        if (!obj || !obj.body) return errorResponse('File missing in Cloudflare R2.', 404);
        const headers = new Headers();
        obj.writeHttpMetadata(headers);
        headers.set('Content-Type', docRow.mime_type || 'application/octet-stream');
        headers.set('Cache-Control', 'private, no-store');
        return new Response(obj.body, { status: 200, headers });
      }

      if (method === 'POST' && path === '/api/onboarding/identity-verification') {
        const body = await readJsonBody<Record<string, unknown>>(request);
        const kyc = { ...body, verificationStatus: 'VERIFICATION PENDING' };
        const completed = new Set<OnboardingStage>(JSON.parse(String(currentRow.completed_stages_json || '["registration"]')));
        completed.add('identity_verification');
        await db
          .prepare(
            `UPDATE onboarding_applications
             SET kyc_json = ?, current_stage = 'account_configuration', completed_stages_json = ?, updated_at = ?
             WHERE app_id = ?`
          )
          .bind(JSON.stringify(kyc), JSON.stringify(Array.from(completed)), Date.now(), appId)
          .run();
        const updated = await db.prepare('SELECT * FROM onboarding_applications WHERE app_id = ?').bind(appId).first<Record<string, unknown>>();
        return jsonResponse({ application: updated ? await buildPublicApplication(db, updated) : null, nextRoute: '/account-configuration' });
      }

      if (method === 'POST' && path === '/api/onboarding/account-configuration') {
        const body = await readJsonBody<Record<string, unknown>>(request);
        const config = { ...body, acceptedTermsAt: Date.now() };
        const completed = new Set<OnboardingStage>(JSON.parse(String(currentRow.completed_stages_json || '["registration"]')));
        completed.add('account_configuration');
        await db
          .prepare(
            `UPDATE onboarding_applications
             SET account_config_json = ?, current_stage = 'security_setup', completed_stages_json = ?, updated_at = ?
             WHERE app_id = ?`
          )
          .bind(JSON.stringify(config), JSON.stringify(Array.from(completed)), Date.now(), appId)
          .run();
        const updated = await db.prepare('SELECT * FROM onboarding_applications WHERE app_id = ?').bind(appId).first<Record<string, unknown>>();
        return jsonResponse({ application: updated ? await buildPublicApplication(db, updated) : null, nextRoute: '/security-setup' });
      }

      if (method === 'POST' && path === '/api/onboarding/security-setup') {
        const body = await readJsonBody<{ password?: string; pin?: string }>(request);
        const password = String(body.password || '');
        const pin = String(body.pin || '');
        if (password.length < 8) return errorResponse('Password must be at least 8 characters.');
        if (!/^\d{4,6}$/.test(pin)) return errorResponse('Security PIN must be 4 to 6 digits.');

        const timerStr = await getSetting(db, 'verification_duration_seconds');
        const durationSec = Number(timerStr || 21600);
        const now = Date.now();
        const pwHash = await hashSecret(password);
        const pinHash = await hashSecret(pin);
        const completed = new Set<OnboardingStage>(JSON.parse(String(currentRow.completed_stages_json || '["registration"]')));
        completed.add('security_setup');

        await db
          .prepare(
            `UPDATE onboarding_applications
             SET password_hash = ?, pin_hash = ?, security_updated_at = ?, current_stage = 'account_verification', completed_stages_json = ?, status = 'VERIFICATION PENDING', account_status = 'VERIFICATION PENDING', submitted_at = ?, verification_duration_seconds = ?, verification_deadline = ?, updated_at = ?
             WHERE app_id = ?`
          )
          .bind(
            pwHash,
            pinHash,
            now,
            JSON.stringify(Array.from(completed)),
            now,
            durationSec,
            now + durationSec * 1000,
            now,
            appId
          )
          .run();
        await appendAudit(db, onbSession.email, 'APPLICATION_SUBMITTED', appId, 'Security credentials set and queued for review.');
        const accountCfg = currentRow.account_config_json
          ? (JSON.parse(String(currentRow.account_config_json)) as { emailAlerts?: boolean })
          : {};
        if (accountCfg.emailAlerts !== false) {
          await sendEmailAlert(env, {
            to: onbSession.email,
            subject: `Application Received — ${appId}`,
            heading: 'Onboarding Application Submitted',
            text: `Hello ${String(currentRow.full_name || 'Applicant')},\n\nWe have received your Cytitrustfund Bank Plc onboarding application (${appId}). It is now queued for verification review.`,
            idempotencyKey: `onb-${appId}-submitted`,
          });
        }
        const updated = await db.prepare('SELECT * FROM onboarding_applications WHERE app_id = ?').bind(appId).first<Record<string, unknown>>();
        return jsonResponse({ application: updated ? await buildPublicApplication(db, updated) : null, nextRoute: '/account-verification' });
      }

      if (method === 'POST' && path === '/api/onboarding/complete-verification-screen') {
        const completed = new Set<OnboardingStage>(JSON.parse(String(currentRow.completed_stages_json || '["registration"]')));
        completed.add('account_verification');
        await db
          .prepare('UPDATE onboarding_applications SET completed_stages_json = ?, updated_at = ? WHERE app_id = ?')
          .bind(JSON.stringify(Array.from(completed)), Date.now(), appId)
          .run();
        const updated = await db.prepare('SELECT * FROM onboarding_applications WHERE app_id = ?').bind(appId).first<Record<string, unknown>>();
        return jsonResponse({ application: updated ? await buildPublicApplication(db, updated) : null });
      }

      if (method === 'POST' && path === '/api/onboarding/fund-demo') {
        if (String(currentRow.status) !== 'APPROVED') {
          return errorResponse('Funding is available once the application is approved.');
        }
        const body = await readJsonBody<{ amount?: number; method?: string }>(request);
        const amount = roundMoney(Number(body.amount));
        if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
          return errorResponse('Enter a valid amount between 0.01 and 1,000,000.00.');
        }
        const cfg = currentRow.account_config_json ? JSON.parse(String(currentRow.account_config_json)) : { baseCurrency: 'USD' };
        const demo = currentRow.demo_account_json
          ? JSON.parse(String(currentRow.demo_account_json))
          : {
              demoAccountNumber: deriveAccountNumber(appId, '8409'),
              demoIban: '',
              demoRoutingRef: 'CYTIGB2LXXX',
              demoCardLast4: '4821',
              demoCardExpiry: '12/30',
              demoCardLabel: 'Cytitrustfund Global Debit',
              demoBalance: 0,
              demoLedger: [],
            };
        demo.demoBalance = roundMoney(Number(demo.demoBalance || 0) + amount);
        demo.demoLedger = [
          {
            id: generateId('fd'),
            amount,
            currency: String(cfg.baseCurrency || 'USD'),
            method: String(body.method || 'Bank Transfer').slice(0, 80),
            reference: generateRef(),
            createdAt: Date.now(),
          },
          ...(Array.isArray(demo.demoLedger) ? demo.demoLedger : []),
        ].slice(0, 100);
        await db
          .prepare('UPDATE onboarding_applications SET demo_account_json = ?, updated_at = ? WHERE app_id = ?')
          .bind(JSON.stringify(demo), Date.now(), appId)
          .run();
        const updated = await db.prepare('SELECT * FROM onboarding_applications WHERE app_id = ?').bind(appId).first<Record<string, unknown>>();
        return jsonResponse({ application: updated ? await buildPublicApplication(db, updated) : null });
      }
    }

        // ==================== DEBIT CARD APPLICATIONS ====================

    if (path === '/api/cards/apply' && method === 'POST') {
      const auth = await verifyToken(getBearerToken(request), env);
      if (!auth) return errorResponse('Not authenticated', 401);
      const body = await readJsonBody<{
        cardholderName?: string;
        currency?: string;
        deliveryAddress?: string;
        deliveryMethod?: string;
        note?: string;
      }>(request);
      const db = env.DB;

      const existing = await db
        .prepare("SELECT card_id, status FROM cards WHERE uid = ? AND status IN ('pending','active','frozen')")
        .bind(auth.sub)
        .first<{ card_id: string; status: string }>();
      if (existing) {
        return errorResponse(`You already have a card with status "${existing.status}".`, 409);
      }

      const currency = VALID_CURRENCIES.has(String(body.currency || 'GBP') as CurrencyCode)
        ? String(body.currency)
        : 'GBP';
      const cardId = generateId('card');
      const now = Date.now();

      await db
        .prepare(
          `INSERT INTO cards
           (card_id, uid, owner_email, owner_name, currency, status, cardholder_name,
            delivery_address, delivery_method, application_note, applied_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          cardId, auth.sub, auth.email, auth.name, currency,
          String(body.cardholderName || auth.name || '').trim(),
          String(body.deliveryAddress || '').trim(),
          String(body.deliveryMethod || 'digital'),
          String(body.note || '').trim(),
          now, now
        )
        .run();

      await logCardEvent(db, cardId, auth.sub, 'applied', auth.email, `Applied for a ${currency} debit card`);
      return jsonResponse({ cardId, status: 'pending' }, 201);
    }

    if (path === '/api/cards' && method === 'GET') {
      const auth = await verifyToken(getBearerToken(request), env);
      if (!auth) return errorResponse('Not authenticated', 401);
      const rows = await env.DB
        .prepare(
          `SELECT card_id, card_type, card_brand, currency, status, cardholder_name,
                  pan_last4, expiry_month, expiry_year, delivery_method, admin_note,
                  applied_at, reviewed_at, activated_at, frozen_at,
                  daily_limit, monthly_limit, online_enabled, contactless_enabled, atm_enabled
           FROM cards WHERE uid = ? ORDER BY applied_at DESC`
        )
        .bind(auth.sub)
        .all();
      return jsonResponse({ cards: rows.results });
    }

    const cardDetailMatch = path.match(/^\/api\/cards\/([^/]+)$/);
    if (cardDetailMatch && method === 'GET') {
      const auth = await verifyToken(getBearerToken(request), env);
      if (!auth) return errorResponse('Not authenticated', 401);
      const cardId = cardDetailMatch[1];
      const card = await env.DB
        .prepare('SELECT * FROM cards WHERE card_id = ? AND uid = ?')
        .bind(cardId, auth.sub)
        .first<Record<string, unknown>>();
      if (!card) return errorResponse('Card not found', 404);

      const isLive = card.status === 'active' || card.status === 'frozen';
      if (isLive) {
        await logCardEvent(env.DB, cardId, auth.sub, 'details_viewed', auth.email, 'Card details viewed');
      }
      return jsonResponse({
        card: {
          ...card,
          pan_full: isLive ? card.pan_full : null,
          cvv: isLive ? card.cvv : null,
        },
      });
    }

    const cardFreezeMatch = path.match(/^\/api\/cards\/([^/]+)\/freeze$/);
    if (cardFreezeMatch && method === 'POST') {
      const auth = await verifyToken(getBearerToken(request), env);
      if (!auth) return errorResponse('Not authenticated', 401);
      const cardId = cardFreezeMatch[1];
      const card = await env.DB
        .prepare('SELECT status FROM cards WHERE card_id = ? AND uid = ?')
        .bind(cardId, auth.sub)
        .first<{ status: string }>();
      if (!card) return errorResponse('Card not found', 404);
      if (card.status !== 'active' && card.status !== 'frozen') {
        return errorResponse('Only an active card can be frozen.', 400);
      }
      const next = card.status === 'active' ? 'frozen' : 'active';
      const now = Date.now();
      await env.DB
        .prepare('UPDATE cards SET status = ?, frozen_at = ?, updated_at = ? WHERE card_id = ?')
        .bind(next, next === 'frozen' ? now : null, now, cardId)
        .run();
      await logCardEvent(env.DB, cardId, auth.sub, next === 'frozen' ? 'frozen' : 'unfrozen', auth.email, `Card ${next}`);
      return jsonResponse({ status: next });
    }

    const cardCancelMatch = path.match(/^\/api\/cards\/([^/]+)\/cancel$/);
    if (cardCancelMatch && method === 'POST') {
      const auth = await verifyToken(getBearerToken(request), env);
      if (!auth) return errorResponse('Not authenticated', 401);
      const cardId = cardCancelMatch[1];
      const card = await env.DB
        .prepare('SELECT status FROM cards WHERE card_id = ? AND uid = ?')
        .bind(cardId, auth.sub)
        .first<{ status: string }>();
      if (!card) return errorResponse('Card not found', 404);
      if (card.status === 'cancelled') return errorResponse('Card is already cancelled.', 400);
      await env.DB
        .prepare("UPDATE cards SET status = 'cancelled', updated_at = ? WHERE card_id = ?")
        .bind(Date.now(), cardId)
        .run();
      await logCardEvent(env.DB, cardId, auth.sub, 'cancelled', auth.email, 'Card cancelled by customer');
      return jsonResponse({ status: 'cancelled' });
    }

    const cardHistoryMatch = path.match(/^\/api\/cards\/([^/]+)\/history$/);
    if (cardHistoryMatch && method === 'GET') {
      const auth = await verifyToken(getBearerToken(request), env);
      if (!auth) return errorResponse('Not authenticated', 401);
      const cardId = cardHistoryMatch[1];
      const owned = await env.DB
        .prepare('SELECT card_id FROM cards WHERE card_id = ? AND uid = ?')
        .bind(cardId, auth.sub)
        .first<{ card_id: string }>();
      if (!owned) return errorResponse('Card not found', 404);
      const events = await env.DB
        .prepare('SELECT event_id, event_type, actor, detail, created_at FROM card_events WHERE card_id = ? ORDER BY created_at DESC')
        .bind(cardId)
        .all();
      return jsonResponse({ events: events.results });
    }

    if (path === '/api/admin/cards' && method === 'GET') {
      const auth = await verifyToken(getBearerToken(request), env);
      if (!auth || auth.role !== 'admin') return errorResponse('Not authorised', 401);
      const statusFilter = new URL(request.url).searchParams.get('status');
      const rows = statusFilter
        ? await env.DB.prepare('SELECT * FROM cards WHERE status = ? ORDER BY applied_at DESC').bind(statusFilter).all()
        : await env.DB.prepare('SELECT * FROM cards ORDER BY applied_at DESC').all();
      return jsonResponse({ cards: rows.results });
    }

    const cardApproveMatch = path.match(/^\/api\/admin\/cards\/([^/]+)\/approve$/);
    if (cardApproveMatch && method === 'POST') {
      const auth = await verifyToken(getBearerToken(request), env);
      if (!auth || auth.role !== 'admin') return errorResponse('Not authorised', 401);
      const cardId = cardApproveMatch[1];
      const card = await env.DB
        .prepare('SELECT card_id, uid, status FROM cards WHERE card_id = ?')
        .bind(cardId)
        .first<{ card_id: string; uid: string; status: string }>();
      if (!card) return errorResponse('Card not found', 404);
      if (card.status !== 'pending') return errorResponse(`Card is already ${card.status}.`, 400);

      const pan = generatePan();
      const nowDate = new Date();
      const expiryMonth = nowDate.getMonth() + 1;
      const expiryYear = nowDate.getFullYear() + 4;
      const cvv = String(100 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900));
      const now = Date.now();

      await env.DB
        .prepare(
          `UPDATE cards SET status = 'active', pan_full = ?, pan_last4 = ?, expiry_month = ?,
           expiry_year = ?, cvv = ?, reviewed_at = ?, reviewed_by = ?, activated_at = ?, updated_at = ?
           WHERE card_id = ?`
        )
        .bind(pan, pan.slice(-4), expiryMonth, expiryYear, cvv, now, auth.email, now, now, cardId)
        .run();

      await logCardEvent(env.DB, cardId, card.uid, 'approved', auth.email, 'Card approved and issued');
      return jsonResponse({ status: 'active', panLast4: pan.slice(-4) });
    }

    const cardDeclineMatch = path.match(/^\/api\/admin\/cards\/([^/]+)\/decline$/);
    if (cardDeclineMatch && method === 'POST') {
      const auth = await verifyToken(getBearerToken(request), env);
      if (!auth || auth.role !== 'admin') return errorResponse('Not authorised', 401);
      const cardId = cardDeclineMatch[1];
      const body = await readJsonBody<{ note?: string }>(request);
      const card = await env.DB
        .prepare('SELECT card_id, uid, status FROM cards WHERE card_id = ?')
        .bind(cardId)
        .first<{ card_id: string; uid: string; status: string }>();
      if (!card) return errorResponse('Card not found', 404);
      if (card.status !== 'pending') return errorResponse(`Card is already ${card.status}.`, 400);

      const now = Date.now();
      await env.DB
        .prepare(
          "UPDATE cards SET status = 'declined', admin_note = ?, reviewed_at = ?, reviewed_by = ?, updated_at = ? WHERE card_id = ?"
        )
        .bind(String(body.note || 'Application declined'), now, auth.email, now, cardId)
        .run();

      await logCardEvent(env.DB, cardId, card.uid, 'declined', auth.email, String(body.note || 'Application declined'));
      return jsonResponse({ status: 'declined' });
    }

    return errorResponse(`API route not found: ${method} ${path}`, 404);
  } catch (err) {
    console.error('Cloudflare API error:', err);
    return errorResponse('Internal server error.', 500);
  }
}
