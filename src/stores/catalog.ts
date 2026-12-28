import { computed, reactive, ref } from 'vue';
import { defineStore } from 'pinia';
import type { Professor, Aluno, Nucleo, Responsavel } from '../types/domain';
import type { ProfessorRow, AlunoRow, NucleoRow, ResponsavelRow, AulaRow } from '../types/db';
import { getSupabase } from '../lib/supabase';
import { aulaFromRow, nucleoFromRow, nucleoToRow, professorFromRow, professorToRow, responsavelFromRow, responsavelToRow, alunoFromRow, alunoToRow } from '../lib/mappers';
import { readCache, writeCache, clearCache } from '../lib/cache';
import { nomeResponsavel } from '../lib/helpers';
import { isLocalMode } from '../lib/runtime';
import { readLocalDatabase, writeLocalDatabase } from '../lib/localDatabase';
import type { Aula } from '../types/domain';
import { useAulasStore } from './aulas';

const CACHE_KEY = 'xadrez-cache-catalog';

interface CatalogCache {
  professores: Professor[];
  alunos: Aluno[];
  nucleos: Nucleo[];
  responsaveis: Responsavel[];
}

/**
 * Store dos cadastros: professores, alunos, núcleos e responsáveis.
 * Cada método de escrita fala direto com o Supabase (fonte da verdade) e
 * só depois atualiza o array reativo local, que é o que a UI usa.
 * Toda leitura passa por um cache local (ver lib/cache.ts): enquanto o
 * cache estiver dentro da validade configurada, o Supabase não é
 * consultado; toda escrita bem-sucedida atualiza o cache na hora.
 */
