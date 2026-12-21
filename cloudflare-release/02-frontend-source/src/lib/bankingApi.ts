import { auth } from './firebase';

export type SupportedCurrency = 'USD' | 'EUR' | 'GBP';

export type BankRole =
  | 'customer'
  | 'support_officer'
  | 'operations_admin'
  | 'transaction_approver'
  | 'auditor'
  | 'super_admin';

export type AccountStatus = 'active' | 'frozen' | 'closed';

export type TransactionType =
  | 'admin_credit'
  | 'admin_debit'
  | 'customer_transfer'
  | 'reversal';

export type TransactionStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'posted'
  | 'failed'
  | 'reversed';

export interface AuthUserSummary {
  id: string;
  email: string;
  full_name: string;
  role: BankRole;
  role_display: string;
  is_bank_staff: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CustomerProfileData {
  id: string;
  user_id?: string;
  customer_number: string;
  email: string;
  full_name: string;
  role: BankRole;
  role_display?: string;
  phone: string;
  address: string;
  date_of_birth: string | null;
  is_active: boolean;
  staff_notes?: string;
  accounts_count?: number;
  registered_at: string;
  updated_at: string;
}

export interface AuthMeResponse {
  user: AuthUserSummary;
  customer_profile: CustomerProfileData | null;
}

export interface BankAccountRecord {
  id: string;
  account_number: string;
  account_name: string;
  currency: SupportedCurrency;
  balance: string;
  status: AccountStatus;
  status_display: string;
  frozen_reason: string;
  is_system_clearing: boolean;
  customer_id: string | null;
  customer_number: string | null;
  customer_name: string;
  customer_email: string;
  opened_at: string;
  closed_at: string | null;
  updated_at: string;
}

export interface DestinationLookupRecord {
  account_number: string;
  account_name: string;
  currency: SupportedCurrency;
  status: AccountStatus;
  recipient_name: string;
}

export interface LedgerEntryRecord {
  id: string;
  account_id: string;
  account_number: string;
  account_name: string;
  entry_type: 'debit' | 'credit';
  amount: string;
  currency: SupportedCurrency;
  balance_after: string;
  created_at: string;
}

export interface AdminTransactionRecord {
  id: string;
  reference: string;
  transaction_type: TransactionType;
  transaction_type_display: string;
  source_account_id: string;
  source_account_number: string;
  source_account_name: string;
  source_is_system: boolean;
  source_customer_name: string;
  destination_account_id: string;
  destination_account_number: string;
  destination_account_name: string;
  destination_is_system: boolean;
  destination_customer_name: string;
  amount: string;
  currency: SupportedCurrency;
  reason: string;
  internal_note: string;
  status: TransactionStatus;
  status_display: string;
  initiated_by_id: string;
  initiated_by_email: string;
  initiated_by_name: string;
  approved_by_id: string | null;
  approved_by_email: string | null;
  decision_note: string;
  failure_reason: string;
  reversed_transaction_id: string | null;
  created_at: string;
  decided_at: string | null;
  posted_at: string | null;
  ledger_entries: LedgerEntryRecord[];
}

export interface CustomerTransactionRecord {
  id: string;
  reference: string;
  transaction_type: TransactionType;
  transaction_type_display: string;
  direction: 'credit' | 'debit' | 'internal';
  source_account_number: string;
  destination_account_number: string;
  counterparty_label: string;
  amount: string;
  currency: SupportedCurrency;
  reason: string;
  status: TransactionStatus;
  status_display: string;
  decision_note: string;
  balance_after: string | null;
  created_at: string;
  posted_at: string | null;
}

export interface AuditLogRecord {
  id: string;
  actor_email: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface NotificationRecord {
  id: string;
  category: string;
  category_display: string;
  title: string;
  message: string;
  related_reference: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface CurrencySummaryRecord {
  currency: SupportedCurrency;
  total_accounts: number;
  active_accounts: number;
  frozen_accounts: number;
  closed_accounts: number;
  total_customer_balance: string;
  posted_count: number;
  pending_count: number;
  rejected_count: number;
  posted_admin_credits_volume: string;
  posted_admin_debits_volume: string;
  posted_customer_transfers_volume: string;
}

export interface ReportSummaryResponse {
  customers: {
    total: number;
    active: number;
    inactive: number;
  };
  accounts: {
    total: number;
    active: number;
    frozen: number;
    closed: number;
  };
  transactions: {
    pending: number;
    posted: number;
    rejected: number;
    failed: number;
    reversed: number;
  };
  currency_summaries: CurrencySummaryRecord[];
}

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export class BankingApiError extends Error {
  status: number;
  isNetworkError: boolean;

  constructor(message: string, status = 0, isNetworkError = false) {
    super(message);
    this.name = 'BankingApiError';
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

export function isDjangoBackendConfigured(): boolean {
  const configured = import.meta.env.VITE_BANKING_API_URL as string | undefined;
  if (configured && configured.trim()) return true;
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1';
}

export function getBankingApiBaseUrl(): string {
  const configured = import.meta.env.VITE_BANKING_API_URL as string | undefined;
  return (configured && configured.trim ? configured.trim() : 'http://localhost:8000').replace(
    /\/+$/,
    ''
  );
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ctf-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const CURRENCY_SYMBOL: Record<SupportedCurrency, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
};

/**
 * Formats an exact decimal string returned by Django (e.g. "18450.00") without float drift.
 */
export function formatMoneyString(amountStr: string | null | undefined, currency: SupportedCurrency): string {
  const symbol = CURRENCY_SYMBOL[currency];
  if (!amountStr) return `${symbol}0.00`;
  const trimmed = amountStr.trim();
  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [intRaw = '0', decRaw = '00'] = unsigned.split('.');
  const intFormatted = intRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const decFormatted = (decRaw + '00').slice(0, 2);
  return `${negative ? '-' : ''}${symbol}${intFormatted}.${decFormatted}`;
}

/**
 * Exact integer-cents arithmetic for UI projected balance previews.
 */
export function addDecimalStrings(a: string, b: string, operation: 'add' | 'sub'): string {
  const toCents = (val: string): bigint | null => {
    const clean = val.trim();
    if (!/^-?\d+(\.\d{1,2})?$/.test(clean)) return null;
    const neg = clean.startsWith('-');
    const [whole, frac = ''] = (neg ? clean.slice(1) : clean).split('.');
    const cents = BigInt(whole) * 100n + BigInt((frac + '00').slice(0, 2));
    return neg ? -cents : cents;
  };
  const ca = toCents(a);
  const cb = toCents(b);
  if (ca === null || cb === null) return a;
  const total = operation === 'add' ? ca + cb : ca - cb;
  const neg = total < 0n;
  const abs = neg ? -total : total;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${neg ? '-' : ''}${whole.toString()}.${frac}`;
}

async function getBearerToken(forceRefresh = false): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new BankingApiError('Authentication required.', 401, false);
  }
  return currentUser.getIdToken(forceRefresh);
}

async function requestJson<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    query?: Record<string, string | number | boolean | undefined | null>;
  } = {}
): Promise<T> {
  const baseUrl = getBankingApiBaseUrl();
  const params = new URLSearchParams();
  if (options.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        params.set(k, String(v));
      }
    }
  }
  const qs = params.toString();
  const url = `${baseUrl}${path}${qs ? `?${qs}` : ''}`;

  const execute = async (forceRefresh: boolean) => {
    const token = await getBearerToken(forceRefresh);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    try {
      return await fetch(url, {
        method: options.method ?? 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
    } finally {
      window.clearTimeout(timer);
    }
  };

  let res: Response;
  try {
    res = await execute(false);
    if (res.status === 401) {
      res = await execute(true);
    }
  } catch (err) {
    if (err instanceof BankingApiError) throw err;
    throw new BankingApiError(
      `Unable to reach the Django banking API (${baseUrl}). Ensure the backend server is running.`,
      0,
      true
    );
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const payload = (await res.json()) as Record<string, unknown>;
      if (typeof payload.detail === 'string') {
        message = payload.detail;
      } else {
        const firstVal = Object.values(payload)[0];
        if (Array.isArray(firstVal) && typeof firstVal[0] === 'string') {
          message = firstVal[0];
        } else if (typeof firstVal === 'string') {
          message = firstVal;
        }
      }
    } catch {
      // ignore non-json body
    }
    throw new BankingApiError(message, res.status, false);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const bankingApi = {
  async checkHealth(): Promise<{ status: string; service: string; simulation: boolean }> {
    const baseUrl = getBankingApiBaseUrl();
    try {
      const res = await fetch(`${baseUrl}/api/v1/health/`);
      if (!res.ok) {
        throw new BankingApiError('Banking API health check failed.', res.status, false);
      }
      return (await res.json()) as { status: string; service: string; simulation: boolean };
    } catch (err) {
      if (err instanceof BankingApiError) throw err;
      throw new BankingApiError(
        `Django banking server unreachable at ${baseUrl}.`,
        0,
        true
      );
    }
  },

  // Auth & Profile
  getMe() {
    return requestJson<AuthMeResponse>('/api/v1/auth/me/');
  },
  getSelfProfile() {
    return requestJson<CustomerProfileData>('/api/v1/auth/profile/');
  },
  updateSelfProfile(data: {
    full_name?: string;
    phone?: string;
    address?: string;
    date_of_birth?: string | null;
  }) {
    return requestJson<CustomerProfileData>('/api/v1/auth/profile/', {
      method: 'PATCH',
      body: data,
    });
  },

  // Customer Accounts & Transfers
  getMyAccounts() {
    return requestJson<BankAccountRecord[]>('/api/v1/my-accounts/');
  },
  openMyAccount(data: { currency: SupportedCurrency; account_name?: string }) {
    return requestJson<BankAccountRecord>('/api/v1/my-accounts/', {
      method: 'POST',
      body: data,
    });
  },
  lookupDestinationAccount(accountNumber: string) {
    return requestJson<DestinationLookupRecord>('/api/v1/accounts/lookup/', {
      query: { account_number: accountNumber },
    });
  },
  getMyTransactions(params?: {
    page?: number;
    account_id?: string;
    currency?: string;
    status?: string;
    type?: string;
    search?: string;
    date_from?: string;
    date_to?: string;
  }) {
    return requestJson<PaginatedResponse<CustomerTransactionRecord>>('/api/v1/my-transactions/', {
      query: params,
    });
  },
  submitCustomerTransfer(data: {
    source_account_id: string;
    destination_account_number: string;
    amount: string;
    reason: string;
    idempotency_key: string;
  }) {
    return requestJson<CustomerTransactionRecord>('/api/v1/transfers/', {
      method: 'POST',
      body: data,
    });
  },

  // Notifications
  getNotifications(params?: { page?: number; unread_only?: boolean }) {
    return requestJson<PaginatedResponse<NotificationRecord>>('/api/v1/notifications/', {
      query: params,
    });
  },
  markNotificationRead(id: string) {
    return requestJson<NotificationRecord>(`/api/v1/notifications/${id}/read/`, {
      method: 'POST',
    });
  },
  markAllNotificationsRead() {
    return requestJson<{ marked_read: number }>('/api/v1/notifications/read-all/', {
      method: 'POST',
    });
  },

  // Admin: Customers
  listAdminCustomers(params?: { page?: number; search?: string; is_active?: string }) {
    return requestJson<PaginatedResponse<CustomerProfileData>>('/api/v1/auth/customers/', {
      query: params,
    });
  },
  createAdminCustomer(data: {
    email: string;
    full_name: string;
    phone?: string;
    address?: string;
    staff_notes?: string;
  }) {
    return requestJson<CustomerProfileData>('/api/v1/auth/customers/', {
      method: 'POST',
      body: data,
    });
  },
  updateAdminCustomer(
    id: string,
    data: { full_name?: string; phone?: string; address?: string; staff_notes?: string }
  ) {
    return requestJson<CustomerProfileData>(`/api/v1/auth/customers/${id}/`, {
      method: 'PATCH',
      body: data,
    });
  },
  toggleAdminCustomerActive(id: string, isActive?: boolean) {
    return requestJson<CustomerProfileData>(`/api/v1/auth/customers/${id}/toggle-active/`, {
      method: 'POST',
      body: isActive === undefined ? {} : { is_active: isActive },
    });
  },

  // Admin: Accounts
  listAdminAccounts(params?: {
    search?: string;
    currency?: string;
    status?: string;
    customer_id?: string;
    include_system?: boolean;
  }) {
    return requestJson<BankAccountRecord[]>('/api/v1/admin/accounts/', {
      query: params,
    });
  },
  openAdminAccount(data: {
    customer_id: string;
    currency: SupportedCurrency;
    account_name?: string;
  }) {
    return requestJson<BankAccountRecord>('/api/v1/admin/accounts/', {
      method: 'POST',
      body: data,
    });
  },
  freezeAdminAccount(id: string, reason: string) {
    return requestJson<BankAccountRecord>(`/api/v1/admin/accounts/${id}/freeze/`, {
      method: 'POST',
      body: { reason },
    });
  },
  unfreezeAdminAccount(id: string) {
    return requestJson<BankAccountRecord>(`/api/v1/admin/accounts/${id}/unfreeze/`, {
      method: 'POST',
    });
  },
  closeAdminAccount(id: string) {
    return requestJson<BankAccountRecord>(`/api/v1/admin/accounts/${id}/close/`, {
      method: 'POST',
    });
  },

  // Admin: Credits, Debits, Transactions, Approvals, Reversals
  initiateAdminCredit(data: {
    account_id: string;
    amount: string;
    reason: string;
    internal_note?: string;
    idempotency_key: string;
  }) {
    return requestJson<AdminTransactionRecord>('/api/v1/admin/credits/', {
      method: 'POST',
      body: data,
    });
  },
  initiateAdminDebit(data: {
    account_id: string;
    amount: string;
    reason: string;
    internal_note?: string;
    idempotency_key: string;
  }) {
    return requestJson<AdminTransactionRecord>('/api/v1/admin/debits/', {
      method: 'POST',
      body: data,
    });
  },
  listAdminTransactions(params?: {
    page?: number;
    type?: string;
    status?: string;
    currency?: string;
    account_id?: string;
    customer_id?: string;
    search?: string;
    date_from?: string;
    date_to?: string;
  }) {
    return requestJson<PaginatedResponse<AdminTransactionRecord>>('/api/v1/admin/transactions/', {
      query: params,
    });
  },
  listApprovalQueue(params?: { page?: number }) {
    return requestJson<PaginatedResponse<AdminTransactionRecord>>('/api/v1/admin/approvals/', {
      query: params,
    });
  },
  approveTransaction(txId: string, decisionNote = '') {
    return requestJson<AdminTransactionRecord>(`/api/v1/admin/approvals/${txId}/approve/`, {
      method: 'POST',
      body: { decision_note: decisionNote },
    });
  },
  rejectTransaction(txId: string, decisionNote: string) {
    return requestJson<AdminTransactionRecord>(`/api/v1/admin/approvals/${txId}/reject/`, {
      method: 'POST',
      body: { decision_note: decisionNote },
    });
  },
  reverseTransaction(txId: string, reason: string) {
    return requestJson<AdminTransactionRecord>(`/api/v1/admin/transactions/${txId}/reverse/`, {
      method: 'POST',
      body: { reason },
    });
  },

  // Admin: Staff & RBAC
  listStaffDirectory(includeCustomers = false) {
    return requestJson<AuthUserSummary[]>('/api/v1/auth/staff/', {
      query: includeCustomers ? { include_customers: 'true' } : undefined,
    });
  },
  provisionStaffMember(data: { email: string; full_name: string; role: BankRole }) {
    return requestJson<AuthUserSummary>('/api/v1/auth/staff/', {
      method: 'POST',
      body: data,
    });
  },
  updateStaffRole(userId: string, data: { role: BankRole; full_name?: string }) {
    return requestJson<AuthUserSummary>(`/api/v1/auth/staff/${userId}/role/`, {
      method: 'PATCH',
      body: data,
    });
  },

  // Admin: Audit & Reports
  listAuditLogs(params?: {
    page?: number;
    search?: string;
    action?: string;
    target_type?: string;
    date_from?: string;
    date_to?: string;
  }) {
    return requestJson<PaginatedResponse<AuditLogRecord>>('/api/v1/audit-logs/', {
      query: params,
    });
  },
  getReportSummary(params?: { date_from?: string; date_to?: string; currency?: string }) {
    return requestJson<ReportSummaryResponse>('/api/v1/reports/summary/', {
      query: params,
    });
  },
  async downloadTransactionsCsv(params?: {
    date_from?: string;
    date_to?: string;
    currency?: string;
    status?: string;
    type?: string;
  }) {
    const baseUrl = getBankingApiBaseUrl();
    const qs = new URLSearchParams();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v) qs.set(k, v);
      }
    }
    const token = await getBearerToken(false);
    const res = await fetch(
      `${baseUrl}/api/v1/reports/export-csv/${qs.toString() ? `?${qs.toString()}` : ''}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) {
      throw new BankingApiError('Unable to export CSV report.', res.status, false);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'cytitrustfund_transactions_report.csv';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  },
};
