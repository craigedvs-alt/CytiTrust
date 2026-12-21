export type OnboardingStage =
  | 'registration'
  | 'personal_information'
  | 'identity_verification'
  | 'account_configuration'
  | 'security_setup'
  | 'account_verification'
  | 'completed';

export type ApplicationStatus =
  | 'APPLICATION STARTED'
  | 'INFORMATION SUBMITTED'
  | 'VERIFICATION PENDING'
  | 'UNDER REVIEW'
  | 'APPROVED'
  | 'REJECTED';

export interface UploadedDocMeta {
  side: 'front' | 'back';
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: number;
  driveFileId: string | null;
}

export interface DemoFundingEntry {
  id: string;
  amount: number;
  currency: string;
  method: string;
  reference: string;
  createdAt: number;
}

export interface OnboardingApplication {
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
    verificationStatus: 'VERIFICATION PENDING' | 'APPROVED' | 'REJECTED';
    frontDoc: UploadedDocMeta | null;
    backDoc: UploadedDocMeta | null;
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
    pinConfigured: boolean;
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
  remainingSeconds: number;
  approvedAt: number | null;
  driveSync: {
    status: 'queued' | 'synced' | 'error';
    folderName: string;
    folderId: string | null;
    lastSyncedAt: number | null;
    lastError: string | null;
    pendingSections: string[];
    attempts: number;
  };
}

export interface OnboardingAuditEntry {
  id: string;
  timestamp: number;
  actor: string;
  action: string;
  appId: string | null;
  detail: string;
}

export interface AdminOnboardingSettings {
  verificationDurationSeconds: number;
  updatedAt: number;
  updatedBy: string;
  masterDriveFolderName: string;
  designatedDriveAccount: string;
  presets: Array<{ label: string; seconds: number }>;
}

export interface AdminApplicationsResponse {
  applications: OnboardingApplication[];
  settings: {
    verificationDurationSeconds: number;
    updatedAt: number;
    updatedBy: string;
  };
  masterDriveFolderName: string;
  designatedDriveAccount: string;
  auditLogs: OnboardingAuditEntry[];
}

export interface DriveSyncResponse {
  synced: number;
  failed: number;
  errors: Array<{ appId: string; error: string }>;
  masterFolderId?: string;
}

// Strict in-memory token storage (never persisted in localStorage or sessionStorage)
let inMemoryCustomerToken: string | null = null;

export function setCustomerSessionToken(token: string | null): void {
  inMemoryCustomerToken = token;
}

export function getCustomerSessionToken(): string | null {
  return inMemoryCustomerToken;
}

async function parseApiResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

function customerHeaders(token?: string | null): HeadersInit {
  const active = token ?? inMemoryCustomerToken;
  return {
    'Content-Type': 'application/json',
    ...(active ? { Authorization: `Bearer ${active}` } : {}),
  };
}

export async function registerCustomer(payload: {
  fullName: string;
  email: string;
  mobileCountryCode: string;
  mobileNumber: string;
  countryOfResidence: string;
}): Promise<{ token: string; nextRoute: string; application: OnboardingApplication }> {
  const res = await fetch('/api/onboarding/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseApiResponse(res);
}

export async function loginCustomer(payload: {
  email: string;
  password: string;
}): Promise<{ token: string; nextRoute: string; application: OnboardingApplication }> {
  const res = await fetch('/api/onboarding/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseApiResponse(res);
}

export async function fetchCurrentApplication(
  token?: string | null
): Promise<{ nextRoute: string; application: OnboardingApplication }> {
  const res = await fetch('/api/onboarding/me', {
    method: 'GET',
    headers: customerHeaders(token),
  });
  return parseApiResponse(res);
}

export async function logoutCustomer(): Promise<void> {
  await fetch('/api/onboarding/logout', { method: 'POST' }).catch(() => {});
  inMemoryCustomerToken = null;
}

export async function savePersonalInformation(payload: {
  firstName: string;
  middleName: string;
  lastName: string;
  dateOfBirth: string;
  nationality: string;
  countryOfResidence: string;
  address: Record<string, string>;
}): Promise<{ nextRoute: string; application: OnboardingApplication }> {
  const res = await fetch('/api/onboarding/personal-information', {
    method: 'PUT',
    headers: customerHeaders(),
    body: JSON.stringify(payload),
  });
  return parseApiResponse(res);
}

export function uploadIdentityDocument(
  payload: {
    side: 'front' | 'back';
    fileName: string;
    mimeType: string;
    base64Data: string;
  },
  onProgress?: (percent: number) => void
): Promise<{ document: UploadedDocMeta; application: OnboardingApplication }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/onboarding/identity-verification/upload', true);
    xhr.setRequestHeader('Content-Type', 'application/json');
    if (inMemoryCustomerToken) {
      xhr.setRequestHeader('Authorization', `Bearer ${inMemoryCustomerToken}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.min(95, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}') as {
          error?: string;
          document: UploadedDocMeta;
          application: OnboardingApplication;
        };
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress?.(100);
          resolve({ document: data.document, application: data.application });
        } else {
          reject(new Error(data.error || `Upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error('Unexpected server response during file upload.'));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading document. Please try again.'));
    };

    xhr.send(JSON.stringify(payload));
  });
}

