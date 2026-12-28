// Formato das linhas como vêm do Supabase (snake_case) — espelha supabase/schema.sql.

export interface NucleoRow {
  id: string;
  user_id: string;
  nome: string;
  endereco: string | null;
  observacoes: string | null;
  ativo: boolean;
  created_at: string;
}

export interface ProfessorRow {
  id: string;
  user_id: string;
  nome: string;
  nivel: string;
  peso: number;
  ativo: boolean;
  created_at: string;
}

export interface ResponsavelRow {
  id: string;
  user_id: string;
  nome: string | null;
  telefone: string | null;
  email: string | null;
  nome_pai: string | null;
  telefone_pai: string | null;
  email_pai: string | null;
  nome_mae: string | null;
  telefone_mae: string | null;
  email_mae: string | null;
  parentesco: string | null;
  observacoes: string | null;
  ativo: boolean;
  created_at: string;
}

export interface AlunoRow {
  id: string;
  user_id: string;
  nome: string;
  telefone: string | null;
  responsavel_id: string | null;
  valor_padrao: number;
  observacoes: string | null;
  ativo: boolean;
  created_at: string;
}

export interface AulaRow {
  id: string;
  user_id: string;
  data: string;
  nucleo_id: string | null;
  nucleo_nome: string | null;
  professores: unknown; // AulaProfessor[]
  alunos: unknown; // AulaAluno[]
  observacoes: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecebimentoRow {
  id: string;
  user_id: string;
  aluno_id: string;
  aluno_nome: string;
  data: string;
  forma: 'pix' | 'dinheiro' | 'outro';
  valor: number;
  alocacoes: unknown;
  created_at: string;
}

export interface RepasseRow {
  id: string;
  user_id: string;
  professor_id: string;
  professor_nome: string;
  data: string;
  mes_referencia: string;
  valor: number;
  created_at: string;
}

export interface AppSettingsRow {
  id: true;
  permitir_cadastro: boolean;
  cache_ttl_minutos: number;
  chave_pix: string;
  nome_recebedor: string;
  updated_at: string;
}
