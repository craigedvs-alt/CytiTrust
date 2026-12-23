// Central client helper for Cloudflare D1 + R2 API calls.
// Session Bearer tokens are kept strictly in JavaScript memory (never in localStorage/sessionStorage).

export type AppRole = 'customer' | 'admin';

export interface AppUser {
  uid: string;
  email: string;
  fullName: string;
  displayName?: string;
  role: AppRole;
  emailVerified: boolean;
}

export interface AuthStatusResponse {
  adminConfigured: boolean;
  adminEmailHint: string;
  storageProvider: string;
  databaseProvider: string;
}

export interface AuthSessionResponse {
  token: string;
  user: AppUser;
}

export interface LiveFxRatesResponse {
  base: string;
  rates: Record<string, number>;
  source: string;
  updatedAt: number;
}

export interface IntegrationsStatusResponse {
  integrations: {
    email: { provider: string; configured: boolean };
    turnstile: { provider: string; configured: boolean };
    fx: { provider: string; configured: boolean };
  };
}

let inMemoryAppToken: string | null = null;
const sessionListeners = new Set<() => void>();

export function getAppSessionToken(): string | null {
  return inMemoryAppToken;
}

export function setAppSessionToken(token: string | null): void {
  inMemoryAppToken = token;
  for (const listener of sessionListeners) {
    listener();
  }
}

export function subscribeAppSession(listener: () => void): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

export async function cfFetchJson<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    token?: string | null;
  } = {}
): Promise<T> {
  const token = options.token !== undefined ? options.token : inMemoryAppToken;
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function getAuthStatus(): Promise<AuthStatusResponse> {
  return cfFetchJson<AuthStatusResponse>('/api/auth/status');
}

export async function registerCustomerAccount(payload: {
  fullName: string;
  email: string;
  password: string;
  turnstileToken?: string;
}): Promise<AuthSessionResponse> {
  const res = await cfFetchJson<AuthSessionResponse>('/api/auth/register', {
    method: 'POST',
    body: payload,
    token: null,
  });
  setAppSessionToken(res.token);
  return res;
}

export async function loginCustomerAccount(payload: {
  email: string;
  password: string;
  turnstileToken?: string;
}): Promise<AuthSessionResponse> {
  const res = await cfFetchJson<AuthSessionResponse>('/api/auth/login', {
    method: 'POST',
    body: payload,
    token: null,
  });
  setAppSessionToken(res.token);
  return res;
}

export async function setupInitialAdmin(payload: {
  email: string;
  fullName: string;
  password: string;
}): Promise<AuthSessionResponse> {
  const res = await cfFetchJson<AuthSessionResponse>('/api/auth/admin/setup', {
    method: 'POST',
    body: payload,
    token: null,
  });
  setAppSessionToken(res.token);
  return res;
}

export async function loginAdminAccount(payload: {
  email: string;
  password: string;
}): Promise<AuthSessionResponse> {
  const res = await cfFetchJson<AuthSessionResponse>('/api/auth/admin/login', {
    method: 'POST',
    body: payload,
    token: null,
  });
  setAppSessionToken(res.token);
  return res;
}

export async function fetchCurrentUser(): Promise<{ user: AppUser }> {
  return cfFetchJson<{ user: AppUser }>('/api/auth/me');
}

export async function logoutAppSession(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  setAppSessionToken(null);
}

export async function fetchLiveFxRates(base: 'USD' | 'EUR' | 'GBP'): Promise<LiveFxRatesResponse> {
  return cfFetchJson<LiveFxRatesResponse>(`/api/fx/rates?base=${encodeURIComponent(base)}`, {
    token: null,
  });
}

export async function fetchIntegrationsStatus(): Promise<IntegrationsStatusResponse> {
  return cfFetchJson<IntegrationsStatusResponse>('/api/admin/integrations/status');
}

