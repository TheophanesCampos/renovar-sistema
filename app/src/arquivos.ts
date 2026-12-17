import { Hono } from 'hono';
import { registrarAuditoria } from './auditoria';
import { registrarEvento } from './avisos';
import {
  baixarArquivoDrive,
  conectado,
  enviarArquivoDrive,
  garantirPastas,
  iniciarUploadResumivel,
} from './drive';
import { ehPastaObra, PASTAS_OBRA, type PastaObra } from './drive-nome';
import { carregarFicha } from './obra-base';
import type { Env, Usuario } from './types';
import { exigirPermissao } from './v1';

// Arquivos por pasta com permissão (E1): Cliente, Arquitetonico, Comercial,
// Tecnico/Montagem e Tecnico/Fabricacao, no Drive existente (drive.file).
// Encarregado nunca vê Comercial nem valores; planilha completa só do
// engenheiro, esteja ela em qualquer pasta. Arquivo grande sobe direto ao
// Drive em partes (sessão resumível); pelo Worker, até 25 MB.
// No ambiente de teste sem Drive real (ARQUIVOS_SIMULADOS=1), o arquivo fica
// no D1 de teste com limite claro — produção nunca simula: sem Drive, avisa.

type Ctx = { Bindings: Env; Variables: { usuario: Usuario } };

export const LIMITE_WORKER_BYTES = 25 * 1024 * 1024;
export const LIMITE_SIMULADO_BYTES = 10 * 1024 * 1024;
export const LIMITE_RESUMIVEL_BYTES = 2 * 1024 * 1024 * 1024;

export type TipoDocumento = 'geral' | 'planilha_orcamento' | 'anteprojeto';
export const ehTipoDocumento = (v: unknown): v is TipoDocumento =>
  v === 'geral' || v === 'planilha_orcamento' || v === 'anteprojeto';

/**
 * Permissão por pasta, conferida no servidor (nunca só escondida na tela).
 * A planilha completa exige orcamento.planilha_ver em qualquer pasta.
 */
export function podeAcessarArquivo(
  u: Pick<Usuario, 'permissoes'>,
  pasta: PastaObra,
  tipo: TipoDocumento = 'geral',
): boolean {
  const p = u.permissoes;
  if (!p.includes('arquivos.ver')) return false;
  if (tipo === 'planilha_orcamento') return p.includes('orcamento.planilha_ver');
  switch (pasta) {
    case 'Comercial':
      // Valores/contrato: diretor, engenheiro e financeiro. Encarregado, nunca.
      return p.includes('contrato.ver') || p.includes('orcamento.aprovar_interno');
    case 'Tecnico/Montagem':
    case 'Tecnico/Fabricacao':
      return p.includes('ficha.ver') || p.includes('producao.atualizar');
    case 'Cliente':
    case 'Arquitetonico':
      return p.includes('ficha.ver');
  }
}

export const pastasVisiveis = (u: Pick<Usuario, 'permissoes'>): PastaObra[] =>
  PASTAS_OBRA.filter((pasta) => podeAcessarArquivo(u, pasta));

const simulado = (env: Env): boolean => env.ARQUIVOS_SIMULADOS === '1' && env.AMBIENTE_TESTE === '1';

export const ehArmazenamentoSimulado = simulado;

const nomeSeguro = (nome: string): string =>
  nome.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180) || 'arquivo';

const paraBase64 = (buf: ArrayBuffer | Uint8Array): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
};
const deBase64 = (s: string): Uint8Array =>
  Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

export async function salvarArquivoObra(
  env: Env,
  u: Usuario,
  params: {
    fichaId: string;
    pasta: PastaObra;
    tipo: TipoDocumento;
    nome: string;
    mime: string;
    conteudo: ArrayBuffer | Uint8Array;
    revisaoId?: string | null;
  },
): Promise<
  | { ok: true; id: string; nome: string; tamanho: number; armazenamento: 'drive' | 'simulado'; drive_id: string | null; criado_em: string }
  | { ok: false; erro: string; status: 503 | 502 }
