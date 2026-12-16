import { Hono } from 'hono';
import { registrarEvento } from './avisos';
import type { Env, Usuario } from './types';
import { comIdempotencia, exigirPermissao } from './v1';

// Fatia demonstrável da E1: solicitação de orçamento de ponta a ponta.
// Diretor pede com prazo desejado -> pendência/aviso -> engenheiro dá ciência
// num clique confirmando ou contrapropondo o prazo -> em elaboração.
// Também recebe o cadastro manual de obra em andamento (origem própria,
// etapas anteriores sem registro, histórico a partir do cadastro).

type Ctx = { Bindings: Env; Variables: { usuario: Usuario } };

export interface NovaSolicitacao {
  cliente: string;
  cidade: string;
  descricao: string;
  prazo_desejado: string | null;
  origem: 'solicitacao' | 'cadastro_manual';
  etapa_atual: string | null;
}

const dataValida = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export function validarNovaSolicitacao(corpo: unknown): NovaSolicitacao | null {
  if (!corpo || typeof corpo !== 'object') return null;
  const b = corpo as Record<string, unknown>;
  const cliente = String(b.cliente ?? '').trim().slice(0, 200);
  if (!cliente) return null;
  const origem = b.origem === 'cadastro_manual' ? 'cadastro_manual' : 'solicitacao';
  if (b.prazo_desejado != null && b.prazo_desejado !== '' && !dataValida(b.prazo_desejado)) return null;
  return {
    cliente,
    cidade: String(b.cidade ?? '').trim().slice(0, 200),
    descricao: String(b.descricao ?? '').trim().slice(0, 2000),
    prazo_desejado: dataValida(b.prazo_desejado) ? b.prazo_desejado : null,
    origem,
    etapa_atual: origem === 'cadastro_manual' ? String(b.etapa_atual ?? '').trim().slice(0, 100) || null : null,
  };
}

/** Ciência: só de aguardando_ciencia para em_elaboracao, prazo combinado válido. */
export function prazoDaCiencia(
  statusAtual: string,
  prazoDesejado: string | null,
  contraproposta: unknown,
): { ok: true; prazo_combinado: string | null } | { ok: false; erro: string } {
  if (statusAtual !== 'aguardando_ciencia') return { ok: false, erro: 'solicitação já teve ciência' };
  if (contraproposta != null && contraproposta !== '' && !dataValida(contraproposta)) {
    return { ok: false, erro: 'prazo combinado inválido' };
  }
  return {
    ok: true,
    prazo_combinado: dataValida(contraproposta) ? contraproposta : prazoDesejado,
  };
}

export const solicitacoes = new Hono<Ctx>();

solicitacoes.post('/', exigirPermissao('orcamento.solicitar'), async (c) => {
  const u = c.get('usuario');
  const nova = validarNovaSolicitacao(await c.req.json().catch(() => null));
  if (!nova) return c.json({ erro: 'informe ao menos o cliente e um prazo válido' }, 400);
  const r = await comIdempotencia(c, async () => {
    const id = crypto.randomUUID();
    const agora = new Date().toISOString();
    const nota =
      nova.origem === 'cadastro_manual'
        ? `Obra cadastrada em andamento${nova.etapa_atual ? ` na etapa ${nova.etapa_atual}` : ''}; etapas anteriores sem registro.`
        : null;
    await c.env.DB.prepare(
      `INSERT INTO solicitacoes_orcamento
         (id, cliente, cidade, descricao, prazo_desejado, status, origem, etapa_atual, nota_origem,
          solicitado_por, criado_em, atualizado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        id, nova.cliente, nova.cidade, nova.descricao, nova.prazo_desejado,
        nova.origem === 'cadastro_manual' ? 'em_elaboracao' : 'aguardando_ciencia',
        nova.origem, nova.etapa_atual, nota, u.email, agora, agora,
      )
      .run();
    await registrarEvento(c.env.DB, u, {
      tipo: nova.origem === 'cadastro_manual' ? 'obra.cadastrada_em_andamento' : 'orcamento.solicitado',
      entidade: 'solicitacao_orcamento',
      entidadeId: id,
      titulo: nova.origem === 'cadastro_manual' ? 'Obra em andamento cadastrada' : 'Nova solicitação de orçamento',
      mensagem:
        nova.origem === 'cadastro_manual'
          ? `${nova.cliente}${nova.cidade ? ` (${nova.cidade})` : ''} entrou no sistema em andamento.`
          : `${u.nome} pediu orçamento para ${nova.cliente}${nova.cidade ? ` (${nova.cidade})` : ''}${nova.prazo_desejado ? `, prazo desejado ${nova.prazo_desejado}` : ''}.`,
      link: '/#lista',
      destinatarios: ['diretor', 'engenheiro', 'desenvolvedor'],
    });
    return { status: 201, corpo: { id, status: nova.origem === 'cadastro_manual' ? 'em_elaboracao' : 'aguardando_ciencia' } };
  });
  return c.json(r.corpo as object, r.status as 201);
});

solicitacoes.get('/', exigirPermissao('ficha.ver'), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, cliente, cidade, descricao, prazo_desejado, prazo_combinado, status,
            origem, etapa_atual, nota_origem, solicitado_por, ciencia_por, ciencia_em, criado_em
     FROM solicitacoes_orcamento ORDER BY status = 'aguardando_ciencia' DESC, criado_em DESC LIMIT 100`,
  ).all();
  return c.json({ solicitacoes: results });
});

solicitacoes.post('/:id/ciencia', exigirPermissao('orcamento.elaborar'), async (c) => {
  const u = c.get('usuario');
  const corpo = (await c.req.json().catch(() => ({}))) as { prazo_combinado?: unknown };
  const s = await c.env.DB.prepare(
    'SELECT id, cliente, cidade, status, prazo_desejado FROM solicitacoes_orcamento WHERE id = ?',
  )
    .bind(c.req.param('id'))
    .first<{ id: string; cliente: string; cidade: string; status: string; prazo_desejado: string | null }>();
  if (!s) return c.json({ erro: 'solicitação não encontrada' }, 404);
  const decisao = prazoDaCiencia(s.status, s.prazo_desejado, corpo?.prazo_combinado);
  if (!decisao.ok) return c.json({ erro: decisao.erro }, 409);
  const agora = new Date().toISOString();
  const r = await c.env.DB.prepare(
    `UPDATE solicitacoes_orcamento
     SET status = 'em_elaboracao', prazo_combinado = ?, ciencia_por = ?, ciencia_em = ?, atualizado_em = ?
     WHERE id = ? AND status = 'aguardando_ciencia'`,
  )
    .bind(decisao.prazo_combinado, u.email, agora, agora, s.id)
    .run();
  if (r.meta.changes === 0) return c.json({ erro: 'solicitação já teve ciência' }, 409);
  await registrarEvento(c.env.DB, u, {
    tipo: 'orcamento.ciencia',
    entidade: 'solicitacao_orcamento',
    entidadeId: s.id,
    titulo: 'Orçamento em elaboração',
    mensagem: `${u.nome} deu ciência do orçamento de ${s.cliente}${decisao.prazo_combinado ? `, prazo combinado ${decisao.prazo_combinado}` : ''}.`,
    link: '/#lista',
    destinatarios: ['diretor', 'desenvolvedor'],
  });
  return c.json({ ok: true, status: 'em_elaboracao', prazo_combinado: decisao.prazo_combinado });
});
