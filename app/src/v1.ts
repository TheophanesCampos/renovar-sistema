import { Hono, type MiddlewareHandler } from 'hono';
import { atuarComo, carregarUsuario } from './autenticacao';
import { registrarAuditoria } from './auditoria';
import { linkWhatsApp, normalizarTelefone, registrarEvento } from './avisos';
import { ehFuncao, ehPermissao, exigeConfirmacaoHumana, FUNCOES, PACOTES, PERMISSOES, type Permissao } from './permissoes';
import type { Env, Usuario } from './types';

type Ctx = { Bindings: Env; Variables: { usuario: Usuario } };

export const exigirPermissao =
  (permissao: Permissao): MiddlewareHandler<Ctx> =>
  async (c, next) => {
    const u = c.get('usuario');
    if (!u.permissoes.includes(permissao)) {
      return c.json({ erro: 'sem permissão', permissao }, 403);
    }
    if (u.ator_tipo === 'agente' && exigeConfirmacaoHumana(permissao)) {
      return c.json({ erro: 'confirmação humana necessária para esta ação', permissao }, 403);
    }
    await next();
  };

/**
 * Idempotência das escritas novas: com o cabeçalho Idempotency-Key, repetir o
 * mesmo pedido devolve a primeira resposta em vez de gravar de novo.
 */
export async function comIdempotencia(
  c: { env: Env; req: { header(n: string): string | undefined; path: string }; get(k: 'usuario'): Usuario },
  produzir: () => Promise<{ status: number; corpo: unknown }>,
): Promise<{ status: number; corpo: unknown }> {
  const chave = c.req.header('Idempotency-Key');
  if (!chave) return produzir();
  const ator = c.get('usuario').email;
  const anterior = await c.env.DB.prepare(
    'SELECT resposta_status, resposta_corpo FROM idempotencia WHERE chave = ? AND ator = ?',
  )
    .bind(chave, ator)
    .first<{ resposta_status: number; resposta_corpo: string }>();
  if (anterior) {
    return { status: anterior.resposta_status, corpo: JSON.parse(anterior.resposta_corpo) };
  }
  const r = await produzir();
  await c.env.DB.prepare(
    `INSERT OR IGNORE INTO idempotencia (chave, ator, rota, resposta_status, resposta_corpo, criado_em)
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(chave, ator, c.req.path, r.status, JSON.stringify(r.corpo), new Date().toISOString())
    .run();
  return r;
}

export const v1 = new Hono<Ctx>();

v1.get('/me', (c) => c.json(c.get('usuario')));

// Número de WhatsApp salvo no cadastro, editável pela própria pessoa
// (o botão de WhatsApp usa este número, com troca na hora do envio).
v1.put('/me/telefone', async (c) => {
  const u = c.get('usuario');
  if (u.ator_tipo === 'agente') return c.json({ erro: 'agente não tem telefone' }, 403);
  const corpo = (await c.req.json().catch(() => null)) as { telefone?: unknown } | null;
  const telefone = corpo?.telefone == null || corpo.telefone === ''
    ? null
    : normalizarTelefone(String(corpo.telefone));
  if (corpo?.telefone && !telefone) return c.json({ erro: 'telefone inválido' }, 400);
  await c.env.DB.prepare('UPDATE usuarios SET telefone = ? WHERE email = ?')
    .bind(telefone, u.email)
    .run();
  return c.json({ ok: true, telefone });
});

v1.get('/permissoes', (c) =>
  c.json({
    funcoes: FUNCOES,
    permissoes: PERMISSOES,
    pacotes: PACOTES,
    minhas: c.get('usuario').permissoes,
  }),
);

// Modo desenvolvedor: valida a atuação e registra o início. A tela passa a
// mandar o cabeçalho X-Atuar-Como em toda chamada; sair é parar de mandar.
v1.post('/desenvolvedor/atuar', async (c) => {
  const u = c.get('usuario');
  const corpo = await c.req.json<{ funcao?: unknown }>().catch(() => null);
  if (!corpo || !ehFuncao(corpo.funcao)) return c.json({ erro: 'função inválida' }, 400);
  let base: Usuario | null = u;
  if (u.atuando_como) {
    if (u.ator_tipo !== 'usuario') {
      return c.json({ erro: 'só o desenvolvedor atua como outra função' }, 403);
    }
    base = await carregarUsuario(c.env, u.email);
    if (!base) return c.json({ erro: 'só o desenvolvedor atua como outra função' }, 403);
  }
  const efetivo = atuarComo(base, corpo.funcao);
  if (!efetivo) return c.json({ erro: 'só o desenvolvedor atua como outra função' }, 403);
  await registrarAuditoria(c.env.DB, efetivo, 'desenvolvedor.atuar', 'usuario', u.email, {
    funcao: corpo.funcao,
  });
  return c.json({ ok: true, atuando_como: efetivo.atuando_como, usuario: efetivo });
});

// Pedido de permissão ao administrador.
v1.post('/pedidos-permissao', async (c) => {
  const u = c.get('usuario');
  if (u.ator_tipo === 'agente') return c.json({ erro: 'agente não pede permissão' }, 403);
  const corpo = await c.req.json<{ permissao?: unknown; motivo?: unknown }>().catch(() => null);
  if (!corpo || !ehPermissao(corpo.permissao)) return c.json({ erro: 'permissão inválida' }, 400);
  if (u.permissoes.includes(corpo.permissao)) return c.json({ erro: 'você já tem essa permissão' }, 409);
  const r = await comIdempotencia(c, async () => {
    const id = crypto.randomUUID();
    await c.env.DB.prepare(
      `INSERT INTO pedidos_permissao (id, email, permissao, motivo, status, criado_em)
       VALUES (?, ?, ?, ?, 'pendente', ?)`,
    )
      .bind(id, u.email, corpo.permissao, String(corpo.motivo ?? '').slice(0, 500) || null, new Date().toISOString())
      .run();
    await registrarEvento(c.env.DB, u, {
      tipo: 'permissao.pedida',
      entidade: 'pedido_permissao',
      entidadeId: id,
      titulo: 'Pedido de permissão',
      mensagem: `${u.nome} pediu a permissão ${corpo.permissao}.`,
      link: '/#lista',
      destinatarios: ['diretor', 'desenvolvedor'],
    });
    return { status: 201, corpo: { id, status: 'pendente' } };
  });
  return c.json(r.corpo as object, r.status as 201);
});

v1.get('/pedidos-permissao', exigirPermissao('permissoes.administrar'), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT p.id, p.email, u.nome, p.permissao, p.motivo, p.status, p.criado_em
     FROM pedidos_permissao p JOIN usuarios u ON u.email = p.email
     ORDER BY p.status = 'pendente' DESC, p.criado_em DESC LIMIT 100`,
  ).all();
  return c.json({ pedidos: results });
});