export const useCatalogStore = defineStore('catalog', () => {
  const professores = reactive<Professor[]>([]);
  const alunos = reactive<Aluno[]>([]);
  const nucleos = reactive<Nucleo[]>([]);
  const responsaveis = reactive<Responsavel[]>([]);
  const loading = ref(false);

  const professoresAtivos = computed(() => professores.filter(p => p.ativo));
  const alunosAtivos = computed(() => alunos.filter(a => a.ativo));
  const responsaveisAtivos = computed(() => responsaveis.filter(r => r.ativo));
  const nucleosAtivos = computed(() => nucleos.filter(n => n.ativo));

  const getNucleoNome = (id: string | null | undefined) => nucleos.find(n => n.id === id)?.nome ?? '—';
  const getProfNome = (id: string | null | undefined) => professores.find(p => p.id === id)?.nome ?? '—';
  const getAlunoNome = (id: string | null | undefined) => alunos.find(a => a.id === id)?.nome ?? '—';
  const getRespNome = (id: string | null | undefined) => {
    const r = responsaveis.find(r => r.id === id);
    return r ? nomeResponsavel(r) : '—';
  };
  const getAlunosDoResponsavel = (respId: string) => alunos.filter(a => a.responsavelId === respId);
  const getAlunoResponsavel = (alunoId: string): string | null => {
    const al = alunos.find(a => a.id === alunoId);
    if (!al || !al.responsavelId) return null;
    return getRespNome(al.responsavelId);
  };
  function snapshotCache(): CatalogCache {
    return {
      professores: [...professores],
      alunos: [...alunos],
      nucleos: [...nucleos],
      responsaveis: [...responsaveis],
    };
  }
  function saveCache(): void {
    if (isLocalMode) {
      const database = readLocalDatabase();
      Object.assign(database, snapshotCache());
      writeLocalDatabase(database);
      return;
    }
    writeCache(CACHE_KEY, snapshotCache());
  }
  function clearCatalogCache(): void { clearCache(CACHE_KEY); }

  async function snapshotCadastroEmAulas(tipo: 'aluno' | 'professor' | 'nucleo', id: string, nome: string): Promise<void> {
    const atualizar = (aula: Aula): Aula => {
      if (tipo === 'aluno') {
        let changed = false;
        const novosAlunos = aula.alunos.map(aluno => {
          if (aluno.alunoId !== id || aluno.alunoNome) return aluno;
          changed = true;
          return { ...aluno, alunoNome: nome };
        });
        if (!changed) return aula;
        return {
          ...aula,
          alunos: novosAlunos,
        };
      }
      if (tipo === 'professor') {
        let changed = false;
        const novosProfessores = aula.professores.map(professor => {
          if (professor.professorId !== id || professor.professorNome) return professor;
          changed = true;
          return { ...professor, professorNome: nome };
        });
        if (!changed) return aula;
        return {
          ...aula,
          professores: novosProfessores,
        };
      }
      return aula.nucleoId === id && !aula.nucleoNome ? { ...aula, nucleoNome: nome } : aula;
    };

    if (isLocalMode) {
      const database = readLocalDatabase();
      database.aulas = database.aulas.map(atualizar);
      writeLocalDatabase(database);
      const aulasStore = useAulasStore();
      for (const aula of database.aulas) {
        const atual = aulasStore.aulas.find(item => item.id === aula.id);
        if (atual) Object.assign(atual, aula);
      }
      return;
    }

    const { data, error } = await getSupabase().from('aulas').select('*');
    if (error) throw error;
    for (const row of data as AulaRow[]) {
      const aula = aulaFromRow(row);
      const atualizada = atualizar(aula);
      if (atualizada === aula) continue;
      const payload = {
        alunos: atualizada.alunos,
        professores: atualizada.professores,
        nucleo_nome: atualizada.nucleoNome ?? '',
      };
      const { error: updateError } = await getSupabase().from('aulas').update(payload).eq('id', aula.id);
      if (updateError) throw updateError;
      const aulaLocal = useAulasStore().aulas.find(item => item.id === aula.id);
      if (aulaLocal) Object.assign(aulaLocal, atualizada);
    }
  }

  async function fetchAll(cacheTtlMs = 0): Promise<void> {
    if (isLocalMode) {
      const database = readLocalDatabase();
      professores.splice(0, professores.length, ...database.professores);
      alunos.splice(0, alunos.length, ...database.alunos);
      nucleos.splice(0, nucleos.length, ...database.nucleos);
      responsaveis.splice(0, responsaveis.length, ...database.responsaveis);
      return;
    }
    if (cacheTtlMs > 0) {
      const cached = readCache<CatalogCache>(CACHE_KEY, cacheTtlMs);
      if (cached) {
        professores.splice(0, professores.length, ...cached.professores);
        alunos.splice(0, alunos.length, ...cached.alunos);
        nucleos.splice(0, nucleos.length, ...cached.nucleos);
        responsaveis.splice(0, responsaveis.length, ...cached.responsaveis);
        return;
      }
    }
    loading.value = true;
    const [profRes, alunoRes, nucleoRes, respRes] = await Promise.all([
      getSupabase().from('professores').select('*').order('nome'),
      getSupabase().from('alunos').select('*').order('nome'),
      getSupabase().from('nucleos').select('*').order('nome'),
      getSupabase().from('responsaveis').select('*').order('nome'),
    ]);
    if (!profRes.error) professores.splice(0, professores.length, ...(profRes.data as ProfessorRow[]).map(professorFromRow));
    if (!alunoRes.error) alunos.splice(0, alunos.length, ...(alunoRes.data as AlunoRow[]).map(alunoFromRow));
    if (!nucleoRes.error) nucleos.splice(0, nucleos.length, ...(nucleoRes.data as NucleoRow[]).map(nucleoFromRow));
    if (!respRes.error) responsaveis.splice(0, responsaveis.length, ...(respRes.data as ResponsavelRow[]).map(responsavelFromRow));
    loading.value = false;
    saveCache();
  }

  function limparEstadoLocal(): void {
    professores.splice(0);
    alunos.splice(0);
    nucleos.splice(0);
    responsaveis.splice(0);
  }

  // ── Professor ──
  async function salvarProf(dados: Professor): Promise<void> {
    if (isLocalMode) {
      if (dados.id) {
        const i = professores.findIndex(p => p.id === dados.id);
        if (i >= 0) Object.assign(professores[i], dados);
      } else {
        professores.push({ ...dados, id: crypto.randomUUID() });
      }
      saveCache();
      return;
    }
    if (dados.id) {
      const { error } = await getSupabase().from('professores').update(professorToRow(dados)).eq('id', dados.id);
      if (error) throw error;
      const i = professores.findIndex(p => p.id === dados.id);
      if (i >= 0) Object.assign(professores[i], dados);
    } else {
      const { data, error } = await getSupabase().from('professores').insert(professorToRow(dados)).select().single();
      if (error) throw error;
      professores.push(professorFromRow(data as ProfessorRow));
    }
    saveCache();
  }
  async function delProf(id: string): Promise<void> {
    const professor = professores.find(item => item.id === id);
    if (professor) await snapshotCadastroEmAulas('professor', id, professor.nome);
    if (!isLocalMode) {
      const { error } = await getSupabase().from('professores').delete().eq('id', id);
      if (error) throw error;
    }
    const index = professores.findIndex(p => p.id === id);
    if (index >= 0) professores.splice(index, 1);
    saveCache();
  }

  // ── Aluno ──
  async function salvarAluno(dados: Aluno): Promise<void> {
    if (isLocalMode) {
      if (dados.id) {
        const i = alunos.findIndex(a => a.id === dados.id);
        if (i >= 0) Object.assign(alunos[i], dados);
      } else {
        alunos.push({ ...dados, id: crypto.randomUUID() });
      }
      saveCache();
      return;
    }
    if (dados.id) {
      const { error } = await getSupabase().from('alunos').update(alunoToRow(dados)).eq('id', dados.id);
      if (error) throw error;
      const i = alunos.findIndex(a => a.id === dados.id);
      if (i >= 0) Object.assign(alunos[i], dados);
    } else {
      const { data, error } = await getSupabase().from('alunos').insert(alunoToRow(dados)).select().single();
      if (error) throw error;
      alunos.push(alunoFromRow(data as AlunoRow));
    }
    saveCache();
  }
  async function delAluno(id: string): Promise<void> {
    const aluno = alunos.find(item => item.id === id);
    if (aluno) await snapshotCadastroEmAulas('aluno', id, aluno.nome);
    if (!isLocalMode) {
      const { error } = await getSupabase().from('alunos').delete().eq('id', id);
      if (error) throw error;
    }
    const index = alunos.findIndex(a => a.id === id);
    if (index >= 0) alunos.splice(index, 1);
    saveCache();
  }

  // ── Núcleo ──
  async function salvarNucleo(dados: Nucleo): Promise<void> {
    if (isLocalMode) {
      if (dados.id) {
        const i = nucleos.findIndex(n => n.id === dados.id);
        if (i >= 0) Object.assign(nucleos[i], dados);
      } else {
        nucleos.push({ ...dados, id: crypto.randomUUID() });
      }
      saveCache();
      return;
    }
    if (dados.id) {
      const { error } = await getSupabase().from('nucleos').update(nucleoToRow(dados)).eq('id', dados.id);
      if (error) throw error;
      const i = nucleos.findIndex(n => n.id === dados.id);
      if (i >= 0) Object.assign(nucleos[i], dados);
    } else {
      const { data, error } = await getSupabase().from('nucleos').insert(nucleoToRow(dados)).select().single();
      if (error) throw error;
      nucleos.push(nucleoFromRow(data as NucleoRow));
    }
    saveCache();
  }
  async function delNucleo(id: string): Promise<void> {
    const nucleo = nucleos.find(item => item.id === id);
    if (nucleo) await snapshotCadastroEmAulas('nucleo', id, nucleo.nome);
    if (!isLocalMode) {
      const { error } = await getSupabase().from('nucleos').delete().eq('id', id);
      if (error) throw error;
    }
    const index = nucleos.findIndex(n => n.id === id);
    if (index >= 0) nucleos.splice(index, 1);
    saveCache();
  }

  // ── Responsável ──
  async function salvarResp(dados: Responsavel): Promise<void> {
    if (isLocalMode) {
      if (dados.id) {
        const i = responsaveis.findIndex(r => r.id === dados.id);
        if (i >= 0) Object.assign(responsaveis[i], dados);
      } else {
        responsaveis.push({ ...dados, id: crypto.randomUUID() });
      }
      saveCache();
      return;
    }
    if (dados.id) {
      const { error } = await getSupabase().from('responsaveis').update(responsavelToRow(dados)).eq('id', dados.id);
      if (error) throw error;
      const i = responsaveis.findIndex(r => r.id === dados.id);
      if (i >= 0) Object.assign(responsaveis[i], dados);
    } else {
      const { data, error } = await getSupabase().from('responsaveis').insert(responsavelToRow(dados)).select().single();
      if (error) throw error;
      responsaveis.push(responsavelFromRow(data as ResponsavelRow));
    }
    saveCache();
  }
  async function delResp(id: string): Promise<void> {
    // Remove vínculo dos alunos antes de excluir o responsável
    const vinculados = alunos.filter(a => a.responsavelId === id);
    for (const al of vinculados) {
      if (!isLocalMode) await getSupabase().from('alunos').update({ responsavel_id: null }).eq('id', al.id);
      al.responsavelId = '';
    }
    if (!isLocalMode) {
      const { error } = await getSupabase().from('responsaveis').delete().eq('id', id);
      if (error) throw error;
    }
    const index = responsaveis.findIndex(r => r.id === id);
    if (index >= 0) responsaveis.splice(index, 1);
    saveCache();
  }

  // Desativa o responsável e, junto, todos os alunos vinculados a ele que
  // ainda estejam ativos (usado quando o usuário confirma a desativação em
  // cascata na tela de Responsáveis; reativar continua sendo feito um a um).
  async function desativarRespComAlunos(id: string): Promise<void> {
    const resp = responsaveis.find(r => r.id === id);
    if (resp && resp.ativo) await salvarResp({ ...resp, ativo: false });
    const vinculados = alunos.filter(a => a.responsavelId === id && a.ativo);
    for (const al of vinculados) await salvarAluno({ ...al, ativo: false });
  }

  async function limparTudo(): Promise<void> {
    if (!isLocalMode) {
      const results = await Promise.all([
        getSupabase().from('professores').delete().not('id', 'is', null),
        getSupabase().from('alunos').delete().not('id', 'is', null),
        getSupabase().from('nucleos').delete().not('id', 'is', null),
        getSupabase().from('responsaveis').delete().not('id', 'is', null),
      ]);
      const failed = results.find(result => result.error)?.error;
      if (failed) throw failed;
    }
    limparEstadoLocal();
    saveCache();
  }

  return {
    professores, alunos, nucleos, responsaveis, loading,
    professoresAtivos, alunosAtivos, responsaveisAtivos, nucleosAtivos,
    getNucleoNome, getProfNome, getAlunoNome, getRespNome,
    getAlunosDoResponsavel, getAlunoResponsavel,
    fetchAll, limparEstadoLocal, clearCatalogCache,
    salvarProf, delProf,
    salvarAluno, delAluno,
    salvarNucleo, delNucleo,
    salvarResp, delResp, desativarRespComAlunos,
    limparTudo,
  };
});
