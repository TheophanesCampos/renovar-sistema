import { PASTAS_OBRA, nomePasta, type PastaObra } from './drive-nome';
import type { Env } from './types';

const RAIZ = 'Renovar-Sistema';
const API = 'https://www.googleapis.com/drive/v3';
const UP = 'https://www.googleapis.com/upload/drive/v3';
const PASTA = 'application/vnd.google-apps.folder';

// ---------- cifra do refresh token ----------
const b64 = (b: Uint8Array): string => btoa(String.fromCharCode(...b));
const deB64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function chaveAes(enc: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', deB64(enc), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function cifrar(texto: string, enc: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chaveAes(enc), new TextEncoder().encode(texto)),
  );
  return b64(new Uint8Array([...iv, ...ct]));
}
export async function decifrar(cifrado: string, enc: string): Promise<string> {
  const tudo = deB64(cifrado);
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: tudo.slice(0, 12) },
    await chaveAes(enc),
    tudo.slice(12),
  );
  return new TextDecoder().decode(pt);
}

// ---------- "state" assinado do OAuth ----------
async function hmac(enc: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', deB64(enc), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg))));
}
export async function criarState(email: string, enc: string, agora = Date.now()): Promise<string> {
  const base = `${agora}`;
  return `${base}.${encodeURIComponent(await hmac(enc, `${base}|${email}`))}`;
}
export async function estadoValido(state: string, email: string, enc: string, agora = Date.now()): Promise<boolean> {
  const [ts, sig] = state.split('.');
  if (!ts || !sig || !/^\d+$/.test(ts) || agora - Number(ts) > 10 * 60_000 || agora < Number(ts)) return false;
  return (await hmac(enc, `${ts}|${email}`)) === decodeURIComponent(sig);
}

// ---------- OAuth ----------
export function urlAutorizacao(env: Env, state: string): string {
  const p = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: env.GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: 'https://www.googleapis.com/auth/drive.file',
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

async function pedirToken(
  env: Env,
  corpo: Record<string, string>,
): Promise<{ access_token: string; refresh_token?: string; expires_in?: number }> {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...corpo }),
  });
  if (!r.ok) throw new Error(`google token ${r.status}`);
  return r.json();
}

export async function trocarCodigo(env: Env, code: string): Promise<{ access_token: string; refresh_token?: string }> {
  return pedirToken(env, { grant_type: 'authorization_code', code, redirect_uri: env.GOOGLE_REDIRECT_URI });
}

