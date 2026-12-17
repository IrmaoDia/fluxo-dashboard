import { admin, state, limitedBody } from '@/services/admin'
import { message } from '@/lib/domain'
import { panelAccess } from '@/utils/supabase/access'

async function handle(req: Request) {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return new Response(null, { status: 403 })
  try {
    const access = await panelAccess(req.headers, req.method)
    const managerId =
      typeof access === 'object' && access.profile.kind === 'gestor' ? access.profile.id : undefined
    if (access !== 'admin' && access !== 'local' && !managerId) {
      const status = access === 'login' ? 401 : 403
      return Response.json(
        {
          error:
            status === 401 ? 'Entre novamente para continuar.' : 'Acesso restrito ao administrador.',
        },
        { status, headers: { 'Cache-Control': 'private, no-store' } },
      )
    }
    const data =
      req.method === 'GET'
        ? await state(new URL(req.url).searchParams.get('v'), managerId)
        : await admin(await limitedBody(req), managerId)
    return data === null
      ? new Response(null, { status: 204 })
      : Response.json(data, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (e) {
    return Response.json({ error: message(e) }, { status: e instanceof RangeError ? 413 : 400 })
  }
}
export { handle as GET, handle as POST }
