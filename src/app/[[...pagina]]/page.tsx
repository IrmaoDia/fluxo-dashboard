import { Personal } from '@/components/personal'
import { personalView } from '@/services/team'
import { notFound, redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { panelAccess } from '@/utils/supabase/access'
import { AccessScreen } from '@/components/access'
import Panel from '@/components/panel'
import { pages } from '@/config/pages'
export const dynamic = 'force-dynamic'
export default async function Page({ params }: { params: Promise<{ pagina?: string[] }> }) {
  const path = '/' + ((await params).pagina || []).join('/')
  if (process.env.FLUXO_MODE === 'mcp' || !pages.some((p) => p.path === path)) notFound()
  const access = await panelAccess(await headers())
  if (typeof access === 'object') {
    if (path !== '/') redirect('/')
    const data = await personalView(access.memberId)
    return data ? <Personal {...data} /> : <AccessScreen access="denied" />
  }
  if (access !== 'admin' && access !== 'local') return <AccessScreen access={access} allowSignup />
  return <Panel authenticated={access === 'admin'} />
}
