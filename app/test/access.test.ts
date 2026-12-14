import { describe, expect, it } from 'vitest';
import { validarToken, type BuscarChaves } from '../src/access';

const team = 'camposeng.cloudflareaccess.com';
const aud = 'aud-123';
const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

async function emitir(over: Record<string, unknown> = {}, alg = 'RS256') {
  const par = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true, ['sign', 'verify'],
  )) as CryptoKeyPair;
  const jwk = { ...((await crypto.subtle.exportKey('jwk', par.publicKey)) as JsonWebKey), kid: 'k1' };
  const agora = Math.floor(Date.now() / 1000);
  const corpo = { email: 'a@b.com', aud: [aud], iss: `https://${team}`, exp: agora + 600, ...over };
  const h = enc({ alg, kid: 'k1' });
  const p = enc(corpo);
  const sig = Buffer.from(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', par.privateKey, new TextEncoder().encode(`${h}.${p}`)),
  ).toString('base64url');
  const chaves: BuscarChaves = async () => [jwk];
  return { token: `${h}.${p}.${sig}`, chaves };
}

describe('validarToken', () => {
  it('aceita token válido', async () => {
    const { token, chaves } = await emitir();
    expect((await validarToken(token, team, aud, chaves))?.email).toBe('a@b.com');
  });
  it('recusa AUD diferente', async () => {
    const { token, chaves } = await emitir({ aud: ['outro'] });
    expect(await validarToken(token, team, aud, chaves)).toBeNull();
  });
  it('recusa emissor diferente', async () => {
    const { token, chaves } = await emitir({ iss: 'https://x.cloudflareaccess.com' });
    expect(await validarToken(token, team, aud, chaves)).toBeNull();
  });
  it('recusa token vencido', async () => {
    const { token, chaves } = await emitir({ exp: 1 });
    expect(await validarToken(token, team, aud, chaves)).toBeNull();
  });
  it('recusa assinatura adulterada', async () => {
    const { token, chaves } = await emitir();
    const [h, , s] = token.split('.');
    const falso = `${h}.${enc({ email: 'ladrao@x.com', aud: [aud], iss: `https://${team}`, exp: 9e9 })}.${s}`;
    expect(await validarToken(falso, team, aud, chaves)).toBeNull();
  });
  it('recusa algoritmo diferente de RS256', async () => {
    const { token, chaves } = await emitir({}, 'none');
    expect(await validarToken(token, team, aud, chaves)).toBeNull();
  });
  it('recusa quando o Access não está configurado', async () => {
    const { token, chaves } = await emitir();
    expect(await validarToken(token, '', '', chaves)).toBeNull();
  });
});
