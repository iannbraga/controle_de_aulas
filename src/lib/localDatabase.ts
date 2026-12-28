import type { Aluno, Aula, Backup, Nucleo, Professor, Recebimento, Repasse, Responsavel } from '../types/domain';
import { loadData, persistData } from './persistence';

export interface LocalImportResult {
  aulas: number;
  professores: number;
}

export function normalizeBackup(source: Partial<Backup>): Backup {
  const aulas = (source.aulas ?? []).map(({ id, data, nucleoId, nucleoNome, professores, alunos, observacoes }) => ({
    id,
    data,
    nucleoId,
    nucleoNome,
    professores: (professores ?? []).map(({ professorId, professorNome, pesoAplicado }) => ({ professorId, professorNome, pesoAplicado })),
    alunos: (alunos ?? []).map(({ alunoId, alunoNome, valorPago, presente }) => ({ alunoId, alunoNome, valorPago, presente })),
    observacoes,
  }));
  const recebimentos: Recebimento[] = (source.recebimentos ?? []).map(recebimento => ({
    ...recebimento,
    forma: recebimento.forma === 'pix' || recebimento.forma === 'dinheiro' ? recebimento.forma : 'outro',
    alocacoes: recebimento.alocacoes ?? [],
  }));
  const alocacoesExistentes = new Set(
    recebimentos.flatMap(recebimento => recebimento.alocacoes.map(alocacao => `${recebimento.alunoId}:${alocacao.aulaId}`)),
  );
  for (const aula of source.aulas ?? []) {
    for (const aluno of aula.alunos ?? []) {
      const chave = `${aluno.alunoId}:${aula.id}`;
      if (!aluno.pago || alocacoesExistentes.has(chave)) continue;
      recebimentos.push({
        id: `legacy-${aula.id}-${aluno.alunoId}`,
        alunoId: aluno.alunoId,
        alunoNome: aluno.alunoNome ?? '',
        data: aula.data,
        forma: 'outro',
        valor: aluno.valorPago,
        alocacoes: [{ aulaId: aula.id, valor: aluno.valorPago }],
      });
      alocacoesExistentes.add(chave);
    }
  }

  return {
    professores: (source.professores ?? []).map(({ id, nome, nivel, peso, ativo }) => ({ id, nome, nivel, peso, ativo })),
    alunos: (source.alunos ?? []).map(({ id, nome, telefone, responsavelId, valorPadrao, observacoes, ativo }) => ({
      id, nome, telefone, responsavelId, valorPadrao, observacoes, ativo,
    })),
    nucleos: (source.nucleos ?? []).map(({ id, nome, endereco, observacoes, ativo }) => ({
      id, nome, endereco, observacoes, ativo,
    })),
    aulas,
    responsaveis: (source.responsaveis ?? []).map(responsavel => {
      const parentescoLegado = responsavel.nomePai && !responsavel.nomeMae ? 'pai' : responsavel.nomeMae && !responsavel.nomePai ? 'mae' : 'responsavel';
      const parentescosValidos = ['pai', 'mae', 'responsavel', 'avo', 'outro'] as const;
      const parentesco = parentescosValidos.includes(responsavel.parentesco as typeof parentescosValidos[number])
        ? responsavel.parentesco as typeof parentescosValidos[number]
        : parentescoLegado;
      return {
        id: responsavel.id,
        nome: responsavel.nome?.trim() || [responsavel.nomePai, responsavel.nomeMae].filter(Boolean).join(' e '),
        parentesco,
        telefone: responsavel.telefone || responsavel.telefonePai || responsavel.telefoneMae || '',
        email: responsavel.email || responsavel.emailPai || responsavel.emailMae || '',
        observacoes: responsavel.observacoes,
        ativo: responsavel.ativo,
      };
    }),
    recebimentos,
    repasses: (source.repasses ?? []).map((repasse: Repasse) => ({ ...repasse })),
    config: {
      chavePix: source.config?.chavePix ?? '',
      nomeRecebedor: source.config?.nomeRecebedor ?? '',
    },
  };
}

function mapIds<T extends { id: string }>(items: T[]): { rows: T[]; ids: Map<string, string> } {
  const ids = new Map<string, string>();
  const rows = items.map(item => {
    const id = crypto.randomUUID();
    ids.set(item.id, id);
    return { ...item, id };
  });
  return { rows, ids };
}

export function readLocalDatabase(): Backup {
  return normalizeBackup(loadData());
}

export function writeLocalDatabase(data: Backup): void {
  persistData(data);
}

export function importBackupToLocalDatabase(backup: Partial<Backup>, replace: boolean): LocalImportResult {
  const configAtual = readLocalDatabase().config;
  const current = replace ? normalizeBackup({}) : readLocalDatabase();
  const imported = normalizeBackup(backup);
  const nucleos = mapIds<Nucleo>(imported.nucleos);
  const professores = mapIds<Professor>(imported.professores);
  const responsaveis = mapIds<Responsavel>(imported.responsaveis);
  const alunos = mapIds<Aluno>(imported.alunos);
  const aulas = mapIds<Aula>(imported.aulas);
  const novosAlunos = alunos.rows.map((aluno, index) => ({
    ...aluno,
    responsavelId: imported.alunos[index].responsavelId
      ? responsaveis.ids.get(imported.alunos[index].responsavelId) ?? ''
      : '',
  }));
  const novasAulas = aulas.rows.map(aula => ({
    ...aula,
    nucleoId: aula.nucleoId ? nucleos.ids.get(aula.nucleoId) ?? '' : '',
    professores: aula.professores
      .filter(professor => professores.ids.has(professor.professorId))
      .map(professor => ({ ...professor, professorId: professores.ids.get(professor.professorId) ?? '' })),
    alunos: aula.alunos
      .filter(aluno => alunos.ids.has(aluno.alunoId))
      .map(aluno => ({ ...aluno, alunoId: alunos.ids.get(aluno.alunoId) ?? '' })),
  }));
  const novosRecebimentos = imported.recebimentos.flatMap(recebimento => {
    const alunoId = alunos.ids.get(recebimento.alunoId);
    if (!alunoId) return [];
    const alocacoes = recebimento.alocacoes.flatMap(alocacao => {
      const aulaId = aulas.ids.get(alocacao.aulaId);
      return aulaId ? [{ aulaId, valor: alocacao.valor }] : [];
    });
    if (alocacoes.length === 0) return [];
    return [{ ...recebimento, id: crypto.randomUUID(), alunoId, alocacoes }];
  });
  const novosRepasses = imported.repasses.flatMap(repasse => {
    const professorId = professores.ids.get(repasse.professorId);
    return professorId ? [{ ...repasse, id: crypto.randomUUID(), professorId }] : [];
  });

  current.nucleos.push(...nucleos.rows);
  current.professores.push(...professores.rows);
  current.responsaveis.push(...responsaveis.rows);
  current.alunos.push(...novosAlunos);
  current.aulas.push(...novasAulas);
  current.recebimentos.push(...novosRecebimentos);
  current.repasses.push(...novosRepasses);
  if (replace) current.config = backup.config ? imported.config : configAtual;
  writeLocalDatabase(current);

  return { aulas: novasAulas.length, professores: professores.rows.length };
}
