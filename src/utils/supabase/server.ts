import { createServerClient } from '@supabase/ssr'
import type { cookies } from 'next/headers'
import { supabaseKey, supabaseUrl } from './config'

export function createClient(store: Awaited<ReturnType<typeof cookies>>) {
  return createServerClient(supabaseUrl!, supabaseKey!, {
    cookieOptions: { secure: true },
    cookies: {
      getAll: () => store.getAll(),
      setAll(values) {
        try {
          for (const { name, value, options } of values) store.set(name, value, options)
        } catch {
          // Em Server Components os cookies são somente leitura. O proxy persiste a renovação.
        }
      },
    },
  })
}
