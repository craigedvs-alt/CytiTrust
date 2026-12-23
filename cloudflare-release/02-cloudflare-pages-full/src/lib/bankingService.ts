import { cfFetchJson, type AppUser } from './cloudflareClient';

export type CurrencyCode = 'USD' | 'EUR' | 'GBP';
export type AccountStatus = 'active' | 'under_review' | 'restricted';
export type TransactionDirection = 'credit' | 'debit';
export type TransactionCategory =
  | 'transfer'
  | 'deposit'
  | 'withdrawal'
  | 'adjustment'
  | 'fee';
export type TransactionStatus = 'pending' | 'approved' | 'declined';
export type TransactionInitiator = 'user' | 'admin';

export interface BankAccount {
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
  createdAt: number | null;
  updatedAt: number | null;
}

export interface BankTransaction {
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
  initiatedBy: TransactionInitiator;
  adminNote: string;
  effectiveDate: string;
  createdAt: number | null;
  updatedAt: number | null;
}

export const BANKING_LIMITS = {
  maxAmount: 100000000,
  maxBalance: 1000000000,
  maxDescriptionLength: 240,
  maxReferenceLength: 120,
  maxNoteLength: 500,
} as const;

export const STARTER_BALANCES = {
  balanceUsd: 18450,
  balanceEur: 7240.5,
  balanceGbp: 5610.25,
} as const;

const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
};

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function formatCurrencyAmount(amount: number, currency: CurrencyCode): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  const symbol = CURRENCY_SYMBOLS[currency];
  return safe < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export function accountStatusLabel(status: AccountStatus): string {
  switch (status) {
    case 'active':
      return 'Active';
    case 'under_review':
      return 'Under Review';
    case 'restricted':
      return 'Restricted';
  }
}

export function transactionStatusLabel(status: TransactionStatus): string {
  switch (status) {
    case 'pending':
      return 'Pending Approval';
    case 'approved':
      return 'Approved';
    case 'declined':
      return 'Declined';
  }
}

export function categoryLabel(category: TransactionCategory): string {
  switch (category) {
    case 'transfer':
      return 'Transfer';
    case 'deposit':
      return 'Deposit';
    case 'withdrawal':
      return 'Withdrawal';
    case 'adjustment':
      return 'Adjustment';
    case 'fee':
      return 'Fee';
  }
}

export function validatePositiveAmount(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) {
    throw new Error('Enter a valid amount greater than 0.00.');
  }
  const rounded = roundMoney(raw);
  if (rounded <= 0 || rounded > BANKING_LIMITS.maxAmount) {
    throw new Error('Amount must be between 0.01 and 100,000,000.00.');
  }
  return rounded;
}

export async function fetchMyBankAccount(): Promise<BankAccount | null> {
  const res = await cfFetchJson<{ account: BankAccount | null }>('/api/banking/my-account');
  return res.account;
}

export async function ensureUserBankAccount(): Promise<BankAccount> {
  const res = await cfFetchJson<{ account: BankAccount }>('/api/banking/my-account/ensure', {
    method: 'POST',
  });
  return res.account;
}

export async function fetchMyTransactions(): Promise<BankTransaction[]> {
  const res = await cfFetchJson<{ transactions: BankTransaction[] }>('/api/banking/my-transactions');
  return res.transactions;
}

export async function fetchAllAdminAccounts(): Promise<BankAccount[]> {
  const res = await cfFetchJson<{ accounts: BankAccount[] }>('/api/banking/admin/accounts');
  return res.accounts;
}

export async function fetchAllAdminTransactions(): Promise<BankTransaction[]> {
  const res = await cfFetchJson<{ transactions: BankTransaction[] }>('/api/banking/admin/transactions');
  return res.transactions;
}

export interface SubmitUserTxInput {
  user?: AppUser;
  currency: CurrencyCode;
  direction: TransactionDirection;
  amount: number;
  description: string;
  reference?: string;
  category: TransactionCategory;
  effectiveDate?: string;
}

export async function submitUserTransactionRequest(
  input: SubmitUserTxInput
): Promise<string> {
  const amount = validatePositiveAmount(input.amount);
  const res = await cfFetchJson<{ txId: string }>('/api/banking/transactions/request', {
    method: 'POST',
    body: {
      currency: input.currency,
      direction: input.direction,
      amount,
      description: input.description.trim().slice(0, BANKING_LIMITS.maxDescriptionLength),
      reference: input.reference?.trim().slice(0, BANKING_LIMITS.maxReferenceLength),
      category: input.category,
      effectiveDate: input.effectiveDate || todayIsoDate(),
    },
  });
  return res.txId;
}

export async function approvePendingTransaction(params: {
  txId: string;
  adminNote?: string;
}): Promise<void> {
  await cfFetchJson(`/api/banking/admin/transactions/${encodeURIComponent(params.txId)}/approve`, {
    method: 'POST',
    body: { adminNote: params.adminNote || '' },
  });
}

export async function declinePendingTransaction(params: {
  txId: string;
  adminNote?: string;
}): Promise<void> {
  await cfFetchJson(`/api/banking/admin/transactions/${encodeURIComponent(params.txId)}/decline`, {
    method: 'POST',
    body: { adminNote: params.adminNote || '' },
  });
}

export interface InitiateAdminTxInput {
  account: BankAccount;
  currency: CurrencyCode;
  direction: TransactionDirection;
  amount: number;
  description: string;
  reference?: string;
  category: TransactionCategory;
  status: 'approved' | 'pending';
  adminNote?: string;
  effectiveDate?: string;
}

export async function initiateAdminTransaction(
  input: InitiateAdminTxInput
): Promise<string> {
  const amount = validatePositiveAmount(input.amount);
  const res = await cfFetchJson<{ txId: string }>('/api/banking/admin/transactions', {
    method: 'POST',
    body: {
      ownerUid: input.account.uid,
      currency: input.currency,
      direction: input.direction,
      amount,
      description: input.description.trim().slice(0, BANKING_LIMITS.maxDescriptionLength),
      reference: input.reference?.trim().slice(0, BANKING_LIMITS.maxReferenceLength),
      category: input.category,
      status: input.status,
      adminNote: input.adminNote || '',
      effectiveDate: input.effectiveDate || todayIsoDate(),
    },
  });
  return res.txId;
}

export interface UpdateTxHistoryInput {
  txId: string;
  currency: CurrencyCode;
  direction: TransactionDirection;
  amount: number;
  description: string;
  reference: string;
  category: TransactionCategory;
  status: TransactionStatus;
  adminNote: string;
  effectiveDate: string;
}

export async function updateTransactionHistoryEntry(
  input: UpdateTxHistoryInput
): Promise<void> {
  const amount = validatePositiveAmount(input.amount);
  await cfFetchJson(`/api/banking/admin/transactions/${encodeURIComponent(input.txId)}`, {
    method: 'PUT',
    body: {
      ...input,
      amount,
    },
  });
}

export async function deleteTransactionHistoryEntry(txId: string): Promise<void> {
  await cfFetchJson(`/api/banking/admin/transactions/${encodeURIComponent(txId)}`, {
    method: 'DELETE',
  });
}

export async function updateAccountMonitoring(params: {
  uid: string;
  accountStatus: AccountStatus;
  riskNote: string;
}): Promise<void> {
  await cfFetchJson(
    `/api/banking/admin/accounts/${encodeURIComponent(params.uid)}/monitoring`,
    {
      method: 'PATCH',
      body: {
        accountStatus: params.accountStatus,
        riskNote: params.riskNote,
      },
    }
  );
}
