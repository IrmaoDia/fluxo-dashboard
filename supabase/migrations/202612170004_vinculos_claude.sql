-- O aplicativo não precisa de acesso direto às tabelas privadas de autorização.
create function fluxo.claude_connections(target_client uuid)
returns table(member_id uuid, authorized_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  return query
    select m.id, max(c.granted_at)
      from fluxo.members m
      join auth.oauth_consents c on c.user_id=m.auth_id
      join auth.oauth_clients o on o.id=c.client_id
     where m.workspace_id='00000000-0000-4000-8000-000000000001'
       and m.kind='gestor' and not m.revoked
       and c.client_id=target_client and c.revoked_at is null
       and c.scopes ~ '(^|[ ,])email([ ,]|$)'
       and o.deleted_at is null and o.redirect_uris='https://claude.ai/api/mcp/auth_callback'
     group by m.id;
end $$;

revoke all on function fluxo.claude_connections(uuid) from public;
do $$
begin
  if exists (select from pg_roles where rolname='fluxo_app') then
    grant execute on function fluxo.claude_connections(uuid) to fluxo_app;
  end if;
end $$;
