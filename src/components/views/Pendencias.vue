<script setup lang="ts">
import { computed } from 'vue';
import { useAulasStore } from '../../stores/aulas';
import { useCatalogStore } from '../../stores/catalog';
import { useFinanceStore } from '../../stores/finance';
import { useSettingsStore } from '../../stores/settings';
import { useUiStore } from '../../stores/ui';
import { formatDate, formatarMoeda, monthLabel, telefoneResponsavel } from '../../lib/helpers';
import type { MonthRef, PendenciaAluno, Recebimento } from '../../types/domain';

const aulasStore = useAulasStore();
const catalog = useCatalogStore();
const finance = useFinanceStore();
const settings = useSettingsStore();
const ui = useUiStore();

const gruposPendencias = computed(() => {
  const grupos = new Map<string, PendenciaAluno[]>();
  for (const pendencia of aulasStore.todasPendencias) {
    if (!grupos.has(pendencia.mesReferencia)) grupos.set(pendencia.mesReferencia, []);
    grupos.get(pendencia.mesReferencia)!.push(pendencia);
  }
  return [...grupos.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([chave, pendencias]) => {
    const [year, month] = chave.split('-').map(Number);
    const mes: MonthRef = { year, month: month - 1 };
    const aulas = new Set(pendencias.flatMap(pendencia => pendencia.aulas.map(aula => aula.aulaId)));
    return {
      chave,
      label: monthLabel(mes),
      pendencias,
      alunos: pendencias.length,
      aulas: aulas.size,
      total: pendencias.reduce((total, pendencia) => total + pendencia.total, 0),
    };
  });
});

const gruposRecebimentos = computed(() => {
  const grupos = new Map<string, Recebimento[]>();
  for (const recebimento of finance.recebimentos) {
    const chave = recebimento.data.slice(0, 7);
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave)!.push(recebimento);
  }
  return [...grupos.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([chave, recebimentos]) => {
    const [year, month] = chave.split('-').map(Number);
    return {
      chave,
      label: monthLabel({ year, month: month - 1 }),
      recebimentos,
      total: recebimentos.reduce((total, recebimento) => total + recebimento.valor, 0),
    };
  });
});

function nomeAluno(alunoId: string): string {
  return catalog.alunos.find(aluno => aluno.id === alunoId)?.nome
    || finance.recebimentos.find(recebimento => recebimento.alunoId === alunoId)?.alunoNome
    || 'Aluno removido';
}

function telefoneCobranca(pendencia: PendenciaAluno): string {
  const aluno = catalog.alunos.find(item => item.id === pendencia.alunoId);
  const responsavel = aluno?.responsavelId ? catalog.responsaveis.find(item => item.id === aluno.responsavelId) : undefined;
  return (responsavel ? telefoneResponsavel(responsavel) : '') || aluno?.telefone || '';
}

function textoCobranca(pendencia: PendenciaAluno): string {
  const mes = monthLabel({ year: Number(pendencia.mesReferencia.slice(0, 4)), month: Number(pendencia.mesReferencia.slice(5, 7)) - 1 });
  const linhas = [`Olá! Segue o saldo pendente de ${pendencia.nome || nomeAluno(pendencia.alunoId)} referente a ${mes}:`];
  for (const item of pendencia.aulas) {
    const parcial = item.recebido > 0 ? ` (valor original ${formatarMoeda(item.valorOriginal)})` : '';
    linhas.push(`• ${formatDate(item.data)} — ${item.nucleoNome || catalog.getNucleoNome(item.nucleoId)}: ${formatarMoeda(item.valor)}${parcial}`);
  }
  linhas.push(`Total a receber: ${formatarMoeda(pendencia.total)}`);
  if (settings.chavePix.trim()) linhas.push(`Chave Pix: ${settings.chavePix.trim()}`);
  if (settings.nomeRecebedor.trim()) linhas.push(`Recebedor: ${settings.nomeRecebedor.trim()}`);
  return linhas.join('\n');
}

async function copiarCobranca(pendencia: PendenciaAluno): Promise<void> {
  try {
    await navigator.clipboard.writeText(textoCobranca(pendencia));
    ui.showToast('Cobrança copiada.');
  } catch {
    ui.showToast('Não foi possível copiar a cobrança.');
  }
}

async function cobrarWhatsApp(pendencia: PendenciaAluno): Promise<void> {
  const texto = textoCobranca(pendencia);
  const telefone = telefoneCobranca(pendencia).replace(/\D/g, '');
  if (!telefone) {
    await copiarCobranca(pendencia);
    return;
  }
  const url = `https://wa.me/55${telefone}?text=${encodeURIComponent(texto)}`;
  window.open(url, '_blank', 'noopener');
}

function receber(pendencia: PendenciaAluno): void {
  ui.abrirRecebimento({
    alunoId: pendencia.alunoId,
    alunoNome: pendencia.nome,
    mesReferencia: pendencia.mesReferencia,
  });
}