v1.post('/pedidos-permissao/:id/decidir', exigirPermissao('permissoes.administrar'), async (c) => {
  const u = c.get('usuario');
  const corpo = await c.req.json<{ aprovar?: unknown }>().catch(() => null);
  if (!corpo || typeof corpo.aprovar !== 'boolean') return c.json({ erro: 'corpo inválido' }, 400);
  const pedido = await c.env.DB.prepare(
    "SELECT id, email, permissao FROM pedidos_permissao WHERE id = ? AND status = 'pendente'",
  )
    .bind(c.req.param('id'))
    .first<{ id: string; email: string; permissao: string }>();
  if (!pedido) return c.json({ erro: 'pedido não encontrado ou já decidido' }, 404);
  const agora = new Date().toISOString();
  const status = corpo.aprovar ? 'aprovado' : 'recusado';
  await c.env.DB.prepare(
    'UPDATE pedidos_permissao SET status = ?, decidido_por = ?, decidido_em = ? WHERE id = ?',
  )
    .bind(status, u.email, agora, pedido.id)
    .run();
  if (corpo.aprovar) {
    await c.env.DB.prepare(
      `INSERT INTO permissoes_usuario (email, permissao, concedida) VALUES (?, ?, 1)
       ON CONFLICT(email, permissao) DO UPDATE SET concedida = 1`,
    )
      .bind(pedido.email, pedido.permissao)
      .run();
  }
  await registrarAuditoria(c.env.DB, u, `permissao.${status}`, 'pedido_permissao', pedido.id, pedido);
  return c.json({ ok: true, status });
});

// Avisos da pessoa (fila/outbox) e botão de WhatsApp com número editável.
v1.get('/avisos', exigirPermissao('avisos.ver'), async (c) => {
  const u = c.get('usuario');
  // Atuando como outra função, o desenvolvedor enxerga a caixa daquela função.
  const { results } = u.atuando_como
    ? await c.env.DB.prepare(
        `SELECT a.id, a.titulo, a.mensagem, a.link, a.telefone_destino, a.status, a.criado_em
         FROM avisos a JOIN usuarios d ON d.email = a.destinatario_email
         WHERE d.perfil = ? ORDER BY a.criado_em DESC LIMIT 100`,
      )
        .bind(u.atuando_como)
        .all()
    : await c.env.DB.prepare(
        `SELECT id, titulo, mensagem, link, telefone_destino, status, criado_em
         FROM avisos WHERE destinatario_email = ? ORDER BY criado_em DESC LIMIT 100`,
      )
        .bind(u.email)
        .all();
  return c.json({ avisos: results });
});

