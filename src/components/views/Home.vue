<script setup lang="ts">
import { computed, ref } from 'vue';
import { useUiStore } from '../../stores/ui';
import { useAulasStore } from '../../stores/aulas';
import { useCatalogStore } from '../../stores/catalog';
import { useFinanceStore } from '../../stores/finance';
import { alunosPresentes, dataHojeISO, formatDate, formatarMoeda, monthLabel } from '../../lib/helpers';
import { ratearRecebido } from '../../lib/financial';
import type { Aula, MonthRef } from '../../types/domain';

const ui = useUiStore();
const aulasStore = useAulasStore();
const catalog = useCatalogStore();
const finance = useFinanceStore();
const mesSelecionado = ref(dataHojeISO().slice(0, 7));

const homeRef = computed<MonthRef>(() => ({
  year: Number(mesSelecionado.value.slice(0, 4)),
  month: Number(mesSelecionado.value.slice(5, 7)) - 1,
}));
const mesLabel = computed(() => monthLabel(homeRef.value));
const aulasMes = computed(() => aulasStore.aulasSorted.filter(aula => aula.data.slice(0, 7) === mesSelecionado.value));
const previsto = computed(() => aulasMes.value.reduce((total, aula) => total + aulasStore.valorAula(aula), 0));
const recebido = computed(() => aulasMes.value.reduce((total, aula) => total + finance.recebidoAula(aula), 0));
const aReceber = computed(() => aulasMes.value.reduce((total, aula) => total + finance.saldoAula(aula), 0));
const presencas = computed(() => aulasMes.value.reduce((total, aula) => total + alunosPresentes(aula), 0));

const professoresMes = computed(() => {
  const mapa = new Map<string, { professorId: string; nome: string; aulas: number; peso: number; devido: number }>();
  for (const aula of aulasMes.value) {
    const rateio = ratearRecebido(aula, finance.recebidoAula(aula));
    for (const professor of aula.professores) {
      const parte = rateio.find(item => item.professorId === professor.professorId);
      const nome = professor.professorNome || catalog.getProfNome(professor.professorId);
      const atual = mapa.get(professor.professorId) ?? { professorId: professor.professorId, nome, aulas: 0, peso: 0, devido: 0 };
      atual.aulas++;
      atual.peso += professor.pesoAplicado;
      atual.devido += parte?.valor ?? 0;
      mapa.set(professor.professorId, atual);
    }
  }
  for (const repasse of finance.repasses.filter(item => item.mesReferencia === mesSelecionado.value)) {
    if (!mapa.has(repasse.professorId)) {
      mapa.set(repasse.professorId, { professorId: repasse.professorId, nome: repasse.professorNome, aulas: 0, peso: 0, devido: 0 });
    }
  }
  return [...mapa.values()].map(professor => {
    const pago = finance.repasses
      .filter(repasse => repasse.mesReferencia === mesSelecionado.value && repasse.professorId === professor.professorId)
      .reduce((total, repasse) => total + repasse.valor, 0);
    return { ...professor, pago, pendente: Math.max(0, professor.devido - pago) };
  }).sort((a, b) => b.pendente - a.pendente || a.nome.localeCompare(b.nome));
});

function nomeProfessor(aula: Aula, professorId: string): string {
  return aula.professores.find(item => item.professorId === professorId)?.professorNome || catalog.getProfNome(professorId);
}
function nomeAluno(aula: Aula, alunoId: string): string {
  return aula.alunos.find(item => item.alunoId === alunoId)?.alunoNome || catalog.getAlunoNome(alunoId);
}
function editar(aula: Aula): void {
  aulasStore.editarAula(aula);
  ui.modals.aula = true;
}
function excluir(aula: Aula): void {
  if (finance.recebeuAlgoNaAula(aula.id)) {
    ui.showToast('Estorne os recebimentos desta aula antes de excluí-la.');
    return;
  }
  ui.askConfirm(async () => {
    try {
      await aulasStore.delAula(aula.id);
      ui.showToast('Aula removida.');
    } catch (error) {
      ui.showToast(error instanceof Error ? error.message : 'Erro ao excluir aula.');
    }
  }, { title: 'Excluir aula?', message: 'A exclusão não pode ser desfeita.', confirmLabel: 'Excluir' });
}
function abrirNovaAula(): void {
  aulasStore.openNovaAula();
  ui.modals.aula = true;
}
function navegarMes(deslocamento: number): void {
  const [ano, mes] = mesSelecionado.value.split('-').map(Number);
  const proximo = new Date(ano, mes - 1 + deslocamento, 1);
  mesSelecionado.value = `${proximo.getFullYear()}-${String(proximo.getMonth() + 1).padStart(2, '0')}`;
}
function registrarRepasse(professor: typeof professoresMes.value[number]): void {
  ui.abrirRepasse({
    professorId: professor.professorId,
    professorNome: professor.nome,
    mesReferencia: mesSelecionado.value,
    pendente: professor.pendente,
  });
}
</script>

