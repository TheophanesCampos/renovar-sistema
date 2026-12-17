import { Hono } from 'hono';
import { registrarEvento } from './avisos';
import type { Env, Usuario } from './types';
import { exigirPermissao } from './v1';

// Modelo (retorno de Theophanes em 2026-12-16): não são dois cadastros.
// Preencher e enviar a ficha É a solicitação de orçamento — o envio gera a
// pendência para o engenheiro dar ciência confirmando/contrapropondo o prazo
// -> em elaboração. Padrão análogo nas telas futuras: preencher o formulário
// da etapa gera a pendência correspondente.
// Obra já em andamento entra pela ficha com origem 'cadastro_manual' e não
// gera solicitação: etapas anteriores sem registro, sem travar nada.

type Ctx = { Bindings: Env; Variables: { usuario: Usuario } };

export type OrigemFicha = 'solicitacao' | 'cadastro_manual';

const dataValida = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export { dataValida };

/** Prazo desejado (data) informado na ficha; inválido/ausente vira null. */
export function prazoDesejadoDaFicha(dados: unknown): string | null {
  const d = dados as { obra?: { prazoDesejadoData?: unknown } } | null;
  return dataValida(d?.obra?.prazoDesejadoData) ? d.obra.prazoDesejadoData : null;
}

/** Só ficha de solicitação gera pendência; obra em andamento, não. */
export const deveGerarSolicitacao = (origem: string | null | undefined): boolean =>
  origem !== 'cadastro_manual';

export interface NovaFicha {
  origem: OrigemFicha;
  etapa_atual: string | null;
  nota_origem: string | null;
}

