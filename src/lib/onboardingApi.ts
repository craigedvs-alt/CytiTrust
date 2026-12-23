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
  storageProvider?: string;
  r2Key?: string;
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
  storage?: {
    database: string;
    files: string;
    documentCount: number;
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

export interface AdminApplicationsResponse {
  applications: OnboardingApplication[];
  settings: {
    verificationDurationSeconds: number;
    updatedAt: number;
  };
  storageProvider: string;
  bucketLabel: string;
  auditLogs: OnboardingAuditEntry[];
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
  turnstileToken?: string;
}): Promise<{ token: string; application: OnboardingApplication; nextRoute: string }> {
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
  turnstileToken?: string;
}): Promise<{ token: string; application: OnboardingApplication }> {
  const res = await fetch('/api/onboarding/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseApiResponse(res);
}

export async function fetchCurrentApplication(
  token?: string | null
): Promise<{ application: OnboardingApplication }> {
  const res = await fetch('/api/onboarding/me', {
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
}): Promise<{ application: OnboardingApplication; nextRoute: string }> {
  const res = await fetch('/api/onboarding/personal-information', {
    method: 'POST',
    headers: customerHeaders(),
    body: JSON.stringify(payload),
  });
  return parseApiResponse(res);
}

export function uploadIdentityDocument(
  side: 'front' | 'back',
  file: File,
  onProgress?: (percent: number) => void
): Promise<{ application: OnboardingApplication }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.min(40, Math.round((event.loaded / event.total) * 40)));
      }
    };
    reader.onload = () => {
      const dataBase64 = String(reader.result || '');
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/onboarding/identity-verification/upload', true);
      xhr.setRequestHeader('Content-Type', 'application/json');
      if (inMemoryCustomerToken) {
        xhr.setRequestHeader('Authorization', `Bearer ${inMemoryCustomerToken}`);
      }
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          const uploadPct = 40 + Math.round((event.loaded / event.total) * 58);
          onProgress(Math.min(98, uploadPct));
        }
      };
      xhr.onerror = () => reject(new Error('Upload interrupted. Please try again.'));
      xhr.onload = () => {
        try {
          const parsed = JSON.parse(xhr.responseText || '{}') as {
            application?: OnboardingApplication;
            error?: string;
          };
          if (xhr.status >= 200 && xhr.status < 300 && parsed.application) {
            onProgress?.(100);
            resolve({ application: parsed.application });
          } else {
            reject(new Error(parsed.error || `Upload failed (${xhr.status})`));
          }
        } catch {
          reject(new Error('Unexpected response from server during upload.'));
        }
      };
      xhr.send(
        JSON.stringify({
          side,
          fileName: file.name,
          mimeType: file.type,
          dataBase64,
        })
      );
    };
    reader.readAsDataURL(file);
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
    headers: customerHeaders(),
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
}): Promise<{ application: OnboardingApplication; nextRoute: string }> {
  const res = await fetch('/api/onboarding/identity-verification', {
    method: 'POST',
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
}): Promise<{ application: OnboardingApplication; nextRoute: string }> {
  const res = await fetch('/api/onboarding/account-configuration', {
    method: 'POST',
    headers: customerHeaders(),
    body: JSON.stringify(payload),
  });
  return parseApiResponse(res);
}

export async function saveSecuritySetup(payload: {
  password: string;
  confirmPassword: string;
  pin: string;
  confirmPin: string;
}): Promise<{ application: OnboardingApplication; nextRoute: string }> {
  const res = await fetch('/api/onboarding/security-setup', {
    method: 'POST',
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

// ── Admin Onboarding API (Cloudflare D1 + R2) ─────────────────────────────────
export async function updateAdminVerificationTimer(
  adminToken: string,
  payload: { verificationDurationSeconds: number; recalculatePending: boolean }
): Promise<{ settings: { verificationDurationSeconds: number; updatedAt: number } }> {
  const res = await fetch('/api/onboarding/admin/settings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify(payload),
  });
  return parseApiResponse(res);
}

export async function fetchAdminApplications(
  adminToken: string
): Promise<AdminApplicationsResponse> {
  const res = await fetch('/api/onboarding/admin/applications', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  return parseApiResponse(res);
}

export async function fetchAdminDocumentBlobUrl(
  adminToken: string,
  appId: string,
  side: 'front' | 'back'
): Promise<string> {
  const res = await fetch(
    `/api/onboarding/admin/applications/${encodeURIComponent(appId)}/document/${side}`,
    {
      headers: { Authorization: `Bearer ${adminToken}` },
    }
  );
  if (!res.ok) {
    throw new Error('Unable to load uploaded document from R2.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function updateAdminApplicationStatus(
  adminToken: string,
  appId: string,
  payload: { status: ApplicationStatus; note: string }
): Promise<{ application: OnboardingApplication }> {
  const res = await fetch(
    `/api/onboarding/admin/applications/${encodeURIComponent(appId)}/status`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(payload),
    }
  );
  return parseApiResponse(res);
}
