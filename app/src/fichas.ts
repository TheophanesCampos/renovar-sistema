import { Hono } from 'hono';
import { registrarEvento } from './avisos';
import { conectado, sincronizarPasta } from './drive';
import type { Env, Usuario } from './types';
import { exigirPermissao } from './v1';

type Vars = { usuario: Usuario };
type Ctx = { Bindings: Env; Variables: Vars };

interface Linha {
  id: string;
  codigo: string | null;
  status: 'rascunho' | 'enviada' | 'completada';
  cliente: string;
  cidade: string;
  dados: string;
  versao: number;
  drive_pasta: string | null;
  criado_por: string;
  criado_em: string;
  atualizado_em: string;
}

const MAX_DADOS = 200_000; // bytes da ficha em JSON

/** Diretor e engenheiro enxergam todas as fichas (decidido em 2026-12-16). */
const pode = (_u: Usuario, _l: Pick<Linha, 'criado_por'>): boolean => true;


const urlPasta = (id: string | null): string | null => (id ? `https://drive.google.com/drive/folders/${id}` : null);

/** Cria a pasta da obra no Drive. Nunca derruba o envio: se falhar, a ficha fica com a pasta pendente. */
async function tentarDrive(env: Env, l: Linha, ficha: unknown): Promise<{ drive: 'ok' | 'pendente' | 'desconectado'; drive_url: string | null }> {
  if (!l.codigo) return { drive: 'pendente', drive_url: null };
  if (!(await conectado(env))) return { drive: 'desconectado', drive_url: urlPasta(l.drive_pasta) };
  try {
    const json = JSON.stringify(ficha ?? { codigo: l.codigo, dados: JSON.parse(l.dados) }, null, 2);
    const p = await sincronizarPasta(env, { codigo: l.codigo, cliente: l.cliente, cidade: l.cidade }, json);
    await env.DB.prepare('UPDATE fichas SET drive_pasta = ? WHERE id = ?').bind(p.id, l.id).run();
    return { drive: 'ok', drive_url: p.url };
  } catch (e) {
    console.error('drive falhou', e instanceof Error ? e.message : e);
    return { drive: 'pendente', drive_url: urlPasta(l.drive_pasta) };
  }
}

const fichaValida = (f: unknown): boolean =>
  f === undefined || (typeof f === 'object' && f !== null && !Array.isArray(f) && JSON.stringify(f).length <= MAX_DADOS);

export const fichas = new Hono<Ctx>();

// Encarregado não usa a ficha nesta entrega: sem ficha.ver, não entra.
fichas.use('*', exigirPermissao('ficha.ver'));

fichas.get('/', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT id, codigo, status, cliente, cidade, atualizado_em FROM fichas WHERE excluida_em IS NULL ORDER BY atualizado_em DESC LIMIT 200',
  ).all();
  return c.json({ fichas: results });
});

fichas.post('/', exigirPermissao('ficha.editar'), async (c) => {
  const u = c.get('usuario');
  const agora = new Date().toISOString();
  const id = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO fichas (id, codigo, status, cliente, cidade, dados, versao, criado_por, criado_em, atualizado_em)
     VALUES (?, NULL, 'rascunho', '', '', '{}', 1, ?, ?, ?)`,
  )
    .bind(id, u.email, agora, agora)
    .run();
  await registrarEvento(c.env.DB, u, {
    tipo: 'ficha.criada', entidade: 'ficha', entidadeId: id,
    titulo: 'Nova ficha', mensagem: `${u.nome} começou uma ficha nova.`,
    link: `/#f/${id}`, destinatarios: ['diretor', 'engenheiro'],
  });
  return c.json({ id }, 201);
});

async function carregar(c: { env: Env }, id: string): Promise<Linha | null> {
  return c.env.DB.prepare('SELECT * FROM fichas WHERE id = ? AND excluida_em IS NULL').bind(id).first<Linha>();
}

fichas.get('/:id', async (c) => {
  const l = await carregar(c, c.req.param('id'));
  if (!l || !pode(c.get('usuario'), l)) return c.json({ erro: 'ficha não encontrada' }, 404);
  const { dados, criado_por: _cp, ...resto } = l;
  return c.json({ ...resto, drive_url: urlPasta(l.drive_pasta), dados: JSON.parse(dados) });
});

fichas.put('/:id', exigirPermissao('ficha.editar'), async (c) => {
  const u = c.get('usuario');
  const l = await carregar(c, c.req.param('id'));
  if (!l || !pode(u, l)) return c.json({ erro: 'ficha não encontrada' }, 404);
  if (l.status === 'completada' && u.perfil === 'diretor') {
    return c.json({ erro: 'ficha já completada pelo engenheiro' }, 403);
  }

  const corpo = await c.req.json<{ versao?: unknown; dados?: unknown }>().catch(() => null);
  const d = corpo?.dados as { cliente?: { nome?: unknown }; obra?: { cidade?: unknown } } | undefined;
  if (!corpo || typeof corpo.versao !== 'number' || !d || typeof d !== 'object' || Array.isArray(d)) {
    return c.json({ erro: 'corpo inválido' }, 400);
  }
  const texto = JSON.stringify(d);
  if (new TextEncoder().encode(texto).length > MAX_DADOS) return c.json({ erro: 'ficha grande demais' }, 413);

  const agora = new Date().toISOString();
  const r = await c.env.DB.prepare(
    `UPDATE fichas SET dados = ?, cliente = ?, cidade = ?, versao = versao + 1, atualizado_em = ?
     WHERE id = ? AND versao = ?`,
  )
    .bind(
      texto,
      String(d.cliente?.nome ?? '').slice(0, 200),
      String(d.obra?.cidade ?? '').slice(0, 200),
      agora,
      l.id,
      corpo.versao,
    )
    .run();
  if (r.meta.changes === 0) {
    const atual = await carregar(c, l.id);
    return c.json({ erro: 'conflito', versao: atual?.versao }, 409);
  }

  // Depois do envio, a alteração fica registrada (no máximo uma vez a cada 10 minutos por pessoa).
  if (l.status !== 'rascunho') {
    const corte = new Date(Date.now() - 10 * 60_000).toISOString();
    await c.env.DB.prepare(
      `INSERT INTO historico (ficha_id, usuario, quando, mudou)
       SELECT ?, ?, ?, 'editou a ficha'
       WHERE NOT EXISTS (SELECT 1 FROM historico WHERE ficha_id = ? AND usuario = ? AND mudou = 'editou a ficha' AND quando > ?)`,
    )
      .bind(l.id, u.email, agora, l.id, u.email, corte)
      .run();
  }
  return c.json({ versao: l.versao + 1, atualizado_em: agora, status: l.status });
});