> {
  const ehSimulado = simulado(env);
  const id = crypto.randomUUID();
  const nome = nomeSeguro(params.nome);
  const mime = params.mime || 'application/octet-stream';
  const bytes = params.conteudo instanceof Uint8Array ? params.conteudo : new Uint8Array(params.conteudo);
  const tamanho = bytes.byteLength;
  const agora = new Date().toISOString();
  let driveId: string | null = null;
  let drivePastaId: string | null = null;
  let conteudoSimulado: string | null = null;

  if (ehSimulado) {
    conteudoSimulado = paraBase64(bytes);
  } else {
    if (!(await conectado(env))) {
      return {
        ok: false,
        erro: 'O Drive ainda não está ligado. O engenheiro liga em Início → Ligar o Drive.',
        status: 503,
      };
    }
    try {
      drivePastaId = await destinoDrive(env, params.fichaId, params.pasta);
      const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      driveId = await enviarArquivoDrive(env, drivePastaId, nome, mime, buf);
    } catch (e) {
      return { ok: false, erro: e instanceof Error ? e.message : 'falha ao enviar ao Drive', status: 502 };
    }
  }

  await env.DB.prepare(
    `INSERT INTO arquivos_obra (id, ficha_id, pasta, tipo_documento, nome, mime, tamanho,
       armazenamento, drive_id, drive_pasta_id, conteudo_simulado, status, enviado_por, criado_em, revisao_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pronto', ?, ?, ?)`,
  )
    .bind(
      id, params.fichaId, params.pasta, params.tipo, nome, mime, tamanho,
      ehSimulado ? 'simulado' : 'drive', driveId, drivePastaId, conteudoSimulado,
      u.email, agora, params.revisaoId ?? null,
    )
    .run();

  return { ok: true, id, nome, tamanho, armazenamento: ehSimulado ? 'simulado' : 'drive', drive_id: driveId, criado_em: agora };
}

interface ArquivoLinha {
  id: string;
  ficha_id: string;
  pasta: PastaObra;
  tipo_documento: TipoDocumento;
  nome: string;
  mime: string;
  tamanho: number;
  armazenamento: string;
  drive_id: string | null;
  conteudo_simulado: string | null;
  status: string;
  enviado_por: string;
  criado_em: string;
}

export const arquivos = new Hono<Ctx>();

arquivos.get('/obras/:fichaId/arquivos', exigirPermissao('arquivos.ver'), async (c) => {
  const u = c.get('usuario');
  const ficha = await carregarFicha(c.env, c.req.param('fichaId'));
  if (!ficha) return c.json({ erro: 'obra não encontrada' }, 404);
  const pastaPedida = c.req.query('pasta');
  if (pastaPedida !== undefined) {
    if (!ehPastaObra(pastaPedida)) return c.json({ erro: 'pasta desconhecida' }, 400);
    if (!podeAcessarArquivo(u, pastaPedida)) return c.json({ erro: 'sem permissão nesta pasta' }, 403);
  }
  const { results } = await c.env.DB.prepare(
    `SELECT id, pasta, tipo_documento, nome, mime, tamanho, armazenamento, status, enviado_por, criado_em
     FROM arquivos_obra WHERE ficha_id = ? AND excluido_em IS NULL AND status = 'pronto'
     ORDER BY pasta, criado_em DESC LIMIT 500`,
  )
    .bind(ficha.id)
    .all<ArquivoLinha>();
  // A planilha completa some da lista de quem não pode vê-la (diretor inclusive).
  const visiveis = results.filter(
    (a) =>
      podeAcessarArquivo(u, a.pasta, a.tipo_documento) &&
      (pastaPedida === undefined || a.pasta === pastaPedida),
  );
  return c.json({
    arquivos: visiveis,
    pastas_visiveis: pastasVisiveis(u),
    armazenamento: simulado(c.env) ? 'simulado-teste' : 'drive',
    limite_worker_mb: LIMITE_WORKER_BYTES / 1024 / 1024,
  });
});

