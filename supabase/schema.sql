-- ═══════════════════════════════════════════════════════════════
-- Clube de Xadrez — schema do Supabase
-- Rode este script inteiro no SQL Editor do seu projeto Supabase
-- (Painel → SQL Editor → New query → colar → Run).
-- Pode rodar de novo sem problema: usa "if not exists" / "or replace".
-- ═══════════════════════════════════════════════════════════════

-- ── NÚCLEOS ──
create table if not exists public.nucleos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  endereco text default '',
  observacoes text default '',
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

-- coluna nova pra quem já tinha rodado o schema antes de existir desativação de núcleo
alter table public.nucleos add column if not exists ativo boolean not null default true;

-- ── PROFESSORES ──
create table if not exists public.professores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  nivel text not null default 'professor',
  peso numeric not null default 1.5,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

-- ── RESPONSÁVEIS ──
create table if not exists public.responsaveis (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  telefone text default '',
  email text default '',
  observacoes text default '',
  parentesco text not null default 'responsavel',
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

-- colunas novas pra registrar pai e mãe separadamente no mesmo responsável
-- (cada um com nome/telefone/email); as colunas antigas (nome/telefone/email)
-- ficam como legado e não são mais usadas pelo app.
alter table public.responsaveis add column if not exists nome_pai text default '';
alter table public.responsaveis add column if not exists telefone_pai text default '';
alter table public.responsaveis add column if not exists email_pai text default '';
alter table public.responsaveis add column if not exists nome_mae text default '';
alter table public.responsaveis add column if not exists telefone_mae text default '';
alter table public.responsaveis add column if not exists email_mae text default '';
alter table public.responsaveis add column if not exists parentesco text not null default 'responsavel';

-- As colunas antigas continuam disponíveis para ler cadastros existentes.
alter table public.responsaveis alter column nome drop not null;
alter table public.responsaveis alter column nome set default '';

-- ── ALUNOS ──
create table if not exists public.alunos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  telefone text default '',
  responsavel_id uuid references public.responsaveis(id) on delete set null,
  valor_padrao numeric not null default 15,
  observacoes text default '',
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

-- ── AULAS ──
-- professores/alunos ficam em JSONB (mesmo formato usado no app) porque
-- são "fotografias" da aula: peso do professor e valor pago do aluno
-- congelados no momento do registro, sem depender do cadastro atual.
create table if not exists public.aulas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  data date not null,
  nucleo_id uuid references public.nucleos(id) on delete set null,
  nucleo_nome text not null default '',
  professores jsonb not null default '[]'::jsonb,
  alunos jsonb not null default '[]'::jsonb,
  observacoes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.aulas add column if not exists nucleo_nome text not null default '';

-- Recebimentos guardam os valores alocados às aulas para permitir pagamentos
-- parciais e estornos sem alterar o histórico das aulas.
create table if not exists public.recebimentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  aluno_id uuid not null,
  aluno_nome text not null default '',
  data date not null,
  forma text not null check (forma in ('pix', 'dinheiro', 'outro')),
  valor numeric(12, 2) not null check (valor > 0),
  alocacoes jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- Repasses são vinculados ao mês de referência, independente da data paga.
create table if not exists public.repasses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  professor_id uuid not null,
  professor_nome text not null default '',
  data date not null,
  mes_referencia text not null,
  valor numeric(12, 2) not null check (valor > 0),
  created_at timestamptz not null default now()
);

-- ── CONFIGURAÇÕES DO APP ──
-- Linha única (id fixo) com opções globais, lida ANTES do login (a tela de
-- login precisa saber se deve oferecer "Criar conta"), por isso não tem
-- user_id nem fica atrás de RLS de dono.
create table if not exists public.app_settings (
  id boolean primary key default true, -- sempre 'true', garante 1 única linha
  permitir_cadastro boolean not null default true,
  cache_ttl_minutos integer not null default 30,
  chave_pix text not null default '',
  nome_recebedor text not null default '',
  updated_at timestamptz not null default now(),
  constraint app_settings_singleton check (id = true)
);

