<script setup lang="ts">
import { computed, ref } from 'vue';
import { useAulasStore } from '../../stores/aulas';
import { useCatalogStore } from '../../stores/catalog';
import { useFinanceStore } from '../../stores/finance';
import { useSettingsStore } from '../../stores/settings';
import { useUiStore } from '../../stores/ui';
import { alunosPresentes, formatDate, formatarMoeda, monthLabel } from '../../lib/helpers';
import { ratearRecebido } from '../../lib/financial';
import type { Aula, Backup } from '../../types/domain';

const aulasStore = useAulasStore();
const catalog = useCatalogStore();
const finance = useFinanceStore();
const settings = useSettingsStore();
const ui = useUiStore();

function dataMes(offset: number): { inicio: string; fim: string } {
  const date = new Date();
  date.setDate(1);
  date.setMonth(date.getMonth() + offset);
  const inicio = new Date(date.getFullYear(), date.getMonth(), 1);
  const fim = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  const formatar = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  return { inicio: formatar(inicio), fim: formatar(fim) };
}

const inicio = ref(dataMes(0).inicio);
const fim = ref(dataMes(0).fim);
const dataInvalida = computed(() => !inicio.value || !fim.value || inicio.value > fim.value);
const aulasPeriodo = computed(() => dataInvalida.value ? [] : aulasStore.aulasSorted.filter(aula => aula.data >= inicio.value && aula.data <= fim.value));
const mesesNoPeriodo = computed(() => [...new Set(aulasPeriodo.value.map(aula => aula.data.slice(0, 7)))].sort((a, b) => b.localeCompare(a)));
const previsto = computed(() => aulasPeriodo.value.reduce((total, aula) => total + aulasStore.valorAula(aula), 0));
const recebido = computed(() => aulasPeriodo.value.reduce((total, aula) => total + finance.recebidoAula(aula), 0));
const aReceber = computed(() => aulasPeriodo.value.reduce((total, aula) => total + finance.saldoAula(aula), 0));
const presencas = computed(() => aulasPeriodo.value.reduce((total, aula) => total + alunosPresentes(aula), 0));

function nomeMes(chave: string): string {
  const [year, month] = chave.split('-').map(Number);
  return monthLabel({ year, month: month - 1 });
}
function mesNoPeriodo(chave: string): boolean {
  return !dataInvalida.value && chave >= inicio.value.slice(0, 7) && chave <= fim.value.slice(0, 7);
}
const resumoMensal = computed(() => mesesNoPeriodo.value.map(chave => {
  const aulas = aulasPeriodo.value.filter(aula => aula.data.slice(0, 7) === chave);
  const totalPrevisto = aulas.reduce((total, aula) => total + aulasStore.valorAula(aula), 0);
  const totalRecebido = aulas.reduce((total, aula) => total + finance.recebidoAula(aula), 0);
  return {
    chave,
    label: nomeMes(chave),
    aulas: aulas.length,
    presencas: aulas.reduce((total, aula) => total + alunosPresentes(aula), 0),
    previsto: totalPrevisto,
    recebido: totalRecebido,
    pendente: aulas.reduce((total, aula) => total + finance.saldoAula(aula), 0),
  };
}));

const fechamentoProfessores = computed(() => {
  const mapa = new Map<string, {
    professorId: string;
    nome: string;
    aulas: number;
    peso: number;
    devido: number;
    devidoPorMes: Record<string, number>;
  }>();
  for (const aula of aulasPeriodo.value) {
    const mesReferencia = aula.data.slice(0, 7);
    const rateio = ratearRecebido(aula, finance.recebidoAula(aula));
    for (const professor of aula.professores) {
      const atual = mapa.get(professor.professorId) ?? {
        professorId: professor.professorId,
        nome: professor.professorNome || catalog.getProfNome(professor.professorId),
        aulas: 0,
        peso: 0,
        devido: 0,
        devidoPorMes: {},
      };
      atual.aulas++;
      atual.peso += professor.pesoAplicado;
      const devidoAula = rateio.find(item => item.professorId === professor.professorId)?.valor ?? 0;
      atual.devido += devidoAula;
      atual.devidoPorMes[mesReferencia] = (atual.devidoPorMes[mesReferencia] ?? 0) + devidoAula;
      mapa.set(professor.professorId, atual);
    }
  }
  for (const repasse of finance.repasses.filter(item => mesNoPeriodo(item.mesReferencia))) {
    if (!mapa.has(repasse.professorId)) {
      mapa.set(repasse.professorId, { professorId: repasse.professorId, nome: repasse.professorNome, aulas: 0, peso: 0, devido: 0, devidoPorMes: {} });
    }
  }
  return [...mapa.values()].map(professor => {
    const repasses = finance.repasses.filter(repasse => repasse.professorId === professor.professorId && mesNoPeriodo(repasse.mesReferencia));
    const pago = repasses.reduce((total, repasse) => total + repasse.valor, 0);
    const meses = new Set([...Object.keys(professor.devidoPorMes), ...repasses.map(repasse => repasse.mesReferencia)]);
    const pendenciasPorMes: Record<string, number> = {};
    for (const mes of meses) {
      const pagoMes = repasses.filter(repasse => repasse.mesReferencia === mes).reduce((total, repasse) => total + repasse.valor, 0);
      pendenciasPorMes[mes] = Math.max(0, (professor.devidoPorMes[mes] ?? 0) - pagoMes);
    }
    return {
      ...professor,
      pago,
      pendenciasPorMes,
      pendente: Object.values(pendenciasPorMes).reduce((total, saldo) => total + saldo, 0),
    };
  }).sort((a, b) => b.pendente - a.pendente || a.nome.localeCompare(b.nome));
});

