'use client'
import { useState, type FormEvent } from 'react'
import { LogOut, ArrowRight } from 'lucide-react'
import { brand } from '@/config/brand'
import { createClient } from '@/utils/supabase/client'

export function SignOut() {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function signOut() {
    setBusy(true)
    try {
      const { error } = await createClient().auth.signOut({ scope: 'local' })
      if (error) throw error
      sessionStorage.removeItem('fluxo:filters')
      window.location.replace('/')
    } catch {
      setBusy(false)
      setFailed(true)
    }
  }
  return (
    <button className="signOut" onClick={signOut} disabled={busy}>
      <LogOut /> {failed ? 'Tentar sair de novo' : busy ? 'Saindo…' : 'Sair'}
    </button>
  )
}

const screens = {
  login: ['Entrar no Fluxo', 'Use a conta do administrador para acessar o painel.'],
  denied: ['Acesso restrito', 'Esta conta não tem acesso ao painel. Entre com a conta autorizada.'],
  setup: [
    'Configuração pendente',
    'O administrador precisa configurar o login do Supabase na hospedagem e publicar a atualização.',
  ],
  database: [
    'Banco de dados pendente',
    'Configure a conexão PostgreSQL na hospedagem e aplique as migrações do Fluxo.',
  ],
  forbidden: ['Endereço indisponível', 'Abra o painel pelo endereço autorizado pelo administrador.'],
}

export function AccessScreen({ access }: { access: keyof typeof screens }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [title, description] = screens[access]
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setError('')
    setBusy(true)
    try {
      const { error } = await createClient().auth.signInWithPassword({
        email: String(data.get('email')).trim(),
        password: String(data.get('password')),
      })
      if (!error) return window.location.reload()
      setError(
        error.status === 400
          ? 'Confira o e-mail e a senha.'
          : 'Não foi possível entrar. Tente novamente em instantes.',
      )
    } catch {
      setError('Não foi possível conectar ao serviço de login.')
    }
    setBusy(false)
  }
  return (
    <main className="access">
      <section aria-labelledby="access-title">
        <div className="accessBrand">
          <img src={brand.logo} alt="" />
          {brand.name}
        </div>
        <h1 id="access-title">{title}</h1>
        <p>{description}</p>
        {access === 'login' && (
          <form method="post" onSubmit={login}>
            <label>
              E-mail
              <input required type="email" name="email" autoComplete="username" />
            </label>
            <label>
              Senha
              <input required type="password" name="password" autoComplete="current-password" />
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="btn primary" disabled={busy}>
              {busy ? 'Entrando…' : 'Entrar'} <ArrowRight />
            </button>
          </form>
        )}
        {(access === 'denied' || access === 'database') && <SignOut />}
      </section>
    </main>
  )
}
