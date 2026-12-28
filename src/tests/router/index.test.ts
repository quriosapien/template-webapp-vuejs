import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory } from 'vue-router';
import { httpRequest } from '@/api/http.client';
import { DEMO_USER, makeFakeJwt } from '@/mocks/handlers';
import { createAppRouter } from '@/router';
import { useAuthStore } from '@/stores/auth.store';
import { tokenStorage } from '@/utils/token-storage.util';

describe('router auth guard', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('redirects unauthenticated users to the login view with a redirect query', async () => {
    const router = createAppRouter(createMemoryHistory());
    await router.push('/dashboard');

    expect(router.currentRoute.value.name).toBe('login');
    expect(router.currentRoute.value.query.redirect).toBe('/dashboard');
  });

  it('allows navigation to protected routes when authenticated', async () => {
    const auth = useAuthStore();
    auth.user = DEMO_USER;
    auth.status = 'authenticated';

    const router = createAppRouter(createMemoryHistory());
    await router.push('/dashboard');

    expect(router.currentRoute.value.name).toBe('dashboard');
  });

  it('redirects to the login view when the session expires on a protected route', async () => {
    const auth = useAuthStore();
    auth.user = DEMO_USER;
    auth.status = 'authenticated';
    tokenStorage.setTokens(makeFakeJwt(DEMO_USER.id, -60), makeFakeJwt(DEMO_USER.id, -60));
    const router = createAppRouter(createMemoryHistory());
    await router.push('/dashboard');

    await expect(httpRequest('/auth/me')).rejects.toThrow('HTTP 401');

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('login'));
    expect(router.currentRoute.value.query.redirect).toBe('/dashboard');
  });

  it('leaves public routes unguarded', async () => {
    const router = createAppRouter(createMemoryHistory());
    await router.push('/');
    expect(router.currentRoute.value.name).toBe('home');
  });
});