function estornar(recebimento: Recebimento): void {
  ui.askConfirm(async () => {
    try {
      await finance.estornarRecebimento(recebimento.id);
      ui.showToast('Recebimento estornado.');
    } catch (error) {
      ui.showToast(error instanceof Error ? error.message : 'Erro ao estornar recebimento.');
    }
  }, {
    title: 'Estornar recebimento?',
    message: `O valor de ${formatarMoeda(recebimento.valor)} voltará ao saldo pendente.`,
    confirmLabel: 'Estornar',
  });
}
</script>

<template>
  <div class="main-view">
    <div class="section-header">
      <div class="section-title">Pendências e recebimentos</div>
    </div>
    <div class="total-box mb-4" style="padding:12px 16px">
      <div>
        <div style="font-size:.7rem;color:#aaa;text-transform:uppercase;letter-spacing:.05em">Total a receber</div>
        <div class="t-valor" style="color:var(--chess-red)">{{ formatarMoeda(aulasStore.totalPendenciasGeralValor) }}</div>
      </div>
      <i class="bi bi-exclamation-circle-fill" style="font-size:2rem;color:var(--chess-red);opacity:.4"></i>
    </div>

    <div class="section-header">
      <div class="section-title" style="font-size:1.05rem">Saldos devidos</div>
    </div>
    <div v-if="gruposPendencias.length === 0" class="empty-state mb-4">
      <i class="bi bi-check-circle"></i> Nenhuma pendência registrada.
    </div>
    <section v-for="grupo in gruposPendencias" :key="grupo.chave" class="mb-4">
      <div class="nucleo-group-header flex-wrap">
        <strong>{{ grupo.label }}</strong>
        <span>{{ grupo.alunos }} aluno(s) · {{ grupo.aulas }} aula(s) pendente(s)</span>
        <strong class="ms-auto text-danger">{{ formatarMoeda(grupo.total) }}</strong>
      </div>
      <div v-for="pendencia in grupo.pendencias" :key="`${grupo.chave}-${pendencia.alunoId}`" class="card pendencia-card">
        <div class="card-header pendencia-card-header">
          <div class="avatar-pend">{{ pendencia.nome[0] }}</div>
          <div class="flex-fill" style="min-width:0">
            <div class="pend-nome">{{ pendencia.nome }}</div>
            <div class="pend-meta">{{ pendencia.aulas.length }} aula(s) pendente(s)</div>
            <div v-if="pendencia.responsavel" class="pend-resp">
              <i class="bi bi-person-fill"></i> {{ pendencia.responsavel }}
              <span v-if="pendencia.responsavelTel"> · {{ pendencia.responsavelTel }}</span>
            </div>
          </div>
          <div class="pend-total">{{ formatarMoeda(pendencia.total) }}</div>
        </div>
        <div class="card-body pendencia-card-body">
          <div v-for="item in pendencia.aulas" :key="item.aulaId" class="pend-aula-item">
            <div>
              <span class="pend-data">{{ formatDate(item.data) }}</span>
              <span class="pend-nucleo">{{ item.nucleoNome || catalog.getNucleoNome(item.nucleoId) }}</span>
              <div v-if="item.recebido > 0" style="font-size:.7rem;color:var(--text-muted)">
                Original {{ formatarMoeda(item.valorOriginal) }} · recebido {{ formatarMoeda(item.recebido) }}
              </div>
            </div>
            <strong class="text-danger">Falta {{ formatarMoeda(item.valor) }}</strong>
          </div>
        </div>
        <div class="card-footer pendencia-card-footer d-flex flex-wrap gap-2">
          <button class="btn-pend-all" @click="cobrarWhatsApp(pendencia)"><i class="bi bi-whatsapp"></i> Cobrar no WhatsApp</button>
          <button class="btn-pend-all" @click="copiarCobranca(pendencia)"><i class="bi bi-clipboard"></i> Copiar cobrança</button>
          <button class="btn-gold ms-auto" @click="receber(pendencia)"><i class="bi bi-cash-coin"></i> Receber</button>
        </div>
      </div>
    </section>

    <div class="section-header mt-4">
      <div class="section-title" style="font-size:1.05rem">Recebimentos registrados</div>
    </div>
    <div v-if="gruposRecebimentos.length === 0" class="empty-state"><i class="bi bi-wallet2"></i> Nenhum recebimento registrado.</div>
    <section v-for="grupo in gruposRecebimentos" :key="grupo.chave" class="mb-4">
      <div class="nucleo-group-header">
        <strong>{{ grupo.label }}</strong>
        <span>{{ grupo.recebimentos.length }} recebimento(s)</span>
        <strong class="ms-auto text-success">{{ formatarMoeda(grupo.total) }}</strong>
      </div>
      <div v-for="recebimento in grupo.recebimentos" :key="recebimento.id" class="card mb-2">
        <div class="card-body d-flex align-items-center gap-2">
          <div class="flex-fill">
            <strong>{{ recebimento.alunoNome || nomeAluno(recebimento.alunoId) }}</strong>
            <div class="small text-muted">{{ formatDate(recebimento.data) }} · {{ recebimento.forma }} · {{ recebimento.alocacoes.length }} aula(s)</div>
          </div>
          <strong class="text-success">{{ formatarMoeda(recebimento.valor) }}</strong>
          <button class="btn btn-sm btn-outline-danger" @click="estornar(recebimento)">Estornar</button>
        </div>
      </div>
    </section>
  </div>
</template>
