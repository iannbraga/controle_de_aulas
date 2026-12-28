<script setup lang="ts">
import { useUiStore } from '../../stores/ui';
import { useCatalogStore } from '../../stores/catalog';

const ui = useUiStore();
const catalog = useCatalogStore();

function normalizarTelefone(event: Event): void {
  const input = event.target as HTMLInputElement;
  input.value = input.value.replace(/\D/g, '');
  ui.formResp.telefone = input.value;
}

async function salvar(): Promise<void> {
  if (!ui.formResp.nome.trim()) {
    ui.showToast('Informe o nome do responsável.');
    return;
  }
  try {
    await catalog.salvarResp({ ...ui.formResp, nome: ui.formResp.nome.trim(), telefone: ui.formResp.telefone.replace(/\D/g, '') });
    ui.modals.resp = false;
    ui.showToast('Responsável salvo!');
  } catch {
    ui.showToast('Erro ao salvar responsável.');
  }
}
</script>

<template>
  <div class="modal-backdrop-custom modal" v-if="ui.modals.resp" @click.self="ui.modals.resp = false">
    <div class="modal-sheet modal-content">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <div class="modal-title"><i class="bi bi-person-badge-fill"></i> {{ ui.formResp.id ? 'Editar' : 'Novo' }} Responsável</div>
      </div>
      <div class="modal-body">
        <div class="mb-3">
          <label class="form-label">Nome</label>
          <input v-model="ui.formResp.nome" class="form-control" placeholder="Nome completo" />
        </div>
        <div class="mb-3">
          <label class="form-label">Parentesco</label>
          <select v-model="ui.formResp.parentesco" class="form-select">
            <option value="pai">Pai</option>
            <option value="mae">Mãe</option>
            <option value="responsavel">Responsável</option>
            <option value="avo">Avô/Avó</option>
            <option value="outro">Outro</option>
          </select>
        </div>
        <div class="mb-3">
          <label class="form-label">Telefone de WhatsApp</label>
          <input :value="ui.formResp.telefone" class="form-control" placeholder="63999999999" type="tel" inputmode="numeric" @input="normalizarTelefone" />
          <div class="form-text">Digite apenas números com DDD. O código do Brasil será acrescentado ao abrir o WhatsApp.</div>
        </div>
        <div class="mb-3">
          <label class="form-label">E-mail (opcional)</label>
          <input v-model="ui.formResp.email" class="form-control" placeholder="email@exemplo.com" type="email" />
        </div>
        <div class="mb-3">
          <label class="form-label">Observações</label>
          <textarea v-model="ui.formResp.observacoes" class="form-control" rows="2"></textarea>
        </div>
        <div class="mb-3 form-check form-switch">
          <input id="respAtivo" v-model="ui.formResp.ativo" class="form-check-input" type="checkbox" />
          <label class="form-check-label" for="respAtivo">Ativo</label>
        </div>
      </div>
      <div class="modal-footer">
        <div class="d-flex gap-2">
          <button class="btn btn-outline-secondary flex-fill" @click="ui.modals.resp = false">Cancelar</button>
          <button class="btn-gold flex-fill justify-content-center" @click="salvar"><i class="bi bi-check-lg"></i> Salvar</button>
        </div>
      </div>
    </div>
  </div>
</template>
