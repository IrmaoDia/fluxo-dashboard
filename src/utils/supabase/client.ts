import { createBrowserClient } from '@supabase/ssr'
import { supabaseKey, supabaseUrl } from './config'

export function createClient() {
  return createBrowserClient(supabaseUrl!, supabaseKey!, {
    cookieOptions: { secure: true },
    // A tela de recuperação troca o código uma única vez e verifica o tipo de retorno.
    auth: { detectSessionInUrl: false },
  })
}
