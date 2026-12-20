import { runJobs } from '@/services/jobs'
export async function POST(req: Request) {
  const secret = process.env.FLUXO_JOB_TOKEN
  if (!secret || secret.length < 32 || req.headers.get('authorization') !== 'Bearer ' + secret)
    return new Response(null, { status: 403 })
  return Response.json(await runJobs(), { headers: { 'Cache-Control': 'no-store' } })
}
