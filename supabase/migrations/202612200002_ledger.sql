create table fluxo.ledger (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references fluxo.workspaces(id),
 account_id uuid,
 foreign key(workspace_id,account_id) references fluxo.accounts(workspace_id,id),
 date date not null, currency text not null check(currency in ('BRL','USD','EUR')),
 kind text not null check(kind in ('Faturamento','Despesa')),
 description text not null, amount_minor bigint not null check(amount_minor>0),
 sales integer not null default 0, customers integer not null default 0, visits integer not null default 0,
 created_at timestamptz not null default now(), archived_at timestamptz
);
alter table fluxo.ledger enable row level security;
revoke all on fluxo.ledger from public;
create index ledger_period on fluxo.ledger(workspace_id,currency,date);
