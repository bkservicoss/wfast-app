-- wFAST · área (schema) wfast no banco integrado da BK Serviços & Sistemas (projeto nmrxdymgxqlgrgeizgso).
-- Bots de WhatsApp (API oficial da Meta), respostas prontas, conversas e mensagens.
-- Quem acessa: a Área da Equipe (área "wfast", módulo BK), pelas visões equipe.wfast_* (migração 011 do bkservicoss.github.io),
-- e as Edge Functions wfast-webhook e wfast-painel, com a chave de serviço.
-- O token da Meta de cada bot fica em wfast.segredos_bot: sem política nenhuma, só as funções leem.

create schema if not exists wfast;
grant usage on schema wfast to authenticated, service_role;

-- ---------- bots ----------
create table if not exists wfast.bots (
  id uuid primary key default gen_random_uuid(),
  cliente_id bigint references equipe.clientes (id) on delete set null,
  nome text not null check (length(nome) between 1 and 80),
  telefone text,                                   -- número exibido, só para a equipe reconhecer
  phone_number_id text unique,                     -- "Identificação do número de telefone" na Meta
  waba_id text,                                    -- "Identificação da conta do WhatsApp Business"
  ativo boolean not null default false,
  boas_vindas text not null default 'Olá! Aqui é o atendimento automático. Como podemos ajudar?',
  menu_titulo text not null default 'Responda com o número da opção:',
  nao_entendi text not null default 'Não entendemos sua mensagem. Veja as opções abaixo ou digite *atendente* para falar com a equipe.',
  fora_horario text not null default 'Nosso atendimento está fora do horário agora. Deixe sua mensagem que a equipe responde assim que voltar.',
  horario jsonb not null default '{"seg":["08:00","18:00"],"ter":["08:00","18:00"],"qua":["08:00","18:00"],"qui":["08:00","18:00"],"sex":["08:00","18:00"]}'::jsonb,
  fuso text not null default 'America/Sao_Paulo',
  palavras_atendente text[] not null default array['atendente', 'humano', 'pessoa', 'falar com alguem'],
  msg_atendente text not null default 'Certo! Vamos chamar alguém da equipe para continuar com você.',
  devolver_horas int not null default 12 check (devolver_horas between 1 and 168),
  ia_ativa boolean not null default false,
  ia_contexto text not null default '',             -- informações do negócio para a IA (endereço, serviços, regras)
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- ---------- respostas prontas (menu numerado e palavras-chave) ----------
create table if not exists wfast.respostas (
  id bigint generated always as identity primary key,
  bot_id uuid not null references wfast.bots (id) on delete cascade,
  tipo text not null default 'menu' check (tipo in ('menu', 'palavra')),
  opcao int check (opcao between 1 and 99),        -- número no menu (só tipo menu)
  titulo text not null check (length(titulo) between 1 and 60),
  gatilhos text[] not null default '{}',           -- palavras que disparam a resposta
  texto text not null default '',
  acao text not null default 'responder' check (acao in ('responder', 'atendente')),
  ordem int not null default 0,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create index if not exists respostas_bot_idx on wfast.respostas (bot_id, ordem);
create unique index if not exists respostas_opcao_uq on wfast.respostas (bot_id, opcao) where tipo = 'menu';

-- ---------- conversas ----------
create table if not exists wfast.conversas (
  id bigint generated always as identity primary key,
  bot_id uuid not null references wfast.bots (id) on delete cascade,
  wa_id text not null,                             -- número do contato (formato da Meta, só dígitos)
  nome text,
  estado text not null default 'bot' check (estado in ('bot', 'atendente', 'encerrada')),
  responsavel uuid,
  nao_lidas int not null default 0,
  ultima_entrada_em timestamptz,                   -- abre a janela de 24 h da Meta
  ultima_em timestamptz not null default now(),
  criado_em timestamptz not null default now(),
  unique (bot_id, wa_id)
);
create index if not exists conversas_lista_idx on wfast.conversas (bot_id, ultima_em desc);

-- ---------- mensagens ----------
create table if not exists wfast.mensagens (
  id bigint generated always as identity primary key,
  conversa_id bigint not null references wfast.conversas (id) on delete cascade,
  direcao text not null check (direcao in ('entrada', 'saida')),
  autor text not null check (autor in ('cliente', 'bot', 'ia', 'equipe')),
  user_id uuid,
  texto text not null default '',
  wamid text unique,                               -- id da mensagem na Meta (evita processar duas vezes)
  status text,                                     -- sent, delivered, read, failed
  criado_em timestamptz not null default now()
);
create index if not exists mensagens_conversa_idx on wfast.mensagens (conversa_id, criado_em);

-- ---------- token da Meta de cada bot (só as Edge Functions) ----------
create table if not exists wfast.segredos_bot (
  bot_id uuid primary key references wfast.bots (id) on delete cascade,
  access_token text not null,
  atualizado_em timestamptz not null default now()
);

create or replace function wfast.tem_token(p_bot uuid) returns boolean
language sql stable security definer set search_path = wfast, public as $$
  select exists (select 1 from wfast.segredos_bot where bot_id = p_bot)
$$;
revoke all on function wfast.tem_token(uuid) from public, anon;
grant execute on function wfast.tem_token(uuid) to authenticated, service_role;

create or replace function wfast.tocar() returns trigger language plpgsql set search_path = wfast, public as $$
begin new.atualizado_em := now(); return new; end $$;
drop trigger if exists bots_tocar on wfast.bots;
create trigger bots_tocar before update on wfast.bots for each row execute function wfast.tocar();

-- ---------- acesso ----------
-- Equipe: quem tem a área "wfast" no módulo BK (Administrativo → Permissões). As funções usam a chave de serviço.
alter table wfast.bots enable row level security;
alter table wfast.respostas enable row level security;
alter table wfast.conversas enable row level security;
alter table wfast.mensagens enable row level security;
alter table wfast.segredos_bot enable row level security;

do $$
declare t text;
begin
  foreach t in array array['bots', 'respostas', 'conversas', 'mensagens'] loop
    execute format('drop policy if exists %1$s_equipe on wfast.%1$s', t);
    execute format('create policy %1$s_equipe on wfast.%1$s for all to authenticated using (equipe.pode(''wfast'', ''bk'')) with check (equipe.pode(''wfast'', ''bk''))', t);
    execute format('grant select, insert, update, delete on wfast.%s to authenticated', t);
  end loop;
end $$;

revoke all on wfast.segredos_bot from anon, authenticated;
grant all on all tables in schema wfast to service_role;
grant usage, select on all sequences in schema wfast to authenticated, service_role;
