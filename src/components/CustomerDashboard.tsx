import { useCallback, useEffect, useMemo, useState } from 'react';
import './CustomerDashboard.css';

type CurrencyCode = 'USD' | 'EUR' | 'GBP';
type MoneyAction = 'transfer' | 'deposit' | 'withdraw' | 'bill';

interface Props {
  /** Bearer token from your existing auth flow. */
  token: string;
  /** Optional hook into your router for the buttons that leave this view. */
  onNavigate?: (view: string) => void;
}

interface AccountRow {
  currency: CurrencyCode;
  label: string;
  symbol: string;
  balance: number;
  accountNumber: string;
  routingNumber?: string;
  sortCode?: string;
  iban?: string;
  bic?: string;
  network: string;
}

interface Transaction {
  id: string;
  direction: 'credit' | 'debit';
  category: string;
  status: string;
  amount: number;
  currency: CurrencyCode;
  description?: string;
  createdAt?: number;
}

const num = (v: unknown): number => (typeof v === 'number' ? v : Number(v) || 0);
const str = (v: unknown): string => (v == null ? '' : String(v));

function formatMoney(amount: number, currency: CurrencyCode): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(amount);
}

function formatDate(ms?: number): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/** IE29CYTI99000112345678 -> IE29 CYTI 9900 0112 3456 78 */
function formatIban(iban: string): string {
  return iban.replace(/(.{4})/g, '$1 ').trim();
}

const ACTIONS: Array<{ id: string; label: string; hint: string; glyph: string }> = [
  { id: 'transfer', label: 'Transfer', hint: 'Send to any account', glyph: '⇄' },
  { id: 'deposit', label: 'Deposit', hint: 'Add funds', glyph: '↓' },
  { id: 'withdraw', label: 'Withdraw', hint: 'Move out', glyph: '↑' },
  { id: 'bill', label: 'Pay a bill', hint: 'Utilities & more', glyph: '▤' },
  { id: 'statements', label: 'Statements', hint: 'Download PDF', glyph: '▦' },
  { id: 'cards', label: 'Cards', hint: 'Manage debit cards', glyph: '▭' },
  { id: 'beneficiaries', label: 'Beneficiaries', hint: 'Saved payees', glyph: '☺' },
  { id: 'support', label: 'Support', hint: 'Talk to us', glyph: '✆' },
];