export async function emailDaConta(token: string): Promise<string | null> {
  const r = await fetch(`${API}/about?fields=user(emailAddress)`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  return ((await r.json()) as { user?: { emailAddress?: string } }).user?.emailAddress ?? null;
}

export async function conectado(env: Env): Promise<{ conta: string | null } | null> {
  return env.DB.prepare('SELECT conta FROM drive_config WHERE id = 1').first<{ conta: string | null }>();
}

let tokenCache: { chave: string; token: string; ate: number } | null = null;

async function tokenDeAcesso(env: Env): Promise<string> {
  const l = await env.DB.prepare('SELECT refresh_token FROM drive_config WHERE id = 1').first<{ refresh_token: string }>();
  if (!l) throw new Error('drive não conectado');
  const agora = Date.now();
  if (tokenCache && tokenCache.chave === l.refresh_token && tokenCache.ate > agora) {
    return tokenCache.token;
  }
  const refresh = await decifrar(l.refresh_token, env.ENC_KEY);
  const t = await pedirToken(env, { grant_type: 'refresh_token', refresh_token: refresh });
  const ttlSeg = Math.max(60, (t.expires_in ?? 3600) - 60);
  tokenCache = { chave: l.refresh_token, token: t.access_token, ate: agora + ttlSeg * 1000 };
  return t.access_token;
}

// ---------- Drive ----------
const aspas = (s: string): string => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

async function drive<T>(token: string, url: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  if (!r.ok) throw new Error(`drive ${r.status}`);
  return r.json() as Promise<T>;
}

async function acharOuCriarPasta(token: string, nome: string, pai: string): Promise<{ id: string; url: string }> {
  const q = `name = '${aspas(nome)}' and mimeType = '${PASTA}' and '${pai}' in parents and trashed = false`;
  const f = await drive<{ files: { id: string; webViewLink: string }[] }>(
    token,
    `${API}/files?${new URLSearchParams({ q, fields: 'files(id,webViewLink)', pageSize: '1' })}`,
  );
  if (f.files[0]) return { id: f.files[0].id, url: f.files[0].webViewLink };
  const n = await drive<{ id: string; webViewLink: string }>(token, `${API}/files?fields=id,webViewLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: nome, mimeType: PASTA, parents: [pai] }),
  });
  return { id: n.id, url: n.webViewLink };
}

async function gravarJson(token: string, pai: string, nome: string, conteudo: string): Promise<void> {
  const q = `name = '${aspas(nome)}' and '${pai}' in parents and trashed = false`;
  const f = await drive<{ files: { id: string }[] }>(
    token,
    `${API}/files?${new URLSearchParams({ q, fields: 'files(id)', pageSize: '1' })}`,
  );
  if (f.files[0]) {
    await drive(token, `${UP}/files/${f.files[0].id}?uploadType=media&fields=id`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: conteudo,
    });
    return;
  }
  const lim = `lim${crypto.randomUUID()}`;
  const corpo =
    `--${lim}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: nome, parents: [pai] })}\r\n` +
    `--${lim}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${conteudo}\r\n--${lim}--`;
  await drive(token, `${UP}/files?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${lim}` },
    body: corpo,
  });
}

/** Garante Renovar-Sistema/AAAA-NNN Cliente - Cidade/{Cliente,Arquitetonico,Comercial,Tecnico/Montagem,Tecnico/Fabricacao}. */
export async function garantirPastas(
  env: Env,
  f: { codigo: string; cliente: string; cidade: string },
  tokenPre?: string,
): Promise<{ obra: { id: string; url: string }; pastas: Record<PastaObra, string> }> {
  const token = tokenPre ?? (await tokenDeAcesso(env));
  const raiz = await acharOuCriarPasta(token, RAIZ, 'root');
  const obra = await acharOuCriarPasta(token, nomePasta(f.codigo, f.cliente, f.cidade), raiz.id);
  const pastas = {} as Record<PastaObra, string>;
  const cacheSub = new Map<string, string>();
  for (const pasta of PASTAS_OBRA) {
    let pai = obra.id;
    for (const parte of pasta.split('/')) {
      const chave = `${pai}/${parte}`;
      let id = cacheSub.get(chave);
      if (!id) {
        id = (await acharOuCriarPasta(token, parte, pai)).id;
        cacheSub.set(chave, id);
      }
      pai = id;
    }
    pastas[pasta] = pai;
  }
  return { obra, pastas };
}

/** Cria (ou reaproveita) a pasta da obra com as subpastas e grava ficha.json. */
export async function sincronizarPasta(
  env: Env,
  f: { codigo: string; cliente: string; cidade: string },
  json: string,
): Promise<{ id: string; url: string }> {
  const token = await tokenDeAcesso(env);
  const { obra } = await garantirPastas(env, f, token);
  await gravarJson(token, obra.id, 'ficha.json', json);
  return obra;
}

/** Envia arquivo pelo Worker (até o limite da rota). Devolve o id no Drive. */
export async function enviarArquivoDrive(
  env: Env,
  pastaId: string,
  nome: string,
  mime: string,
  conteudo: ArrayBuffer,
): Promise<string> {
  const token = await tokenDeAcesso(env);
  const lim = `lim${crypto.randomUUID()}`;
  const cabeca = new TextEncoder().encode(
    `--${lim}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify({ name: nome, parents: [pastaId] })}\r\n--${lim}\r\nContent-Type: ${mime}\r\n\r\n`,
  );
  const pe = new TextEncoder().encode(`\r\n--${lim}--`);
  const corpo = new Uint8Array(cabeca.length + conteudo.byteLength + pe.length);
  corpo.set(cabeca, 0);
  corpo.set(new Uint8Array(conteudo), cabeca.length);
  corpo.set(pe, cabeca.length + conteudo.byteLength);
  const r = await drive<{ id: string }>(token, `${UP}/files?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${lim}` },
    body: corpo,
  });
  return r.id;
}

/**
 * Arquivo grande (Revit, DWG): o servidor abre a sessão de upload resumível
 * no Drive e o navegador envia direto, em partes, sem passar pelo Worker.
 * A URL da sessão é uma credencial temporária: só quem tem permissão recebe.
 */
export async function iniciarUploadResumivel(
  env: Env,
  pastaId: string,
  nome: string,
  mime: string,
  tamanho: number,
): Promise<string> {
  const token = await tokenDeAcesso(env);
  const r = await fetch(`${UP}/files?uploadType=resumable&fields=id`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': mime,
      'X-Upload-Content-Length': String(tamanho),
    },
    body: JSON.stringify({ name: nome, parents: [pastaId] }),
  });
  if (!r.ok) throw new Error(`drive resumível ${r.status}`);
  const url = r.headers.get('Location');
  if (!url) throw new Error('drive resumível sem URL de sessão');
  return url;
}

/** Baixa o conteúdo do Drive para entregar a quem tem permissão na pasta. */
export async function baixarArquivoDrive(env: Env, driveId: string): Promise<Response> {
  const token = await tokenDeAcesso(env);
  const r = await fetch(`${API}/files/${encodeURIComponent(driveId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!r.ok) throw new Error(`drive download ${r.status}`);
  return r;
}