v1.post('/avisos/:id/lido', exigirPermissao('avisos.ver'), async (c) => {
  const u = c.get('usuario');
  const agora = new Date().toISOString();
  const r = u.atuando_como
    ? await c.env.DB.prepare(
        `UPDATE avisos SET status = 'lido', lido_em = ?
         WHERE id = ? AND destinatario_email IN (SELECT email FROM usuarios WHERE perfil = ?)`,
      )
        .bind(agora, c.req.param('id'), u.atuando_como)
        .run()
    : await c.env.DB.prepare(
        "UPDATE avisos SET status = 'lido', lido_em = ? WHERE id = ? AND destinatario_email = ?",
      )
        .bind(agora, c.req.param('id'), u.email)
        .run();
  if (r.meta.changes === 0) return c.json({ erro: 'aviso não encontrado' }, 404);
  return c.json({ ok: true });
});

v1.get('/avisos/:id/whatsapp', exigirPermissao('avisos.ver'), async (c) => {
  const u = c.get('usuario');
  const aviso = u.atuando_como
    ? await c.env.DB.prepare(
        `SELECT a.titulo, a.mensagem, a.link, a.telefone_destino
         FROM avisos a JOIN usuarios d ON d.email = a.destinatario_email
         WHERE a.id = ? AND d.perfil = ?`,
      )
        .bind(c.req.param('id'), u.atuando_como)
        .first<{ titulo: string; mensagem: string; link: string; telefone_destino: string | null }>()
    : await c.env.DB.prepare(
        'SELECT titulo, mensagem, link, telefone_destino FROM avisos WHERE id = ? AND destinatario_email = ?',
      )
        .bind(c.req.param('id'), u.email)
        .first<{ titulo: string; mensagem: string; link: string; telefone_destino: string | null }>();
  if (!aviso) return c.json({ erro: 'aviso não encontrado' }, 404);
  // Número salvo no cadastro, com opção de trocar na hora do envio (?telefone=).
  const telefone = normalizarTelefone(c.req.query('telefone') ?? aviso.telefone_destino);
  if (!telefone) return c.json({ erro: 'telefone de destino não cadastrado ou inválido' }, 422);
  const origem = new URL(c.req.url).origin;
  return c.json({ url: linkWhatsApp(telefone, aviso.titulo, aviso.mensagem, aviso.link, origem), telefone });
});

// Exportação protegida por permissão. Nunca exporta segredo: o refresh token
// do Drive e os hashes das chaves de serviço ficam de fora. As tabelas do
// motor interno de orçamento (motor_*) também ficam de fora de propósito:
// tabela/composições/memória são ferramenta do engenheiro, e o diretor tem
// a permissão 'exportar'.
const TABELAS_EXPORTAVEIS = [
  'usuarios', 'permissoes_usuario', 'pedidos_permissao', 'contadores',
  'fichas', 'historico', 'anexos', 'eventos', 'avisos', 'auditoria',
  'solicitacoes_orcamento', 'links_cliente', 'sugestoes_cliente',
  'arquivos_obra', 'orcamento_variantes', 'orcamento_revisoes', 'descontos_comerciais',
] as const;

v1.get('/exportacao', exigirPermissao('exportar'), async (c) => {
  const dados: Record<string, unknown> = {};
  for (const t of TABELAS_EXPORTAVEIS) {
    const { results } = await c.env.DB.prepare(`SELECT * FROM ${t}`).all<Record<string, unknown>>();
    // Nunca exporta hash de token do cliente nem conteúdo simulado de teste.
    dados[t] = results.map(({ token_hash: _th, conteudo_simulado: _cs, ...resto }) => resto);
  }
  await registrarAuditoria(c.env.DB, c.get('usuario'), 'exportacao.banco');
  return c.json({ gerado_em: new Date().toISOString(), tabelas: dados });
});

v1.get('/exportacao/fichas/:id', exigirPermissao('exportar'), async (c) => {
  const id = c.req.param('id');
  const ficha = await c.env.DB.prepare('SELECT * FROM fichas WHERE id = ?').bind(id).first();
  if (!ficha) return c.json({ erro: 'ficha não encontrada' }, 404);
  const { results: historico } = await c.env.DB.prepare(
    'SELECT * FROM historico WHERE ficha_id = ? ORDER BY quando',
  ).bind(id).all();
  const { results: anexos } = await c.env.DB.prepare(
    'SELECT * FROM anexos WHERE ficha_id = ?',
  ).bind(id).all();
  await registrarAuditoria(c.env.DB, c.get('usuario'), 'exportacao.ficha', 'ficha', id);
  return c.json({ gerado_em: new Date().toISOString(), ficha, historico, anexos });
});
