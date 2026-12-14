// Valida o token que o Cloudflare Access envia em Cf-Access-Jwt-Assertion.
// A permissão é conferida aqui, no servidor, e nunca só escondida na tela.

interface Jwk extends JsonWebKey {
  kid?: string;
}
export interface Claims {
  email?: string;
  aud?: string | string[];
  iss?: string;
  exp?: number;
  nbf?: number;
}
export type BuscarChaves = (teamDomain: string) => Promise<Jwk[]>;

const b64 = (s: string): Uint8Array => {
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const json = <T>(s: string): T => JSON.parse(new TextDecoder().decode(b64(s))) as T;

let cache: { team: string; ate: number; chaves: Jwk[] } | null = null;
export const buscarChavesAccess: BuscarChaves = async (team) => {
  if (cache && cache.team === team && cache.ate > Date.now()) return cache.chaves;
  const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error(`certs do Access: HTTP ${r.status}`);
  const chaves = ((await r.json()) as { keys: Jwk[] }).keys;
  cache = { team, ate: Date.now() + 10 * 60_000, chaves };
  return chaves;
};

/** Devolve as claims se o token for válido; senão null. */
export async function validarToken(
  token: string,
  team: string,
  aud: string,
  chaves: BuscarChaves = buscarChavesAccess,
  agora = Date.now() / 1000,
): Promise<Claims | null> {
  try {
    if (!team || !aud) return null; // sem configuração, nada entra
    const [h, p, s] = token.split('.');
    if (!h || !p || !s) return null;
    const head = json<{ alg?: string; kid?: string }>(h);
    if (head.alg !== 'RS256') return null;
    const jwk = (await chaves(team)).find((k) => k.kid === head.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey(
      'jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'],
    );
    const ok = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5', key, b64(s), new TextEncoder().encode(`${h}.${p}`),
    );
    if (!ok) return null;
    const c = json<Claims>(p);
    const auds = Array.isArray(c.aud) ? c.aud : [c.aud];
    if (!auds.includes(aud)) return null;
    if (c.iss !== `https://${team}`) return null;
    if (typeof c.exp !== 'number' || c.exp < agora) return null;
    if (typeof c.nbf === 'number' && c.nbf > agora) return null;
    return c;
  } catch {
    return null;
  }
}
