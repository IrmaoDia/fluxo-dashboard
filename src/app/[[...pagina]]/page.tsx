import { notFound } from 'next/navigation'
import Panel from '@/components/panel'
import { pages } from '@/config/pages'
export const dynamic = 'force-dynamic'
export default async function Page({ params }: { params: Promise<{ pagina?: string[] }> }) {
  const path = '/' + ((await params).pagina || []).join('/')
  if (process.env.FLUXO_MODE === 'mcp' || !pages.some((p) => p.path === path)) notFound()
  return <Panel />
}
