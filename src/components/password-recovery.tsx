'use client'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { brand } from '@/config/brand'
import { createClient } from '@/utils/supabase/client'

const invalidLink = 'Link inválido ou expirado. Peça outro link e abra-o neste mesmo navegador.'

export function PasswordRecovery({ code, expired }: { code?: string; expired: boolean }) {
  const started = useRef(false)
  const [account, setAccount] = useState<{ id: string; email?: string }>()
  const [checking, check] = useState(!!code)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState(expired ? invalidLink : '')
  useEffect(() => {
    if (!code || started.current) return
    started.current = true
    window.history.replaceState(null, '', '/recuperar-senha')
    async function finish(value: string) {
      try {
        const { data, error } = await createClient().auth.exchangeCodeForSession(value)
        if (error || !data.user) return setError(invalidLink)
        if (!('redirectType' in data) || data.redirectType !== 'recovery')
          return window.location.replace('/')
        setAccount({ id: data.user.id, email: data.user.email })
      } catch {
        setError(invalidLink)
      } finally {
        check(false)
      }
    }
    void finish(code)
  }, [code])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    setError('')
    setBusy(true)
    try {
      const { auth } = createClient()
      if (!account) {
        const { error } = await auth.resetPasswordForEmail(String(fields.get('email')).trim(), {
          redirectTo: window.location.origin + '/',
        })
        if (error) {
          setError(
            error.status === 429
              ? 'Aguarde alguns minutos antes de pedir outro link.'
              : 'Não foi possível enviar o link. Tente novamente ou procure o administrador.',
          )
        } else setSent(true)
        return
      }
      const password = String(fields.get('password'))
      if (password !== fields.get('repeat')) return setError('As senhas não coincidem.')
      const { data } = await auth.getUser()
      if (data.user?.id !== account.id) {
        setAccount(undefined)
        return setError(invalidLink)
      }
      const { error } = await auth.updateUser({ password })
      if (error)
        return setError(
          error.code === 'same_password'
            ? 'Escolha uma senha diferente da anterior.'
            : 'Não foi possível salvar. Use uma senha mais forte ou peça outro link.',
        )
      window.location.replace('/')
    } catch {
      setError('Não foi possível conectar ao serviço de login.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="access">
      <section aria-labelledby="recovery-title">
        <div className="accessBrand">
          <img src={brand.logo} alt="" />
          {brand.name}
        </div>
        <h1 id="recovery-title">{account ? 'Definir nova senha' : 'Recuperar senha'}</h1>
        {checking ? (
          <p role="status">Validando link…</p>
        ) : sent ? (
          <p role="status">
            Se o endereço estiver cadastrado, você receberá um link. Abra-o neste mesmo navegador e
            dispositivo para definir a nova senha.
          </p>
        ) : (
          <form method="post" onSubmit={submit} key={account?.id ?? 'email'}>
            {account ? (
              <>
                <p className="break-all">{account.email}</p>
                <label>
                  Nova senha
                  <input
                    required
                    type="password"
                    minLength={8}
                    name="password"
                    autoComplete="new-password"
                    placeholder="Mínimo de 8 caracteres"
                  />
                </label>
                <label>
                  Repita a nova senha
                  <input
                    required
                    type="password"
                    minLength={8}
                    name="repeat"
                    autoComplete="new-password"
                  />
                </label>
              </>
            ) : (
              <label>
                E-mail da conta
                <input required type="email" name="email" autoComplete="username" />
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="btn primary" disabled={busy}>
              {busy ? 'Aguarde…' : account ? 'Salvar senha e entrar' : 'Enviar link de recuperação'}
            </button>
          </form>
        )}
        <a href="/" className="signOut">
          Voltar ao painel
        </a>
      </section>
    </main>
  )
}
