<script setup lang="ts">
import { RouterView, useRoute } from 'vue-router';
import { useAuthStore } from '@/stores/auth.store';

const auth = useAuthStore();
const route = useRoute();
</script>

<template>
  <main v-if="route.meta.requiresAuth && !auth.isAuthenticated" class="mx-auto mt-16 max-w-xl p-8">
    <p v-if="auth.status === 'loading'" class="text-slate-500">Loading session…</p>
    <template v-else-if="auth.status === 'unreachable'">
      <p class="mb-6 text-slate-600">Can't reach the server. Try again in a moment.</p>
      <button
        type="button"
        class="rounded-md bg-slate-800 px-4 py-2 font-semibold text-white"
        @click="auth.bootstrap()"
      >
        Retry
      </button>
    </template>
  </main>
  <RouterView v-else />
</template>
