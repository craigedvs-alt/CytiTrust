import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';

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
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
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
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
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

const BALANCE_FIELD_MAP: Record<
  CurrencyCode,
  'balanceUsd' | 'balanceEur' | 'balanceGbp'
> = {
  USD: 'balanceUsd',
  EUR: 'balanceEur',
  GBP: 'balanceGbp',
};

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function generateId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now()}_${rand}`;
}

function generateReference(): string {
  const suffix = Math.floor(100000 + Math.random() * 900000);
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  return `CTF-${stamp}-${suffix}`;
}

function deriveAccountNumber(uid: string, prefix: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i += 1) {
    hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  }
  const body = String(hash % 100000000).padStart(8, '0');
  return `${prefix}-${body.slice(0, 4)}-${body.slice(4, 8)}`;
}

function safeOwnerName(user: User): string {
  const raw = (user.displayName || user.email?.split('@')[0] || 'Client').trim();
  return raw.slice(0, 120) || 'Client';
}

function signedDelta(direction: TransactionDirection, amount: number): number {
  return direction === 'credit' ? amount : -amount;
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

export async function ensureUserBankAccount(user: User): Promise<BankAccount> {
  if (!user.email) {
    throw new Error('A verified email address is required to open an account.');
  }
  const ref = doc(db, 'bank_accounts', user.uid);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      return existing.data() as BankAccount;
    }

    const payload = {
      uid: user.uid,
      ownerName: safeOwnerName(user),
      ownerEmail: user.email,
      accountStatus: 'active' as AccountStatus,
      accountNumberUsd: deriveAccountNumber(user.uid, '8401'),
      accountNumberEur: deriveAccountNumber(`${user.uid}:eur`, '9782'),
      accountNumberGbp: deriveAccountNumber(`${user.uid}:gbp`, '8263'),
      balanceUsd: STARTER_BALANCES.balanceUsd,
      balanceEur: STARTER_BALANCES.balanceEur,
      balanceGbp: STARTER_BALANCES.balanceGbp,
      riskNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, payload);
    const created = await getDoc(ref);
    if (!created.exists()) {
      throw new Error('Account creation did not complete.');
    }
    return created.data() as BankAccount;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Account creation')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `bank_accounts/${user.uid}`);
    throw err;
  }
}

export interface SubmitUserTxInput {
  user: User;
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
  if (!input.user.email) {
    throw new Error('Verified email address is required.');
  }
  const amount = validatePositiveAmount(input.amount);
  const description = input.description.trim().slice(0, BANKING_LIMITS.maxDescriptionLength);
  if (!description) {
    throw new Error('Please enter a transaction description.');
  }
  const reference = (input.reference?.trim() || generateReference()).slice(
    0,
    BANKING_LIMITS.maxReferenceLength
  );
  const effectiveDate = (input.effectiveDate?.trim() || todayIsoDate()).slice(0, 40);

  const txId = generateId('tx');
  const txRef = doc(db, 'transactions', txId);

  try {
    await setDoc(txRef, {
      txId,
      ownerUid: input.user.uid,
      ownerName: safeOwnerName(input.user),
      ownerEmail: input.user.email,
      currency: input.currency,
      direction: input.direction,
      amount,
      description,
      reference,
      category: input.category,
      status: 'pending' as TransactionStatus,
      initiatedBy: 'user' as TransactionInitiator,
      adminNote: '',
      effectiveDate,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return txId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `transactions/${txId}`);
    throw err;
  }
}

export async function approvePendingTransaction(params: {
  txId: string;
  adminNote?: string;
}): Promise<void> {
  const txRef = doc(db, 'transactions', params.txId);
  const cleanedNote = (params.adminNote ?? '').trim().slice(0, BANKING_LIMITS.maxNoteLength);

  try {
    await runTransaction(db, async (trx) => {
      const txSnap = await trx.get(txRef);
      if (!txSnap.exists()) {
        throw new Error('Transaction record was not found.');
      }
      const tx = txSnap.data() as BankTransaction;
      if (tx.status !== 'pending') {
        throw new Error('Only pending transactions can be approved.');
      }

      const accRef = doc(db, 'bank_accounts', tx.ownerUid);
      const accSnap = await trx.get(accRef);
      if (!accSnap.exists()) {
        throw new Error('Client bank account was not found.');
      }
      const acc = accSnap.data() as BankAccount;
      const field = BALANCE_FIELD_MAP[tx.currency];
      const nextBalance = roundMoney(acc[field] + signedDelta(tx.direction, tx.amount));

      if (nextBalance < 0) {
        throw new Error(
          `Insufficient ${tx.currency} balance (${formatCurrencyAmount(acc[field], tx.currency)}) to approve this debit.`
        );
      }
      if (nextBalance > BANKING_LIMITS.maxBalance) {
        throw new Error(`Resulting ${tx.currency} balance exceeds account limit.`);
      }

      const balanceUpdates: Partial<
        Pick<BankAccount, 'balanceUsd' | 'balanceEur' | 'balanceGbp'>
      > & { updatedAt: ReturnType<typeof serverTimestamp> } = {
        updatedAt: serverTimestamp(),
      };
      balanceUpdates[field] = nextBalance;

      trx.update(accRef, balanceUpdates);
      trx.update(txRef, {
        status: 'approved' as TransactionStatus,
        adminNote: cleanedNote,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.startsWith('Insufficient ') ||
        err.message.startsWith('Only pending ') ||
        err.message.startsWith('Transaction record') ||
        err.message.startsWith('Client bank account') ||
        err.message.startsWith('Resulting '))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `transactions/${params.txId}`);
    throw err;
  }
}

export async function declinePendingTransaction(params: {
  txId: string;
  adminNote?: string;
}): Promise<void> {
  const txRef = doc(db, 'transactions', params.txId);
  const cleanedNote = (params.adminNote ?? '').trim().slice(0, BANKING_LIMITS.maxNoteLength);

  try {
    await runTransaction(db, async (trx) => {
      const txSnap = await trx.get(txRef);
      if (!txSnap.exists()) {
        throw new Error('Transaction record was not found.');
      }
      const tx = txSnap.data() as BankTransaction;
      if (tx.status !== 'pending') {
        throw new Error('Only pending transactions can be declined.');
      }

      trx.update(txRef, {
        status: 'declined' as TransactionStatus,
        adminNote: cleanedNote,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.startsWith('Only pending ') ||
        err.message.startsWith('Transaction record'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `transactions/${params.txId}`);
    throw err;
  }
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
  const description = input.description.trim().slice(0, BANKING_LIMITS.maxDescriptionLength);
  if (!description) {
    throw new Error('Enter a description for the transaction.');
  }
  const reference = (input.reference?.trim() || generateReference()).slice(
    0,
    BANKING_LIMITS.maxReferenceLength
  );
  const adminNote = (input.adminNote ?? '').trim().slice(0, BANKING_LIMITS.maxNoteLength);
  const effectiveDate = (input.effectiveDate?.trim() || todayIsoDate()).slice(0, 40);

  const txId = generateId('tx');
  const txRef = doc(db, 'transactions', txId);
  const accRef = doc(db, 'bank_accounts', input.account.uid);

  try {
    await runTransaction(db, async (trx) => {
      const accSnap = await trx.get(accRef);
      if (!accSnap.exists()) {
        throw new Error('Client bank account was not found.');
      }
      const acc = accSnap.data() as BankAccount;

      if (input.status === 'approved') {
        const field = BALANCE_FIELD_MAP[input.currency];
        const nextBalance = roundMoney(
          acc[field] + signedDelta(input.direction, amount)
        );
        if (nextBalance < 0) {
          throw new Error(
            `Insufficient ${input.currency} balance (${formatCurrencyAmount(acc[field], input.currency)}) for this debit.`
          );
        }
        if (nextBalance > BANKING_LIMITS.maxBalance) {
          throw new Error(`Resulting ${input.currency} balance exceeds account limit.`);
        }

        const balanceUpdates: Partial<
          Pick<BankAccount, 'balanceUsd' | 'balanceEur' | 'balanceGbp'>
        > & { updatedAt: ReturnType<typeof serverTimestamp> } = {
          updatedAt: serverTimestamp(),
        };
        balanceUpdates[field] = nextBalance;
        trx.update(accRef, balanceUpdates);
      }

      trx.set(txRef, {
        txId,
        ownerUid: acc.uid,
        ownerName: acc.ownerName,
        ownerEmail: acc.ownerEmail,
        currency: input.currency,
        direction: input.direction,
        amount,
        description,
        reference,
        category: input.category,
        status: input.status,
        initiatedBy: 'admin' as TransactionInitiator,
        adminNote,
        effectiveDate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    return txId;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.startsWith('Insufficient ') ||
        err.message.startsWith('Client bank account') ||
        err.message.startsWith('Resulting '))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `transactions/${txId}`);
    throw err;
  }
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
  const description = input.description.trim().slice(0, BANKING_LIMITS.maxDescriptionLength);
  const reference = input.reference.trim().slice(0, BANKING_LIMITS.maxReferenceLength);
  const adminNote = input.adminNote.trim().slice(0, BANKING_LIMITS.maxNoteLength);
  const effectiveDate = input.effectiveDate.trim().slice(0, 40) || todayIsoDate();

  if (!description) {
    throw new Error('Description cannot be empty.');
  }
  if (!reference) {
    throw new Error('Reference cannot be empty.');
  }

  const txRef = doc(db, 'transactions', input.txId);

  try {
    await runTransaction(db, async (trx) => {
      const txSnap = await trx.get(txRef);
      if (!txSnap.exists()) {
        throw new Error('Transaction record was not found.');
      }
      const prev = txSnap.data() as BankTransaction;
      const accRef = doc(db, 'bank_accounts', prev.ownerUid);
      const accSnap = await trx.get(accRef);
      if (!accSnap.exists()) {
        throw new Error('Client bank account was not found.');
      }
      const acc = accSnap.data() as BankAccount;

      const balances: Record<CurrencyCode, number> = {
        USD: acc.balanceUsd,
        EUR: acc.balanceEur,
        GBP: acc.balanceGbp,
      };

      // Reverse prior approved effect
      if (prev.status === 'approved') {
        balances[prev.currency] = roundMoney(
          balances[prev.currency] - signedDelta(prev.direction, prev.amount)
        );
      }

      // Apply new approved effect
      if (input.status === 'approved') {
        balances[input.currency] = roundMoney(
          balances[input.currency] + signedDelta(input.direction, amount)
        );
      }

      (['USD', 'EUR', 'GBP'] as CurrencyCode[]).forEach((code) => {
        if (balances[code] < 0) {
          throw new Error(
            `This update would make the client's ${code} balance negative (${formatCurrencyAmount(balances[code], code)}).`
          );
        }
        if (balances[code] > BANKING_LIMITS.maxBalance) {
          throw new Error(`Resulting ${code} balance exceeds account limit.`);
        }
      });

      const changedBalances =
        balances.USD !== acc.balanceUsd ||
        balances.EUR !== acc.balanceEur ||
        balances.GBP !== acc.balanceGbp;

      if (changedBalances) {
        const balanceUpdates: Partial<
          Pick<BankAccount, 'balanceUsd' | 'balanceEur' | 'balanceGbp'>
        > & { updatedAt: ReturnType<typeof serverTimestamp> } = {
          balanceUsd: balances.USD,
          balanceEur: balances.EUR,
          balanceGbp: balances.GBP,
          updatedAt: serverTimestamp(),
        };
        trx.update(accRef, balanceUpdates);
      }

      trx.update(txRef, {
        currency: input.currency,
        direction: input.direction,
        amount,
        description,
        reference,
        category: input.category,
        status: input.status,
        adminNote,
        effectiveDate,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.startsWith('This update would') ||
        err.message.startsWith('Resulting ') ||
        err.message.startsWith('Transaction record') ||
        err.message.startsWith('Client bank account'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `transactions/${input.txId}`);
    throw err;
  }
}

