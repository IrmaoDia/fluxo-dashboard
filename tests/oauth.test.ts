import { expect, it, vi } from 'vitest'
import { generateKeyPair, SignJWT } from 'jose'
import { claudeRedirect } from '@/utils/supabase/consent'
import { mcp, metadata } from '@/lib/mcp/http'
import * as database from '@/services/db'
import { admin as operation } from '@/services/admin'
import { randomUUID } from 'node:crypto'

const { db, read } = database

it('lista só gestores com autorização ativa do Claude, mesmo antes da primeira chamada', async () => {
  const client = randomUUID()
  const sub = randomUUID()
  const action = { action: 'managerConnections', managerId: null }
  const rollback = new Error('Desfazer dados de teste')
  const sql = db()
  try {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://auth.test')
    vi.stubEnv('OAUTH_ISSUER', 'https://auth.test/auth/v1')
    vi.stubEnv('OAUTH_CLIENT_ID', client)
    await expect(
      sql.begin(async (tx) => {
        // A consulta do serviço precisa ver o esquema de teste antes do rollback.
        vi.spyOn(database, 'db').mockReturnValue(tx as unknown as typeof sql)
        await tx`create schema auth`
        await tx`create table auth.oauth_clients(id uuid, redirect_uris text, deleted_at timestamptz)`
        await tx`create table auth.oauth_consents(user_id uuid,client_id uuid,scopes text,
        granted_at timestamptz default now(),revoked_at timestamptz)`
        await tx`insert into auth.oauth_clients values (${client},'https://claude.ai/api/mcp/auth_callback',null)`
        await tx`create temporary table signup(id uuid, email text, raw_user_meta_data jsonb) on commit drop`
        await tx`create trigger on_signup after insert on signup for each row execute function fluxo.register_member()`
        await tx`insert into signup values
          (${sub},'gestor@example.test','{"fluxo_name":"Gestor","fluxo_kind":"gestor","fluxo_platform":"meta_ads"}'),
          (${randomUUID()},'outro@example.test','{"fluxo_name":"Outro","fluxo_kind":"outro","fluxo_platform":"meta_ads"}')`
        const [manager, other] =
          await tx`select id,revoked from fluxo.members where auth_id in (select id from signup) order by kind`
        expect(manager.revoked).toBe(false)
        expect(other.revoked).toBe(true)
        await expect(operation(action, manager.id)).rejects.toThrow('Acesso restrito')
        await tx`insert into auth.oauth_consents(user_id,client_id,scopes) values (${sub},${randomUUID()},'email')`
        expect(await operation(action)).toHaveLength(0)
        await tx`insert into auth.oauth_consents(user_id,client_id,scopes) values (${sub},${client},'email')`
        expect(await operation(action)).toEqual([
          expect.objectContaining({
            id: manager.id,
            authorized_at: expect.any(String),
            last_call: null,
          }),
        ])
        await tx`update fluxo.members set revoked=true where id=${manager.id}`
        expect(await operation(action)).toHaveLength(0)
        await tx`update fluxo.members set revoked=false,last_call=now() where id=${manager.id}`
        await tx`update auth.oauth_consents set revoked_at=now()`
        expect(await operation(action)).toHaveLength(0)
        throw rollback
      }),
    ).rejects.toBe(rollback)
  } finally {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  }
})

it('aceita apenas respostas OAuth para a URL cadastrada do Claude', () => {
  const callback = 'https://claude.ai/api/mcp/auth_callback'
  expect(claudeRedirect(callback + '?code=abc&state=123')).toBe(callback + '?code=abc&state=123')
  expect(claudeRedirect(callback + '?error=access_denied')).toBeTruthy()
  expect(claudeRedirect('https://example.org/?code=a')).toBeNull()
  expect(claudeRedirect(callback + '/outro?code=a')).toBeNull()
  expect(claudeRedirect('invalid')).toBeNull()
})

it('valida o administrador, cliente e audiência do Supabase antes de liberar as ferramentas', async ({
  onTestFinished,
}) => {
  const resource = 'https://app.test/api/mcp'
  const issuer = 'https://auth.test/auth/v1'
  const admin = randomUUID()
  const client = randomUUID()
  onTestFinished(() => {
    vi.unstubAllEnvs()
  })
  for (const [key, value] of Object.entries({
    NEXT_PUBLIC_SUPABASE_URL: 'https://auth.test',
    MCP_RESOURCE: resource,
    SUPABASE_ADMIN_ID: admin,
    OAUTH_ISSUER: issuer,
    OAUTH_CLIENT_ID: client,
    OAUTH_SUBJECT: admin,
    OAUTH_JWKS_URL: issuer + '/.well-known/jwks.json',
  }))
    vi.stubEnv(key, value)
  const { publicKey, privateKey } = await generateKeyPair('ES256')
  async function call(overrides: Record<string, unknown>) {
    const token = await new SignJWT({
      client_id: client,
      role: 'authenticated',
      scope: 'email',
      sub: admin,
      aud: resource,
      ...overrides,
    })
      .setProtectedHeader({ alg: 'ES256' })
      .setIssuer(issuer)
      .setIssuedAt()
      .setExpirationTime('2m')
      .sign(privateKey)
    return mcp(
      new Request(resource, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer ' + token,
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          method: 'tools/call',
          id: 1,
          params: { name: 'consultar_estrutura', arguments: {} },
        }),
      }),
      async () => publicKey,
    )
  }
  expect((await metadata().json()).scopes_supported).toEqual(['email'])
  expect((await call({ aud: 'authenticated' })).status).toBe(401)
  expect((await call({ client_id: randomUUID() })).status).toBe(403)
  expect((await call({ sub: randomUUID() })).status).toBe(403)
  expect((await call({ scope: 'profile' })).status).toBe(403)
  expect((await call({ role: 'anon' })).status).toBe(403)
  expect((await call({})).status).toBe(200)
  const sub = randomUUID()
  const platform = (await read()).platforms[0]
  const [manager] = await db()`insert into fluxo.members(auth_id,name,email,kind,platform_id)
    values (${sub},'Gestor OAuth',${sub + '@example.test'},'gestor',${platform.id}) returning id`
  expect((await read(manager.id)).integration.url).toBe(resource)
  expect((await read()).integration.url).toBe(resource)
  expect((await call({ sub })).status).toBe(403)
  await operation({ action: 'revoke', value: false }, manager.id)
  await operation(
    {
      action: 'save',
      key: 'accounts',
      data: { name: sub, external_id: sub, platform_id: platform.id },
    },
    manager.id,
  )
  const result = await call({ sub })
  expect(result.status).toBe(200)
  const { accounts } = (await result.json()).result.structuredContent
  expect(accounts.map((a: { external_id: string }) => a.external_id)).toEqual([sub])
  await operation({ action: 'revoke', value: true }, manager.id)
  expect((await call({ sub })).status).toBe(403)
  expect((await call({})).status).toBe(200)
})
