<script setup lang="ts">
import { onMounted, watch } from 'vue';
import { useAuthStore } from './stores/auth';
import { useSyncStore } from './stores/sync';
import { useUiStore } from './stores/ui';
import { useAulasStore } from './stores/aulas';
import { useSettingsStore } from './stores/settings';

import Login from './components/Login.vue';

import Topbar from './components/common/Topbar.vue';
import Toast from './components/common/Toast.vue';
import ConfirmDialog from './components/common/ConfirmDialog.vue';
import BottomNav from './components/common/BottomNav.vue';

import Home from './components/views/Home.vue';
import Aulas from './components/views/Aulas.vue';
import Pendencias from './components/views/Pendencias.vue';
import Cadastros from './components/views/Cadastros.vue';
import Financeiro from './components/views/Financeiro.vue';

import ModalResponsavel from './components/modals/ModalResponsavel.vue';
import ModalProfessor from './components/modals/ModalProfessor.vue';
import ModalAluno from './components/modals/ModalAluno.vue';
import ModalNucleo from './components/modals/ModalNucleo.vue';
import ModalAula from './components/modals/ModalAula.vue';
import ModalFinanceiroAula from './components/modals/ModalFinanceiroAula.vue';
import ModalDados from './components/modals/ModalDados.vue';
import ModalCompartilhar from './components/modals/ModalCompartilhar.vue';
import ModalWhatsResp from './components/modals/ModalWhatsResp.vue';
import ModalReceber from './components/modals/ModalReceber.vue';
import ModalRepasse from './components/modals/ModalRepasse.vue';

const auth = useAuthStore();
const sync = useSyncStore();
const ui = useUiStore();
const aulasStore = useAulasStore();
const settings = useSettingsStore();

onMounted(() => { auth.init(); settings.fetch(); });

watch(() => auth.user, (user, prevUser) => {
  if (user && user.id !== prevUser?.id) {
    sync.bootstrap();
  } else if (!user) {
    sync.reset();
  }
}, { immediate: false });
</script>

<template>
  <div id="app-shell">
    <template v-if="!auth.ready">
      <div class="sync-screen">
        <div class="spinner-border" role="status"></div>
      </div>
    </template>

    <template v-else-if="!auth.user">
      <Login />
    </template>

    <template v-else-if="sync.status !== 'ready'">
      <div class="sync-screen">
        <div class="spinner-border" role="status"></div>
        <div v-if="sync.status === 'migrating'">Migrando seus dados antigos para a nuvem...</div>
        <div v-else-if="sync.status === 'checking'">Verificando seus dados...</div>
        <div v-else-if="sync.status === 'loading'">Carregando...</div>
        <div v-else-if="sync.status === 'error'" class="text-center" style="color:var(--chess-red);padding:0 24px">
          <i class="bi bi-exclamation-circle-fill"></i> {{ sync.errorMsg }}
          <div class="mt-2"><button class="btn btn-outline-secondary btn-sm" @click="sync.bootstrap()">Tentar de novo</button></div>
        </div>
      </div>
    </template>

    <template v-else>
      <div v-if="auth.localMode" class="alert alert-warning text-center py-2 mb-0 rounded-0" role="status">
        Modo de desenvolvimento: os dados ficam salvos somente neste navegador.
      </div>
      <Topbar />
      <Toast />
      <ConfirmDialog />

      <div v-if="sync.migrationSummary" class="toast-container" style="top:56px">
        <div class="toast-msg" style="background:var(--chess-green)">{{ sync.migrationSummary }}</div>
      </div>

      <Home v-if="ui.view === 'home'" />
      <Aulas v-else-if="ui.view === 'aulas'" />
      <Pendencias v-else-if="ui.view === 'pendencias'" />
      <Cadastros v-else-if="ui.view === 'cadastros'" />
      <Financeiro v-else-if="ui.view === 'financeiro'" />

      <ModalResponsavel />
      <ModalProfessor />
      <ModalAluno />
      <ModalNucleo />
      <ModalAula />
      <ModalFinanceiroAula v-if="aulasStore.form" />
      <ModalDados />
      <ModalCompartilhar />
      <ModalWhatsResp />
      <ModalReceber />
      <ModalRepasse />

      <BottomNav />
    </template>
  </div>
</template>
