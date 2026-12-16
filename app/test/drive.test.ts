import { describe, expect, it } from 'vitest';
import { cifrar, criarState, decifrar, estadoValido } from '../src/drive';

const chave = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));

describe('cifra do refresh token', () => {
  it('volta ao texto original e não guarda o texto aberto', async () => {
    const c = await cifrar('1//segredo', chave);
    expect(c).not.toContain('segredo');
    expect(await decifrar(c, chave)).toBe('1//segredo');
  });
  it('chave errada não decifra', async () => {
    const outra = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
    await expect(decifrar(await cifrar('x', chave), outra)).rejects.toThrow();
  });
});

describe('state do OAuth', () => {
  it('vale para o mesmo e-mail dentro de 10 minutos', async () => {
    const s = await criarState('a@x.com', chave, 1000);
    expect(await estadoValido(s, 'a@x.com', chave, 1000 + 60_000)).toBe(true);
  });
  it('recusa outro e-mail, expirado ou adulterado', async () => {
    const s = await criarState('a@x.com', chave, 1000);
    expect(await estadoValido(s, 'b@x.com', chave, 2000)).toBe(false);
    expect(await estadoValido(s, 'a@x.com', chave, 1000 + 11 * 60_000)).toBe(false);
    expect(await estadoValido('1000.xxx', 'a@x.com', chave, 2000)).toBe(false);
  });
});