const porNucleo = computed(() => {
  const mapa = new Map<string, { nucleoId: string; nome: string; aulas: number; presencas: number; previsto: number }>();
  for (const aula of aulasPeriodo.value) {
    const chave = aula.nucleoId || '__sem_nucleo__';
    const atual = mapa.get(chave) ?? { nucleoId: chave, nome: aula.nucleoNome || catalog.getNucleoNome(aula.nucleoId), aulas: 0, presencas: 0, previsto: 0 };
    atual.aulas++;
    atual.presencas += alunosPresentes(aula);
    atual.previsto += aulasStore.valorAula(aula);
    mapa.set(chave, atual);
  }
  return [...mapa.values()].sort((a, b) => b.previsto - a.previsto);
});

const gruposRepasses = computed(() => {
  const mapa = new Map<string, typeof finance.repasses>();
  for (const repasse of finance.repasses.filter(item => mesNoPeriodo(item.mesReferencia))) {
    if (!mapa.has(repasse.mesReferencia)) mapa.set(repasse.mesReferencia, []);
    mapa.get(repasse.mesReferencia)!.push(repasse);
  }
  return [...mapa.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([chave, repasses]) => ({
    chave,
    label: nomeMes(chave),
    repasses,
    total: repasses.reduce((total, repasse) => total + repasse.valor, 0),
  }));
});

const textoFechamento = computed(() => {
  const linhas = [
    `Fechamento financeiro — ${formatDate(inicio.value)} a ${formatDate(fim.value)}`,
    `Aulas: ${aulasPeriodo.value.length} · Presenças: ${presencas.value}`,
    `Previsto: ${formatarMoeda(previsto.value)}`,
    `Recebido: ${formatarMoeda(recebido.value)}`,
    `A receber: ${formatarMoeda(aReceber.value)}`,
    '',
    'Professores:',
    ...fechamentoProfessores.value.map(item => `• ${item.nome}: devido ${formatarMoeda(item.devido)} · pago ${formatarMoeda(item.pago)} · pendente ${formatarMoeda(item.pendente)}`),
    '',
    'Núcleos:',
    ...porNucleo.value.map(item => `• ${item.nome}: ${item.aulas} aula(s), ${item.presencas} presença(s) · ${formatarMoeda(item.previsto)}`),
  ];
  if (settings.chavePix.trim()) linhas.push('', `Chave Pix: ${settings.chavePix.trim()}`);
  if (settings.nomeRecebedor.trim()) linhas.push(`Recebedor: ${settings.nomeRecebedor.trim()}`);
  return linhas.join('\n');
});

