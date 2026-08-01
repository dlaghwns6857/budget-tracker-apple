import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const hasSupabaseConfig = Boolean(supabaseUrl && supabaseAnonKey)

// Auth is staged but not switched on: the RLS cutover that makes it meaningful
// has not been applied to the database yet. Turning this on before the policies
// land would add a login screen that protects nothing. See
// supabase/pending/README.md for the cutover order.
export const authRequired = import.meta.env.VITE_REQUIRE_AUTH === 'true'

export const supabase = hasSupabaseConfig
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        // The app is a single page with no OAuth redirect handling.
        detectSessionInUrl: authRequired,
      },
    })
  : null

export default supabase
