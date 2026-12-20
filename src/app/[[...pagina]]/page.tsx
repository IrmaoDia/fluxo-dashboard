import { Personal } from '@/components/personal'
import { notFound, redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { panelAccess } from '@/utils/supabase/access'
import { AccessScreen } from '@/components/access'
import { PasswordRecovery } from '@/components/password-recovery'
import Panel from '@/components/panel'
import { pages } from '@/config/pages'
export const dynamic = 'force-dynamic'
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ pagina?: string[] }>
  searchParams: Promise<{ code?: string; error_code?: string }>
}) {
  const path = '/' + ((await params).pagina || []).join('/')
  const recover = path === '/recuperar-senha'
  const login = path === '/login'
  if (process.env.FLUXO_MODE === 'mcp' || (!login && !recover && !pages.some((p) => p.path === path)))
    notFound()
  const access = await panelAccess(await headers())
  if (login && access === 'local') return <AccessScreen access="login" allowSignup />
  if (login && (access === 'admin' || typeof access === 'object')) redirect('/')
  if (recover && access === 'local') redirect('/')
  if (access === 'login' || access === 'admin' || access === 'denied' || typeof access === 'object') {
    const { code, error_code } = await searchParams
    if (recover || (path === '/' && (code || error_code))) {
      return (
        <PasswordRecovery code={typeof code === 'string' ? code : undefined} expired={!!error_code} />
      )
    }
  }
  if (typeof access === 'object') {
    if (pages.some((p) => p.path === path && p.admin)) redirect('/')
    if (access.profile.kind === 'gestor')
      return <Panel authenticated managerName={access.profile.name} managerId={access.profile.id} />
    if (path !== '/') redirect('/')
    return <Personal profile={access.profile} />
  }
  if (access !== 'admin' && access !== 'local') return <AccessScreen access={access} allowSignup />
  return <Panel authenticated={access === 'admin'} />
}
