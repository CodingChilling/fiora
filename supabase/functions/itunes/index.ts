// Edge Function «itunes»: proxy cerrado de la iTunes Search API para Fiora. Ver core.ts.
// Variables (Supabase → Edge Functions → Secrets):
//   FIORA_ORIGINS     orígenes autorizados, separados por comas (p. ej. https://codingchilling.github.io)
//   FIORA_PUBLIC_KEY  opcional: la clave pública (sb_publishable_…) del proyecto
// Si no se pone, se usa la que pone Supabase: SUPABASE_PUBLISHABLE_KEYS (claves nuevas) o
// SUPABASE_ANON_KEY (antigua); y, si fallan, la clave pública que envía el propio navegador.
// La clave service_role / secret no se usa.
import { createHandler } from './core.ts';

/** La clave pública nueva: Supabase la pone como JSON {"default": "sb_publishable_…", …}. */
function publishable(): string {
  try {
    const all = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}') as Record<string, string>;
    return all.default || Object.values(all).find(v => typeof v === 'string' && v.startsWith('sb_publishable_')) || '';
  } catch { return ''; }
}
const origins = (Deno.env.get('FIORA_ORIGINS') || '').split(',').map(s => s.trim()).filter(Boolean);
const handler = createHandler({
  supabaseUrl: (Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, ''),
  publicKey: Deno.env.get('FIORA_PUBLIC_KEY') || publishable() || Deno.env.get('SUPABASE_ANON_KEY') || '',
  allowedOrigins: origins,
}, { fetch });

Deno.serve(req => handler(req));
