// Conversão entre o formato do banco (snake_case, ids uuid) e os tipos do
// domínio da aplicação (camelCase) — mantém o resto do app (stores, views,
// modais) exatamente como estava antes do Supabase.

import type { NucleoRow, ProfessorRow, ResponsavelRow, AlunoRow, AulaRow, RecebimentoRow, RepasseRow } from '../types/db';
import type { Nucleo, Professor, Responsavel, Aluno, Aula, AulaProfessor, AulaAluno, Recebimento, Repasse, AlocacaoRecebimento } from '../types/domain';

export function nucleoFromRow(r: NucleoRow): Nucleo {
  return { id: r.id, nome: r.nome, endereco: r.endereco ?? '', observacoes: r.observacoes ?? '', ativo: r.ativo };
}
export function nucleoToRow(n: Nucleo) {
  return { nome: n.nome, endereco: n.endereco, observacoes: n.observacoes, ativo: n.ativo };
}

export function professorFromRow(r: ProfessorRow): Professor {
  return { id: r.id, nome: r.nome, nivel: r.nivel as Professor['nivel'], peso: r.peso, ativo: r.ativo };
}
export function professorToRow(p: Professor) {
  return { nome: p.nome, nivel: p.nivel, peso: p.peso, ativo: p.ativo };
}

export function responsavelFromRow(r: ResponsavelRow): Responsavel {
  const nomeLegado = [r.nome_pai, r.nome_mae].filter(Boolean).join(' e ');
  const parentescoLegado = r.nome_pai && !r.nome_mae ? 'pai' : r.nome_mae && !r.nome_pai ? 'mae' : 'responsavel';
  const parentescosValidos = ['pai', 'mae', 'responsavel', 'avo', 'outro'] as const;
  const possuiContatoGenerico = !!(r.nome ?? '').trim();
  const parentesco = !possuiContatoGenerico && nomeLegado
    ? parentescoLegado
    : parentescosValidos.includes(r.parentesco as typeof parentescosValidos[number])
    ? r.parentesco as Responsavel['parentesco']
    : parentescoLegado;
  return {
    id: r.id,
    nome: (r.nome ?? '').trim() || nomeLegado,
    parentesco,
    telefone: (r.telefone ?? '').trim() || r.telefone_pai || r.telefone_mae || '',
    email: (r.email ?? '').trim() || r.email_pai || r.email_mae || '',
    observacoes: r.observacoes ?? '', ativo: r.ativo,
  };
}
export function responsavelToRow(r: Responsavel) {
  return {
    nome: r.nome, telefone: r.telefone, email: r.email, parentesco: r.parentesco,
    observacoes: r.observacoes, ativo: r.ativo,
  };
}

export function alunoFromRow(r: AlunoRow): Aluno {
  return {
    id: r.id, nome: r.nome, telefone: r.telefone ?? '', responsavelId: r.responsavel_id ?? '',
    valorPadrao: r.valor_padrao,
    observacoes: r.observacoes ?? '', ativo: r.ativo,
  };
}
export function alunoToRow(a: Aluno) {
  return {
    nome: a.nome, telefone: a.telefone, responsavel_id: a.responsavelId || null,
    valor_padrao: a.valorPadrao,
    observacoes: a.observacoes, ativo: a.ativo,
  };
}

export function aulaFromRow(r: AulaRow): Aula {
  return {
    id: r.id, data: r.data, nucleoId: r.nucleo_id ?? '', nucleoNome: r.nucleo_nome ?? '',
    professores: (r.professores as AulaProfessor[]) ?? [],
    alunos: ((r.alunos as AulaAluno[]) ?? []).map(({ alunoId, alunoNome, valorPago, presente }) => ({
      alunoId, alunoNome, valorPago, presente,
    })),
    observacoes: r.observacoes ?? '',
  };
}
export function aulaToRow(a: Aula) {
  return {
    data: a.data, nucleo_id: a.nucleoId || null, nucleo_nome: a.nucleoNome ?? '',
    professores: a.professores.map(({ professorId, professorNome, pesoAplicado }) => ({ professorId, professorNome, pesoAplicado })),
    alunos: a.alunos.map(({ alunoId, alunoNome, valorPago, presente }) => ({ alunoId, alunoNome, valorPago, presente })),
    observacoes: a.observacoes,
  };
}

export function recebimentoFromRow(row: RecebimentoRow): Recebimento {
  const alocacoes = Array.isArray(row.alocacoes) ? row.alocacoes as AlocacaoRecebimento[] : [];
  return {
    id: row.id,
    alunoId: row.aluno_id,
    alunoNome: row.aluno_nome,
    data: row.data,
    forma: row.forma,
    valor: Number(row.valor),
    alocacoes,
  };
}
export function recebimentoToRow(recebimento: Recebimento) {
  return {
    aluno_id: recebimento.alunoId,
    aluno_nome: recebimento.alunoNome,
    data: recebimento.data,
    forma: recebimento.forma,
    valor: recebimento.valor,
    alocacoes: recebimento.alocacoes,
  };
}

export function repasseFromRow(row: RepasseRow): Repasse {
  return {
    id: row.id,
    professorId: row.professor_id,
    professorNome: row.professor_nome,
    data: row.data,
    mesReferencia: row.mes_referencia,
    valor: Number(row.valor),
  };
}
export function repasseToRow(repasse: Repasse) {
  return {
    professor_id: repasse.professorId,
    professor_nome: repasse.professorNome,
    data: repasse.data,
    mes_referencia: repasse.mesReferencia,
    valor: repasse.valor,
  };
}
