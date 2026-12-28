<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useUiStore } from '../../stores/ui';
import { useFinanceStore } from '../../stores/finance';
import { dataHojeISO, formatarMoeda } from '../../lib/helpers';

const ui = useUiStore();
const finance = useFinanceStore();
const valor = ref(0);
const data = ref(dataHojeISO());
const mesReferencia = ref('');
const salvando = ref(false);
const pendenteReferencia = computed(() => {
  const target = ui.repasseTarget;
  if (!target) return 0;
  return target.pendenciasPorMes?.[mesReferencia.value] ?? target.pendente;
});

watch(() => [ui.modals.repasse, ui.repasseTarget] as const, ([aberto, target]) => {
  if (!aberto || !target) return;
  valor.value = Math.max(0, target.pendente);
  data.value = dataHojeISO();
  mesReferencia.value = target.mesReferencia;
});
watch(mesReferencia, () => {
  if (ui.repasseTarget) valor.value = Math.max(0, pendenteReferencia.value);
});

async function salvar(): Promise<void> {
  const target = ui.repasseTarget;
  if (!target || salvando.value) return;
  salvando.value = true;
  try {
    const resultado = await finance.registrarRepasse({
      professorId: target.professorId,
      professorNome: target.professorNome,
      valor: valor.value,
      data: data.value,
      mesReferencia: mesReferencia.value,
    });
    if (!resultado.ok) {
      ui.showToast(resultado.msg ?? 'Não foi possível registrar o repasse.');
      return;
    }
    ui.modals.repasse = false;
    ui.showToast('Repasse registrado.');
  } catch (error) {
    ui.showToast(error instanceof Error ? error.message : 'Erro ao registrar repasse.');
  } finally {
    salvando.value = false;
  }
}

function registrar(): void {
  const target = ui.repasseTarget;
  if (!target) return;
  if (valor.value > pendenteReferencia.value) {
    ui.askConfirm(salvar, {
      title: 'Repasse acima do pendente',
      message: `O valor supera o saldo pendente de ${formatarMoeda(pendenteReferencia.value)} no mês de referência. Deseja registrar mesmo assim?`,
      confirmLabel: 'Registrar',
      danger: false,
    });
    return;
  }
  void salvar();
}
</script>

<template>
  <div v-if="ui.modals.repasse && ui.repasseTarget" class="modal-backdrop-custom modal" @click.self="ui.modals.repasse = false">
    <div class="modal-sheet modal-content">
      <div class="modal-handle"></div>
      <div class="modal-header">
        <div class="modal-title"><i class="bi bi-cash-stack"></i> Repasse para {{ ui.repasseTarget.professorNome }}</div>
      </div>
      <div class="modal-body">
        <div class="mb-3" style="font-size:.82rem;color:var(--text-muted)">
          Pendente no mês de referência: <strong class="text-danger">{{ formatarMoeda(pendenteReferencia) }}</strong>
        </div>
        <div class="mb-3">
          <label class="form-label">Valor pago</label>
          <input v-model.number="valor" class="form-control" type="number" min="0.01" step="0.01" />
        </div>
        <div class="row g-2">
          <div class="col-6">
            <label class="form-label">Data do pagamento</label>
            <input v-model="data" class="form-control" type="date" />
          </div>
          <div class="col-6">
            <label class="form-label">Mês de referência</label>
            <input v-model="mesReferencia" class="form-control" type="month" />
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <div class="d-flex gap-2 w-100">
          <button class="btn btn-outline-secondary flex-fill" :disabled="salvando" @click="ui.modals.repasse = false">Cancelar</button>
          <button class="btn-gold flex-fill justify-content-center" :disabled="salvando" @click="registrar">
            <i class="bi bi-check-lg"></i> {{ salvando ? 'Registrando...' : 'Registrar repasse' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
