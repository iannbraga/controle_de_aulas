import type { Backup, Aula, AulaProfessor, AulaAluno } from '../types/domain';
import { getSupabase } from './supabase';
import { aulaToRow, nucleoToRow, professorToRow, responsavelToRow, alunoToRow, recebimentoToRow, repasseToRow } from './mappers';
import { normalizeBackup } from './localDatabase';

export interface MigrationResult {
  nucleos: number;
  professores: number;
  alunos: number;
  responsaveis: number;
  aulas: number;
  recebimentos: number;
  repasses: number;
}

function garantirImportacao(error: { message: string } | null, entidade: string): void {
  if (error) throw new Error(`Erro ao importar ${entidade}: ${error.message}`);
}

export async function importBackupToSupabase(backup: Partial<Backup>): Promise<MigrationResult> {
  const dados = normalizeBackup(backup);
  const nucleoIdMap: Record<string, string> = {};
  const professorIdMap: Record<string, string> = {};
  const responsavelIdMap: Record<string, string> = {};
  const alunoIdMap: Record<string, string> = {};
  const aulaIdMap: Record<string, string> = {};
  const alunoNomeMap = new Map(dados.alunos.map(aluno => [aluno.id, aluno.nome]));
  const professorNomeMap = new Map(dados.professores.map(professor => [professor.id, professor.nome]));
  const nucleoNomeMap = new Map(dados.nucleos.map(nucleo => [nucleo.id, nucleo.nome]));

  for (const nucleo of dados.nucleos) {
    const { data, error } = await getSupabase().from('nucleos').insert(nucleoToRow(nucleo)).select('id').single();
    garantirImportacao(error, `núcleo "${nucleo.nome}"`);
    if (!data) throw new Error(`Erro ao importar núcleo "${nucleo.nome}": nenhum ID foi retornado.`);
    nucleoIdMap[nucleo.id] = data.id;
  }

  for (const responsavel of dados.responsaveis) {
    const { data, error } = await getSupabase().from('responsaveis').insert(responsavelToRow(responsavel)).select('id').single();
    garantirImportacao(error, 'responsável');
    if (!data) throw new Error('Erro ao importar responsável: nenhum ID foi retornado.');
    responsavelIdMap[responsavel.id] = data.id;
  }

  for (const professor of dados.professores) {
    const { data, error } = await getSupabase().from('professores').insert(professorToRow(professor)).select('id').single();
    garantirImportacao(error, `professor "${professor.nome}"`);
    if (!data) throw new Error(`Erro ao importar professor "${professor.nome}": nenhum ID foi retornado.`);
    professorIdMap[professor.id] = data.id;
  }

  for (const aluno of dados.alunos) {
    const row = alunoToRow(aluno);
    row.responsavel_id = aluno.responsavelId ? responsavelIdMap[aluno.responsavelId] ?? null : null;
    const { data, error } = await getSupabase().from('alunos').insert(row).select('id').single();
    garantirImportacao(error, `aluno "${aluno.nome}"`);
    if (!data) throw new Error(`Erro ao importar aluno "${aluno.nome}": nenhum ID foi retornado.`);
    alunoIdMap[aluno.id] = data.id;
  }

  for (const aula of dados.aulas) {
    const professores: AulaProfessor[] = aula.professores
      .filter(professor => professorIdMap[professor.professorId])
      .map(professor => ({
        ...professor,
        professorId: professorIdMap[professor.professorId],
        professorNome: professor.professorNome || professorNomeMap.get(professor.professorId) || '',
      }));
    const alunos: AulaAluno[] = aula.alunos
      .filter(aluno => alunoIdMap[aluno.alunoId])
      .map(aluno => ({
        ...aluno,
        alunoId: alunoIdMap[aluno.alunoId],
        alunoNome: aluno.alunoNome || alunoNomeMap.get(aluno.alunoId) || '',
      }));
    const remapeada: Aula = {
      ...aula,
      nucleoId: aula.nucleoId ? nucleoIdMap[aula.nucleoId] ?? '' : '',
      nucleoNome: aula.nucleoNome || nucleoNomeMap.get(aula.nucleoId) || 'Núcleo removido',
      professores,
      alunos,
    };
    const { data, error } = await getSupabase().from('aulas').insert(aulaToRow(remapeada)).select('id').single();
    garantirImportacao(error, `aula de ${remapeada.data}`);
    if (!data) throw new Error(`Erro ao importar aula de ${remapeada.data}: nenhum ID foi retornado.`);
    aulaIdMap[aula.id] = data.id;
  }

  const recebimentos = dados.recebimentos.flatMap(recebimento => {
    const alunoId = alunoIdMap[recebimento.alunoId];
    if (!alunoId) return [];
    const alocacoes = recebimento.alocacoes.flatMap(alocacao => {
      const aulaId = aulaIdMap[alocacao.aulaId];
      return aulaId ? [{ aulaId, valor: alocacao.valor }] : [];
    });
    if (alocacoes.length === 0) return [];
    return [{
      ...recebimento,
      alunoId,
      alunoNome: recebimento.alunoNome || alunoNomeMap.get(recebimento.alunoId) || 'Aluno removido',
      alocacoes,
    }];
  });
  if (recebimentos.length) {
    const { error } = await getSupabase().from('recebimentos').insert(recebimentos.map(recebimentoToRow));
    garantirImportacao(error, 'recebimentos');
  }

  const repasses = dados.repasses.flatMap(repasse => {
    const professorId = professorIdMap[repasse.professorId];
    if (!professorId) return [];
    return [{
      ...repasse,
      professorId,
      professorNome: repasse.professorNome || professorNomeMap.get(repasse.professorId) || 'Professor removido',
    }];
  });
  if (repasses.length) {
    const { error } = await getSupabase().from('repasses').insert(repasses.map(repasseToRow));
    garantirImportacao(error, 'repasses');
  }

  return {
    nucleos: Object.keys(nucleoIdMap).length,
    professores: Object.keys(professorIdMap).length,
    alunos: Object.keys(alunoIdMap).length,
    responsaveis: Object.keys(responsavelIdMap).length,
    aulas: Object.keys(aulaIdMap).length,
    recebimentos: recebimentos.length,
    repasses: repasses.length,
  };
}

