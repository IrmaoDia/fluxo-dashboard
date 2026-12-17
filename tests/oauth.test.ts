import { expect, it, vi } from 'vitest'
import { generateKeyPair, SignJWT } from 'jose'
import { claudeRedirect } from '@/utils/supabase/consent'
import { mcp, metadata } from '@/lib/mcp/http'
import { db, read } from '@/services/db'
import { admin as operation } from '@/services/admin'
import { randomUUID } from 'node:crypto'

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
