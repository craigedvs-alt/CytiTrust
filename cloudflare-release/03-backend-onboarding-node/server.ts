import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Load Firebase client config (public web identifiers only, no private secrets)
const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
};

const ADMIN_BOOTSTRAP_EMAIL = 'craigedvs@gmail.com';
const DESIGNATED_DRIVE_ACCOUNT = 'cragedvs@gmail.com';
const MASTER_DRIVE_FOLDER_NAME = 'CYTITRUSTFUND CUSTOMER REGISTRATION RECORDS';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'onboarding-store.json');
const UPLOADS_ROOT = path.resolve(DATA_DIR, 'uploads');

fs.mkdirSync(UPLOADS_ROOT, { recursive: true });

// Session signing key — read from env or fall back to strong ephemeral random key in memory
const SESSION_SECRET =
  (process.env.ONBOARDING_SESSION_SECRET && process.env.ONBOARDING_SESSION_SECRET.trim()) ||
  crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.pdf']);
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'application/pdf',
]);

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

interface UploadedDocMeta {
  side: 'front' | 'back';
  originalName: string;
  storedFileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: number;
  driveFileId: string | null;
}

interface DemoFundingEntry {
  id: string;
  amount: number;
  currency: string;
  method: string;
  reference: string;
  createdAt: number;
}

interface DriveSyncState {
  status: 'queued' | 'synced' | 'error';
  folderName: string;
  folderId: string | null;
  subfolders: Record<string, string>;
  lastSyncedAt: number | null;
  lastError: string | null;
  pendingSections: string[];
  attempts: number;
}

interface AuditEntry {
  id: string;
  timestamp: number;
  actor: string;
  action: string;
  appId: string | null;
  detail: string;
}

interface StoredApplication {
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
  personalInfo: {
    firstName: string;
    middleName: string;
    lastName: string;
    dateOfBirth: string;
    nationality: string;
    countryOfResidence: string;
    address: Record<string, string>;
  } | null;
  kyc: {
    documentType: string;
    documentNumber: string;
    issueDate: string;
    expiryDate: string;
    issuingCountry: string;
    frontDoc: UploadedDocMeta | null;
    backDoc: UploadedDocMeta | null;
    verificationStatus: 'VERIFICATION PENDING' | 'APPROVED' | 'REJECTED';
  } | null;
  accountConfig: {
    accountType: string;
    baseCurrency: string;
    additionalCurrencies: string[];
    statementPreference: string;
    emailAlerts: boolean;
    smsAlerts: boolean;
    acceptedTerms: boolean;
    acceptedTermsAt: number;
  } | null;
  security: {
    passwordConfigured: boolean;
    passwordHash: string | null;
    pinConfigured: boolean;
    pinHash: string | null;
    updatedAt: number;
  };
  demoAccount: {
    demoAccountNumber: string;
    demoIban: string;
    demoRoutingRef: string;
    demoCardLast4: string;
    demoCardExpiry: string;
    demoCardLabel: string;
    demoBalance: number;
    demoLedger: DemoFundingEntry[];
  } | null;
  createdAt: number;
  updatedAt: number;
  submittedAt: number | null;
  verificationDurationSeconds: number | null;
  verificationDeadline: number | null;
  approvedAt: number | null;
  driveSync: DriveSyncState;
}

interface StoreData {
  sequenceCounter: number;
  settings: {
    verificationDurationSeconds: number;
    updatedAt: number;
    updatedBy: string;
  };
  applications: Record<string, StoredApplication>;
  auditLogs: AuditEntry[];
}

const DEFAULT_STORE: StoreData = {
  sequenceCounter: 0,
  settings: {
    verificationDurationSeconds: 21600, // 6 hours default
    updatedAt: Date.now(),
    updatedBy: 'system',
  },
  applications: {},
  auditLogs: [],
};

function loadStore(): StoreData {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      return structuredClone(DEFAULT_STORE);
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      sequenceCounter: typeof parsed.sequenceCounter === 'number' ? parsed.sequenceCounter : 0,
      settings: {
        verificationDurationSeconds:
          typeof parsed.settings?.verificationDurationSeconds === 'number' &&
          parsed.settings.verificationDurationSeconds >= 10
            ? parsed.settings.verificationDurationSeconds
            : 21600,
        updatedAt: parsed.settings?.updatedAt ?? Date.now(),
        updatedBy: parsed.settings?.updatedBy ?? 'system',
      },
      applications: parsed.applications ?? {},
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    };
  } catch (err) {
    console.error('Failed to read onboarding store, starting fresh:', err);
    return structuredClone(DEFAULT_STORE);
  }
}

const store: StoreData = loadStore();

