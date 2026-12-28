<script setup lang="ts">
import { ref } from 'vue';
import { useUiStore } from '../../stores/ui';
import Responsaveis from './Responsaveis.vue';
import Professores from './Professores.vue';
import Alunos from './Alunos.vue';
import Nucleos from './Nucleos.vue';

type CadastroTab = 'professores' | 'alunos' | 'responsaveis' | 'nucleos' | 'config';

const ui = useUiStore();
const tab = ref<CadastroTab>('professores');
const tabs: { id: CadastroTab; label: string }[] = [
  { id: 'professores', label: 'Professores' },
  { id: 'alunos', label: 'Alunos' },
  { id: 'responsaveis', label: 'Responsáveis' },
  { id: 'nucleos', label: 'Núcleos' },
  { id: 'config', label: 'Config' },
];

function selecionarTab(proxima: CadastroTab): void {
  tab.value = proxima;
  if (proxima === 'config') ui.modals.dados = true;
}
</script>

<template>
  <div class="cadastros-view">
    <div class="cadastros-tabs d-flex gap-2 overflow-auto" role="tablist" aria-label="Abas de cadastros">
      <button
        v-for="item in tabs"
        :key="item.id"
        class="btn btn-sm"
        :class="tab === item.id ? 'btn-gold' : 'btn-outline-secondary'"
        role="tab"
        :aria-selected="tab === item.id"
        @click="selecionarTab(item.id)"
      >
        {{ item.label }}
      </button>
    </div>
    <div class="cadastros-content">
      <Responsaveis v-if="tab === 'responsaveis'" />
      <Professores v-else-if="tab === 'professores'" />
      <Alunos v-else-if="tab === 'alunos'" />
      <Nucleos v-else-if="tab === 'nucleos'" />
      <div v-else class="card">
        <div class="card-body d-flex align-items-center gap-3">
          <i class="bi bi-database-fill" style="font-size:1.5rem;color:var(--chess-gold)"></i>
          <div class="flex-fill">
            <strong>Configuração e dados</strong>
            <div class="small text-muted">Chave Pix, backup, dados de exemplo e limpeza dos dados.</div>
          </div>
          <button class="btn-gold" @click="ui.modals.dados = true">Abrir</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cadastros-view {
  max-width: 540px;
  min-width: 0;
  width: 100%;
  margin: 0 auto;
  padding: calc(72px + var(--safe-top)) 0 calc(84px + var(--safe-bottom));
}

.cadastros-tabs {
  padding: 0 14px;
}

.cadastros-content :deep(.main-view) {
  max-width: none;
  margin: 0;
  padding: 16px 14px 0;
}
</style>
