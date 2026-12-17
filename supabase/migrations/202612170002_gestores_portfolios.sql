create table fluxo.members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references fluxo.workspaces(id) default '00000000-0000-4000-8000-000000000001',
  auth_id uuid unique not null,
  name text not null check (length(name) between 1 and 60),
  email text not null,
  kind text not null check (kind in ('gestor','outro')),
  platform_id uuid not null,
  created_at timestamptz not null default now(),
  unique(workspace_id,id),
  unique(workspace_id,id,platform_id),
  foreign key(workspace_id,platform_id) references fluxo.platforms(workspace_id,id)
);
create table fluxo.portfolios (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references fluxo.workspaces(id) default '00000000-0000-4000-8000-000000000001',
  name text not null,
  external_id text,
  unique(workspace_id,id),
  unique(workspace_id,external_id)
);
create unique index portfolios_name on fluxo.portfolios(workspace_id, lower(name));
alter table fluxo.accounts
  add column manager_id uuid,
  add column portfolio_id uuid,
  add foreign key(workspace_id,manager_id,platform_id) references fluxo.members(workspace_id,id,platform_id),
  add foreign key(workspace_id,portfolio_id) references fluxo.portfolios(workspace_id,id);
create index accounts_manager on fluxo.accounts(workspace_id,manager_id);
create index accounts_portfolio on fluxo.accounts(workspace_id,portfolio_id);

-- Aproveita os nomes de BM já identificados no cadastro sem inventar IDs externos.
insert into fluxo.portfolios(workspace_id, name)
select a.workspace_id,min(trim(a.provider))
from fluxo.accounts a join fluxo.platforms p on p.id=a.platform_id and p.workspace_id=a.workspace_id
where p.code='meta_ads' and trim(a.provider) ~* '^BM[[:space:]]+'
group by a.workspace_id,lower(trim(a.provider));
update fluxo.accounts a set portfolio_id=b.id from fluxo.portfolios b, fluxo.platforms p
where a.workspace_id=b.workspace_id and lower(trim(a.provider))=lower(b.name)
and p.workspace_id=a.workspace_id and p.id=a.platform_id and p.code='meta_ads';

alter table fluxo.members enable row level security;
alter table fluxo.portfolios enable row level security;
revoke all on fluxo.members, fluxo.portfolios from public;
do $$
begin
  if exists (select from pg_roles where rolname='fluxo_app') then
    grant select on fluxo.members to fluxo_app;
    grant select,insert,update on fluxo.portfolios to fluxo_app;
    create policy app_members on fluxo.members for select to fluxo_app
      using (workspace_id='00000000-0000-4000-8000-000000000001');
    create policy app_portfolios on fluxo.portfolios to fluxo_app
      using (workspace_id='00000000-0000-4000-8000-000000000001')
      with check (workspace_id='00000000-0000-4000-8000-000000000001');
  end if;
end $$;

-- O perfil é criado uma só vez. Edições de metadados de usuário não mudam permissões.
create function fluxo.register_member() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := new.raw_user_meta_data;
  username text := trim(meta->>'fluxo_name');
  kind text := meta->>'fluxo_kind';
  platform text := meta->>'fluxo_platform';
begin
  if new.email is null or kind is null or kind not in ('gestor','outro')
     or username is null or length(username) not between 1 and 60
     or username ~ '[[:cntrl:]]' or platform is null or platform not in ('meta_ads','google_ads','tiktok_ads')
     then return new;
  end if;
  insert into fluxo.members(auth_id,name,email,kind,platform_id)
    select new.id,username,new.email,kind,p.id from fluxo.platforms p
    where p.workspace_id='00000000-0000-4000-8000-000000000001' and p.code=platform and p.archived_at is null;
  if found then
    update fluxo.workspaces set version=version+1 where id='00000000-0000-4000-8000-000000000001';
  end if;
  return new;
end $$;
revoke all on function fluxo.register_member() from public;

-- No PostgreSQL local não há o schema auth do Supabase.
do $$
begin
  if to_regclass('auth.users') is not null then
    create trigger fluxo_on_signup after insert on auth.users
      for each row execute function fluxo.register_member();
  end if;
end $$;
