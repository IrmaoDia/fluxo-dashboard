export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
export const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

export function authConfigured() {
  return Boolean(supabaseUrl?.startsWith('https://') && supabaseKey?.startsWith('sb_publishable_'))
}