export default function CustomerDashboard({ token, onNavigate }: Props) {
  const [raw, setRaw] = useState<Record<string, unknown> | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [action, setAction] = useState<MoneyAction | null>(null);

  const authHeaders = useMemo(
    () => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }),
    [token]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [acctRes, txRes] = await Promise.all([
        fetch('/api/banking/my-account', { headers: authHeaders }),
        fetch('/api/banking/transactions', { headers: authHeaders }),
      ]);
      if (!acctRes.ok) throw new Error(`Account request failed (${acctRes.status})`);
      const acctJson = await acctRes.json();
      setRaw((acctJson.account || acctJson) as Record<string, unknown>);

      if (txRes.ok) {
        const txJson = await txRes.json();
        const list = (txJson.transactions || txJson.results || []) as Transaction[];
        setTransactions(Array.isArray(list) ? list.slice(0, 8) : []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your accounts');
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    void load();
  }, [load]);

  const accounts: AccountRow[] = useMemo(() => {
    if (!raw) return [];
    return [
      {
        currency: 'USD',
        label: 'US Dollar',
        symbol: '$',
        balance: num(raw.balanceUsd ?? raw.balance_usd),
        accountNumber: str(raw.accountNumberUsd ?? raw.account_number_usd),
        routingNumber: str(raw.routingNumberUsd ?? raw.routing_number_usd),
        network: 'ACH · Fedwire',
      },
      {
        currency: 'EUR',
        label: 'Euro',
        symbol: '€',
        balance: num(raw.balanceEur ?? raw.balance_eur),
        accountNumber: '',
        iban: str(raw.ibanEur ?? raw.iban_eur),
        bic: str(raw.bicEur ?? raw.bic_eur ?? 'CYTIIE2D'),
        network: 'SEPA',
      },
      {
        currency: 'GBP',
        label: 'British Pound',
        symbol: '£',
        balance: num(raw.balanceGbp ?? raw.balance_gbp),
        accountNumber: str(raw.accountNumberGbp ?? raw.account_number_gbp),
        sortCode: str(raw.sortCodeGbp ?? raw.sort_code_gbp),
        network: 'Faster Payments',
      },
    ];
  }, [raw]);

  const totalUsd = useMemo(
    () => accounts.reduce((sum, a) => sum + (a.currency === 'USD' ? a.balance : 0), 0),
    [accounts]
  );

  const copy = useCallback(async (label: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      setCopied(null);
    }
  }, []);

  const handleAction = (id: string) => {
    if (id === 'transfer' || id === 'deposit' || id === 'withdraw' || id === 'bill') {
      setAction(id);
      return;
    }
    onNavigate?.(id);
  };

  if (loading) {
    return (
      <div className="ctf-dash">
        <div className="ctf-dash__skeleton" />
        <div className="ctf-dash__skeleton ctf-dash__skeleton--short" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="ctf-dash">
        <div className="ctf-dash__error">
          <p>{error}</p>
          <button type="button" className="ctf-btn ctf-btn--ghost" onClick={() => void load()}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  const status = str(raw?.accountStatus ?? raw?.account_status ?? 'active');

  return (
    <div className="ctf-dash">
      <header className="ctf-dash__head">
        <div>
          <p className="ctf-dash__eyebrow">CytiTrust Fund Bank Plc</p>
          <h1 className="ctf-dash__title">
            Welcome back, {str(raw?.ownerName ?? raw?.owner_name ?? 'Customer').split(' ')[0]}
          </h1>
        </div>
        <span className={`ctf-badge ctf-badge--${status}`}>{status.replace(/_/g, ' ')}</span>
      </header>

      <section className="ctf-total">
        <p className="ctf-total__label">Total balance (USD equivalent)</p>
        <p className="ctf-total__value">{formatMoney(totalUsd, 'USD')}</p>
      </section>

      <section className="ctf-accounts">
        {accounts.map((acct) => (
          <article key={acct.currency} className="ctf-acct">
            <div className="ctf-acct__top">
              <span className="ctf-acct__code">{acct.currency}</span>
              <span className="ctf-acct__network">{acct.network}</span>
            </div>
            <p className="ctf-acct__label">{acct.label} account</p>
            <p className="ctf-acct__balance">{formatMoney(acct.balance, acct.currency)}</p>

            <dl className="ctf-acct__details">
              {acct.accountNumber && (
                <div>
                  <dt>Account number</dt>
                  <dd>
                    <span className="ctf-mono">{acct.accountNumber}</span>
                    <button
                      type="button"
                      className="ctf-copy"
                      aria-label={`Copy ${acct.currency} account number`}
                      onClick={() => void copy(`${acct.currency}-acct`, acct.accountNumber)}
                    >
                      {copied === `${acct.currency}-acct` ? 'Copied' : 'Copy'}
                    </button>
                  </dd>
                </div>
              )}

              {acct.iban && (
                <div>
                  <dt>IBAN</dt>
                  <dd>
                    <span className="ctf-mono ctf-mono--iban">{formatIban(acct.iban)}</span>
                    <button
                      type="button"
                      className="ctf-copy"
                      aria-label="Copy IBAN"
                      onClick={() => void copy(`${acct.currency}-iban`, acct.iban!)}
                    >
                      {copied === `${acct.currency}-iban` ? 'Copied' : 'Copy'}
                    </button>
                  </dd>
                </div>
              )}

              {acct.bic && (
                <div>
                  <dt>BIC / SWIFT</dt>
                  <dd>
                    <span className="ctf-mono">{acct.bic}</span>
                    <button
                      type="button"
                      className="ctf-copy"
                      aria-label="Copy BIC"
                      onClick={() => void copy(`${acct.currency}-bic`, acct.bic!)}
                    >
                      {copied === `${acct.currency}-bic` ? 'Copied' : 'Copy'}
                    </button>
                  </dd>
                </div>
              )}

              {acct.routingNumber && (
                <div>
                  <dt>Routing number (ABA)</dt>
                  <dd>
                    <span className="ctf-mono">{acct.routingNumber}</span>
                    <button
                      type="button"
                      className="ctf-copy"
                      aria-label="Copy routing number"
                      onClick={() => void copy(`${acct.currency}-routing`, acct.routingNumber!)}
                    >
                      {copied === `${acct.currency}-routing` ? 'Copied' : 'Copy'}
                    </button>
                  </dd>
                </div>
              )}

              {acct.sortCode && (
                <div>
                  <dt>Sort code</dt>
                  <dd>
                    <span className="ctf-mono">{acct.sortCode}</span>
                    <button
                      type="button"
                      className="ctf-copy"
                      aria-label="Copy sort code"
                      onClick={() => void copy(`${acct.currency}-sort`, acct.sortCode!)}
                    >
                      {copied === `${acct.currency}-sort` ? 'Copied' : 'Copy'}
                    </button>
                  </dd>
                </div>
              )}
            </dl>
          </article>
        ))}
      </section>

      <section className="ctf-actions">
        <h2 className="ctf-section__title">What would you like to do?</h2>
        <div className="ctf-actions__grid">
          {ACTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="ctf-action"
              onClick={() => handleAction(item.id)}
            >
              <span className="ctf-action__glyph" aria-hidden="true">
                {item.glyph}
              </span>
              <span className="ctf-action__label">{item.label}</span>
              <span className="ctf-action__hint">{item.hint}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="ctf-tx">
        <div className="ctf-tx__head">
          <h2 className="ctf-section__title">Recent activity</h2>
          <button
            type="button"
            className="ctf-btn ctf-btn--ghost"
            onClick={() => onNavigate?.('statements')}
          >
            View all
          </button>
        </div>

        {transactions.length === 0 ? (
          <p className="ctf-tx__empty">No transactions yet. Your activity will appear here.</p>
        ) : (
          <ul className="ctf-tx__list">
            {transactions.map((tx) => (
              <li key={tx.id} className="ctf-tx__row">
                <div>
                  <p className="ctf-tx__desc">{tx.description || tx.category}</p>
                  <p className="ctf-tx__meta">
                    {formatDate(tx.createdAt)} · {tx.status}
                  </p>
                </div>
                <span className={`ctf-tx__amount ctf-tx__amount--${tx.direction}`}>
                  {tx.direction === 'credit' ? '+' : '−'}
                  {formatMoney(num(tx.amount), tx.currency)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {action && (
        <MoneyModal
          action={action}
          accounts={accounts}
          headers={authHeaders}
          onClose={() => setAction(null)}
          onDone={() => {
            setAction(null);
            void load();
          }}
        />
      )}
    </div>
  );
}

interface MoneyModalProps {
  action: MoneyAction;
  accounts: AccountRow[];
  headers: Record<string, string>;
  onClose: () => void;
  onDone: () => void;
}

const ACTION_COPY: Record<MoneyAction, { title: string; category: string; direction: 'credit' | 'debit' }> = {
  transfer: { title: 'Transfer funds', category: 'transfer', direction: 'debit' },
  deposit: { title: 'Deposit funds', category: 'deposit', direction: 'credit' },
  withdraw: { title: 'Withdraw funds', category: 'withdrawal', direction: 'debit' },
  bill: { title: 'Pay a bill', category: 'transfer', direction: 'debit' },
};

function MoneyModal({ action, accounts, headers, onClose, onDone }: MoneyModalProps) {
  const copy = ACTION_COPY[action];
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError('Enter an amount greater than zero.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/banking/transactions', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          direction: copy.direction,
          category: copy.category,
          amount: value,
          currency,
          description: description || copy.title,
          counterparty: counterparty || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ctf-modal__backdrop" role="presentation" onClick={onClose}>
      <div
        className="ctf-modal"
        role="dialog"
        aria-modal="true"
        aria-label={copy.title}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="ctf-modal__title">{copy.title}</h2>
        <p className="ctf-modal__note">
          Requests are reviewed before funds move. You'll see them as <strong>pending</strong> until
          approved.
        </p>

        <form onSubmit={submit} className="ctf-form">
          <label className="ctf-field">
            <span>Currency</span>
            <select value={currency} onChange={(e) => setCurrency(e.target.value as CurrencyCode)}>
              {accounts.map((a) => (
                <option key={a.currency} value={a.currency}>
                  {a.currency} — {a.label}
                </option>
              ))}
            </select>
          </label>

          <label className="ctf-field">
            <span>Amount</span>
            <input
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              required
            />
          </label>

          {action !== 'deposit' && (
            <label className="ctf-field">
              <span>{action === 'bill' ? 'Biller' : 'Recipient'}</span>
              <input
                type="text"
                value={counterparty}
                onChange={(e) => setCounterparty(e.target.value)}
                placeholder="Name or account reference"
              />
            </label>
          )}

          <label className="ctf-field">
            <span>Reference</span>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this for?"
              maxLength={120}
            />
          </label>

          {error && <p className="ctf-form__error">{error}</p>}

          <div className="ctf-modal__actions">
            <button type="button" className="ctf-btn ctf-btn--ghost" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="ctf-btn ctf-btn--primary" disabled={busy}>
              {busy ? 'Submitting…' : 'Submit request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
