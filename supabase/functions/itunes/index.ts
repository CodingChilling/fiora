// Edge Function «itunes»: proxy cerrado de la iTunes Search API para Fiora. Ver core.ts.
// Variables (Supabase → Edge Functions → Secrets):
//   FIORA_ORIGINS     orígenes autorizados, separados por comas (p. ej. https://codingchilling.github.io)
//   FIORA_PUBLIC_KEY  opcional: la clave pública (publishable) del proyecto; si no, SUPABASE_ANON_KEY
// SUPABASE_URL y SUPABASE_ANON_KEY las pone Supabase. La clave service_role no se usa.
import { createHandler } from './core.ts';

const origins = (Deno.env.get('FIORA_ORIGINS') || '').split(',').map(s => s.trim()).filter(Boolean);
const handler = createHandler({
  supabaseUrl: (Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, ''),
  publicKey: Deno.env.get('FIORA_PUBLIC_KEY') || Deno.env.get('SUPABASE_ANON_KEY') || '',
  allowedOrigins: origins,
}, { fetch });

Deno.serve(req => handler(req));
