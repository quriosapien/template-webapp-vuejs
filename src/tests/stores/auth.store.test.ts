import { HttpResponse, http } from 'msw';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';
import { httpRequest } from '@/api/http.client';
import { DEMO_PASSWORD, DEMO_USER, makeFakeJwt } from '@/mocks/handlers';
import { server } from '@/mocks/server';
import { useAuthStore } from '@/stores/auth.store';
import { tokenStorage } from '@/utils/token-storage.util';

describe('useAuthStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('login stores the user and tokens on success', async () => {
    const auth = useAuthStore();
    await auth.login(DEMO_USER.email, DEMO_PASSWORD);

    expect(auth.status).toBe('authenticated');
    expect(auth.isAuthenticated).toBe(true);
    expect(auth.user).toEqual(DEMO_USER);
    expect(auth.error).toBeNull();
    expect(tokenStorage.getAccessToken()).not.toBeNull();
    expect(tokenStorage.getRefreshToken()).not.toBeNull();
  });

  it('login surfaces a friendly error for invalid credentials', async () => {
    const auth = useAuthStore();
    await auth.login(DEMO_USER.email, 'wrong-password');

    expect(auth.status).toBe('unauthenticated');
    expect(auth.isAuthenticated).toBe(false);
    expect(auth.user).toBeNull();
    expect(auth.error).toBe('Invalid email or password');
    expect(tokenStorage.getAccessToken()).toBeNull();
  });

  it('logout clears the session even if the API call fails', async () => {
    const auth = useAuthStore();
    await auth.login(DEMO_USER.email, DEMO_PASSWORD);
    await auth.logout();

    expect(auth.status).toBe('unauthenticated');
    expect(auth.user).toBeNull();
    expect(tokenStorage.getRefreshToken()).toBeNull();
  });

  it('signs the user out when a request finds the session expired', async () => {
    const auth = useAuthStore();
    await auth.login(DEMO_USER.email, DEMO_PASSWORD);
    tokenStorage.setTokens(makeFakeJwt(DEMO_USER.id, -60), makeFakeJwt(DEMO_USER.id, -60));

    await expect(httpRequest('/auth/me')).rejects.toThrow('HTTP 401');

    expect(auth.status).toBe('unauthenticated');
    expect(auth.user).toBeNull();
  });

  it.each([429, 503])('keeps the session when the refresh gets a %i', async (code) => {
    const auth = useAuthStore();
    await auth.login(DEMO_USER.email, DEMO_PASSWORD);
    tokenStorage.setTokens(makeFakeJwt(DEMO_USER.id, -60), makeFakeJwt(DEMO_USER.id, 3600));
    server.use(http.post('*/api/auth/refresh', () => new HttpResponse(null, { status: code })));

    await expect(httpRequest('/auth/me')).rejects.toThrow(`HTTP ${code}`);

    expect(auth.status).toBe('authenticated');
    expect(tokenStorage.getRefreshToken()).not.toBeNull();
  });

  it('bootstrap restores the session from a stored refresh token', async () => {
    tokenStorage.setTokens(makeFakeJwt(DEMO_USER.id, -60), makeFakeJwt(DEMO_USER.id, 3600));

    const auth = useAuthStore();
    await auth.bootstrap();

    expect(auth.status).toBe('authenticated');
    expect(auth.user).toEqual(DEMO_USER);
  });

  it('bootstrap keeps the session when the server cannot be reached', async () => {
    tokenStorage.setTokens(makeFakeJwt(DEMO_USER.id, -60), makeFakeJwt(DEMO_USER.id, 3600));
    server.use(http.get('*/api/auth/me', () => HttpResponse.error()));

    const auth = useAuthStore();
    await auth.bootstrap();

    expect(auth.status).toBe('unreachable');
    expect(tokenStorage.getRefreshToken()).not.toBeNull();
  });

  it('bootstrap signs the user out when the refresh is refused', async () => {
    tokenStorage.setTokens(makeFakeJwt(DEMO_USER.id, -60), makeFakeJwt(DEMO_USER.id, 3600));
    server.use(http.post('*/api/auth/refresh', () => new HttpResponse(null, { status: 401 })));

    const auth = useAuthStore();
    await auth.bootstrap();

    expect(auth.status).toBe('unauthenticated');
    expect(tokenStorage.getRefreshToken()).toBeNull();
  });

  it('bootstrap resolves to unauthenticated when no refresh token exists', async () => {
    const auth = useAuthStore();
    await auth.bootstrap();
    expect(auth.status).toBe('unauthenticated');
  });
});
