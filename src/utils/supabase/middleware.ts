import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { authConfigured, supabaseKey, supabaseUrl } from './config'

export async function updateSession(request: NextRequest) {
  if (process.env.FLUXO_MODE !== 'private' || !authConfigured()) return NextResponse.next()

  let response = NextResponse.next({ request })
  const supabase = createServerClient(supabaseUrl!, supabaseKey!, {
    cookieOptions: { secure: true },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(values, headers) {
        for (const { name, value } of values) request.cookies.set(name, value)
        const next = NextResponse.next({ request })
        for (const cookie of response.cookies.getAll()) next.cookies.set(cookie)
        for (const { name, value, options } of values) next.cookies.set(name, value, options)
        for (const [key, value] of Object.entries(headers)) next.headers.set(key, value)
        next.headers.set('Cache-Control', 'private, no-store')
        response = next
      },
    },
  })
  await supabase.auth.getClaims()
  return response
}
