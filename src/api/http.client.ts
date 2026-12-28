import { config } from '@/config';
import type { AuthTokens } from '@/types/auth.types';
import { isTokenExpired } from '@/utils/jwt.util';
import { tokenStorage } from '@/utils/token-storage.util';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`HTTP ${status}`);
    this.name = 'HttpError';
  }
}

/** True when an error says nothing about the session: no connection, a 5xx or a 429. */
export function isTemporaryFailure(error: unknown): boolean {
  return !(error instanceof HttpError) || error.status >= 500 || error.status === 429;
}

async function toHttpError(response: Response): Promise<HttpError> {
  return new HttpError(response.status, await response.json().catch(() => null));
}

export type RequestOptions = Omit<RequestInit, 'body'> & {
  body?: unknown;
  /** Skip the Authorization header AND the 401→refresh→retry flow (login, refresh). */
  skipAuth?: boolean;
};

// The auth store registers here; importing it would be circular, since it imports this client.
let notifySessionExpired: () => void = () => {};

/** Set the callback for a refused token refresh, i.e. the session is over. */
export function onSessionExpired(callback: () => void): void {
  notifySessionExpired = callback;
}

// Single-flight: concurrent 401s share one refresh request instead of racing.
let refreshPromise: Promise<boolean> | null = null;

/** Resolves to false when the session is over; throws when the server could not answer. */
async function refreshTokens(): Promise<boolean> {
  const refreshToken = tokenStorage.getRefreshToken();
  if (!refreshToken || isTokenExpired(refreshToken)) {
    return false;
  }

  const response = await fetch(`${config.VITE_API_BASE_URL}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  if (!response.ok) {
    const error = await toHttpError(response);
    if (isTemporaryFailure(error)) {
      throw error;
    }
    return false;
  }

  const tokens = (await response.json()) as AuthTokens;
  tokenStorage.setTokens(tokens.accessToken, tokens.refreshToken);
  return true;
}

export async function httpRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, skipAuth = false, ...init } = options;

  const execute = async (): Promise<Response> => {
    const headers = new Headers(init.headers);
    headers.set('Content-Type', 'application/json');
    if (!skipAuth) {
      const accessToken = tokenStorage.getAccessToken();
      if (accessToken) {
        headers.set('Authorization', `Bearer ${accessToken}`);
      }
    }
    return fetch(`${config.VITE_API_BASE_URL}${path}`, {
      ...init,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  };

  let response = await execute();

  if (response.status === 401 && !skipAuth) {
    refreshPromise ??= refreshTokens().finally(() => {
      refreshPromise = null;
    });
    const refreshed = await refreshPromise;

    if (!refreshed) {
      tokenStorage.clear();
      notifySessionExpired();
      throw new HttpError(401, { message: 'Session expired' });
    }
    response = await execute();
  }

  if (!response.ok) {
    throw await toHttpError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}
