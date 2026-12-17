-- Substitua CLIENT_ID e RESOURCE_URL pelos valores do cliente dedicado ao Claude.
begin;
create or replace function fluxo.mcp_token(event jsonb)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select case
    when event #>> '{claims,client_id}' = 'CLIENT_ID'
      then jsonb_set(event, '{claims,aud}', to_jsonb('RESOURCE_URL'::text))
    else event
  end
$$;
revoke execute on function fluxo.mcp_token(jsonb) from public, anon, authenticated;
grant usage on schema fluxo to supabase_auth_admin;
grant execute on function fluxo.mcp_token(jsonb) to supabase_auth_admin;
commit;
