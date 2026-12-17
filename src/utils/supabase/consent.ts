import { cookies } from 'next/headers'
import { createClient } from './server'
import { configured, supabaseOAuth } from '@/services/db'

const callback = 'https://claude.ai/api/mcp/auth_callback'

export function claudeRedirect(value: string) {
  const url = URL.parse(value)
  if (!url || url.origin + url.pathname !== callback || url.username || url.password || url.hash)
    return null
  return url.searchParams.has('code') || url.searchParams.has('error') ? url.href : null
}

export async function consentRequest(id: unknown, userId = process.env.SUPABASE_ADMIN_ID) {
  if (
    typeof id !== 'string' ||
    !/^[A-Za-z0-9_-]{20,128}$/.test(id) ||
    !supabaseOAuth() ||
    !configured() ||
    process.env.OAUTH_SUBJECT !== process.env.SUPABASE_ADMIN_ID
  )
    return null

  const { oauth } = createClient(await cookies()).auth
  const { data, error } = await oauth.getAuthorizationDetails(id)
  if (error || !data) return null
  if ('redirect_url' in data) {
    const url = claudeRedirect(data.redirect_url)
    return url ? ({ redirect: url } as const) : null
  }
  const scopes = data.scope.split(' ')
  if (
    data.authorization_id !== id ||
    data.client.id !== process.env.OAUTH_CLIENT_ID ||
    data.redirect_uri !== callback ||
    data.user.id !== userId ||
    !scopes.includes('email') ||
    scopes.some((scope) => !['email', 'openid', 'offline_access'].includes(scope))
  )
    return null
  return { id, oauth, email: data.user.email } as const
}