export async function deleteTransactionHistoryEntry(txId: string): Promise<void> {
  const txRef = doc(db, 'transactions', txId);

  try {
    await runTransaction(db, async (trx) => {
      const txSnap = await trx.get(txRef);
      if (!txSnap.exists()) {
        throw new Error('Transaction record was not found.');
      }
      const prev = txSnap.data() as BankTransaction;

      if (prev.status === 'approved') {
        const accRef = doc(db, 'bank_accounts', prev.ownerUid);
        const accSnap = await trx.get(accRef);
        if (accSnap.exists()) {
          const acc = accSnap.data() as BankAccount;
          const field = BALANCE_FIELD_MAP[prev.currency];
          const nextBalance = roundMoney(
            acc[field] - signedDelta(prev.direction, prev.amount)
          );
          if (nextBalance < 0) {
            throw new Error(
              `Cannot delete this approved credit because it would make the ${prev.currency} balance negative (${formatCurrencyAmount(nextBalance, prev.currency)}).`
            );
          }
          const balanceUpdates: Partial<
            Pick<BankAccount, 'balanceUsd' | 'balanceEur' | 'balanceGbp'>
          > & { updatedAt: ReturnType<typeof serverTimestamp> } = {
            updatedAt: serverTimestamp(),
          };
          balanceUpdates[field] = nextBalance;
          trx.update(accRef, balanceUpdates);
        }
      }

      trx.delete(txRef);
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.startsWith('Cannot delete ') ||
        err.message.startsWith('Transaction record'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.DELETE, `transactions/${txId}`);
    throw err;
  }
}

export async function updateAccountMonitoring(params: {
  uid: string;
  accountStatus: AccountStatus;
  riskNote: string;
}): Promise<void> {
  const accRef = doc(db, 'bank_accounts', params.uid);
  const riskNote = params.riskNote.trim().slice(0, BANKING_LIMITS.maxNoteLength);

  try {
    await updateDoc(accRef, {
      accountStatus: params.accountStatus,
      riskNote,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `bank_accounts/${params.uid}`);
    throw err;
  }
}