/** Corpo opcional da criação da ficha: padrão é solicitação de orçamento. */
export function validarNovaFicha(corpo: unknown): NovaFicha {
  const b = (corpo && typeof corpo === 'object' ? corpo : {}) as Record<string, unknown>;
  if (b.origem !== 'cadastro_manual') {
    return { origem: 'solicitacao', etapa_atual: null, nota_origem: null };
  }
  const etapa = String(b.etapa_atual ?? '').trim().slice(0, 100) || null;
  return {
    origem: 'cadastro_manual',
    etapa_atual: etapa,
    nota_origem: `Obra cadastrada em andamento${etapa ? ` na etapa ${etapa}` : ''}; etapas anteriores sem registro.`,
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

export interface FichaEnviada {
  id: string;
  codigo: string | null;
  cliente: string;
  cidade: string;
  origem: string;
  prazo_desejado: string | null;
  observacoes?: string;
}

/**
 * Gera (uma única vez) a solicitação/pendência da ficha enviada e avisa o
 * engenheiro. Devolve o id da solicitação, ou null para obra em andamento.
 */
export async function gerarSolicitacaoDaFicha(
  db: D1Database,
  u: Usuario,
  ficha: FichaEnviada,
): Promise<string | null> {
  if (!deveGerarSolicitacao(ficha.origem)) return null;
  const existente = await db
    .prepare("SELECT id FROM solicitacoes_orcamento WHERE ficha_id = ? AND origem = 'solicitacao'")
    .bind(ficha.id)
    .first<{ id: string }>();
  if (existente) return existente.id;
  const id = crypto.randomUUID();
  const agora = new Date().toISOString();
  await db
    .prepare(
      `INSERT OR IGNORE INTO solicitacoes_orcamento
         (id, ficha_id, cliente, cidade, descricao, prazo_desejado, status, origem,
          solicitado_por, criado_em, atualizado_em)
       VALUES (?, ?, ?, ?, ?, ?, 'aguardando_ciencia', 'solicitacao', ?, ?, ?)`,
    )
    .bind(
      id, ficha.id, ficha.cliente, ficha.cidade,
      String(ficha.observacoes ?? '').slice(0, 2000),
      ficha.prazo_desejado, u.email, agora, agora,
    )
    .run();
  const gravada = await db
    .prepare("SELECT id FROM solicitacoes_orcamento WHERE ficha_id = ? AND origem = 'solicitacao'")
    .bind(ficha.id)
    .first<{ id: string }>();
  await registrarEvento(db, u, {
    tipo: 'orcamento.solicitado',
    entidade: 'solicitacao_orcamento',
    entidadeId: gravada?.id ?? id,
    titulo: 'Nova solicitação de orçamento',
    mensagem: `${u.nome} enviou a ficha ${ficha.codigo ?? ''} de ${ficha.cliente}${ficha.cidade ? ` (${ficha.cidade})` : ''}${ficha.prazo_desejado ? `, prazo desejado ${ficha.prazo_desejado}` : ''}.`,
    link: `/#f/${ficha.id}`,
    destinatarios: ['engenheiro', 'diretor', 'desenvolvedor'],
  });
  return gravada?.id ?? id;
}

export const solicitacoes = new Hono<Ctx>();

// Não existe mais cadastro separado de solicitação: ela nasce do envio da
// ficha. Este POST fica só para gerar a pendência de uma ficha já enviada
// (ex.: agente de IA), sempre ligada à ficha, sem redigitar cliente/cidade.
solicitacoes.post('/', exigirPermissao('orcamento.solicitar'), async (c) => {
  const u = c.get('usuario');
  const corpo = (await c.req.json().catch(() => null)) as
    | { ficha_id?: unknown; prazo_desejado?: unknown }
    | null;
  const fichaId = String(corpo?.ficha_id ?? '').trim();
  if (!fichaId) {
    return c.json(
      { erro: 'a solicitação nasce do envio da ficha; informe ficha_id de uma ficha enviada' },
      400,
    );
  }
  if (corpo?.prazo_desejado != null && corpo.prazo_desejado !== '' && !dataValida(corpo.prazo_desejado)) {
    return c.json({ erro: 'prazo desejado inválido' }, 400);
  }
  const ficha = await c.env.DB.prepare(
    `SELECT id, codigo, cliente, cidade, origem, prazo_desejado, status
     FROM fichas WHERE id = ? AND excluida_em IS NULL`,
  )
    .bind(fichaId)
    .first<FichaEnviada & { status: string }>();
  if (!ficha) return c.json({ erro: 'ficha não encontrada' }, 404);
  if (!deveGerarSolicitacao(ficha.origem)) {
    return c.json({ erro: 'obra em andamento não gera solicitação de orçamento' }, 409);
  }
  if (ficha.status === 'rascunho') {
    return c.json({ erro: 'envie a ficha para gerar a solicitação' }, 409);
  }
  const id = await gerarSolicitacaoDaFicha(c.env.DB, u, {
    ...ficha,
    prazo_desejado: dataValida(corpo?.prazo_desejado) ? corpo.prazo_desejado : ficha.prazo_desejado,
  });
  return c.json({ id, ficha_id: ficha.id, status: 'aguardando_ciencia' }, 201);
});

solicitacoes.get('/', exigirPermissao('ficha.ver'), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT s.id, s.ficha_id, f.codigo AS ficha_codigo,
            COALESCE(f.cliente, s.cliente) AS cliente,
            COALESCE(f.cidade, s.cidade) AS cidade,
            s.descricao, s.prazo_desejado, s.prazo_combinado, s.status,
            s.origem, s.etapa_atual, s.nota_origem, s.solicitado_por,
            s.ciencia_por, s.ciencia_em, s.criado_em
     FROM solicitacoes_orcamento s
     LEFT JOIN fichas f ON f.id = s.ficha_id
     WHERE s.origem = 'solicitacao'
       AND (f.id IS NULL OR f.excluida_em IS NULL)
     ORDER BY s.status = 'aguardando_ciencia' DESC, s.criado_em DESC LIMIT 100`,
  ).all();
  return c.json({ solicitacoes: results });
});

solicitacoes.post('/:id/ciencia', exigirPermissao('orcamento.elaborar'), async (c) => {
  const u = c.get('usuario');
  const corpo = (await c.req.json().catch(() => ({}))) as { prazo_combinado?: unknown };
  const s = await c.env.DB.prepare(
    `SELECT s.id, s.ficha_id, COALESCE(f.cliente, s.cliente) AS cliente,
            s.status, s.prazo_desejado
     FROM solicitacoes_orcamento s LEFT JOIN fichas f ON f.id = s.ficha_id
     WHERE s.id = ?`,
  )
    .bind(c.req.param('id'))
    .first<{ id: string; ficha_id: string | null; cliente: string; status: string; prazo_desejado: string | null }>();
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
    link: s.ficha_id ? `/#f/${s.ficha_id}` : '/#lista',
    destinatarios: ['diretor', 'desenvolvedor'],
  });
  return c.json({ ok: true, status: 'em_elaboracao', prazo_combinado: decisao.prazo_combinado });
});