async function destinoDrive(env: Env, fichaId: string, pasta: PastaObra): Promise<string> {
  const ficha = await carregarFicha(env, fichaId);
  if (!ficha?.codigo) throw new Error('envie a ficha primeiro: a pasta da obra nasce com o número dela');
  const { obra, pastas } = await garantirPastas(env, {
    codigo: ficha.codigo,
    cliente: ficha.cliente,
    cidade: ficha.cidade,
  });
  if (!ficha.drive_pasta) {
    await env.DB.prepare('UPDATE fichas SET drive_pasta = ? WHERE id = ?').bind(obra.id, ficha.id).run();
  }
  return pastas[pasta];
}

/** Envio pelo Worker (multipart), até 25 MB; no teste simulado, até 10 MB. */
arquivos.post('/obras/:fichaId/arquivos', exigirPermissao('arquivos.enviar'), async (c) => {
  const u = c.get('usuario');
  const ficha = await carregarFicha(c.env, c.req.param('fichaId'));
  if (!ficha) return c.json({ erro: 'obra não encontrada' }, 404);
  const form = await c.req.formData().catch(() => null);
  const arquivo = form?.get('arquivo');
  const pasta = form?.get('pasta');
  const tipo = form?.get('tipo_documento') ?? 'geral';
  if (!form || !(arquivo instanceof File) || !ehPastaObra(pasta) || !ehTipoDocumento(tipo)) {
    return c.json({ erro: 'envie arquivo, pasta válida e tipo de documento válido' }, 400);
  }
  if (!podeAcessarArquivo(u, pasta, tipo)) return c.json({ erro: 'sem permissão nesta pasta' }, 403);
  const ehSimulado = simulado(c.env);
  const limite = ehSimulado ? LIMITE_SIMULADO_BYTES : LIMITE_WORKER_BYTES;
  if (arquivo.size > limite) {
    return c.json(
      {
        erro: ehSimulado
          ? `No ambiente de teste o limite é ${LIMITE_SIMULADO_BYTES / 1024 / 1024} MB por arquivo. Em produção, arquivo grande sobe direto ao Drive em partes.`
          : `Arquivo acima de ${LIMITE_WORKER_BYTES / 1024 / 1024} MB sobe direto ao Drive em partes (upload resumível).`,
        limite_bytes: limite,
      },
      413,
    );
  }
  const id = crypto.randomUUID();
  const nome = nomeSeguro(arquivo.name);
  const mime = arquivo.type || 'application/octet-stream';
  const agora = new Date().toISOString();
  let driveId: string | null = null;
  let drivePastaId: string | null = null;
  let conteudoSimulado: string | null = null;
  const conteudo = await arquivo.arrayBuffer();
  if (ehSimulado) {
    conteudoSimulado = paraBase64(conteudo);
  } else {
    if (!(await conectado(c.env))) {
      return c.json({ erro: 'O Drive ainda não está ligado. O engenheiro liga em Início → Ligar o Drive.' }, 503);
    }
    try {
      drivePastaId = await destinoDrive(c.env, ficha.id, pasta);
      driveId = await enviarArquivoDrive(c.env, drivePastaId, nome, mime, conteudo);
    } catch (e) {
      return c.json({ erro: e instanceof Error ? e.message : 'falha ao enviar ao Drive' }, 502);
    }
  }
  await c.env.DB.prepare(
    `INSERT INTO arquivos_obra (id, ficha_id, pasta, tipo_documento, nome, mime, tamanho,
       armazenamento, drive_id, drive_pasta_id, conteudo_simulado, status, enviado_por, criado_em)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pronto', ?, ?)`,
  )
    .bind(id, ficha.id, pasta, tipo, nome, mime, arquivo.size,
      ehSimulado ? 'simulado' : 'drive', driveId, drivePastaId, conteudoSimulado, u.email, agora)
    .run();
  await registrarEvento(c.env.DB, u, {
    tipo: 'arquivo.enviado', entidade: 'ficha', entidadeId: ficha.id,
    titulo: 'Arquivo enviado',
    mensagem: `${u.nome} enviou ${nome} para a pasta ${pasta}${ficha.codigo ? ` da obra ${ficha.codigo}` : ''}.`,
    link: `/#obra/${ficha.id}/arquivos`,
    destinatarios: ['diretor', 'engenheiro'],
  });
  return c.json({ id, nome, pasta, tipo_documento: tipo, tamanho: arquivo.size, armazenamento: ehSimulado ? 'simulado' : 'drive' }, 201);
});

