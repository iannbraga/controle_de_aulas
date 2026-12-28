import { reactive, ref } from 'vue';
import { defineStore } from 'pinia';
import type { Aula, FormaRecebimento, Recebimento, Repasse } from '../types/domain';
import type { RecebimentoRow, RepasseRow } from '../types/db';
import { recebimentoFromRow, recebimentoToRow, repasseFromRow, repasseToRow } from '../lib/mappers';
import { isLocalMode } from '../lib/runtime';
import { getSupabase } from '../lib/supabase';
import { readLocalDatabase, writeLocalDatabase } from '../lib/localDatabase';
import { moedaEmCentavos, valorEmCentavos } from '../lib/financial';

const formaValida = (forma: FormaRecebimento): boolean => forma === 'pix' || forma === 'dinheiro' || forma === 'outro';

export const useFinanceStore = defineStore('finance', () => {
  const recebimentos = reactive<Recebimento[]>([]);
  const repasses = reactive<Repasse[]>([]);
  const carregado = ref(false);

  function salvarLocal(): void {
    const database = readLocalDatabase();
    database.recebimentos = [...recebimentos];
    database.repasses = [...repasses];
    writeLocalDatabase(database);
  }

  async function fetchAll(): Promise<void> {
    if (isLocalMode) {
      const database = readLocalDatabase();
      recebimentos.splice(0, recebimentos.length, ...database.recebimentos);
      repasses.splice(0, repasses.length, ...database.repasses);
      writeLocalDatabase(database);
      carregado.value = true;
      return;
    }

    const [recebimentosResult, repassesResult] = await Promise.all([
      getSupabase().from('recebimentos').select('*').order('data', { ascending: false }),
      getSupabase().from('repasses').select('*').order('data', { ascending: false }),
    ]);
    if (recebimentosResult.error) throw recebimentosResult.error;
    if (repassesResult.error) throw repassesResult.error;
    recebimentos.splice(0, recebimentos.length, ...(recebimentosResult.data as RecebimentoRow[]).map(recebimentoFromRow));
    repasses.splice(0, repasses.length, ...(repassesResult.data as RepasseRow[]).map(repasseFromRow));
    carregado.value = true;
  }

  function limparEstadoLocal(): void {
    recebimentos.splice(0);
    repasses.splice(0);
    carregado.value = false;
  }

  function recebidoNaAula(alunoId: string, aulaId: string): number {
    const centavos = recebimentos.reduce((total, recebimento) => {
      if (recebimento.alunoId !== alunoId) return total;
      return total + recebimento.alocacoes
        .filter(alocacao => alocacao.aulaId === aulaId)
        .reduce((soma, alocacao) => soma + valorEmCentavos(alocacao.valor), 0);
    }, 0);
    return moedaEmCentavos(centavos);
  }

  function recebidoAula(aula: Aula): number {
    return moedaEmCentavos(aula.alunos
      .filter(aluno => aluno.presente)
      .reduce((total, aluno) => total + valorEmCentavos(recebidoNaAula(aluno.alunoId, aula.id)), 0));
  }

  function saldoAlunoAula(alunoId: string, aulaId: string, valorDevido: number): number {
    return moedaEmCentavos(Math.max(0, valorEmCentavos(valorDevido) - valorEmCentavos(recebidoNaAula(alunoId, aulaId))));
  }

  function saldoAula(aula: Aula): number {
    return moedaEmCentavos(aula.alunos
      .filter(aluno => aluno.presente)
      .reduce((total, aluno) => total + valorEmCentavos(saldoAlunoAula(aluno.alunoId, aula.id, aluno.valorPago)), 0));
  }

  function recebeuAlgoNaAula(aulaId: string): boolean {
    return recebimentos.some(recebimento => recebimento.alocacoes.some(alocacao => alocacao.aulaId === aulaId && alocacao.valor > 0));
  }

  async function registrarRecebimento(
    alunoId: string,
    alunoNome: string,
    aulas: Aula[],
    mesReferencia: string,
    valor: number,
    data: string,
    forma: FormaRecebimento,
  ): Promise<{ ok: boolean; msg?: string }> {
    const valorCentavos = valorEmCentavos(valor);
    if (valorCentavos <= 0) return { ok: false, msg: 'Informe um valor maior que zero.' };
    if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return { ok: false, msg: 'Informe uma data válida.' };
    if (!formaValida(forma)) return { ok: false, msg: 'Selecione uma forma de recebimento válida.' };

    const aulasDoMes = aulas
      .filter(aula => aula.data.slice(0, 7) === mesReferencia)
      .slice()
      .sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id));
    const saldos = aulasDoMes
      .map(aula => {
        const aluno = aula.alunos.find(item => item.alunoId === alunoId && item.presente);
        return aluno ? { aula, saldo: valorEmCentavos(saldoAlunoAula(alunoId, aula.id, aluno.valorPago)) } : null;
      })
      .filter((item): item is { aula: Aula; saldo: number } => item !== null && item.saldo > 0);
    const totalPendente = saldos.reduce((total, item) => total + item.saldo, 0);
    if (valorCentavos > totalPendente) return { ok: false, msg: 'O valor não pode ser maior que o saldo pendente do mês.' };

    let restante = valorCentavos;
    const alocacoes = [];
    for (const item of saldos) {
      if (restante <= 0) break;
      const alocado = Math.min(item.saldo, restante);
      alocacoes.push({ aulaId: item.aula.id, valor: moedaEmCentavos(alocado) });
      restante -= alocado;
    }

    const recebimento: Recebimento = {
      id: crypto.randomUUID(),
      alunoId,
      alunoNome,
      data,
      forma,
      valor: moedaEmCentavos(valorCentavos),
      alocacoes,
    };
    if (!isLocalMode) {
      const { data: row, error } = await getSupabase()
        .from('recebimentos')
        .insert(recebimentoToRow(recebimento))
        .select('*')
        .single();
      if (error) return { ok: false, msg: `Erro ao registrar recebimento: ${error.message}` };
      recebimentos.unshift(recebimentoFromRow(row as RecebimentoRow));
    } else {
      recebimentos.unshift(recebimento);
      salvarLocal();
    }
    return { ok: true };
  }

  async function estornarRecebimento(id: string): Promise<void> {
    if (!isLocalMode) {
      const { error } = await getSupabase().from('recebimentos').delete().eq('id', id);
      if (error) throw error;
    }
    const index = recebimentos.findIndex(recebimento => recebimento.id === id);
    if (index >= 0) recebimentos.splice(index, 1);
    if (isLocalMode) salvarLocal();
  }

  async function registrarRepasse(repasse: Omit<Repasse, 'id'>): Promise<{ ok: boolean; msg?: string }> {
    const valor = moedaEmCentavos(valorEmCentavos(repasse.valor));
    if (valor <= 0) return { ok: false, msg: 'Informe um valor maior que zero.' };
    if (!repasse.data || !/^\d{4}-\d{2}-\d{2}$/.test(repasse.data)) return { ok: false, msg: 'Informe uma data válida.' };
    if (!/^\d{4}-\d{2}$/.test(repasse.mesReferencia)) return { ok: false, msg: 'Selecione o mês de referência.' };

    const novo: Repasse = { ...repasse, id: crypto.randomUUID(), valor };
    if (!isLocalMode) {
      const { data, error } = await getSupabase().from('repasses').insert(repasseToRow(novo)).select('*').single();
      if (error) return { ok: false, msg: `Erro ao registrar repasse: ${error.message}` };
      repasses.unshift(repasseFromRow(data as RepasseRow));
    } else {
      repasses.unshift(novo);
      salvarLocal();
    }
    return { ok: true };
  }

  async function excluirRepasse(id: string): Promise<void> {
    if (!isLocalMode) {
      const { error } = await getSupabase().from('repasses').delete().eq('id', id);
      if (error) throw error;
    }
    const index = repasses.findIndex(repasse => repasse.id === id);
    if (index >= 0) repasses.splice(index, 1);
    if (isLocalMode) salvarLocal();
  }

  async function limparTudo(): Promise<void> {
    if (!isLocalMode) {
      const results = await Promise.all([
        getSupabase().from('recebimentos').delete().not('id', 'is', null),
        getSupabase().from('repasses').delete().not('id', 'is', null),
      ]);
      const failed = results.find(result => result.error)?.error;
      if (failed) throw failed;
    }
    recebimentos.splice(0);
    repasses.splice(0);
    if (isLocalMode) salvarLocal();
  }

  return {
    recebimentos, repasses, carregado, fetchAll, limparEstadoLocal,
    recebidoNaAula, recebidoAula, saldoAlunoAula, saldoAula, recebeuAlgoNaAula,
    registrarRecebimento, estornarRecebimento, registrarRepasse, excluirRepasse, limparTudo,
  };
});
