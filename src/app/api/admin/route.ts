import { admin, state, limitedBody } from '@/services/admin'
import { message } from '@/lib/domain'
function allowed(req: Request) {
  const mode = process.env.FLUXO_MODE || 'local'
  const host = req.headers.get('host')
  const origin = req.headers.get('origin')
  const local = host && /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)
  if (req.headers.get('sec-fetch-site') === 'cross-site') return false
  if (mode === 'local' && (!local || process.env.VERCEL)) return false
  if (
    mode === 'private' &&
    (!process.env.APP_URL?.startsWith('https://') || host !== new URL(process.env.APP_URL).host)
  )
    return false
  if (mode !== 'local' && mode !== 'private') return false
  return (
    req.method === 'GET' || origin === (mode === 'private' ? process.env.APP_URL : 'http://' + host)
  )
}
async function handle(req: Request) {
  if (!allowed(req)) return new Response(null, { status: 403 })
  try {
    const data =
      req.method === 'GET'
        ? await state(new URL(req.url).searchParams.get('v'))
        : await admin(await limitedBody(req))
    return data === null
      ? new Response(null, { status: 204 })
      : Response.json(data, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (e) {
    return Response.json({ error: message(e) }, { status: e instanceof RangeError ? 413 : 400 })
  }
}
export { handle as GET, handle as POST }
