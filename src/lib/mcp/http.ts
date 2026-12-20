import { memberProfile } from '@/services/team'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { createHash } from 'node:crypto'
import { configured, db, workspace, audit, resource, supabaseOAuth } from '@/services/db'
import { limitedBody } from '@/services/admin'
import { scopes, serverFor, required } from './tools'
let remote: ReturnType<typeof createRemoteJWKSet>
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Expose-Headers': 'WWW-Authenticate',
  'Cache-Control': 'no-store',
}
// Supabase só aceita escopos padrão. O Fluxo atribui permissões ao cliente registrado.
const advertisedScopes = () => (supabaseOAuth() ? ['email'] : scopes)
export function metadata() {
  return Response.json(
    {
      resource: resource(),
      authorization_servers: configured() ? [process.env.OAUTH_ISSUER] : [],
      scopes_supported: advertisedScopes(),
      bearer_methods_supported: ['header'],
    },
    { headers: cors, status: configured() ? 200 : 503 },
  )
}
function deny(status: number, permissions = scopes) {
  const endpoint = new URL(resource())
  const metadata = endpoint.origin + '/.well-known/oauth-protected-resource' + endpoint.pathname
  const requested = supabaseOAuth() ? advertisedScopes() : permissions
  const challenge = `Bearer resource_metadata="${metadata}", scope="${requested.join(' ')}"${status === 403 ? ', error="insufficient_scope"' : ''}`
  return Response.json(
    {
      error:
        status === 503
          ? 'Servidor não configurado'
          : status === 403
            ? 'Acesso negado'
            : status === 429
              ? 'Limite de consultas excedido'
              : 'Requisição não autorizada ou inválida',
    },
    {
      status,
      headers: { ...cors, ...([401, 403].includes(status) ? { 'WWW-Authenticate': challenge } : {}) },
    },
  )
}
async function limit(actor: string, n: number) {
  const minute = Math.floor(Date.now() / 60000)
  const [r] =
    await db()`insert into fluxo.limits(workspace_id,actor,minute,n) values(${workspace},${actor},${minute},1) on conflict (workspace_id,actor) do update set n=case when limits.minute=excluded.minute then limits.n+1 else 1 end,minute=excluded.minute returning n`
  return r.n <= n
}
export async function mcp(req: Request, keys?: JWTVerifyGetKey) {
  if (!configured()) return deny(503)
  const origin = req.headers.get('origin')
  if (
    origin &&
    ![new URL(resource()).origin, process.env.APP_URL, 'https://claude.ai'].includes(origin)
  )
    return deny(403)
  if (new URL(req.url).search) return deny(400)
  if (!(await limit('endpoint', 600))) return deny(429)
  const token = /^Bearer ([^ ]+)$/i.exec(req.headers.get('authorization') || '')?.[1]
  if (!token) return deny(401)
  let permissions: string[], actor: string, managerId: string | undefined
  try {
    const jwks = keys || (remote ??= createRemoteJWKSet(new URL(process.env.OAUTH_JWKS_URL!)))
    const { payload } = await jwtVerify(token, jwks, {
      issuer: process.env.OAUTH_ISSUER,
      audience: resource(),
      algorithms: ['RS256', 'ES256'],
      requiredClaims: ['sub', 'exp', 'iat'],
    })
    if (
      (payload.azp ?? payload.client_id) !== process.env.OAUTH_CLIENT_ID ||
      payload.iat! > Date.now() / 1000 + 30
    )
      return deny(403)
    const granted = String(payload.scope || '').split(' ')
    if (supabaseOAuth()) {
      if (
        payload.client_id !== process.env.OAUTH_CLIENT_ID ||
        process.env.OAUTH_SUBJECT !== process.env.SUPABASE_ADMIN_ID ||
        payload.role !== 'authenticated' ||
        payload.is_anonymous === true ||
        !granted.includes('email')
      )
        return deny(403)
      if (payload.sub !== process.env.SUPABASE_ADMIN_ID) {
        const profile = await memberProfile(payload.sub!)
        if (profile?.kind !== 'gestor' || profile.revoked) return deny(403)
        managerId = profile.id
      }
      permissions = managerId ? scopes.filter((p) => p !== 'reports:read') : scopes
    } else {
      if (payload.sub !== process.env.OAUTH_SUBJECT) return deny(403)
      permissions = granted.filter((s) => scopes.includes(s))
    }
    if (!permissions.length) return deny(403)
    actor =
      'oauth:' +
      createHash('sha256')
        .update(payload.iss! + '|' + payload.sub)
        .digest('hex')
  } catch {
    return deny(401)
  }
  if (!(await limit(actor, 120))) return deny(429)
  if (!managerId) {
    const [w] = await db()`select revoked from fluxo.workspaces where id=${workspace}`
    if (w.revoked) return deny(403)
  }
  if (req.method !== 'POST')
    return new Response(null, { status: 405, headers: { ...cors, Allow: 'POST, OPTIONS' } })
  let body
  try {
    body = await limitedBody(req)
  } catch (e) {
    return deny(e instanceof RangeError ? 413 : 400)
  }
  if (!body || Array.isArray(body) || typeof body.method !== 'string') return deny(400)
  const server = serverFor({ actor, permissions, managerId })
  const tool = body.method === 'tools/call' ? body.params?.name : null
  const needs = typeof tool === 'string' && Object.hasOwn(required, tool) ? required[tool] : []
  const ok = needs.every((p) => permissions.includes(p))
  await db().begin(async (tx) => {
    await audit(tx, actor, 'mcp', {
      method: body.method.slice(0, 64),
      tool: needs.length ? tool : null,
      allowed: ok,
    })
    if (ok && managerId)
      await tx`update fluxo.members set last_call=now() where workspace_id=${workspace} and id=${managerId} and not revoked`
    else if (ok)
      await tx`update fluxo.workspaces set last_call=now() where id=${workspace} and not revoked`
  })
  if (!ok) return deny(403, needs)
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  try {
    await server.connect(transport)
    return await transport.handleRequest(req, { parsedBody: body })
  } finally {
    await server.close()
  }
}
