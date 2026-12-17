import { mcp } from '@/lib/mcp/http'
export const runtime = 'nodejs'
export const maxDuration = 60
async function handle(req: Request) {
  try {
    return await mcp(req)
  } catch {
    return Response.json({ error: 'Servidor indisponível' }, { status: 503 })
  }
}
export { handle as POST, handle as GET, handle as DELETE }
export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers':
        'authorization, content-type, mcp-protocol-version, mcp-session-id',
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    },
  })
}