/** Garante a subpasta Arquivo sob a pasta da obra (Renovar-Sistema/AAAA-NNN Cliente - Cidade/Arquivo). */
export async function garantirPastaArquivo(
  env: Env,
  f: { codigo: string; cliente: string; cidade: string },
  pastaObraId?: string | null,
): Promise<{ obraId: string; arquivoId: string }> {
  const token = await tokenDeAcesso(env);
  let obraId = pastaObraId ?? null;
  if (!obraId) {
    const raiz = await acharOuCriarPasta(token, RAIZ, 'root');
    const obra = await acharOuCriarPasta(token, nomePasta(f.codigo, f.cliente, f.cidade), raiz.id);
    obraId = obra.id;
  }
  const arquivo = await acharOuCriarPasta(token, 'Arquivo', obraId);
  return { obraId, arquivoId: arquivo.id };
}

/**
 * Move um arquivo fisicamente entre pastas no Google Drive via PATCH
 * (addParents + removeParents). Se pastaOrigemId não for passada, consulta
 * os parents atuais do arquivo antes de mover.
 */
export async function moverArquivoDrive(
  env: Env,
  driveId: string,
  pastaDestinoId: string,
  pastaOrigemId?: string | null,
): Promise<{ id: string; parents: string[] }> {
  const token = await tokenDeAcesso(env);
  let remover = pastaOrigemId ? [pastaOrigemId] : [];
  if (!remover.length) {
    const meta = await drive<{ parents?: string[] }>(
      token,
      `${API}/files/${encodeURIComponent(driveId)}?fields=parents`,
    );
    remover = (meta.parents ?? []).filter((p) => p !== pastaDestinoId);
  }
  const params = new URLSearchParams({
    addParents: pastaDestinoId,
    fields: 'id,parents',
  });
  if (remover.length) params.set('removeParents', remover.join(','));
  return drive<{ id: string; parents: string[] }>(
    token,
    `${API}/files/${encodeURIComponent(driveId)}?${params}`,
    { method: 'PATCH' },
  );
}
