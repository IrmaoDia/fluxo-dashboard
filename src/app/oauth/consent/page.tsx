import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { AccessScreen } from '@/components/access'
import { panelAccess } from '@/utils/supabase/access'
import { claudeRedirect, consentRequest } from '@/utils/supabase/consent'
import { brand } from '@/config/brand'

export const metadata = { title: 'Conectar Claude ao Fluxo', robots: { index: false } }
export const dynamic = 'force-dynamic'

async function decide(form: FormData) {
  'use server'
  const access = await panelAccess(await headers(), 'POST')
  if (
    access !== 'admin' &&
    (typeof access !== 'object' || access.profile.kind !== 'gestor' || access.profile.revoked)
  )
    redirect('/oauth/consent')
  const request = await consentRequest(
    form.get('authorization_id'),
    access === 'admin' ? undefined : access.authId,
  )
  if (!request?.oauth) redirect('/oauth/consent')
  const decision = form.get('decision')
  const opts = { skipBrowserRedirect: true }
  const result =
    decision === 'approve'
      ? await request.oauth.approveAuthorization(request.id, opts)
      : await request.oauth.denyAuthorization(request.id, opts)
  const url = result.data && claudeRedirect(result.data.redirect_url)
  redirect(url || '/oauth/consent')
}

export default async function Consent({
  searchParams,
}: {
  searchParams: Promise<{ authorization_id?: string | string[] }>
}) {
  if (process.env.FLUXO_MODE !== 'private') notFound()
  const access = await panelAccess(await headers())
  if (access === 'local') notFound()
  if (typeof access === 'object' && access.profile.kind === 'gestor' && access.profile.revoked)
    redirect('/integracoes')
  if (access !== 'admin' && (typeof access !== 'object' || access.profile.kind !== 'gestor'))
    return <AccessScreen access={typeof access === 'object' ? 'denied' : access} />
  const request = await consentRequest(
    (await searchParams).authorization_id,
    access === 'admin' ? undefined : access.authId,
  )
  if (request?.redirect) redirect(request.redirect)
  return (
    <main className="access">
      <section aria-labelledby="consent-title">
        <div className="accessBrand">
          <img src={brand.logo} alt="" />
          {brand.name}
        </div>
        {request ? (
          <>
            <h1 id="consent-title">Conectar o Claude?</h1>
            <p className="break-all">{request.email}</p>
            {access !== 'admin' && (
              <p>O Claude terá acesso apenas aos dados do seu painel de gestor.</p>
            )}
            <ul className="my-5 list-disc space-y-2 pl-5">
              <li>Consultar contas, gastos, relatórios e importações.</li>
              <li>Criar cadastros, importar gastos e editar lançamentos.</li>
              <li>Usar seu e-mail e renovar o acesso enquanto a conexão estiver ativa.</li>
            </ul>
            <p>
              Você pode bloquear o acesso em Integrações. Ao continuar, você voltará para claude.ai.
            </p>
            <form action={decide}>
              <input type="hidden" name="authorization_id" value={request.id} />
              <button className="btn primary" type="submit" name="decision" value="approve">
                Autorizar Claude
              </button>
              <button className="btn" type="submit" name="decision" value="deny">
                Recusar
              </button>
            </form>
          </>
        ) : (
          <>
            <h1 id="consent-title">Solicitação indisponível</h1>
            <p>
              O pedido expirou ou não corresponde ao conector do Fluxo. Inicie a conexão novamente no
              Claude.
            </p>
            <a className="signOut" href="/integracoes">
              Voltar às integrações
            </a>
          </>
        )}
      </section>
    </main>
  )
}
