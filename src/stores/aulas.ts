import { computed, reactive, ref } from 'vue';
import { defineStore } from 'pinia';
import type { Aula, AulaProfessor, PendenciaAluno } from '../types/domain';
import type { AulaRow } from '../types/db';
import { calcTotal, calcPesoTotal, dataHojeISO, nomeResponsavel, telefoneResponsavel } from '../lib/helpers';
import { moedaEmCentavos, valorEmCentavos } from '../lib/financial';
import { getSupabase } from '../lib/supabase';
import { aulaFromRow, aulaToRow } from '../lib/mappers';
import { readCache, writeCache, clearCache } from '../lib/cache';
import { isLocalMode } from '../lib/runtime';
import { readLocalDatabase, writeLocalDatabase } from '../lib/localDatabase';
import { useCatalogStore } from './catalog';
import { useFinanceStore } from './finance';

const CACHE_KEY = 'xadrez-cache-aulas';

const blankAula = (): Aula => ({
  id: '',
  data: dataHojeISO(),
  nucleoId: '',
  professores: [],
  alunos: [],
  observacoes: '',
});

export const useAulasStore = defineStore('aulas', () => {
  const aulas = reactive<Aula[]>([]);
  const form = reactive<Aula>(blankAula());
  const profDetalheAberto = reactive<Record<string, boolean>>({});
  const aulaFinanceiro = ref<Aula | null>(null);
  const loading = ref(false);

  function openFinanceiro(aula: Aula): void {
    aulaFinanceiro.value = aula;
  }

  const aulasSorted = computed(() => [...aulas].sort((a, b) => b.data.localeCompare(a.data)));

  function saveCache(): void {
    if (isLocalMode) {
      const database = readLocalDatabase();
      database.aulas = [...aulas];
      writeLocalDatabase(database);
      return;
    }
    writeCache(CACHE_KEY, [...aulas]);
  }
  function clearAulasCache(): void { clearCache(CACHE_KEY); }

  async function fetchAll(cacheTtlMs = 0): Promise<void> {
    if (isLocalMode) {
      aulas.splice(0, aulas.length, ...readLocalDatabase().aulas);
      return;
    }
    if (cacheTtlMs > 0) {
      const cached = readCache<Aula[]>(CACHE_KEY, cacheTtlMs);
      if (cached) {
        aulas.splice(0, aulas.length, ...cached);
        return;
      }
    }
    loading.value = true;
    const { data, error } = await getSupabase().from('aulas').select('*').order('data', { ascending: false });
    if (!error && data) aulas.splice(0, aulas.length, ...(data as AulaRow[]).map(aulaFromRow));
    loading.value = false;
    saveCache();
  }

  function limparEstadoLocal(): void {
    aulas.splice(0);
  }

  // ── Formulário / CRUD ──
  function openNovaAula(): void {
    Object.assign(form, blankAula(), { id: '' });
    form.professores = [];
    form.alunos = [];
  }

  function editarAula(aula: Aula): void {
    const clone: Aula = JSON.parse(JSON.stringify(aula));
    const catalog = useCatalogStore();
    const idsJaExistem = new Set(clone.alunos.map(a => a.alunoId));
    for (const al of catalog.alunos.filter(a => a.ativo)) {
      if (!idsJaExistem.has(al.id)) clone.alunos.push({ alunoId: al.id, alunoNome: al.nome, valorPago: al.valorPadrao, presente: false });
    }
    clone.alunos = clone.alunos.map(aluno => ({
      ...aluno,
      alunoNome: aluno.alunoNome || catalog.alunos.find(item => item.id === aluno.alunoId)?.nome || 'Aluno removido',
    }));
    clone.professores = clone.professores.map(professor => ({
      ...professor,
      professorNome: professor.professorNome || catalog.professores.find(item => item.id === professor.professorId)?.nome || 'Professor removido',
    }));
    Object.assign(form, clone);
  }

  function aulaHasProf(profId: string): boolean {
    return form.professores.some(p => p.professorId === profId);
  }
  function toggleProfAula(profId: string, peso: number): void {
    const idx = form.professores.findIndex(p => p.professorId === profId);
    if (idx >= 0) form.professores.splice(idx, 1);
    else {
      const nome = useCatalogStore().professores.find(professor => professor.id === profId)?.nome ?? '';
      form.professores.push({ professorId: profId, professorNome: nome, pesoAplicado: peso } as AulaProfessor);
    }
  }
  function setPesoProfessor(professorId: string, peso: string): void {
    const professor = form.professores.find(item => item.professorId === professorId);
    if (!professor) return;
    const value = Number(peso);
    if (Number.isFinite(value) && value >= 0) professor.pesoAplicado = value;
  }
  function aulaAlunoPresente(alunoId: string): boolean {
    return form.alunos.find(a => a.alunoId === alunoId)?.presente ?? false;
  }
  function getAlunoValor(alunoId: string): number | '' {
    return form.alunos.find(a => a.alunoId === alunoId)?.valorPago ?? '';
  }
  function toggleAlunoAula(alunoId: string, valorPadrao: number, checked: boolean): void {
    const idx = form.alunos.findIndex(a => a.alunoId === alunoId);
    if (idx >= 0) {
      form.alunos[idx].presente = checked;
    }
    else {
      const nome = useCatalogStore().alunos.find(aluno => aluno.id === alunoId)?.nome ?? '';
      form.alunos.push({ alunoId, alunoNome: nome, valorPago: valorPadrao, presente: checked });
    }
  }
  function setAlunoValor(alunoId: string, val: string): void {
    const idx = form.alunos.findIndex(a => a.alunoId === alunoId);
    if (idx >= 0) {
      const valor = Number(val);
      form.alunos[idx].valorPago = Number.isFinite(valor) ? moedaEmCentavos(valorEmCentavos(valor)) : 0;
    }
  }
  function calcTotalForm(): number {
    return moedaEmCentavos(form.alunos.filter(aluno => aluno.presente)
      .reduce((total, aluno) => total + valorEmCentavos(aluno.valorPago || 0), 0));
  }
  function calcRecebidoForm(): number {
    const finance = useFinanceStore();
    return form.alunos
      .filter(aluno => aluno.presente)
      .reduce((total, aluno) => total + finance.recebidoNaAula(aluno.alunoId, form.id), 0);
  }
  function calcPesoTotalForm(): number {
    return form.professores.reduce((total, professor) => total + professor.pesoAplicado, 0);
  }

  async function salvarAula(): Promise<{ ok: boolean; msg?: string }> {
    if (!form.data) return { ok: false, msg: 'Informe a data da aula.' };
    if (!form.nucleoId) return { ok: false, msg: 'Selecione o núcleo.' };
    if (form.professores.length === 0) return { ok: false, msg: 'Selecione ao menos um professor.' };
    if (form.professores.some(professor => !Number.isFinite(professor.pesoAplicado) || professor.pesoAplicado < 0)) {
      return { ok: false, msg: 'Os pesos dos professores devem ser iguais ou maiores que zero.' };
    }
    if (form.alunos.some(aluno => !Number.isFinite(aluno.valorPago) || aluno.valorPago < 0)) {
      return { ok: false, msg: 'Os valores dos alunos devem ser iguais ou maiores que zero.' };
    }
    const finance = useFinanceStore();
    for (const aluno of form.alunos) {
      const recebido = finance.recebidoNaAula(aluno.alunoId, form.id);
      const valorEfetivo = aluno.presente ? valorEmCentavos(aluno.valorPago) : 0;
      if (valorEfetivo < valorEmCentavos(recebido)) {
        return { ok: false, msg: `O valor de ${aluno.alunoNome || 'um aluno'} não pode ficar abaixo do que já foi recebido. Estorne o recebimento antes.` };
      }
    }
    const catalog = useCatalogStore();
    const aulaSalva: Aula = JSON.parse(JSON.stringify(form));
    aulaSalva.professores = aulaSalva.professores.map(professor => ({
      ...professor,
      professorNome: catalog.professores.find(item => item.id === professor.professorId)?.nome || professor.professorNome || 'Professor removido',
    }));
    aulaSalva.alunos = aulaSalva.alunos.map(aluno => ({
      ...aluno,
      alunoNome: catalog.alunos.find(item => item.id === aluno.alunoId)?.nome || aluno.alunoNome || 'Aluno removido',
      valorPago: moedaEmCentavos(valorEmCentavos(aluno.valorPago)),
      pago: undefined,
    }));
    aulaSalva.nucleoNome = catalog.nucleos.find(item => item.id === aulaSalva.nucleoId)?.nome || aulaSalva.nucleoNome || 'Núcleo removido';
    if (isLocalMode) {
      const aula = aulaSalva;
      if (aula.id) {
        const i = aulas.findIndex(a => a.id === aula.id);
        if (i >= 0) Object.assign(aulas[i], aula);
      } else {
        aula.id = crypto.randomUUID();
        aulas.push(aula);
      }
      saveCache();
      return { ok: true };
    }
    const payload = aulaToRow(aulaSalva);
    if (form.id) {
      const { error } = await getSupabase().from('aulas').update(payload).eq('id', form.id);
      if (error) return { ok: false, msg: 'Erro ao salvar: ' + error.message };
      const i = aulas.findIndex(a => a.id === form.id);
      if (i >= 0) Object.assign(aulas[i], aulaSalva);
    } else {
      const { data, error } = await getSupabase().from('aulas').insert(payload).select().single();
      if (error) return { ok: false, msg: 'Erro ao salvar: ' + error.message };
      aulas.push(aulaFromRow(data as AulaRow));
    }
    saveCache();
    return { ok: true };
  }
  async function delAula(id: string): Promise<void> {
    if (useFinanceStore().recebeuAlgoNaAula(id)) {
      throw new Error('Esta aula tem recebimentos. Estorne-os antes de excluir.');
    }
    if (!isLocalMode) {
      const { error } = await getSupabase().from('aulas').delete().eq('id', id);
      if (error) throw error;
    }
    const index = aulas.findIndex(a => a.id === id);
    if (index >= 0) aulas.splice(index, 1);
    saveCache();
  }

  function toggleProfDetalhe(profId: string): void {
    profDetalheAberto[profId] = !profDetalheAberto[profId];
  }

  function valorAula(aula: Aula): number {
    return calcTotal(aula);
  }
  function valorPorPesoAula(aula: Aula): number {
    const pt = calcPesoTotal(aula);
    const recebido = useFinanceStore().recebidoAula(aula);
    return pt > 0 ? recebido / pt : 0;
  }
  // ── Pendências ──
  function buildPendenciasMap(): PendenciaAluno[] {
    const catalog = useCatalogStore();
    const finance = useFinanceStore();
    const map: Record<string, PendenciaAluno> = {};
    for (const aula of aulas) {
      for (const aa of aula.alunos) {
        if (aa.presente) {
          const saldo = finance.saldoAlunoAula(aa.alunoId, aula.id, aa.valorPago);
          if (saldo <= 0) continue;
          const mesReferencia = aula.data.slice(0, 7);
          const key = `${mesReferencia}:${aa.alunoId}`;
          if (!map[key]) {
            const alunoObj = catalog.alunos.find(a => a.id === aa.alunoId);
            const respObj = alunoObj?.responsavelId ? catalog.responsaveis.find(r => r.id === alunoObj.responsavelId) : null;
            map[key] = {
              alunoId: aa.alunoId,
              mesReferencia,
              nome: alunoObj?.nome || aa.alunoNome || 'Aluno removido',
              responsavel: respObj ? nomeResponsavel(respObj) : null,
              responsavelTel: respObj ? telefoneResponsavel(respObj) : null,
              aulas: [],
              total: 0,
            };
          }
          const recebido = finance.recebidoNaAula(aa.alunoId, aula.id);
          map[key].aulas.push({
            aulaId: aula.id,
            data: aula.data,
            nucleoId: aula.nucleoId,
            nucleoNome: aula.nucleoNome,
            valorOriginal: aa.valorPago || 0,
            recebido,
            valor: saldo,
          });
          map[key].total += saldo;
        }
      }
    }
    return Object.values(map).sort((a, b) => b.mesReferencia.localeCompare(a.mesReferencia) || b.total - a.total);
  }

  const todasPendencias = computed(() => buildPendenciasMap());
  const totalPendenciasGeral = computed(() => new Set(todasPendencias.value.map(pendencia => pendencia.alunoId)).size);
  const totalPendenciasGeralValor = computed(() => todasPendencias.value.reduce((s, p) => s + p.total, 0));

  function aulaTempendencia(aula: Aula): boolean {
    const finance = useFinanceStore();
    return aula.alunos.some(aa => aa.presente && finance.saldoAlunoAula(aa.alunoId, aula.id, aa.valorPago) > 0);
  }
  function contarPendenciasAula(aula: Aula): number {
    const finance = useFinanceStore();
    return aula.alunos.filter(aa => aa.presente && finance.saldoAlunoAula(aa.alunoId, aula.id, aa.valorPago) > 0).length;
  }
  function getPendenciasAluno(alunoId: string) {
    return todasPendencias.value.filter(pendencia => pendencia.alunoId === alunoId).flatMap(pendencia => pendencia.aulas);
  }

  function exportSnapshot(): Aula[] {
    return [...aulas];
  }

  async function limparTudo(): Promise<void> {
    if (!isLocalMode) {
      const { error } = await getSupabase().from('aulas').delete().not('id', 'is', null);
      if (error) throw error;
    }
    aulas.splice(0);
    saveCache();
  }

  return {
    aulas, form, profDetalheAberto, aulasSorted, aulaFinanceiro, openFinanceiro, loading,
    fetchAll, limparEstadoLocal, clearAulasCache,
    openNovaAula, editarAula, salvarAula, delAula,
    aulaHasProf, toggleProfAula, setPesoProfessor, aulaAlunoPresente, getAlunoValor,
    toggleAlunoAula, setAlunoValor, calcTotalForm, calcRecebidoForm, calcPesoTotalForm, toggleProfDetalhe,
    valorAula, valorPorPesoAula,
    todasPendencias, totalPendenciasGeral, totalPendenciasGeralValor,
    aulaTempendencia, contarPendenciasAula, getPendenciasAluno,
    exportSnapshot, limparTudo,
  };
});
