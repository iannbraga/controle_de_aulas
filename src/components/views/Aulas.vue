<script setup lang="ts">
import { computed, ref } from 'vue';
import { useUiStore } from '../../stores/ui';
import { useAulasStore } from '../../stores/aulas';
import { useCatalogStore } from '../../stores/catalog';
import { useFinanceStore } from '../../stores/finance';
import { alunosPresentes, formatDate, formatarMoeda, monthLabel } from '../../lib/helpers';
import { ratearRecebido } from '../../lib/financial';
import type { Aula, MonthRef } from '../../types/domain';

const ui = useUiStore();
const aulasStore = useAulasStore();
const catalog = useCatalogStore();
const finance = useFinanceStore();
const busca = ref('');

const aulasFiltradas = computed(() => {
  const termo = busca.value.trim().toLocaleLowerCase('pt-BR');
  if (!termo) return aulasStore.aulasSorted;
  return aulasStore.aulasSorted.filter(aula => {
    const texto = [
      aula.data,
      formatDate(aula.data),
      aula.nucleoNome || catalog.getNucleoNome(aula.nucleoId),
      aula.observacoes,
      ...aula.professores.map(professor => professor.professorNome || catalog.getProfNome(professor.professorId)),
      ...aula.alunos.filter(aluno => aluno.presente).map(aluno => aluno.alunoNome || catalog.getAlunoNome(aluno.alunoId)),
    ].join(' ').toLocaleLowerCase('pt-BR');
    return texto.includes(termo);
  });
});

const gruposMes = computed(() => {
  const grupos = new Map<string, Aula[]>();
  for (const aula of aulasFiltradas.value) {
    const chave = aula.data.slice(0, 7);
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave)!.push(aula);
  }
  return [...grupos.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([chave, aulas]) => {
    const [year, month] = chave.split('-').map(Number);
    const mes: MonthRef = { year, month: month - 1 };
    const previsto = aulas.reduce((total, aula) => total + aulasStore.valorAula(aula), 0);
    const recebido = aulas.reduce((total, aula) => total + finance.recebidoAula(aula), 0);
    return {
      chave,
      label: monthLabel(mes),
      aulas,
      previsto,
      recebido,
      pendente: aulas.reduce((total, aula) => total + finance.saldoAula(aula), 0),
      presencas: aulas.reduce((total, aula) => total + alunosPresentes(aula), 0),
    };
  });
});

function nomeProfessor(aula: Aula, professorId: string): string {
  const professor = aula.professores.find(item => item.professorId === professorId);
  return professor?.professorNome || catalog.getProfNome(professorId);
}
function nomeAluno(aula: Aula, alunoId: string): string {
  const aluno = aula.alunos.find(item => item.alunoId === alunoId);
  return aluno?.alunoNome || catalog.getAlunoNome(alunoId);
}
function abrirNovaAula(): void {
  aulasStore.openNovaAula();
  ui.modals.aula = true;
}
function editarAula(aula: Aula): void {
  aulasStore.editarAula(aula);
  ui.modals.aula = true;
}
function abrirFinanceiro(aula: Aula): void {
  aulasStore.openFinanceiro(aula);
  ui.modals.financeiro = true;
}
async function compartilharAula(aula: Aula): Promise<void> {
  const recebido = finance.recebidoAula(aula);
  const professores = ratearRecebido(aula, recebido);
  const presentes = aula.alunos.filter(aluno => aluno.presente);
  const linhas = [
    `Aula ${formatDate(aula.data)} — ${aula.nucleoNome || catalog.getNucleoNome(aula.nucleoId)}`,
    `Presentes: ${presentes.map(aluno => nomeAluno(aula, aluno.alunoId)).join(', ') || 'nenhum'}`,
    `Previsto: ${formatarMoeda(aulasStore.valorAula(aula))}`,
    `Recebido: ${formatarMoeda(recebido)}`,
    'Pagamento dos professores:',
    ...professores.map(professor => `  ${nomeProfessor(aula, professor.professorId)} (peso ${professor.peso}): ${formatarMoeda(professor.valor)}`),
  ];
  try {
    await navigator.clipboard.writeText(linhas.join('\n'));
    ui.showToast('Resumo da aula copiado!');
  } catch {
    ui.showToast('Não foi possível copiar o resumo.');
  }
}
function excluirAula(aula: Aula): void {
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
</script>

<template>
  <div class="main-view">
    <div class="section-header">
      <div class="section-title">Aulas</div>
      <button class="btn-gold" @click="abrirNovaAula"><i class="bi bi-plus-lg"></i> Nova aula</button>
    </div>
    <div class="mb-3">
      <input v-model="busca" class="form-control" type="search" placeholder="Buscar núcleo, professor, data ou observação" />
    </div>
    <div v-if="gruposMes.length === 0" class="empty-state"><i class="bi bi-journal-x"></i> Nenhuma aula encontrada.</div>
    <section v-for="grupo in gruposMes" :key="grupo.chave" class="mb-4">
      <div class="nucleo-group-header flex-wrap">
        <strong>{{ grupo.label }}</strong>
        <span>{{ grupo.aulas.length }} aula(s) · {{ grupo.presencas }} presença(s)</span>
        <span class="ms-auto text-end">Previsto {{ formatarMoeda(grupo.previsto) }} · Recebido {{ formatarMoeda(grupo.recebido) }} · A receber {{ formatarMoeda(grupo.pendente) }}</span>
      </div>
      <div v-for="aula in grupo.aulas" :key="aula.id" class="card aula-card mb-2 mt-0">
        <div class="card-header aula-card-header">
          <div>
            <div class="aula-date">{{ formatDate(aula.data) }} · {{ aula.nucleoNome || catalog.getNucleoNome(aula.nucleoId) }}</div>
            <div class="aula-stat">{{ alunosPresentes(aula) }}/{{ aula.alunos.length }} presentes · {{ aulasStore.contarPendenciasAula(aula) }} pendência(s)</div>
          </div>
          <div class="d-flex align-items-center gap-2">
            <button class="btn-icon" @click="abrirFinanceiro(aula)" title="Ver rateio"><i class="bi bi-pie-chart-fill"></i></button>
            <button class="btn-icon" @click="editarAula(aula)" title="Editar"><i class="bi bi-pencil"></i></button>
            <button class="btn-icon" @click="compartilharAula(aula)" title="Copiar resumo"><i class="bi bi-share"></i></button>
            <button class="btn-icon text-danger" @click="excluirAula(aula)" title="Excluir"><i class="bi bi-trash"></i></button>
          </div>
        </div>
        <div class="card-body aula-card-body">
          <div v-if="aula.observacoes" class="aula-stat mb-1"><i class="bi bi-chat-left-text"></i> {{ aula.observacoes }}</div>
          <div class="d-flex flex-wrap gap-3 mb-2">
            <span>Previsto <strong>{{ formatarMoeda(aulasStore.valorAula(aula)) }}</strong></span>
            <span>Recebido <strong class="text-success">{{ formatarMoeda(finance.recebidoAula(aula)) }}</strong></span>
            <span>A receber <strong class="text-danger">{{ formatarMoeda(finance.saldoAula(aula)) }}</strong></span>
          </div>
          <div class="aula-stat mb-1"><i class="bi bi-people-fill"></i> Professores:</div>
          <div v-for="parte in ratearRecebido(aula, finance.recebidoAula(aula))" :key="parte.professorId" class="aula-stat">
            {{ nomeProfessor(aula, parte.professorId) }} · peso {{ parte.peso }} · {{ formatarMoeda(parte.valor) }}
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
