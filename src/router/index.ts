import { watch } from 'vue';
import { createRouter, createWebHistory, type Router, type RouterHistory } from 'vue-router';
import { useAuthStore } from '@/stores/auth.store';

declare module 'vue-router' {
  interface RouteMeta {
    requiresAuth?: boolean;
  }
}

/**
 * Factory instead of a singleton so tests can inject a memory history.
 * The app (main.ts) calls it with the default web history.
 */
export function createAppRouter(history: RouterHistory = createWebHistory()): Router {
  const router = createRouter({
    history,
    routes: [
      { path: '/', name: 'home', component: () => import('@/views/home.view.vue') },
      { path: '/login', name: 'login', component: () => import('@/views/login.view.vue') },
      {
        path: '/dashboard',
        name: 'dashboard',
        component: () => import('@/views/dashboard.view.vue'),
        meta: { requiresAuth: true },
      },
      {
        path: '/:pathMatch(.*)*',
        name: 'not-found',
        component: () => import('@/views/not-found.view.vue'),
      },
    ],
  });

  const auth = useAuthStore();

  router.beforeEach(async (to) => {
    if (!to.meta.requiresAuth) {
      return true;
    }

    // Lazy session bootstrap: first guarded navigation after a reload tries
    // to restore the session from the persisted refresh token.
    if (auth.status === 'idle' || auth.status === 'unreachable') {
      await auth.bootstrap();
    }

    // Not a sign-out: app.vue offers a retry in place of the page.
    if (auth.status === 'unreachable') {
      return true;
    }

    if (!auth.isAuthenticated) {
      return { name: 'login', query: { redirect: to.fullPath } };
    }
    return true;
  });

  // Guards only run on navigation, so leave a protected route when its session ends.
  watch(
    () => auth.status,
    (status) => {
      const { meta, fullPath } = router.currentRoute.value;
      if (status === 'unauthenticated' && meta.requiresAuth) {
        router.replace({ name: 'login', query: { redirect: fullPath } });
      }
    },
  );

  return router;
}
