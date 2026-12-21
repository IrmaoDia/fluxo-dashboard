create or replace function fluxo.register_member() returns trigger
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
  insert into fluxo.members(auth_id,name,email,kind,platform_id,revoked)
    select new.id,username,new.email,kind,p.id,kind <> 'gestor' from fluxo.platforms p
    where p.workspace_id='00000000-0000-4000-8000-000000000001' and p.code=platform and p.archived_at is null;
  if found then
    update fluxo.workspaces set version=version+1 where id='00000000-0000-4000-8000-000000000001';
  end if;
  return new;
end $$;
revoke all on function fluxo.register_member() from public;
