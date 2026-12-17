-- Preferências e conexão individuais, sem conceder edição de perfil ou de permissões.
alter table fluxo.members
  add column settings jsonb,
  add column revoked boolean not null default true,
  add column last_call timestamptz;
do $$
begin
  if exists (select from pg_roles where rolname='fluxo_app') then
    grant update(settings,revoked,last_call) on fluxo.members to fluxo_app;
    create policy app_member_preferences on fluxo.members for update to fluxo_app
      using (workspace_id='00000000-0000-4000-8000-000000000001' and kind='gestor')
      with check (workspace_id='00000000-0000-4000-8000-000000000001' and kind='gestor');
  end if;
end $$;

-- Os cadastros existentes continuam sob controle administrativo.
alter table fluxo.categories add column owner_id uuid,
  add foreign key(workspace_id,owner_id) references fluxo.members(workspace_id,id);
alter table fluxo.tags add column owner_id uuid,
  add foreign key(workspace_id,owner_id) references fluxo.members(workspace_id,id);
alter table fluxo.rules add column owner_id uuid,
  add foreign key(workspace_id,owner_id) references fluxo.members(workspace_id,id);
alter table fluxo.portfolios add column owner_id uuid,
  add foreign key(workspace_id,owner_id) references fluxo.members(workspace_id,id);

-- Dois gestores podem usar o mesmo nome sem compartilhar seus cadastros.
drop index fluxo.tags_name, fluxo.categories_name, fluxo.portfolios_name;
create unique index tags_name on fluxo.tags(workspace_id,owner_id,lower(name)) nulls not distinct;
create unique index categories_name on fluxo.categories(workspace_id,owner_id,lower(name)) nulls not distinct;
create unique index portfolios_name on fluxo.portfolios(workspace_id,owner_id,lower(name)) nulls not distinct;