function filtrarMesAtual(): void {
  const periodo = dataMes(0);
  inicio.value = periodo.inicio;
  fim.value = periodo.fim;
}
function filtrarMesAnterior(): void {
  const periodo = dataMes(-1);
  inicio.value = periodo.inicio;
  fim.value = periodo.fim;
}
function filtrarTodoPeriodo(): void {
  const datas = aulasStore.aulas.map(aula => aula.data).filter(Boolean).sort();
  if (datas.length === 0) {
    filtrarMesAtual();
    return;
  }
  inicio.value = datas[0];
  fim.value = datas[datas.length - 1];
}
function abrirRepasse(professor: typeof fechamentoProfessores.value[number]): void {
  const mesReferencia = fim.value.slice(0, 7);
  ui.abrirRepasse({
    professorId: professor.professorId,
    professorNome: professor.nome,
    mesReferencia,
    pendente: professor.pendenciasPorMes[mesReferencia] ?? 0,
    pendenciasPorMes: professor.pendenciasPorMes,
  });
}
function excluirRepasse(id: string): void {
  ui.askConfirm(async () => {
    try {
      await finance.excluirRepasse(id);
      ui.showToast('Repasse excluído.');
    } catch (error) {
      ui.showToast(error instanceof Error ? error.message : 'Erro ao excluir repasse.');
    }
  }, { title: 'Excluir repasse?', message: 'O valor pago voltará ao saldo pendente.', confirmLabel: 'Excluir' });
}
async function copiarFechamento(): Promise<void> {
  try {
    await navigator.clipboard.writeText(textoFechamento.value);
    ui.showToast('Fechamento copiado.');
  } catch {
    ui.showToast('Não foi possível copiar o fechamento.');
  }
}
function compartilharWhatsApp(): void {
  const url = `https://wa.me/?text=${encodeURIComponent(textoFechamento.value)}`;
  window.open(url, '_blank', 'noopener');
  void copiarFechamento();
}
function exportarBackup(): void {
  const backup: Backup = {
    professores: [...catalog.professores],
    alunos: [...catalog.alunos],
    nucleos: [...catalog.nucleos],
    aulas: aulasStore.exportSnapshot(),
    responsaveis: [...catalog.responsaveis],
    recebimentos: [...finance.recebimentos],
    repasses: [...finance.repasses],
    config: { chavePix: settings.chavePix, nomeRecebedor: settings.nomeRecebedor },
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `xadrez-backup-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
  ui.showToast('Backup exportado.');
}

function editar(aula: Aula): void {
  aulasStore.editarAula(aula);
  ui.modals.aula = true;
}
</script>

<template>
  <div class="main-view">
    <div class="section-header"><div class="section-title">Financeiro</div></div>
    <div class="d-flex flex-wrap align-items-end gap-2 mb-3">
      <div class="flex-fill"><label class="form-label">De</label><input v-model="inicio" class="form-control" type="date" /></div>
      <div class="flex-fill"><label class="form-label">Até</label><input v-model="fim" class="form-control" type="date" /></div>
    </div>
    <div class="d-flex gap-2 mb-3">
      <button class="btn btn-sm btn-outline-secondary" @click="filtrarMesAtual">Mês atual</button>
      <button class="btn btn-sm btn-outline-secondary" @click="filtrarMesAnterior">Mês anterior</button>
      <button class="btn btn-sm btn-outline-secondary" @click="filtrarTodoPeriodo">Todo período</button>
    </div>
    <div v-if="dataInvalida" class="alert alert-warning">Informe um período válido, com início anterior ao fim.</div>
    <div class="stat-row">
      <div class="stat-mini"><div class="sv">{{ aulasPeriodo.length }}</div><div class="sl">Aulas</div></div>
      <div class="stat-mini"><div class="sv">{{ presencas }}</div><div class="sl">Presenças</div></div>
    </div>
    <div class="d-flex flex-wrap gap-2 mb-4">
      <div class="total-box flex-fill mb-0"><div><div class="small text-muted">Previsto</div><div class="t-valor">{{ formatarMoeda(previsto) }}</div></div></div>
      <div class="total-box flex-fill mb-0"><div><div class="small text-muted">Recebido</div><div class="t-valor text-success">{{ formatarMoeda(recebido) }}</div></div></div>
      <div class="total-box flex-fill mb-0"><div><div class="small text-muted">A receber</div><div class="t-valor text-danger">{{ formatarMoeda(aReceber) }}</div></div></div>
    </div>

    <div class="section-header"><div class="section-title" style="font-size:1.05rem">Resumo por mês</div></div>
    <div v-if="resumoMensal.length === 0" class="empty-state p-3">Nenhuma aula no período.</div>
    <div v-for="mes in resumoMensal" :key="mes.chave" class="card mb-2">
      <div class="card-header d-flex flex-wrap gap-2 align-items-center">
        <strong>{{ mes.label }}</strong><span>{{ mes.aulas }} aula(s) · {{ mes.presencas }} presença(s)</span>
        <span class="ms-auto text-end">Previsto {{ formatarMoeda(mes.previsto) }} · Recebido {{ formatarMoeda(mes.recebido) }} · A receber {{ formatarMoeda(mes.pendente) }}</span>
      </div>
    </div>

    <div class="section-header mt-4"><div class="section-title" style="font-size:1.05rem">Fechamento por professor</div></div>
    <div v-if="fechamentoProfessores.length === 0" class="empty-state p-3">Nenhum professor participou no período.</div>
    <div v-for="professor in fechamentoProfessores" :key="professor.professorId" class="card mb-2">
      <div class="card-body d-flex align-items-center gap-2">
        <div class="avatar">{{ professor.nome[0] }}</div>
        <div class="flex-fill">
          <strong>{{ professor.nome }}</strong>
          <div class="small text-muted">{{ professor.aulas }} aula(s) · peso total {{ professor.peso.toFixed(2) }}</div>
          <div class="small">Devido {{ formatarMoeda(professor.devido) }} · pago {{ formatarMoeda(professor.pago) }}</div>
        </div>
        <div class="text-end"><strong class="text-danger">{{ formatarMoeda(professor.pendente) }}</strong><div class="small text-muted">pendente</div></div>
        <button class="btn btn-sm btn-outline-secondary" @click="abrirRepasse(professor)">Registrar repasse</button>
      </div>
    </div>

    <div class="section-header mt-4"><div class="section-title" style="font-size:1.05rem">Por núcleo</div></div>
    <div v-if="porNucleo.length === 0" class="empty-state p-3">Nenhuma aula no período.</div>
    <div v-for="nucleo in porNucleo" :key="nucleo.nucleoId" class="card mb-2">
      <div class="card-body d-flex justify-content-between align-items-center">
        <div><strong>{{ nucleo.nome }}</strong><div class="small text-muted">{{ nucleo.aulas }} aula(s) · {{ nucleo.presencas }} presença(s)</div></div>
        <strong>{{ formatarMoeda(nucleo.previsto) }}</strong>
      </div>
    </div>

    <div class="section-header mt-4"><div class="section-title" style="font-size:1.05rem">Repasses registrados</div></div>
    <div v-if="gruposRepasses.length === 0" class="empty-state p-3">Nenhum repasse registrado no período.</div>
    <section v-for="grupo in gruposRepasses" :key="grupo.chave" class="mb-3">
      <div class="nucleo-group-header"><strong>{{ grupo.label }}</strong><span>{{ grupo.repasses.length }} repasse(s)</span><strong class="ms-auto">{{ formatarMoeda(grupo.total) }}</strong></div>
      <div v-for="repasse in grupo.repasses" :key="repasse.id" class="card mb-2">
        <div class="card-body d-flex align-items-center gap-2">
          <div class="flex-fill"><strong>{{ repasse.professorNome || 'Professor removido' }}</strong><div class="small text-muted">Pago em {{ formatDate(repasse.data) }}</div></div>
          <strong>{{ formatarMoeda(repasse.valor) }}</strong>
          <button class="btn btn-sm btn-outline-danger" @click="excluirRepasse(repasse.id)">Excluir</button>
        </div>
      </div>
    </section>

    <div class="section-header mt-4"><div class="section-title" style="font-size:1.05rem">Compartilhar fechamento</div></div>
    <div class="p-3 mb-2" style="background:var(--surface-2);border:1px solid var(--border);border-radius:10px;font-size:.78rem;line-height:1.65;white-space:pre-wrap">{{ textoFechamento }}</div>
    <div class="d-flex gap-2 mb-4">
      <button class="btn btn-outline-secondary flex-fill" @click="copiarFechamento"><i class="bi bi-clipboard"></i> Copiar texto</button>
      <button class="btn-gold flex-fill justify-content-center" @click="compartilharWhatsApp"><i class="bi bi-whatsapp"></i> WhatsApp</button>
      <button class="btn btn-outline-secondary flex-fill" @click="exportarBackup"><i class="bi bi-download"></i> Exportar backup</button>
    </div>
    <div class="section-header"><div class="section-title" style="font-size:1.05rem">Aulas do período</div></div>
    <div v-for="aula in aulasPeriodo" :key="aula.id" class="card aula-card mb-2">
      <div class="card-header aula-card-header">
        <div><div class="aula-date">{{ formatDate(aula.data) }} · {{ aula.nucleoNome || catalog.getNucleoNome(aula.nucleoId) }}</div><div class="aula-stat">{{ alunosPresentes(aula) }} presença(s)</div></div>
        <button class="btn-icon" title="Editar aula" @click="editar(aula)"><i class="bi bi-pencil"></i></button>
      </div>
      <div class="card-body aula-card-body">Previsto {{ formatarMoeda(aulasStore.valorAula(aula)) }} · recebido {{ formatarMoeda(finance.recebidoAula(aula)) }}</div>
    </div>
  </div>
</template>
