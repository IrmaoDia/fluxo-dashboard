'use client'
import { useState, type FormEvent } from 'react'
import { LogOut, ArrowRight } from 'lucide-react'
import { brand } from '@/config/brand'
import { createClient } from '@/utils/supabase/client'
import { supabaseKey, supabaseUrl } from '@/utils/supabase/config'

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
  login: ['Entrar no Fluxo', ''],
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

export function AccessScreen({
  access,
  allowSignup = false,
}: {
  access: keyof typeof screens
  allowSignup?: boolean
}) {
  const [mode, setMode] = useState<'link' | 'password' | 'signup'>(allowSignup ? 'link' : 'password')
  const signup = mode === 'signup'
  const [email, setEmail] = useState('')
  const [notice, info] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [title, description] = screens[access]
  function switchMode(next: typeof mode) {
    setMode(next)
    setError('')
    info('')
  }
  async function google() {
    setBusy(true)
    setError('')
    info('')
    try {
      const settings = await fetch(supabaseUrl + '/auth/v1/settings', {
        headers: { apikey: supabaseKey! },
        cache: 'no-store',
      })
      if (settings.ok && (await settings.json()).external?.google === false) {
        setError('O acesso com Google ainda não está disponível. Entre com seu e-mail.')
        return
      }
      const { error } = await createClient().auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin + '/' },
      })
      if (error) throw error
    } catch {
      setError('Não foi possível entrar com Google. Tente novamente ou use seu e-mail.')
    } finally {
      setBusy(false)
    }
  }
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setError('')
    info('')
    setBusy(true)
    try {
      if (mode === 'link') {
        const { error } = await createClient().auth.signInWithOtp({
          email: email.trim(),
          options: { shouldCreateUser: false, emailRedirectTo: window.location.origin + '/' },
        })
        if (error && error.status === 429) setError('Aguarde alguns minutos antes de pedir outro link.')
        else if (error && error.code !== 'otp_disabled' && error.code !== 'user_not_found')
          setError('Não foi possível enviar o link. Tente entrar com senha.')
        else
          info(
            'Se o e-mail estiver cadastrado, você receberá um link. Abra-o neste navegador para entrar.',
          )
        return
      }
      if (signup) {
        const username = String(data.get('username')).trim()
        if (!username) {
          setError('Informe seu nome de usuário.')
          return
        }
        const { data: result, error } = await createClient().auth.signUp({
          email: String(data.get('email')).trim(),
          password: String(data.get('password')),
          options: {
            emailRedirectTo: window.location.origin + '/',
            data: {
              fluxo_name: username,
              fluxo_kind: data.get('kind'),
              fluxo_platform: data.get('platform'),
            },
          },
        })
        if (error) {
          setError(
            error.code === 'weak_password'
              ? 'Use uma senha mais forte.'
              : error.status === 429
                ? 'Muitas tentativas. Aguarde alguns minutos.'
                : error.code === 'user_already_exists'
                  ? 'E-mail já cadastrado. Acesse sua conta.'
                  : 'Não foi possível criar a conta. Confira os dados ou fale com o administrador.',
          )
          return
        }
        if (result.session) return window.location.replace('/')
        switchMode('password')
        info('Confira seu e-mail para confirmar a conta e entrar.')
        return
      }
      const { error } = await createClient().auth.signInWithPassword({
        email: String(data.get('email')).trim(),
        password: String(data.get('password')),
      })
      if (!error) return window.location.reload()
      setError(
        error.code === 'invalid_credentials'
          ? 'O e-mail ou a senha não confere. Use os dados da conta que deseja acessar.'
          : error.status === 429
            ? 'Muitas tentativas. Aguarde alguns minutos antes de tentar novamente.'
            : 'Não foi possível entrar. Tente novamente em instantes.',
      )
    } catch {
      setError('Não foi possível conectar ao serviço de login.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className={access === 'login' ? 'access loginScreen' : 'access'}>
      <section aria-labelledby="access-title">
        <div className="accessBrand">
          <img src={brand.logo} alt="" />
          {brand.name}
        </div>
        <h1 className={access === 'login' && !signup ? 'sr-only' : ''} id="access-title">
          {signup ? 'Criar conta' : title}
        </h1>
        {access !== 'login' && <p>{description}</p>}
        {access === 'login' && (
          <form method="post" key={mode} onSubmit={login}>
            {allowSignup && !signup && (
              <>
                <button className="btn googleLogin" type="button" onClick={google} disabled={busy}>
                  <img src="/google.svg" width="18" height="18" alt="" />
                  Continuar com Google
                </button>
                <div className="loginDivider">ou use seu e-mail</div>
              </>
            )}
            {notice && <p role="status">{notice}</p>}
            {signup && (
              <label>
                Nome de usuário
                <input
                  name="username"
                  required
                  maxLength={60}
                  autoComplete="nickname"
                  placeholder="Seu nome"
                />
              </label>
            )}
            <label>
              E-mail
              <input
                required
                type="email"
                name="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            {mode !== 'link' && (
              <label>
                Senha
                <input
                  required
                  type="password"
                  name="password"
                  minLength={signup ? 8 : undefined}
                  autoComplete={signup ? 'new-password' : 'current-password'}
                  placeholder={signup ? 'Mínimo de 8 caracteres' : undefined}
                />
              </label>
            )}
            {signup && (
              <>
                <label>
                  Tipo de perfil
                  <select name="kind" required>
                    <option value="gestor">Gestor</option>
                    <option value="outro">Outro</option>
                  </select>
                </label>
                <label>
                  Plataforma
                  <select name="platform" required defaultValue="">
                    <option value="" disabled>
                      Selecione uma plataforma
                    </option>
                    <option value="meta_ads">Meta Ads</option>
                    <option value="google_ads">Google Ads</option>
                    <option value="tiktok_ads">TikTok Ads</option>
                  </select>
                </label>
                <p className="signupNote">
                  Como gestor, você pode criar contas de anúncios ou pedir ao administrador para
                  vincular contas existentes.
                </p>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            {mode === 'password' && (
              <a className="loginLink forgotLink" href="/recuperar-senha">
                Esqueci minha senha
              </a>
            )}
            <button className="btn primary" disabled={busy}>
              {busy
                ? 'Aguarde…'
                : signup
                  ? 'Criar conta'
                  : mode === 'link'
                    ? 'Enviar link de acesso'
                    : 'Entrar'}{' '}
              <ArrowRight />
            </button>
            {allowSignup && !signup && (
              <button
                className="loginLink"
                type="button"
                disabled={busy}
                onClick={() => switchMode(mode === 'link' ? 'password' : 'link')}
              >
                {mode === 'link' ? 'Entrar com senha' : 'Receber link por e-mail'}
              </button>
            )}
            {allowSignup && (
              <div className="loginSwitch">
                {signup ? 'Já tem uma conta?' : 'Ainda não tem conta?'}{' '}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => switchMode(signup ? 'password' : 'signup')}
                >
                  {signup ? 'Entrar' : 'Criar conta'}
                </button>
              </div>
            )}
          </form>
        )}
        {(access === 'denied' || access === 'database') && <SignOut />}
      </section>
    </main>
  )
}
