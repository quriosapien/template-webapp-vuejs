import { mount } from '@vue/test-utils';
import { HttpResponse, http } from 'msw';
import { createPinia, setActivePinia } from 'pinia';
import { describe, expect, it, vi } from 'vitest';
import { createMemoryHistory } from 'vue-router';
import App from '@/app.vue';
import { DEMO_USER, makeFakeJwt } from '@/mocks/handlers';
import { server } from '@/mocks/server';
import { createAppRouter } from '@/router';
import { tokenStorage } from '@/utils/token-storage.util';

async function mountDashboardWithServerDown() {
  const pinia = createPinia();
  setActivePinia(pinia);
  tokenStorage.setTokens(makeFakeJwt(DEMO_USER.id, -60), makeFakeJwt(DEMO_USER.id, 3600));
  server.use(http.get('*/api/auth/me', () => HttpResponse.error()));
  const router = createAppRouter(createMemoryHistory());
  await router.push('/dashboard');
  const wrapper = mount(App, { global: { plugins: [pinia, router] } });
  return { wrapper, router };
}

describe('App', () => {
  it('offers a retry that opens the page once the server is back', async () => {
    const { wrapper } = await mountDashboardWithServerDown();
    expect(wrapper.text()).toContain("Can't reach the server");
    expect(wrapper.text()).not.toContain('Signed in as');

    server.resetHandlers();
    await wrapper.get('button').trigger('click');

    await vi.waitFor(() => expect(wrapper.text()).toContain(`Signed in as ${DEMO_USER.name}`));
  });

  it('goes to the login view when the retry finds the session refused', async () => {
    const { wrapper, router } = await mountDashboardWithServerDown();
    server.resetHandlers();
    server.use(http.post('*/api/auth/refresh', () => new HttpResponse(null, { status: 401 })));

    await wrapper.get('button').trigger('click');

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('login'));
    expect(router.currentRoute.value.query.redirect).toBe('/dashboard');
  });
});