/** Arquivo grande: abre a sessão resumível do Drive para o navegador enviar em partes. */
arquivos.post('/obras/:fichaId/arquivos/resumivel', exigirPermissao('arquivos.enviar'), async (c) => {
  const u = c.get('usuario');
  const ficha = await carregarFicha(c.env, c.req.param('fichaId'));
  if (!ficha) return c.json({ erro: 'obra não encontrada' }, 404);
  const corpo = (await c.req.json().catch(() => null)) as
    | { nome?: unknown; mime?: unknown; tamanho?: unknown; pasta?: unknown; tipo_documento?: unknown }
    | null;
  const pasta = corpo?.pasta;
  const tipo = corpo?.tipo_documento ?? 'geral';
  const tamanho = Number(corpo?.tamanho);
  if (!corpo || !ehPastaObra(pasta) || !ehTipoDocumento(tipo) || !Number.isFinite(tamanho) || tamanho <= 0) {
    return c.json({ erro: 'informe nome, tamanho, pasta e tipo válidos' }, 400);
  }
  if (!podeAcessarArquivo(u, pasta, tipo)) return c.json({ erro: 'sem permissão nesta pasta' }, 403);
  if (tamanho > LIMITE_RESUMIVEL_BYTES) return c.json({ erro: 'arquivo acima do limite de 2 GB' }, 413);
  if (simulado(c.env)) {
    return c.json(
      { erro: `No ambiente de teste não há Drive real: envie arquivos de até ${LIMITE_SIMULADO_BYTES / 1024 / 1024} MB pelo envio comum. Em produção, este tamanho sobe direto ao Drive em partes.` },
      503,
    );
  }
  if (!(await conectado(c.env))) {
    return c.json({ erro: 'O Drive ainda não está ligado. O engenheiro liga em Início → Ligar o Drive.' }, 503);
  }
  const nome = nomeSeguro(String(corpo.nome ?? 'arquivo'));
  const mime = String(corpo.mime ?? 'application/octet-stream').slice(0, 120);
  try {
    const pastaId = await destinoDrive(c.env, ficha.id, pasta);
    const uploadUrl = await iniciarUploadResumivel(c.env, pastaId, nome, mime, tamanho);
    const id = crypto.randomUUID();
    await c.env.DB.prepare(
      `INSERT INTO arquivos_obra (id, ficha_id, pasta, tipo_documento, nome, mime, tamanho,
         armazenamento, drive_pasta_id, status, enviado_por, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'drive', ?, 'pendente_upload', ?, ?)`,
    )
      .bind(id, ficha.id, pasta, tipo, nome, mime, tamanho, pastaId, u.email, new Date().toISOString())
      .run();
    return c.json({ id, upload_url: uploadUrl, parte_bytes: 8 * 1024 * 1024 }, 201);
  } catch (e) {
    return c.json({ erro: e instanceof Error ? e.message : 'falha ao abrir upload no Drive' }, 502);
  }
});

