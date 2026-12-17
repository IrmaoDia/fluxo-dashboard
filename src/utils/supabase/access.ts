import { memberProfile } from '@/services/team'
import { cookies } from 'next/headers'
import { authConfigured } from './config'
import { createClient } from './server'

export async function panelAccess(headers: Headers, method = 'GET') {
  const mode = process.env.FLUXO_MODE || 'local'
  const host = headers.get('host')
  const origin = headers.get('origin')
  if (headers.get('sec-fetch-site') === 'cross-site' && method !== 'GET') return 'forbidden'
  if (mode === 'local' && !process.env.VERCEL) {
    if (!host || !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return 'forbidden'
    if (method !== 'GET' && origin !== 'http://' + host) return 'forbidden'
    return 'local'
  }
  if (mode === 'mcp') return 'forbidden'
  const app = process.env.APP_URL
  const admin = process.env.SUPABASE_ADMIN_ID?.trim()
  if (mode !== 'private' || !app?.startsWith('https://') || !authConfigured() || !admin) return 'setup'
  if (app !== 'https://' + host || (method !== 'GET' && origin !== app)) return 'forbidden'

  const supabase = createClient(await cookies())
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()
  if (error || !user) return 'login'
  if (user.is_anonymous || !user.email_confirmed_at) return 'denied'
  const { data } = await supabase.auth.getClaims()
  if (data?.claims.sub !== user.id || data.claims.aud !== 'authenticated' || data.claims.client_id)
    return 'denied'
  if (!process.env.DATABASE_URL) return 'database'
  if (user.id === admin) return 'admin'
  const profile = await memberProfile(user.id)
  return profile ? ({ profile, authId: user.id } as const) : 'denied'
}