export async function migrateLegacyPaymentsToSupabase(): Promise<void> {
  const [aulasResult, recebimentosResult] = await Promise.all([
    getSupabase().from('aulas').select('id, data, alunos'),
    getSupabase().from('recebimentos').select('aluno_id, alocacoes'),
  ]);
  garantirImportacao(aulasResult.error, 'aulas antigas');
  garantirImportacao(recebimentosResult.error, 'recebimentos existentes');

  const jaAlocados = new Set<string>();
  for (const recebimento of recebimentosResult.data ?? []) {
    const alocacoes = Array.isArray(recebimento.alocacoes) ? recebimento.alocacoes as { aulaId: string }[] : [];
    for (const alocacao of alocacoes) jaAlocados.add(`${recebimento.aluno_id}:${alocacao.aulaId}`);
  }

  const legado = (aulasResult.data ?? []).flatMap(aula => {
    const alunos = Array.isArray(aula.alunos) ? aula.alunos as (AulaAluno & { pago?: boolean })[] : [];
    return alunos.flatMap(aluno => {
      const chave = `${aluno.alunoId}:${aula.id}`;
      if (!aluno.pago || aluno.presente === false || jaAlocados.has(chave) || aluno.valorPago <= 0) return [];
      jaAlocados.add(chave);
      return [{
        aluno_id: aluno.alunoId,
        aluno_nome: aluno.alunoNome || 'Aluno removido',
        data: aula.data,
        forma: 'outro',
        valor: aluno.valorPago,
        alocacoes: [{ aulaId: aula.id, valor: aluno.valorPago }],
      }];
    });
  });
  if (!legado.length) return;
  const { error } = await getSupabase().from('recebimentos').insert(legado);
  garantirImportacao(error, 'pagamentos antigos');
}