function saveStore(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

function addAudit(actor: string, action: string, appId: string | null, detail: string): void {
  store.auditLogs.unshift({
    id: `aud_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    timestamp: Date.now(),
    actor,
    action,
    appId,
    detail,
  });
  if (store.auditLogs.length > 300) {
    store.auditLogs.length = 300;
  }
}

// --- Password & PIN Hashing (salted scrypt, timing-safe verification) ---
function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifySecret(secret: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(secret, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

// --- Signed Session Tokens (HMAC-SHA256) ---
function signSessionToken(appId: string, email: string): string {
  const payload = Buffer.from(
    JSON.stringify({ appId, email, exp: Date.now() + TOKEN_TTL_MS }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): { appId: string; email: string } | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      appId?: string;
      email?: string;
      exp?: number;
    };
    if (!parsed.appId || !parsed.email || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return { appId: parsed.appId, email: parsed.email };
  } catch {
    return null;
  }
}

// --- Admin Verification via Firebase Auth ID Token Lookup ---
async function verifyFirebaseAdminRequest(
  req: Request
): Promise<{ email: string; uid: string } | null> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
      }>;
    };
    const user = data.users?.[0];
    if (!user?.email || !user.localId || user.emailVerified !== true) return null;
    if (user.email.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL) {
      return { email: user.email.toLowerCase(), uid: user.localId };
    }
    return null;
  } catch {
    return null;
  }
}

function requireCustomer(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload || !store.applications[payload.appId]) {
    res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
    return;
  }
  (req as Request & { onboardingAppId: string }).onboardingAppId = payload.appId;
  next();
}

function getReqAppId(req: Request): string {
  return (req as Request & { onboardingAppId: string }).onboardingAppId;
}

function sanitizeApplication(app: StoredApplication) {
  const now = Date.now();
  const remainingSeconds =
    app.status === 'VERIFICATION PENDING' && app.verificationDeadline
      ? Math.max(0, Math.ceil((app.verificationDeadline - now) / 1000))
      : 0;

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
      ? {
          documentType: app.kyc.documentType,
          documentNumber: app.kyc.documentNumber,
          issueDate: app.kyc.issueDate,
          expiryDate: app.kyc.expiryDate,
          issuingCountry: app.kyc.issuingCountry,
          verificationStatus: app.kyc.verificationStatus,
          frontDoc: app.kyc.frontDoc
            ? {
                side: app.kyc.frontDoc.side,
                originalName: app.kyc.frontDoc.originalName,
                mimeType: app.kyc.frontDoc.mimeType,
                sizeBytes: app.kyc.frontDoc.sizeBytes,
                uploadedAt: app.kyc.frontDoc.uploadedAt,
                driveFileId: app.kyc.frontDoc.driveFileId,
              }
            : null,
          backDoc: app.kyc.backDoc
            ? {
                side: app.kyc.backDoc.side,
                originalName: app.kyc.backDoc.originalName,
                mimeType: app.kyc.backDoc.mimeType,
                sizeBytes: app.kyc.backDoc.sizeBytes,
                uploadedAt: app.kyc.backDoc.uploadedAt,
                driveFileId: app.kyc.backDoc.driveFileId,
              }
            : null,
        }
      : null,
    accountConfig: app.accountConfig,
    security: {
      passwordConfigured: app.security.passwordConfigured,
      pinConfigured: app.security.pinConfigured,
      updatedAt: app.security.updatedAt,
    },
    demoAccount: app.demoAccount,
    createdAt: app.createdAt,
    updatedAt: app.updatedAt,
    submittedAt: app.submittedAt,
    verificationDurationSeconds: app.verificationDurationSeconds,
    verificationDeadline: app.verificationDeadline,
    remainingSeconds,
    approvedAt: app.approvedAt,
    driveSync: {
      status: app.driveSync.status,
      folderName: app.driveSync.folderName,
      folderId: app.driveSync.folderId,
      lastSyncedAt: app.driveSync.lastSyncedAt,
      lastError: app.driveSync.lastError,
      pendingSections: app.driveSync.pendingSections,
      attempts: app.driveSync.attempts,
    },
  };
}

function generateDemoAccount(appId: string) {
  const digits = appId.replace(/\D/g, '').padStart(9, '0').slice(-9);
  const hashNum = crypto.createHash('sha256').update(appId).digest();
  const last4 = String(((hashNum[0] << 8) | hashNum[1]) % 10000).padStart(4, '0');
  return {
    demoAccountNumber: `DEMO-20${digits.slice(-8)}`,
    demoIban: `GB00DEMO2026${digits}`,
    demoRoutingRef: 'CTF-DEMO-INTL',
    demoCardLast4: last4,
    demoCardExpiry: '12/29',
    demoCardLabel: 'DEMO VIRTUAL CARD',
    demoBalance: 0,
    demoLedger: [] as DemoFundingEntry[],
  };
}

const REQUIRED_COMPLETE_STAGES: OnboardingStage[] = [
  'registration',
  'personal_information',
  'identity_verification',
  'account_configuration',
  'security_setup',
];

function isApplicationComplete(app: StoredApplication): boolean {
  return REQUIRED_COMPLETE_STAGES.every((s) => app.completedStages.includes(s));
}

function queueDriveSection(app: StoredApplication, section: string): void {
  if (!app.driveSync.pendingSections.includes(section)) {
    app.driveSync.pendingSections.push(section);
  }
  app.driveSync.status = 'queued';
}

// --- Server-Side Scheduled Verification Auto-Approval Job ---
function processDueVerifications(): number {
  const now = Date.now();
  let transitioned = 0;

  for (const app of Object.values(store.applications)) {
    if (
      app.status === 'VERIFICATION PENDING' &&
      isApplicationComplete(app) &&
      app.verificationDeadline !== null &&
      now >= app.verificationDeadline
    ) {
      app.status = 'APPROVED';
      app.accountStatus = 'APPROVED';
      app.approvalType = 'DEMO APPROVAL';
      app.approvedAt = now;
      app.updatedAt = now;
      app.statusNote =
        'Automatically transitioned to DEMO APPROVAL after the configured test verification window elapsed.';
      if (app.kyc) {
        app.kyc.verificationStatus = 'APPROVED';
      }
      if (!app.demoAccount) {
        app.demoAccount = generateDemoAccount(app.appId);
      }
      if (app.currentStage === 'account_verification') {
        app.currentStage = 'completed';
      }
      queueDriveSection(app, 'Application Status');
      addAudit(
        'scheduler',
        'AUTO_DEMO_APPROVAL',
        app.appId,
        `Application transitioned from VERIFICATION PENDING to APPROVED (DEMO APPROVAL).`
      );
      transitioned += 1;
    }
  }

  if (transitioned > 0) {
    saveStore();
  }
  return transitioned;
}

setInterval(() => {
  try {
    processDueVerifications();
  } catch (err) {
    console.error('Verification scheduler error:', err);
  }
}, 5000);

// --- File Upload Validation Helpers ---
function validateMagicBytes(buffer: Buffer, ext: string): boolean {
  if (buffer.length < 4) return false;
  if (ext === '.jpg' || ext === '.jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === '.png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (ext === '.pdf') {
    return (
      buffer[0] === 0x25 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x44 &&
      buffer[3] === 0x46
    );
  }
  return false;
}

function getSafeUploadPath(appId: string, fileName: string): string {
  const safeAppId = appId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeFile = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const appDir = path.resolve(UPLOADS_ROOT, safeAppId);
  if (!appDir.startsWith(UPLOADS_ROOT + path.sep)) {
    throw new Error('Invalid upload directory.');
  }
  fs.mkdirSync(appDir, { recursive: true });
  const target = path.resolve(appDir, safeFile);
  if (!target.startsWith(appDir + path.sep)) {
    throw new Error('Invalid upload filename.');
  }
  return target;
}

// --- Google Drive API v3 Helpers (uses client-supplied Bearer OAuth token only) ---
function escapeDriveQuery(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function driveFindOrCreateFolder(
  accessToken: string,
  name: string,
  parentId: string | null
): Promise<string> {
  const parentClause = parentId ? ` and '${escapeDriveQuery(parentId)}' in parents` : '';
  const q = `name = '${escapeDriveQuery(name)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false${parentClause}`;
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!searchRes.ok) {
    const errText = await searchRes.text();
    throw new Error(`Drive search failed (${searchRes.status}): ${errText.slice(0, 180)}`);
  }
  const searchData = (await searchRes.json()) as { files?: Array<{ id: string }> };
  if (searchData.files && searchData.files[0]?.id) {
    return searchData.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Drive folder create failed (${createRes.status}): ${errText.slice(0, 180)}`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

async function driveUploadMultipartFile(
  accessToken: string,
  parentId: string,
  fileName: string,
  mimeType: string,
  content: Buffer
): Promise<string> {
  // Replace existing file with same name in this customer subfolder cleanly
  const q = `name = '${escapeDriveQuery(fileName)}' and '${escapeDriveQuery(parentId)}' in parents and trashed = false`;
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=5`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (searchRes.ok) {
    const searchData = (await searchRes.json()) as { files?: Array<{ id: string }> };
    const existingId = searchData.files?.[0]?.id;
    if (existingId) {
      const updateRes = await fetch(
        `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingId)}?uploadType=media&fields=id`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': mimeType,
          },
          body: new Uint8Array(content),
        }
      );
      if (updateRes.ok) {
        const updated = (await updateRes.json()) as { id: string };
        return updated.id;
      }
    }
  }

  const boundary = `ctf_boundary_${crypto.randomBytes(8).toString('hex')}`;
  const metadata = JSON.stringify({ name: fileName, parents: [parentId] });
  const headerPart = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    'utf8'
  );
  const footerPart = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  const body = Buffer.concat([headerPart, content, footerPart]);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: new Uint8Array(body),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Drive upload failed (${res.status}): ${errText.slice(0, 180)}`);
  }
  const uploaded = (await res.json()) as { id: string };
  return uploaded.id;
}

async function syncApplicationToDrive(
  app: StoredApplication,
  accessToken: string,
  masterFolderId: string
): Promise<void> {
  app.driveSync.attempts += 1;
  const folderId = await driveFindOrCreateFolder(
    accessToken,
    app.driveSync.folderName,
    masterFolderId
  );
  app.driveSync.folderId = folderId;

  const subfolderNames = [
    'Registration Details',
    'Personal Information',
    'Identity Documents',
    'Account Configuration',
    'Application Status',
  ];

  for (const name of subfolderNames) {
    if (!app.driveSync.subfolders[name]) {
      app.driveSync.subfolders[name] = await driveFindOrCreateFolder(
        accessToken,
        name,
        folderId
      );
    }
  }

  // Strictly NO passwords, NO password hashes, NO transaction PINs, NO PIN hashes uploaded to Drive
  const safeReg = {
    applicationId: app.appId,
    fullName: app.fullName,
    email: app.email,
    mobileCountryCode: app.mobileCountryCode,
    mobileNumber: app.mobileNumber,
    countryOfResidence: app.countryOfResidence,
    registeredAt: new Date(app.createdAt).toISOString(),
  };
  await driveUploadMultipartFile(
    accessToken,
    app.driveSync.subfolders['Registration Details'],
    `${app.appId}-registration.json`,
    'application/json',
    Buffer.from(JSON.stringify(safeReg, null, 2), 'utf8')
  );

  if (app.personalInfo) {
    await driveUploadMultipartFile(
      accessToken,
      app.driveSync.subfolders['Personal Information'],
      `${app.appId}-personal-info.json`,
      'application/json',
      Buffer.from(JSON.stringify(app.personalInfo, null, 2), 'utf8')
    );
  }

  if (app.kyc) {
    const kycMeta = {
      documentType: app.kyc.documentType,
      documentNumber: app.kyc.documentNumber,
      issueDate: app.kyc.issueDate,
      expiryDate: app.kyc.expiryDate,
      issuingCountry: app.kyc.issuingCountry,
      verificationStatus: app.kyc.verificationStatus,
      frontFile: app.kyc.frontDoc?.originalName ?? null,
      backFile: app.kyc.backDoc?.originalName ?? null,
    };
    await driveUploadMultipartFile(
      accessToken,
      app.driveSync.subfolders['Identity Documents'],
      `${app.appId}-kyc-metadata.json`,
      'application/json',
      Buffer.from(JSON.stringify(kycMeta, null, 2), 'utf8')
    );

    for (const side of ['frontDoc', 'backDoc'] as const) {
      const docMeta = app.kyc[side];
      if (!docMeta) continue;
      const diskPath = getSafeUploadPath(app.appId, docMeta.storedFileName);
      if (fs.existsSync(diskPath)) {
        const bytes = fs.readFileSync(diskPath);
        docMeta.driveFileId = await driveUploadMultipartFile(
          accessToken,
          app.driveSync.subfolders['Identity Documents'],
          `${docMeta.side}-${docMeta.originalName}`,
          docMeta.mimeType,
          bytes
        );
      }
    }
  }

  if (app.accountConfig) {
    await driveUploadMultipartFile(
      accessToken,
      app.driveSync.subfolders['Account Configuration'],
      `${app.appId}-account-config.json`,
      'application/json',
      Buffer.from(JSON.stringify(app.accountConfig, null, 2), 'utf8')
    );
  }

  const statusRecord = {
    applicationId: app.appId,
    status: app.status,
    accountStatus: app.accountStatus,
    approvalType: app.approvalType,
    currentStage: app.currentStage,
    completedStages: app.completedStages,
    submittedAt: app.submittedAt ? new Date(app.submittedAt).toISOString() : null,
    verificationDeadline: app.verificationDeadline
      ? new Date(app.verificationDeadline).toISOString()
      : null,
    approvedAt: app.approvedAt ? new Date(app.approvedAt).toISOString() : null,
    updatedAt: new Date(app.updatedAt).toISOString(),
    note: app.statusNote,
    securityNotice: 'Credentials and transaction PINs are never stored in Google Drive.',
  };
  await driveUploadMultipartFile(
    accessToken,
    app.driveSync.subfolders['Application Status'],
    `${app.appId}-status.json`,
    'application/json',
    Buffer.from(JSON.stringify(statusRecord, null, 2), 'utf8')
  );

  app.driveSync.status = 'synced';
  app.driveSync.lastSyncedAt = Date.now();
  app.driveSync.lastError = null;
  app.driveSync.pendingSections = [];
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function getNextStageRoute(app: StoredApplication): string {
  switch (app.currentStage) {
    case 'personal_information':
      return '/personal-information';
    case 'identity_verification':
      return '/identity-verification';
    case 'account_configuration':
      return '/account-configuration';
    case 'security_setup':
      return '/security-setup';
    case 'account_verification':
      return '/account-verification';
    case 'completed':
      return '/dashboard';
    default:
      return '/personal-information';
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/onboarding/health', (_req, res) => {
    processDueVerifications();
    res.json({
      status: 'ok',
      verificationDurationSeconds: store.settings.verificationDurationSeconds,
      masterDriveFolderName: MASTER_DRIVE_FOLDER_NAME,
      designatedDriveAccount: DESIGNATED_DRIVE_ACCOUNT,
      totalApplications: Object.keys(store.applications).length,
    });
  });

  // --- Stage 1: Account Registration ---
  app.post('/api/onboarding/register', (req, res) => {
    processDueVerifications();
    const body = req.body as {
      fullName?: string;
      email?: string;
      mobileCountryCode?: string;
      mobileNumber?: string;
      countryOfResidence?: string;
    };

    const fullName = String(body.fullName || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const mobileCountryCode = String(body.mobileCountryCode || '').trim();
    const mobileNumber = String(body.mobileNumber || '').replace(/[^\d]/g, '');
    const countryOfResidence = String(body.countryOfResidence || '').trim();

    if (fullName.length < 2 || fullName.length > 120) {
      res.status(400).json({ error: 'Please enter your full legal name (2–120 characters).' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!mobileCountryCode.startsWith('+') || mobileNumber.length < 6 || mobileNumber.length > 15) {
      res.status(400).json({ error: 'Please enter a valid international mobile number.' });
      return;
    }
    if (!countryOfResidence) {
      res.status(400).json({ error: 'Please select your country of residence.' });
      return;
    }

    const duplicate = Object.values(store.applications).find((a) => a.email === email);
    if (duplicate) {
      res.status(409).json({
        error:
          'An account application already exists for this email address. Please sign in to resume or track your application.',
      });
      return;
    }

    store.sequenceCounter += 1;
    const year = new Date().getFullYear();
    const seq = String(store.sequenceCounter).padStart(5, '0');
    const appId = `CTB-${year}-${seq}`;
    const now = Date.now();
    const folderName = `${fullName.toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim() || 'CUSTOMER'} - ${appId}`;

    const record: StoredApplication = {
      appId,
      email,
      fullName,
      mobileCountryCode,
      mobileNumber,
      countryOfResidence,
      currentStage: 'personal_information',
      completedStages: ['registration'],
      status: 'APPLICATION STARTED',
      accountStatus: 'VERIFICATION PENDING',
      approvalType: null,
      statusNote: 'Initial registration saved. Complete remaining onboarding stages to submit for verification.',
      personalInfo: null,
      kyc: null,
      accountConfig: null,
      security: {
        passwordConfigured: false,
        passwordHash: null,
        pinConfigured: false,
        pinHash: null,
        updatedAt: now,
      },
      demoAccount: null,
      createdAt: now,
      updatedAt: now,
      submittedAt: null,
      verificationDurationSeconds: null,
      verificationDeadline: null,
      approvedAt: null,
      driveSync: {
        status: 'queued',
        folderName,
        folderId: null,
        subfolders: {},
        lastSyncedAt: null,
        lastError: null,
        pendingSections: ['Registration Details'],
        attempts: 0,
      },
    };

    store.applications[appId] = record;
    addAudit(email, 'APPLICATION_REGISTERED', appId, `Created registration for ${fullName} (${countryOfResidence}).`);
    saveStore();

    const token = signSessionToken(appId, email);
    res.status(201).json({
      token,
      nextRoute: '/personal-information',
      application: sanitizeApplication(record),
    });
  });

  // --- Email + Password Customer Login ---
  app.post('/api/onboarding/login', (req, res) => {
    processDueVerifications();
    const body = req.body as { email?: string; password?: string };
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Enter a valid registered email address.' });
      return;
    }

    const record = Object.values(store.applications).find((a) => a.email === email);
    if (!record) {
      res.status(401).json({ error: 'Invalid email address or password.' });
      return;
    }

    if (!record.security.passwordConfigured || !record.security.passwordHash) {
      res.status(403).json({
        error:
          'This application has not completed Security Setup yet. Please finish registration or create a new application.',
      });
      return;
    }

    if (!verifySecret(password, record.security.passwordHash)) {
      res.status(401).json({ error: 'Invalid email address or password.' });
      return;
    }

    addAudit(email, 'CUSTOMER_LOGIN', record.appId, 'Signed in with email and password.');
    saveStore();

    const token = signSessionToken(record.appId, record.email);
    res.json({
      token,
      nextRoute: getNextStageRoute(record),
      application: sanitizeApplication(record),
    });
  });

  app.get('/api/onboarding/me', requireCustomer, (req, res) => {
    processDueVerifications();
    const record = store.applications[getReqAppId(req)];
    res.json({
      nextRoute: getNextStageRoute(record),
      application: sanitizeApplication(record),
    });
  });

  app.post('/api/onboarding/logout', (_req, res) => {
    res.json({ ok: true });
  });

  // --- Stage 2: Personal Information ---
  app.put('/api/onboarding/personal-information', requireCustomer, (req, res) => {
    const record = store.applications[getReqAppId(req)];
    const body = req.body as {
      firstName?: string;
      middleName?: string;
      lastName?: string;
      dateOfBirth?: string;
      nationality?: string;
      countryOfResidence?: string;
      address?: Record<string, string>;
    };

    const firstName = String(body.firstName || '').trim();
    const middleName = String(body.middleName || '').trim();
    const lastName = String(body.lastName || '').trim();
    const dateOfBirth = String(body.dateOfBirth || '').trim();
    const nationality = String(body.nationality || '').trim();
    const countryOfResidence = String(body.countryOfResidence || '').trim();
    const addressInput = body.address && typeof body.address === 'object' ? body.address : {};

    if (!firstName || !lastName || !dateOfBirth || !nationality || !countryOfResidence) {
      res.status(400).json({ error: 'Please complete all compulsory personal information fields.' });
      return;
    }

    const dobTime = Date.parse(dateOfBirth);
    if (Number.isNaN(dobTime)) {
      res.status(400).json({ error: 'Please provide a valid date of birth.' });
      return;
    }
    const ageYears = (Date.now() - dobTime) / (1000 * 60 * 60 * 24 * 365.25);
    if (ageYears < 18) {
      res.status(400).json({ error: 'Applicants must be at least 18 years old.' });
      return;
    }

    const cleanAddress: Record<string, string> = {};
    for (const [k, v] of Object.entries(addressInput)) {
      if (typeof v === 'string') {
        cleanAddress[k.slice(0, 60)] = v.trim().slice(0, 200);
      }
    }

    record.personalInfo = {
      firstName: firstName.slice(0, 60),
      middleName: middleName.slice(0, 60),
      lastName: lastName.slice(0, 60),
      dateOfBirth,
      nationality: nationality.slice(0, 80),
      countryOfResidence: countryOfResidence.slice(0, 80),
      address: cleanAddress,
    };
    record.countryOfResidence = record.personalInfo.countryOfResidence;
    record.fullName = [firstName, middleName, lastName].filter(Boolean).join(' ').slice(0, 120);

    if (!record.completedStages.includes('personal_information')) {
      record.completedStages.push('personal_information');
    }
    if (record.currentStage === 'personal_information') {
      record.currentStage = 'identity_verification';
    }
    if (record.status === 'APPLICATION STARTED') {
      record.status = 'INFORMATION SUBMITTED';
    }
    record.updatedAt = Date.now();
    queueDriveSection(record, 'Personal Information');
    addAudit(record.email, 'PERSONAL_INFO_SAVED', record.appId, 'Saved personal details and residential address.');
    saveStore();

    res.json({
      nextRoute: '/identity-verification',
      application: sanitizeApplication(record),
    });
  });

  // --- Stage 3: Identity Document Uploads ---
  app.post('/api/onboarding/identity-verification/upload', requireCustomer, (req, res) => {
    const record = store.applications[getReqAppId(req)];
    if (!record.completedStages.includes('personal_information')) {
      res.status(400).json({ error: 'Please complete Personal Information before uploading documents.' });
      return;
    }

    const body = req.body as {
      side?: 'front' | 'back';
      fileName?: string;
      mimeType?: string;
      base64Data?: string;
    };

    const side = body.side === 'back' ? 'back' : 'front';
    const rawName = path.basename(String(body.fileName || 'document'));
    const ext = path.extname(rawName).toLowerCase();
    const mimeType = String(body.mimeType || '').toLowerCase();
    const base64Data = String(body.base64Data || '');

    if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.has(mimeType)) {
      res.status(400).json({ error: 'Only JPG, JPEG, PNG, and PDF files are supported.' });
      return;
    }
    if (!base64Data) {
      res.status(400).json({ error: 'Uploaded file content is missing.' });
      return;
    }

    const buffer = Buffer.from(base64Data, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      res.status(400).json({ error: 'File size must be between 1 byte and 5 MB.' });
      return;
    }
    if (!validateMagicBytes(buffer, ext)) {
      res.status(400).json({ error: 'File contents do not match the selected document format.' });
      return;
    }

    const storedFileName = `${side}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
    const safePath = getSafeUploadPath(record.appId, storedFileName);

    // Clean up previous file for this side if replaced
    const existingMeta = record.kyc ? (side === 'front' ? record.kyc.frontDoc : record.kyc.backDoc) : null;
    if (existingMeta) {
      try {
        const oldPath = getSafeUploadPath(record.appId, existingMeta.storedFileName);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      } catch {
        // ignore cleanup errors
      }
    }

    fs.writeFileSync(safePath, buffer);

    if (!record.kyc) {
      record.kyc = {
        documentType: '',
        documentNumber: '',
        issueDate: '',
        expiryDate: '',
        issuingCountry: record.countryOfResidence,
        frontDoc: null,
        backDoc: null,
        verificationStatus: 'VERIFICATION PENDING',
      };
    }

    const docMeta: UploadedDocMeta = {
      side,
      originalName: rawName.slice(0, 120),
      storedFileName,
      mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
      sizeBytes: buffer.length,
      uploadedAt: Date.now(),
      driveFileId: null,
    };

    if (side === 'front') record.kyc.frontDoc = docMeta;
    else record.kyc.backDoc = docMeta;

    record.updatedAt = Date.now();
    queueDriveSection(record, 'Identity Documents');
    addAudit(record.email, 'KYC_DOCUMENT_UPLOADED', record.appId, `Uploaded ${side} document (${docMeta.originalName}).`);
    saveStore();

    res.status(201).json({
      document: {
        side: docMeta.side,
        originalName: docMeta.originalName,
        mimeType: docMeta.mimeType,
        sizeBytes: docMeta.sizeBytes,
        uploadedAt: docMeta.uploadedAt,
        driveFileId: null,
      },
      application: sanitizeApplication(record),
    });
  });

  app.delete('/api/onboarding/identity-verification/upload/:side', requireCustomer, (req, res) => {
    const record = store.applications[getReqAppId(req)];
    const side = req.params.side === 'back' ? 'back' : 'front';
    if (record.kyc) {
      const target = side === 'front' ? record.kyc.frontDoc : record.kyc.backDoc;
      if (target) {
        try {
          const oldPath = getSafeUploadPath(record.appId, target.storedFileName);
          if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        } catch {
          // ignore
        }
      }
      if (side === 'front') record.kyc.frontDoc = null;
      else record.kyc.backDoc = null;
      record.updatedAt = Date.now();
      saveStore();
    }
    res.json({ application: sanitizeApplication(record) });
  });

  app.get('/api/onboarding/identity-verification/document/:side', requireCustomer, (req, res) => {
    const record = store.applications[getReqAppId(req)];
    const side = req.params.side === 'back' ? 'back' : 'front';
    const meta = side === 'front' ? record.kyc?.frontDoc : record.kyc?.backDoc;
    if (!meta) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    const safePath = getSafeUploadPath(record.appId, meta.storedFileName);
    if (!fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Document file missing on server.' });
      return;
    }
    res.setHeader('Content-Type', meta.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(safePath);
  });

  app.put('/api/onboarding/identity-verification', requireCustomer, (req, res) => {
    const record = store.applications[getReqAppId(req)];
    if (!record.completedStages.includes('personal_information')) {
      res.status(400).json({ error: 'Complete Personal Information first.' });
      return;
    }

    const body = req.body as {
      documentType?: string;
      documentNumber?: string;
      issueDate?: string;
      expiryDate?: string;
      issuingCountry?: string;
    };

    const documentType = String(body.documentType || '').trim();
    const documentNumber = String(body.documentNumber || '').trim();
    const issueDate = String(body.issueDate || '').trim();
    const expiryDate = String(body.expiryDate || '').trim();
    const issuingCountry = String(body.issuingCountry || '').trim();

    if (!documentType || !documentNumber || !issuingCountry) {
      res.status(400).json({ error: 'Select document type, number, and issuing country.' });
      return;
    }
    if (!record.kyc?.frontDoc) {
      res.status(400).json({ error: 'Please upload the front image or PDF of your identification document.' });
      return;
    }

    record.kyc = {
      documentType: documentType.slice(0, 80),
      documentNumber: documentNumber.slice(0, 80),
      issueDate,
      expiryDate,
      issuingCountry: issuingCountry.slice(0, 80),
      frontDoc: record.kyc.frontDoc,
      backDoc: record.kyc.backDoc,
      verificationStatus: 'VERIFICATION PENDING',
    };

    if (!record.completedStages.includes('identity_verification')) {
      record.completedStages.push('identity_verification');
    }
    if (record.currentStage === 'identity_verification') {
      record.currentStage = 'account_configuration';
    }
    record.updatedAt = Date.now();
    queueDriveSection(record, 'Identity Documents');
    addAudit(record.email, 'KYC_SUBMITTED', record.appId, `Submitted ${documentType} details (VERIFICATION PENDING).`);
    saveStore();

    res.json({
      nextRoute: '/account-configuration',
      application: sanitizeApplication(record),
    });
  });

  // --- Stage 4: Account Configuration ---
  app.put('/api/onboarding/account-configuration', requireCustomer, (req, res) => {
    const record = store.applications[getReqAppId(req)];
    if (!record.completedStages.includes('identity_verification')) {
      res.status(400).json({ error: 'Complete Identity Verification first.' });
      return;
    }

    const body = req.body as {
      accountType?: string;
      baseCurrency?: string;
      additionalCurrencies?: string[];
      statementPreference?: string;
      emailAlerts?: boolean;
      smsAlerts?: boolean;
      acceptedTerms?: boolean;
    };

    if (body.acceptedTerms !== true) {
      res.status(400).json({ error: 'You must agree to the Terms and Conditions and Privacy Policy.' });
      return;
    }
    const accountType = String(body.accountType || '').trim();
    const baseCurrency = String(body.baseCurrency || '').trim().toUpperCase();
    if (!accountType || !baseCurrency) {
      res.status(400).json({ error: 'Select an account type and preferred base currency.' });
      return;
    }

    const additionalCurrencies = Array.isArray(body.additionalCurrencies)
      ? body.additionalCurrencies
          .map((c) => String(c).trim().toUpperCase())
          .filter((c) => c && c !== baseCurrency)
          .slice(0, 6)
      : [];

    record.accountConfig = {
      accountType: accountType.slice(0, 60),
      baseCurrency: baseCurrency.slice(0, 10),
      additionalCurrencies,
      statementPreference: String(body.statementPreference || 'digital').slice(0, 40),
      emailAlerts: Boolean(body.emailAlerts),
      smsAlerts: Boolean(body.smsAlerts),
      acceptedTerms: true,
      acceptedTermsAt: Date.now(),
    };

    if (!record.completedStages.includes('account_configuration')) {
      record.completedStages.push('account_configuration');
    }
    if (record.currentStage === 'account_configuration') {
      record.currentStage = 'security_setup';
    }
    record.updatedAt = Date.now();
    queueDriveSection(record, 'Account Configuration');
    addAudit(
      record.email,
      'ACCOUNT_CONFIG_SAVED',
      record.appId,
      `Configured ${accountType} (${baseCurrency}).`
    );
    saveStore();

    res.json({
      nextRoute: '/security-setup',
      application: sanitizeApplication(record),
    });
  });

  // --- Stage 5: Security Setup (Password + Transaction PIN ONLY) ---
  app.put('/api/onboarding/security-setup', requireCustomer, (req, res) => {
    const record = store.applications[getReqAppId(req)];
    if (!record.completedStages.includes('account_configuration')) {
      res.status(400).json({ error: 'Complete Account Configuration first.' });
      return;
    }

    const body = req.body as {
      password?: string;
      confirmPassword?: string;
      transactionPin?: string;
      confirmTransactionPin?: string;
    };

    const password = String(body.password || '');
    const confirmPassword = String(body.confirmPassword || '');
    const transactionPin = String(body.transactionPin || '');
    const confirmTransactionPin = String(body.confirmTransactionPin || '');

    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }
    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
      res.status(400).json({
        error: 'Password must include uppercase, lowercase, and at least one number.',
      });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }
    if (!/^\d{4,6}$/.test(transactionPin)) {
      res.status(400).json({ error: 'Transaction PIN must be 4 to 6 numeric digits.' });
      return;
    }
    if (transactionPin !== confirmTransactionPin) {
      res.status(400).json({ error: 'Transaction PIN entries do not match.' });
      return;
    }

    const now = Date.now();
    const durationSeconds = store.settings.verificationDurationSeconds;

    record.security = {
      passwordConfigured: true,
      passwordHash: hashSecret(password),
      pinConfigured: true,
      pinHash: hashSecret(transactionPin),
      updatedAt: now,
    };

    if (!record.completedStages.includes('security_setup')) {
      record.completedStages.push('security_setup');
    }

    record.currentStage = 'account_verification';
    record.status = 'VERIFICATION PENDING';
    record.accountStatus = 'VERIFICATION PENDING';
    record.approvalType = null;
    record.approvedAt = null;
    record.submittedAt = now;
    record.verificationDurationSeconds = durationSeconds;
    record.verificationDeadline = now + durationSeconds * 1000;
    record.statusNote = `Your account has been created and is awaiting verification. Scheduled test approval window: ${durationSeconds} second(s).`;
    record.updatedAt = now;

    if (!record.demoAccount) {
      record.demoAccount = generateDemoAccount(record.appId);
    }

    queueDriveSection(record, 'Application Status');
    addAudit(
      record.email,
      'SECURITY_CONFIGURED_AND_SUBMITTED',
      record.appId,
      `Application submitted (VERIFICATION PENDING; deadline in ${durationSeconds}s).`
    );
    saveStore();

    res.json({
      nextRoute: '/account-verification',
      application: sanitizeApplication(record),
    });
  });

  // --- Stage 6: Mark Verification Processing Screen Completed ---
  app.post('/api/onboarding/complete-verification-screen', requireCustomer, (req, res) => {
    processDueVerifications();
    const record = store.applications[getReqAppId(req)];
    if (!record.completedStages.includes('account_verification')) {
      record.completedStages.push('account_verification');
    }
    if (record.currentStage === 'account_verification') {
      record.currentStage = 'completed';
    }
    record.updatedAt = Date.now();
    saveStore();
    res.json({
      application: sanitizeApplication(record),
    });
  });

  // --- Demo Fund Account (Simulation Only) ---
  app.post('/api/onboarding/fund-demo', requireCustomer, (req, res) => {
    processDueVerifications();
    const record = store.applications[getReqAppId(req)];
    if (record.status !== 'APPROVED' || !record.demoAccount) {
      res.status(403).json({
        error: 'Fund Account becomes available once your application status is APPROVED.',
      });
      return;
    }

    const body = req.body as { amount?: number; method?: string };
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
      res.status(400).json({ error: 'Enter a valid demo funding amount (1.00 to 1,000,000.00).' });
      return;
    }

    const rounded = Math.round(amount * 100) / 100;
    const entry: DemoFundingEntry = {
      id: `demo_${Date.now()}`,
      amount: rounded,
      currency: record.accountConfig?.baseCurrency || 'USD',
      method: String(body.method || 'DEMO Bank Transfer').slice(0, 60),
      reference: `DEMO-${Date.now().toString().slice(-6)}`,
      createdAt: Date.now(),
    };
    record.demoAccount.demoBalance = Math.round((record.demoAccount.demoBalance + rounded) * 100) / 100;
    record.demoAccount.demoLedger.unshift(entry);
    record.updatedAt = Date.now();
    addAudit(
      record.email,
      'DEMO_FUND_ADDED',
      record.appId,
      `Added DEMO ${rounded} ${entry.currency} (${entry.method}).`
    );
    saveStore();

    res.json({ application: sanitizeApplication(record) });
  });

  // --- Administrator Onboarding Settings & Review Endpoints ---
  app.get('/api/onboarding/admin/settings', async (req, res) => {
    const admin = await verifyFirebaseAdminRequest(req);
    if (!admin) {
      res.status(403).json({ error: 'Administrator verification required.' });
      return;
    }
    processDueVerifications();
    res.json({
      verificationDurationSeconds: store.settings.verificationDurationSeconds,
      updatedAt: store.settings.updatedAt,
      updatedBy: store.settings.updatedBy,
      masterDriveFolderName: MASTER_DRIVE_FOLDER_NAME,
      designatedDriveAccount: DESIGNATED_DRIVE_ACCOUNT,
      presets: [
        { label: '30 seconds', seconds: 30 },
        { label: '1 minute', seconds: 60 },
        { label: '5 minutes', seconds: 300 },
        { label: '1 hour', seconds: 3600 },
        { label: '6 hours', seconds: 21600 },
      ],
    });
  });

  app.put('/api/onboarding/admin/settings', async (req, res) => {
    const admin = await verifyFirebaseAdminRequest(req);
    if (!admin) {
      res.status(403).json({ error: 'Administrator verification required.' });
      return;
    }

    const body = req.body as {
      verificationDurationSeconds?: number;
      recalculatePending?: boolean;
    };

    const seconds = Math.round(Number(body.verificationDurationSeconds));
    if (!Number.isFinite(seconds) || seconds < 10 || seconds > 604800) {
      res.status(400).json({
        error: 'Verification duration must be between 10 seconds and 604,800 seconds (7 days).',
      });
      return;
    }

    const now = Date.now();
    store.settings.verificationDurationSeconds = seconds;
    store.settings.updatedAt = now;
    store.settings.updatedBy = admin.email;

    let updatedPendingCount = 0;
    if (body.recalculatePending) {
      for (const record of Object.values(store.applications)) {
        if (record.status === 'VERIFICATION PENDING' && isApplicationComplete(record)) {
          record.verificationDurationSeconds = seconds;
          record.verificationDeadline = now + seconds * 1000;
          record.updatedAt = now;
          updatedPendingCount += 1;
        }
      }
    }

    addAudit(
      admin.email,
      'VERIFICATION_TIMER_UPDATED',
      null,
      `Set verification period to ${seconds}s${updatedPendingCount ? ` (recalculated ${updatedPendingCount} pending)` : ''}.`
    );
    saveStore();

    res.json({
      verificationDurationSeconds: store.settings.verificationDurationSeconds,
      updatedAt: store.settings.updatedAt,
      updatedBy: store.settings.updatedBy,
      updatedPendingCount,
    });
  });

  app.get('/api/onboarding/admin/applications', async (req, res) => {
    const admin = await verifyFirebaseAdminRequest(req);
    if (!admin) {
      res.status(403).json({ error: 'Administrator verification required.' });
      return;
    }
    processDueVerifications();

    const applications = Object.values(store.applications)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(sanitizeApplication);

    res.json({
      applications,
      settings: store.settings,
      masterDriveFolderName: MASTER_DRIVE_FOLDER_NAME,
      designatedDriveAccount: DESIGNATED_DRIVE_ACCOUNT,
      auditLogs: store.auditLogs.slice(0, 50),
    });
  });

  app.get(
    '/api/onboarding/admin/applications/:appId/document/:side',
    async (req, res) => {
      const admin = await verifyFirebaseAdminRequest(req);
      if (!admin) {
        res.status(403).json({ error: 'Administrator verification required.' });
        return;
      }
      const record = store.applications[req.params.appId];
      if (!record) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      const side = req.params.side === 'back' ? 'back' : 'front';
      const meta = side === 'front' ? record.kyc?.frontDoc : record.kyc?.backDoc;
      if (!meta) {
        res.status(404).json({ error: 'Document not uploaded.' });
        return;
      }
      const safePath = getSafeUploadPath(record.appId, meta.storedFileName);
      if (!fs.existsSync(safePath)) {
        res.status(404).json({ error: 'Document file missing.' });
        return;
      }
      res.setHeader('Content-Type', meta.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.sendFile(safePath);
    }
  );

  app.patch('/api/onboarding/admin/applications/:appId/status', async (req, res) => {
    const admin = await verifyFirebaseAdminRequest(req);
    if (!admin) {
      res.status(403).json({ error: 'Administrator verification required.' });
      return;
    }

    const record = store.applications[req.params.appId];
    if (!record) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    const body = req.body as { status?: ApplicationStatus; note?: string };
    const allowed: ApplicationStatus[] = [
      'VERIFICATION PENDING',
      'UNDER REVIEW',
      'APPROVED',
      'REJECTED',
    ];
    if (!body.status || !allowed.includes(body.status)) {
      res.status(400).json({ error: 'Invalid status value.' });
      return;
    }

    const now = Date.now();
    record.status = body.status;
    record.accountStatus = body.status;
    record.statusNote = String(body.note || '').trim().slice(0, 500);
    record.updatedAt = now;

    if (body.status === 'APPROVED') {
      record.approvalType = 'DEMO APPROVAL';
      record.approvedAt = now;
      if (record.kyc) record.kyc.verificationStatus = 'APPROVED';
      if (!record.demoAccount) record.demoAccount = generateDemoAccount(record.appId);
    } else if (body.status === 'REJECTED') {
      record.approvalType = null;
      record.verificationDeadline = null;
      if (record.kyc) record.kyc.verificationStatus = 'REJECTED';
    } else if (body.status === 'VERIFICATION PENDING') {
      record.approvalType = null;
      record.approvedAt = null;
      if (isApplicationComplete(record)) {
        const secs = store.settings.verificationDurationSeconds;
        record.verificationDurationSeconds = secs;
        record.verificationDeadline = now + secs * 1000;
      }
      if (record.kyc) record.kyc.verificationStatus = 'VERIFICATION PENDING';
    }

    queueDriveSection(record, 'Application Status');
    addAudit(admin.email, 'ADMIN_STATUS_CHANGE', record.appId, `Set status to ${body.status}.`);
    saveStore();

    res.json({ application: sanitizeApplication(record) });
  });

  // --- Google Drive Folder & Document Sync Endpoint ---
  app.post('/api/onboarding/admin/drive/sync', async (req, res) => {
    const admin = await verifyFirebaseAdminRequest(req);
    if (!admin) {
      res.status(403).json({ error: 'Administrator verification required.' });
      return;
    }

    const driveToken = String(req.headers['x-google-drive-token'] || '').trim();
    if (!driveToken) {
      res.status(400).json({
        error: 'Google Drive access token missing. Connect Google Drive first to sync records.',
      });
      return;
    }

    const targetAppId = (req.body as { appId?: string } | undefined)?.appId;
    const targets = targetAppId
      ? store.applications[targetAppId]
        ? [store.applications[targetAppId]]
        : []
      : Object.values(store.applications);

    if (targets.length === 0) {
      res.json({ synced: 0, failed: 0, errors: [] });
      return;
    }

    let masterFolderId: string;
    try {
      masterFolderId = await driveFindOrCreateFolder(
        driveToken,
        MASTER_DRIVE_FOLDER_NAME,
        null
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to access Google Drive.';
      res.status(502).json({ error: msg });
      return;
    }

    let synced = 0;
    let failed = 0;
    const errors: Array<{ appId: string; error: string }> = [];

    for (const record of targets) {
      try {
        await syncApplicationToDrive(record, driveToken, masterFolderId);
        synced += 1;
        addAudit(
          admin.email,
          'DRIVE_SYNC_OK',
          record.appId,
          `Synced folder "${record.driveSync.folderName}" to Google Drive.`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unknown Drive error';
        record.driveSync.status = 'error';
        record.driveSync.lastError = msg.slice(0, 300);
        failed += 1;
        errors.push({ appId: record.appId, error: msg });
        addAudit(admin.email, 'DRIVE_SYNC_ERROR', record.appId, msg.slice(0, 200));
      }
    }

    saveStore();
    res.json({ synced, failed, errors, masterFolderId });
  });

  // --- Mount Vite Middleware (dev) or Serve Built SPA (prod) ---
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
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cytitrustfund server running on http://0.0.0.0:${PORT}`);
    console.log(
      `Verification scheduler active (current window: ${store.settings.verificationDurationSeconds}s).`
    );
  });
}

void startServer();