/** Confirma o fim do upload em partes, com o id que o Drive devolveu. */
arquivos.post('/arquivos/:id/confirmar', exigirPermissao('arquivos.enviar'), async (c) => {
  const u = c.get('usuario');
  const corpo = (await c.req.json().catch(() => null)) as { drive_id?: unknown } | null;
  const driveId = String(corpo?.drive_id ?? '').trim();
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(driveId)) return c.json({ erro: 'drive_id inválido' }, 400);
  const a = await c.env.DB.prepare(
    "SELECT * FROM arquivos_obra WHERE id = ? AND status = 'pendente_upload' AND excluido_em IS NULL",
  )
    .bind(c.req.param('id'))
    .first<ArquivoLinha>();
  if (!a) return c.json({ erro: 'upload não encontrado ou já confirmado' }, 404);
  if (!podeAcessarArquivo(u, a.pasta, a.tipo_documento)) {
    return c.json({ erro: 'sem permissão nesta pasta' }, 403);
  }
  if (a.enviado_por !== u.email) {
    return c.json({ erro: 'só quem iniciou o upload pode confirmar' }, 403);
  }
  const r = await c.env.DB.prepare(
    "UPDATE arquivos_obra SET drive_id = ?, status = 'pronto' WHERE id = ? AND status = 'pendente_upload' AND excluido_em IS NULL",
  )
    .bind(driveId, a.id)
    .run();
  if (r.meta.changes === 0) return c.json({ erro: 'upload não encontrado ou já confirmado' }, 404);
  const ficha = await carregarFicha(c.env, a.ficha_id);
  await registrarEvento(c.env.DB, u, {
    tipo: 'arquivo.enviado', entidade: 'ficha', entidadeId: a.ficha_id,
    titulo: 'Arquivo enviado',
    mensagem: `${u.nome} enviou ${a.nome} para a pasta ${a.pasta}${ficha?.codigo ? ` da obra ${ficha.codigo}` : ''}.`,
    link: `/#obra/${a.ficha_id}/arquivos`,
    destinatarios: ['diretor', 'engenheiro'],
  });
  return c.json({ ok: true });
});

arquivos.get('/arquivos/:id/baixar', exigirPermissao('arquivos.ver'), async (c) => {
  const u = c.get('usuario');
  const a = await c.env.DB.prepare(
    "SELECT * FROM arquivos_obra WHERE id = ? AND excluido_em IS NULL AND status = 'pronto'",
  )
    .bind(c.req.param('id'))
    .first<ArquivoLinha>();
  if (!a) return c.json({ erro: 'arquivo não encontrado' }, 404);
  if (!podeAcessarArquivo(u, a.pasta, a.tipo_documento)) {
    return c.json({ erro: 'sem permissão neste arquivo' }, 403);
  }
  const cabecalhos = {
    'Content-Type': a.mime,
    'Content-Disposition': `attachment; filename="${a.nome.replace(/"/g, '')}"`,
    'X-Content-Type-Options': 'nosniff',
  };
  if (a.armazenamento === 'simulado') {
    if (!simulado(c.env) || !a.conteudo_simulado) return c.json({ erro: 'arquivo de teste indisponível aqui' }, 503);
    return new Response(deBase64(a.conteudo_simulado), { headers: cabecalhos });
  }
  if (!a.drive_id) return c.json({ erro: 'arquivo sem conteúdo no Drive' }, 502);
  try {
    const r = await baixarArquivoDrive(c.env, a.drive_id);
    return new Response(r.body, { headers: cabecalhos });
  } catch (e) {
    return c.json({ erro: e instanceof Error ? e.message : 'falha ao baixar do Drive' }, 502);
  }
});

/** Exclusão lógica: some do sistema; o arquivo no Drive continua. */
arquivos.delete('/arquivos/:id', exigirPermissao('arquivos.enviar'), async (c) => {
  const u = c.get('usuario');
  if (!['diretor', 'engenheiro', 'desenvolvedor'].includes(u.perfil)) {
    return c.json({ erro: 'apenas diretor e engenheiro podem excluir arquivos' }, 403);
  }
  const a = await c.env.DB.prepare('SELECT * FROM arquivos_obra WHERE id = ? AND excluido_em IS NULL')
    .bind(c.req.param('id'))
    .first<ArquivoLinha>();
  if (!a) return c.json({ erro: 'arquivo não encontrado' }, 404);
  if (!podeAcessarArquivo(u, a.pasta, a.tipo_documento)) return c.json({ erro: 'sem permissão neste arquivo' }, 403);
  await c.env.DB.prepare('UPDATE arquivos_obra SET excluido_em = ?, excluido_por = ? WHERE id = ?')
    .bind(new Date().toISOString(), u.email, a.id)
    .run();
  await registrarAuditoria(c.env.DB, u, 'arquivo.excluido', 'arquivo_obra', a.id, { nome: a.nome, pasta: a.pasta });
  return c.json({ ok: true });
});
