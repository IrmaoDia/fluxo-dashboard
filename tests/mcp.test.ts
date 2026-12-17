import { createServer } from 'node:http'
import { it, expect } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { generateKeyPair, SignJWT } from 'jose'
import { randomUUID } from 'node:crypto'
import { mcp, metadata } from '@/lib/mcp/http'
import { admin } from '@/services/admin'
import { scopes } from '@/lib/mcp/tools'
const url = 'https://fluxo.test/api/mcp'
Object.assign(process.env, {
  MCP_RESOURCE: url,
  OAUTH_ISSUER: 'https://issuer.test',
  OAUTH_JWKS_URL: 'https://issuer.test/jwks',
  OAUTH_SUBJECT: 'test',
  OAUTH_CLIENT_ID: 'client',
})
it('MCP HTTP com tokens assinados, escopos, validação e importação', async ({ onTestFinished }) => {
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const key = async () => publicKey
  const sign = (scope: string, aud = url) =>
    new SignJWT({ scope, azp: 'client' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuedAt()
      .setIssuer('https://issuer.test')
      .setSubject('test')
      .setAudience(aud)
      .setExpirationTime('3m')
      .sign(privateKey)
  const request = (token: string) =>
    mcp(
      new Request(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'importar_gastos' },
        }),
      }),
      key,
    )
  expect((await metadata().json()).resource).toBe(url)
  expect((await request('')).status).toBe(401)
  expect((await request(await sign('expenses:read'))).status).toBe(403)
  expect((await request(await sign('expenses:read', 'outro'))).status).toBe(401)
  const client = new Client({ name: 'test', version: '1.0.0' })
  const token = await sign(scopes.join(' '))
  const server = createServer(async (req, res) => {
    const parts: Buffer[] = []
    for await (const chunk of req) parts.push(chunk)
    const response = await mcp(
      new Request(url, {
        method: req.method,
        headers: req.headers as HeadersInit,
        body: req.method === 'POST' ? Buffer.concat(parts) : undefined,
      }),
      key,
    )
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  onTestFinished(() => {
    server.close()
    server.closeAllConnections()
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('Falha no servidor de teste')
  const transport = new StreamableHTTPClientTransport(
    new URL('http://127.0.0.1:' + address.port + '/api/mcp'),
    { requestInit: { headers: { Authorization: 'Bearer ' + token } } },
  )
  await client.connect(transport)
  const list = await client.listTools()
  expect(list.tools).toHaveLength(15)
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args })
    if (r.isError) throw Error(JSON.stringify(r.content))
    return r.structuredContent as Record<string, any>
  }
  await expect(call('consultar_gastos')).rejects.toThrow()
  expect((await call('consultar_estrutura')).platforms.length).toBeGreaterThan(0)
  const d = '2026-12-05',
    id = randomUUID()
  const v = await call('validar_importacao', {
    source: 'claude_mcp',
    external_source: 'meta_ads',
    period_start: d,
    period_end: d,
    granularity: 'daily_campaign',
    timezone: 'America/Sao_Paulo',
    currency: 'USD',
    records: [
      {
        platform: 'meta_ads',
        account_name: 'Teste MCP',
        date: d,
        account_external_id: id,
        campaign_external_id: '001',
        campaign_name: 'Importação',
        currency: 'USD',
        amount_minor: 2387,
        tags: ['Tag MCP'],
      },
    ],
  })
  expect(v.created).toBe(1)
  const args = { validation_id: v.validation_id, idempotency_key: id }
  const a = await call('importar_gastos', args),
    b = await call('importar_gastos', args)
  expect(a.import_id).toBe(b.import_id)
  const account = (await call('listar_contas')).accounts.find((x: any) => x.external_id === id)
  const report = await call('consultar_relatorio', {
    from: d,
    to: d,
    account_id: [account.id],
    currency: 'USD',
  })
  expect(report.total_minor).toBe(2387)
  await expect(admin({ action: 'deleteSync', id: a.import_id })).resolves.toEqual({
    deleted: 1,
    restored: 0,
  })
  const after = await call('consultar_relatorio', {
    from: d,
    to: d,
    account_id: [account.id],
    currency: 'USD',
  })
  expect(after.total_minor).toBe(0)
  await client.close()
})