-- coluna nova pra quem já tinha rodado o schema antes de existir cache
alter table public.app_settings add column if not exists cache_ttl_minutos integer not null default 30;
alter table public.app_settings add column if not exists chave_pix text not null default '';
alter table public.app_settings add column if not exists nome_recebedor text not null default '';

insert into public.app_settings (id, permitir_cadastro, cache_ttl_minutos)
values (true, true, 30)
on conflict (id) do nothing;

-- Índices úteis
create index if not exists idx_aulas_user_data on public.aulas (user_id, data desc);
create index if not exists idx_alunos_user on public.alunos (user_id);
create index if not exists idx_professores_user on public.professores (user_id);
create index if not exists idx_nucleos_user on public.nucleos (user_id);
create index if not exists idx_responsaveis_user on public.responsaveis (user_id);
create index if not exists idx_recebimentos_data on public.recebimentos (data desc);
create index if not exists idx_recebimentos_aluno on public.recebimentos (aluno_id);
create index if not exists idx_repasses_referencia on public.repasses (mes_referencia);
create index if not exists idx_repasses_professor on public.repasses (professor_id);

-- ── updated_at automático em aulas ──
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_aulas_updated_at on public.aulas;
create trigger trg_aulas_updated_at
  before update on public.aulas
  for each row execute function public.set_updated_at();

drop trigger if exists trg_app_settings_updated_at on public.app_settings;
create trigger trg_app_settings_updated_at
  before update on public.app_settings
  for each row execute function public.set_updated_at();

-- ═══════════════════════════════════════════════════════════════
-- ROW LEVEL SECURITY — app de equipe: qualquer usuário autenticado
-- vê e edita os dados de todo mundo (dados compartilhados do time,
-- não isolados por dono). user_id continua gravado em cada registro
-- só como registro de quem criou (auditoria), não é mais usado para
-- restringir acesso.
-- ═══════════════════════════════════════════════════════════════

alter table public.nucleos enable row level security;
alter table public.professores enable row level security;
alter table public.responsaveis enable row level security;
alter table public.alunos enable row level security;
alter table public.aulas enable row level security;
alter table public.recebimentos enable row level security;
alter table public.repasses enable row level security;
alter table public.app_settings enable row level security;

drop policy if exists "nucleos_owner" on public.nucleos;
drop policy if exists "nucleos_team" on public.nucleos;
create policy "nucleos_team" on public.nucleos
  for all using (auth.uid() is not null) with check (auth.uid() is not null);

drop policy if exists "professores_owner" on public.professores;
drop policy if exists "professores_team" on public.professores;
create policy "professores_team" on public.professores
  for all using (auth.uid() is not null) with check (auth.uid() is not null);

drop policy if exists "responsaveis_owner" on public.responsaveis;
drop policy if exists "responsaveis_team" on public.responsaveis;
create policy "responsaveis_team" on public.responsaveis
  for all using (auth.uid() is not null) with check (auth.uid() is not null);

drop policy if exists "alunos_owner" on public.alunos;
drop policy if exists "alunos_team" on public.alunos;
create policy "alunos_team" on public.alunos
  for all using (auth.uid() is not null) with check (auth.uid() is not null);

drop policy if exists "aulas_owner" on public.aulas;
drop policy if exists "aulas_team" on public.aulas;
create policy "aulas_team" on public.aulas
  for all using (auth.uid() is not null) with check (auth.uid() is not null);

drop policy if exists "recebimentos_team" on public.recebimentos;
create policy "recebimentos_team" on public.recebimentos
  for all using (auth.uid() is not null) with check (auth.uid() is not null);

drop policy if exists "repasses_team" on public.repasses;
create policy "repasses_team" on public.repasses
  for all using (auth.uid() is not null) with check (auth.uid() is not null);

-- app_settings: qualquer um (mesmo deslogado) pode LER — a tela de login
-- precisa saber se deve oferecer "Criar conta" antes de autenticar.
-- Só usuários autenticados podem alterar.
drop policy if exists "app_settings_select_all" on public.app_settings;
create policy "app_settings_select_all" on public.app_settings
  for select using (true);

drop policy if exists "app_settings_update_authenticated" on public.app_settings;
create policy "app_settings_update_authenticated" on public.app_settings
  for update using (auth.uid() is not null) with check (auth.uid() is not null);
