create table fluxo.jobs(
 workspace_id uuid not null references fluxo.workspaces(id),
 key text not null, created_at timestamptz not null default now(),
 status text not null default 'Processando', result jsonb,primary key(workspace_id,key)
);
alter table fluxo.jobs enable row level security;
revoke all on fluxo.jobs from public;
alter table fluxo.workspaces add column frequencies text[] not null default '{}';
