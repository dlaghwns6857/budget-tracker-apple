import { createClient } from 'npm:@supabase/supabase-js@2.39.0'
import { makeHandler } from '../_shared/handler.js'
import { createRepository } from '../_shared/repository.js'

Deno.serve(makeHandler('parse', {
  env: (name: string) => Deno.env.get(name),
  repository: () => {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}')
    return createRepository(createClient(Deno.env.get('SUPABASE_URL')!, keys.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } }))
  },
}))