<template>
  <div class="main-view">
    <div class="section-header">
      <div class="section-title">Início</div>
    </div>
    <div class="mes-nav mb-2" aria-label="Navegação por mês">
      <button class="mes-btn" type="button" aria-label="Mês anterior" @click="navegarMes(-1)">
        <i class="bi bi-chevron-left"></i>
      </button>
      <div class="mes-label" aria-live="polite">{{ mesLabel }}</div>
      <button class="mes-btn" type="button" aria-label="Próximo mês" @click="navegarMes(1)">
        <i class="bi bi-chevron-right"></i>
      </button>
    </div>

    <div class="stat-row">
      <div class="stat-mini"><div class="sv">{{ presencas }}</div><div class="sl">Presenças</div></div>
      <div class="stat-mini"><div class="sv">{{ aulasMes.length }}</div><div class="sl">Aulas</div></div>
    </div>
    <div class="d-flex flex-wrap gap-2 mb-4">
      <div class="total-box flex-fill mb-0">
        <div><div style="font-size:.7rem;color:#aaa;text-transform:uppercase">Previsto</div><div class="t-valor">{{ formatarMoeda(previsto) }}</div></div>
      </div>
      <div class="total-box flex-fill mb-0">
        <div><div style="font-size:.7rem;color:#aaa;text-transform:uppercase">Recebido</div><div class="t-valor text-success">{{ formatarMoeda(recebido) }}</div></div>
      </div>
      <div class="total-box flex-fill mb-0">
        <div><div style="font-size:.7rem;color:#aaa;text-transform:uppercase">A receber</div><div class="t-valor text-danger">{{ formatarMoeda(aReceber) }}</div></div>
      </div>
    </div>

    <div class="section-header">
      <div class="section-title" style="font-size:1.05rem">Pagamento por professor</div>
    </div>
    <div v-if="professoresMes.length === 0" class="empty-state p-3 mb-3">Nenhum pagamento de professor neste mês.</div>
    <div v-for="professor in professoresMes" :key="professor.professorId" class="card mb-2">
      <div class="card-body d-flex align-items-center gap-2">
        <div class="avatar">{{ professor.nome[0] }}</div>
        <div class="flex-fill">
          <strong>{{ professor.nome }}</strong>
          <div class="small text-muted">{{ professor.aulas }} aula(s) · peso total {{ professor.peso.toFixed(2) }}</div>
          <div class="small">Devido {{ formatarMoeda(professor.devido) }} · pago {{ formatarMoeda(professor.pago) }}</div>
        </div>
        <div class="text-end">
          <strong :class="professor.pendente > 0 ? 'text-danger' : 'text-success'">{{ formatarMoeda(professor.pendente) }}</strong>
          <div class="small text-muted">pendente</div>
        </div>
        <button class="btn btn-sm btn-outline-secondary" @click="registrarRepasse(professor)">Repassar</button>
      </div>
    </div>

    <div class="section-header mt-4">
      <div class="section-title" style="font-size:1.05rem">Aulas do mês</div>
      <button class="btn-gold" @click="abrirNovaAula"><i class="bi bi-plus-lg"></i> Nova aula</button>
    </div>
    <div v-if="aulasMes.length === 0" class="empty-state"><i class="bi bi-journal-x"></i> Nenhuma aula neste mês.</div>
    <div v-for="aula in aulasMes" :key="aula.id" class="card aula-card mb-2">
      <div class="card-header aula-card-header">
        <div>
          <div class="aula-date">{{ formatDate(aula.data) }} · {{ aula.nucleoNome || catalog.getNucleoNome(aula.nucleoId) }}</div>
          <div class="aula-stat">{{ alunosPresentes(aula) }} aluno(s) presente(s)</div>
        </div>
        <div class="d-flex align-items-center gap-1">
          <button class="btn-icon" title="Editar" @click="editar(aula)"><i class="bi bi-pencil"></i></button>
          <button class="btn-icon text-danger" title="Excluir" @click="excluir(aula)"><i class="bi bi-trash"></i></button>
        </div>
      </div>
      <div class="card-body aula-card-body">
        <div>Previsto {{ formatarMoeda(aulasStore.valorAula(aula)) }} · recebido {{ formatarMoeda(finance.recebidoAula(aula)) }}</div>
        <div v-for="parte in ratearRecebido(aula, finance.recebidoAula(aula))" :key="parte.professorId" class="aula-stat">
          {{ nomeProfessor(aula, parte.professorId) }}: {{ formatarMoeda(parte.valor) }}
        </div>
        <div class="aula-stat">{{ aula.alunos.filter(aluno => aluno.presente).map(aluno => nomeAluno(aula, aluno.alunoId)).join(', ') }}</div>
      </div>
    </div>

    <div class="d-flex gap-2 mt-4">
      <button class="btn btn-outline-secondary flex-fill" @click="ui.view = 'aulas'">Ver aulas</button>
      <button class="btn btn-outline-secondary flex-fill" @click="ui.view = 'financeiro'">Financeiro</button>
    </div>
  </div>
</template>