fichas.post('/:id/enviar', exigirPermissao('ficha.editar'), async (c) => {
  const u = c.get('usuario');
  const l = await carregar(c, c.req.param('id'));
  if (!l || !pode(u, l)) return c.json({ erro: 'ficha não encontrada' }, 404);
  if (l.status !== 'rascunho') return c.json({ erro: 'ficha já enviada' }, 409);
  if (!l.cliente.trim() || !l.cidade.trim()) {
    return c.json({ erro: 'faltam nome do cliente e cidade' }, 422);
  }
  const corpo = await c.req.json<{ versao?: unknown; ficha?: unknown }>().catch(() => null);
  if (!corpo || typeof corpo.versao !== 'number' || !fichaValida(corpo.ficha)) return c.json({ erro: 'corpo inválido' }, 400);

  const agora = new Date().toISOString();
  const ano = new Date().getFullYear();
  await c.env.DB.prepare('INSERT OR IGNORE INTO contadores (ano, ultimo) VALUES (?, 0)').bind(ano).run();
  // Número da obra gerado no envio. As duas instruções rodam juntas, numa transação:
  // o contador só avança se a ficha de fato foi enviada, então não sobram buracos.
  const [envio] = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE fichas SET status = 'enviada', versao = versao + 1, atualizado_em = ?,
         codigo = ? || '-' || printf('%03d', (SELECT ultimo + 1 FROM contadores WHERE ano = ?))
       WHERE id = ? AND versao = ? AND status = 'rascunho'`,
    ).bind(agora, String(ano), ano, l.id, corpo.versao),
    c.env.DB.prepare('UPDATE contadores SET ultimo = ultimo + 1 WHERE ano = ? AND changes() > 0').bind(ano),
  ]);
  if (!envio || envio.meta.changes === 0) return c.json({ erro: 'conflito' }, 409);
  const nova = await carregar(c, l.id);
  await c.env.DB.prepare('INSERT INTO historico (ficha_id, usuario, quando, mudou) VALUES (?, ?, ?, ?)')
    .bind(l.id, u.email, agora, 'enviou a ficha')
    .run();
  await registrarEvento(c.env.DB, u, {
    tipo: 'ficha.enviada', entidade: 'ficha', entidadeId: l.id,
    titulo: 'Ficha enviada',
    mensagem: `A ficha ${nova?.codigo ?? ''} (${l.cliente} - ${l.cidade}) foi enviada.`,
    link: `/#f/${l.id}`, destinatarios: ['diretor', 'engenheiro'],
  });
  const drive = nova ? await tentarDrive(c.env, nova, corpo.ficha) : { drive: 'pendente' as const, drive_url: null };
  return c.json({ status: 'enviada', codigo: nova?.codigo ?? null, versao: l.versao + 1, atualizado_em: agora, ...drive });
});

// Exclusão lógica: some do sistema; a linha no banco e a pasta no Drive continuam.
fichas.delete('/:id', exigirPermissao('ficha.excluir'), async (c) => {
  const u = c.get('usuario');
  const agora = new Date().toISOString();
  const r = await c.env.DB.prepare(
    'UPDATE fichas SET excluida_em = ?, excluida_por = ? WHERE id = ? AND excluida_em IS NULL',
  )
    .bind(agora, u.email, c.req.param('id'))
    .run();
  if (r.meta.changes === 0) return c.json({ erro: 'ficha não encontrada' }, 404);
  await c.env.DB.prepare('INSERT INTO historico (ficha_id, usuario, quando, mudou) VALUES (?, ?, ?, ?)')
    .bind(c.req.param('id'), u.email, agora, 'excluiu a ficha')
    .run();
  await registrarEvento(c.env.DB, u, {
    tipo: 'ficha.excluida', entidade: 'ficha', entidadeId: c.req.param('id'),
    titulo: 'Ficha excluída', mensagem: `${u.nome} excluiu uma ficha.`,
    link: '/#lista', destinatarios: ['diretor', 'engenheiro'],
  });
  return c.json({ ok: true });
});

// Tentar de novo (ou atualizar o ficha.json) quando a pasta ficou pendente.
fichas.post('/:id/drive', exigirPermissao('drive.gerenciar'), async (c) => {
  const l = await carregar(c, c.req.param('id'));
  if (!l) return c.json({ erro: 'ficha não encontrada' }, 404);
  if (l.status === 'rascunho') return c.json({ erro: 'ficha ainda não enviada' }, 409);
  const corpo = await c.req.json<{ ficha?: unknown }>().catch(() => null);
  if (!corpo || !fichaValida(corpo.ficha)) return c.json({ erro: 'corpo inválido' }, 400);
  return c.json(await tentarDrive(c.env, l, corpo.ficha));
});
