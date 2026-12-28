<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useUiStore } from '../../stores/ui';
import { useAulasStore } from '../../stores/aulas';
import { useFinanceStore } from '../../stores/finance';
import { dataHojeISO, formatDate, formatarMoeda, monthLabel } from '../../lib/helpers';
import type { FormaRecebimento } from '../../types/domain';

const ui = useUiStore();
const aulasStore = useAulasStore();
const finance = useFinanceStore();
const valor = ref(0);
const data = ref(dataHojeISO());
const forma = ref<FormaRecebimento>('pix');
const salvando = ref(false);

const target = computed(() => ui.recebimentoTarget);
const aulasDoMes = computed(() => {
  if (!target.value) return [];
  return aulasStore.aulas.filter(aula => aula.data.slice(0, 7) === target.value!.mesReferencia);
});
const saldoPendente = computed(() => {
  if (!target.value) return 0;
  return aulasDoMes.value.reduce((total, aula) => {
    const aluno = aula.alunos.find(item => item.alunoId === target.value!.alunoId && item.presente);
    return total + (aluno ? finance.saldoAlunoAula(aluno.alunoId, aula.id, aluno.valorPago) : 0);
  }, 0);
});
const aulasComSaldo = computed(() => aulasDoMes.value
  .map(aula => {
    const aluno = aula.alunos.find(item => item.alunoId === target.value?.alunoId && item.presente);
    return aluno ? { aula, saldo: finance.saldoAlunoAula(aluno.alunoId, aula.id, aluno.valorPago) } : null;
  })
  .filter((item): item is NonNullable<typeof item> => !!item && item.saldo > 0)
  .sort((a, b) => a.aula.data.localeCompare(b.aula.data)));

watch(() => [ui.modals.receber, ui.recebimentoTarget] as const, ([aberto, novoTarget]) => {
  if (!aberto || !novoTarget) return;
  valor.value = saldoPendente.value;
  data.value = dataHojeISO();
  forma.value = 'pix';
});

async function registrar(): Promise<void> {
  if (!target.value || salvando.value) return;
  salvando.value = true;
  try {
    const resultado = await finance.registrarRecebimento(
      target.value.alunoId,
      target.value.alunoNome,
      aulasStore.aulas,
      target.value.mesReferencia,
      valor.value,
      data.value,
      forma.value,
    );
    if (!resultado.ok) {
      ui.showToast(resultado.msg ?? 'Não foi possível registrar o recebimento.');
      return;
    }
    ui.modals.receber = false;
    ui.showToast('Recebimento registrado.');
  } catch (error) {
    ui.showToast(error instanceof Error ? error.message : 'Erro ao registrar recebimento.');
  } finally {
    salvando.value = false;
  }
}
</script>

<template>
  <div v-if="ui.modals.receber && target" class="modal-backdrop-custom modal" @click.self="ui.modals.receber = false">
    <div class="modal-sheet modal-content">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <div class="modal-title"><i class="bi bi-cash-coin"></i> Receber de {{ target.alunoNome }}</div>
      </div>
      <div class="modal-body">
        <div class="mb-3" style="font-size:.82rem;color:var(--text-muted)">
          {{ monthLabel({ year: Number(target.mesReferencia.slice(0, 4)), month: Number(target.mesReferencia.slice(5, 7)) - 1 }) }}
          · Saldo: <strong class="text-danger">{{ formatarMoeda(saldoPendente) }}</strong>
        </div>
        <div v-for="item in aulasComSaldo" :key="item.aula.id" class="d-flex justify-content-between py-2" style="border-bottom:1px solid var(--border);font-size:.8rem">
          <span>{{ formatDate(item.aula.data) }}</span>
          <span>{{ formatarMoeda(item.saldo) }}</span>
        </div>
        <div class="mb-3 mt-3">
          <label class="form-label">Valor recebido</label>
          <input v-model.number="valor" class="form-control" type="number" min="0.01" step="0.01" :max="saldoPendente" />
        </div>
        <div class="row g-2">
          <div class="col-6">
            <label class="form-label">Data</label>
            <input v-model="data" class="form-control" type="date" />
          </div>
          <div class="col-6">
            <label class="form-label">Forma</label>
            <select v-model="forma" class="form-select">
              <option value="pix">Pix</option>
              <option value="dinheiro">Dinheiro</option>
              <option value="outro">Outro</option>
            </select>
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <div class="d-flex gap-2 w-100">
          <button class="btn btn-outline-secondary flex-fill" :disabled="salvando" @click="ui.modals.receber = false">Cancelar</button>
          <button class="btn-gold flex-fill justify-content-center" :disabled="salvando || saldoPendente <= 0" @click="registrar">
            <i class="bi bi-check-lg"></i> {{ salvando ? 'Registrando...' : 'Registrar recebimento' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