export async function removeIdentityDocument(
  side: 'front' | 'back'
): Promise<{ application: OnboardingApplication }> {
  const res = await fetch(`/api/onboarding/identity-verification/upload/${side}`, {
    method: 'DELETE',
    headers: customerHeaders(),
  });
  return parseApiResponse(res);
}

export async function fetchCustomerDocumentBlobUrl(
  side: 'front' | 'back'
): Promise<string> {
  const res = await fetch(`/api/onboarding/identity-verification/document/${side}`, {
    headers: inMemoryCustomerToken
      ? { Authorization: `Bearer ${inMemoryCustomerToken}` }
      : {},
  });
  if (!res.ok) {
    throw new Error('Could not load document preview.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function saveIdentityVerification(payload: {
  documentType: string;
  documentNumber: string;
  issueDate: string;
  expiryDate: string;
  issuingCountry: string;
}): Promise<{ nextRoute: string; application: OnboardingApplication }> {
  const res = await fetch('/api/onboarding/identity-verification', {
    method: 'PUT',
    headers: customerHeaders(),
    body: JSON.stringify(payload),
  });
  return parseApiResponse(res);
}

export async function saveAccountConfiguration(payload: {
  accountType: string;
  baseCurrency: string;
  additionalCurrencies: string[];
  statementPreference: string;
  emailAlerts: boolean;
  smsAlerts: boolean;
  acceptedTerms: boolean;
}): Promise<{ nextRoute: string; application: OnboardingApplication }> {
  const res = await fetch('/api/onboarding/account-configuration', {
    method: 'PUT',
    headers: customerHeaders(),
    body: JSON.stringify(payload),
  });
  return parseApiResponse(res);
}

export async function saveSecuritySetup(payload: {
  password: string;
  confirmPassword: string;
  transactionPin: string;
  confirmTransactionPin: string;
}): Promise<{ nextRoute: string; application: OnboardingApplication }> {
  const res = await fetch('/api/onboarding/security-setup', {
    method: 'PUT',
    headers: customerHeaders(),
    body: JSON.stringify(payload),
  });
  return parseApiResponse(res);
}

export async function completeVerificationScreen(): Promise<{
  application: OnboardingApplication;
}> {
  const res = await fetch('/api/onboarding/complete-verification-screen', {
    method: 'POST',
    headers: customerHeaders(),
  });
  return parseApiResponse(res);
}

export async function fundDemoAccount(payload: {
  amount: number;
  method: string;
}): Promise<{ application: OnboardingApplication }> {
  const res = await fetch('/api/onboarding/fund-demo', {
    method: 'POST',
    headers: customerHeaders(),
    body: JSON.stringify(payload),
  });
  return parseApiResponse(res);
}

// --- Administrator Onboarding & Drive APIs ---
export async function fetchAdminOnboardingSettings(
  firebaseIdToken: string
): Promise<AdminOnboardingSettings> {
  const res = await fetch('/api/onboarding/admin/settings', {
    headers: { Authorization: `Bearer ${firebaseIdToken}` },
  });
  return parseApiResponse(res);
}

export async function updateAdminVerificationTimer(
  firebaseIdToken: string,
  payload: { verificationDurationSeconds: number; recalculatePending: boolean }
): Promise<{
  verificationDurationSeconds: number;
  updatedAt: number;
  updatedBy: string;
  updatedPendingCount: number;
}> {
  const res = await fetch('/api/onboarding/admin/settings', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${firebaseIdToken}`,
    },
    body: JSON.stringify(payload),
  });
  return parseApiResponse(res);
}

export async function fetchAdminApplications(
  firebaseIdToken: string
): Promise<AdminApplicationsResponse> {
  const res = await fetch('/api/onboarding/admin/applications', {
    headers: { Authorization: `Bearer ${firebaseIdToken}` },
  });
  return parseApiResponse(res);
}

export async function fetchAdminDocumentBlobUrl(
  firebaseIdToken: string,
  appId: string,
  side: 'front' | 'back'
): Promise<string> {
  const res = await fetch(
    `/api/onboarding/admin/applications/${encodeURIComponent(appId)}/document/${side}`,
    {
      headers: { Authorization: `Bearer ${firebaseIdToken}` },
    }
  );
  if (!res.ok) {
    throw new Error('Unable to load uploaded document.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function updateAdminApplicationStatus(
  firebaseIdToken: string,
  appId: string,
  payload: { status: ApplicationStatus; note: string }
): Promise<{ application: OnboardingApplication }> {
  const res = await fetch(
    `/api/onboarding/admin/applications/${encodeURIComponent(appId)}/status`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${firebaseIdToken}`,
      },
      body: JSON.stringify(payload),
    }
  );
  return parseApiResponse(res);
}

export async function triggerAdminDriveSync(
  firebaseIdToken: string,
  driveAccessToken: string,
  appId?: string
): Promise<DriveSyncResponse> {
  const res = await fetch('/api/onboarding/admin/drive/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${firebaseIdToken}`,
      'X-Google-Drive-Token': driveAccessToken,
    },
    body: JSON.stringify(appId ? { appId } : {}),
  });
  return parseApiResponse(res);
}
