import { Hono } from 'hono';
import {
  ehArmazenamentoSimulado,
  LIMITE_SIMULADO_BYTES,
  LIMITE_WORKER_BYTES,
  moverArquivosParaPastaArquivo,
  restaurarArquivosNoDrive,
  salvarArquivoObra,
} from './arquivos';
import { registrarAuditoria } from './auditoria';
import { registrarEvento } from './avisos';
import { carregarFicha, solicitacaoDaFicha } from './obra-base';
import type { Env, Usuario } from './types';
import { exigirPermissao } from './v1';
import { normalizarComposicao, resumoPublico, type ItemCalculado } from './motor-calculo';
import { semMensagemFrete } from './motor-planilha';
import { gerarDocumentosRevisaoMotor } from './motor';

// Orçamento da E1: variantes lado a lado na mesma solicitação, revisões
// congeladas (Rev. 00, 01, 02...), aprovação interna do diretor separada do
// aceite do cliente, desconto como registro comercial sobre a revisão
// aprovada e mudança de item gerando revisão nova. Estados e transições
// são validados no servidor; a planilha completa só o engenheiro enxerga.

type Ctx = { Bindings: Env; Variables: { usuario: Usuario } };

export type StatusRevisao =
  | 'rascunho'
  | 'publicada'
  | 'revisao_pedida'
  | 'aprovada_interna'
  | 'aceita_cliente';

export type AcaoRevisao = 'editar' | 'publicar' | 'pedir_revisao' | 'aprovar_interna' | 'registrar_aceite' | 'desconto' | 'nova_revisao';

/** Transições permitidas. Publicada, a revisão está congelada: não edita. */
export function podeAcaoRevisao(status: string, acao: AcaoRevisao): { ok: true } | { ok: false; erro: string } {
  const regras: Record<AcaoRevisao, StatusRevisao[]> = {
    editar: ['rascunho'],
    publicar: ['rascunho'],
    pedir_revisao: ['publicada'],
    aprovar_interna: ['publicada'],
    // Aceite do cliente é registro à parte, depois da aprovação interna.
    registrar_aceite: ['aprovada_interna'],
    // Desconto só sobre revisão aprovada (interna ou já aceita).
    desconto: ['aprovada_interna', 'aceita_cliente'],
    // Mudança de item gera revisão nova a partir de qualquer revisão publicada.
    nova_revisao: ['publicada', 'revisao_pedida', 'aprovada_interna', 'aceita_cliente'],
  };
  if ((regras[acao] as string[]).includes(status)) return { ok: true };
  const rotulos: Record<AcaoRevisao, string> = {
    editar: 'editar (revisão congelada: mudança gera revisão nova)',
    publicar: 'publicar',
    pedir_revisao: 'pedir revisão',
    aprovar_interna: 'aprovar internamente',
    registrar_aceite: 'registrar aceite do cliente (exige aprovação interna antes)',
    desconto: 'registrar desconto (exige revisão aprovada)',
    nova_revisao: 'gerar revisão nova',
  };
  return { ok: false, erro: `não dá para ${rotulos[acao]} com a revisão em "${status}"` };
}

export interface ResumoRevisao {
  valor_centavos: number;
  area_m2: number;
  prazo_dias: number | null;
  prazo_a_combinar?: boolean;
  condicoes: string;
  resumo: string;
}

/** Resumo que o diretor vê (a planilha completa fica só com o engenheiro). */
export function validarResumo(corpo: unknown): ResumoRevisao | null {
  if (!corpo || typeof corpo !== 'object') return null;
  const b = corpo as Record<string, unknown>;
  const valor = Number(b.valor_centavos ?? (b.valor != null ? Math.round(Number(b.valor) * 100) : NaN));
  const area = Number(b.area_m2);
  const prazoACombinar = b.prazo_a_combinar === true || b.prazo_a_combinar === 1;
  const prazo = Number(b.prazo_dias);
  const resumo = String(b.resumo ?? '').trim().slice(0, 4000);
  if (!Number.isInteger(valor) || valor <= 0) return null;
  if (!Number.isFinite(area) || area <= 0 || area > 1_000_000) return null;
  if (!prazoACombinar && (!Number.isInteger(prazo) || prazo <= 0 || prazo > 3650)) return null;
  if (!resumo) return null;
  return {
    valor_centavos: valor,
    area_m2: area,
    prazo_dias: prazoACombinar ? null : prazo,
    prazo_a_combinar: prazoACombinar,
    condicoes: String(b.condicoes ?? '').trim().slice(0, 2000),
    resumo,
  };
}

/** Desconto: registro comercial; devolve o valor final sem tocar na revisão. */
export function calcularDesconto(
  valorCentavos: number,
  corpo: unknown,
): { ok: true; tipo: 'percentual' | 'valor'; percentual: number | null; desconto_centavos: number; final_centavos: number } | { ok: false; erro: string } {
  if (!corpo || typeof corpo !== 'object') return { ok: false, erro: 'informe o desconto' };
  const b = corpo as Record<string, unknown>;
  if (b.percentual != null && b.percentual !== '') {
    const pct = Number(b.percentual);
    if (!Number.isFinite(pct) || pct <= 0 || pct >= 100) return { ok: false, erro: 'percentual entre 0 e 100' };
    const desconto = Math.round((valorCentavos * pct) / 100);
    return { ok: true, tipo: 'percentual', percentual: pct, desconto_centavos: desconto, final_centavos: valorCentavos - desconto };
  }
  const desconto = Number(b.valor_desconto_centavos ?? (b.valor_desconto != null ? Math.round(Number(b.valor_desconto) * 100) : NaN));
  if (!Number.isInteger(desconto) || desconto <= 0 || desconto >= valorCentavos) {
    return { ok: false, erro: 'valor do desconto deve ser positivo e menor que o valor da revisão' };
  }
  return { ok: true, tipo: 'valor', percentual: null, desconto_centavos: desconto, final_centavos: valorCentavos - desconto };
}

export const rotuloRevisao = (numero: number): string => `Rev. ${String(numero).padStart(2, '0')}`;

/** Quem aprova internamente é o diretor (desenvolvedor atuando como diretor conta como diretor). */
export const ehDiretor = (u: Pick<Usuario, 'perfil'>): boolean => u.perfil === 'diretor' || u.perfil === 'desenvolvedor';
/** Quem elabora/publica é o engenheiro (ou o desenvolvedor na própria função). */
export const ehEngenheiro = (u: Pick<Usuario, 'perfil'>): boolean => u.perfil === 'engenheiro' || u.perfil === 'desenvolvedor';

interface RevisaoLinha {
  id: string;
  variante_id: string;
  numero: number;
  status: StatusRevisao;
  valor_centavos: number | null;
  area_m2: number | null;
  prazo_dias: number | null;
  prazo_a_combinar?: number | null;
  condicoes: string;
  resumo: string;
  planilha_arquivo_id: string | null;
  anteprojeto_arquivo_id: string | null;
  pdf_arquivo_id?: string | null;
  xlsx_arquivo_id?: string | null;
  arquivada_em?: string | null;
  arquivada_por?: string | null;
  excluida_em?: string | null;
  excluida_por?: string | null;
  [k: string]: unknown;
}

const carregarRevisao = (env: Env, id: string): Promise<RevisaoLinha | null> =>
  env.DB.prepare('SELECT * FROM orcamento_revisoes WHERE id = ?').bind(id).first<RevisaoLinha>();

/**
 * Registra a primeira visualização do diretor numa revisão publicada
 * (abrir o orçamento ou baixar a planilha com valor). A partir daí a
 * publicação não pode mais ser excluída pelo engenheiro: o caminho é
 * publicar uma revisão nova (decisão de Theophanes, 17/12/2026).
 * Desenvolvedor atuando como diretor conta como diretor; o
 * desenvolvedor na própria função não marca visualização.
 */
export async function registrarVisualizacaoDiretor(
  env: Env, u: Usuario, revisaoId: string,
): Promise<boolean> {
  if (u.perfil !== 'diretor' || u.ator_tipo !== 'usuario') return false;
  const agora = new Date().toISOString();
  const r = await env.DB.prepare(
    `UPDATE orcamento_revisoes
        SET visualizada_diretor_em = ?, visualizada_diretor_por = ?
      WHERE id = ? AND status <> 'rascunho' AND visualizada_diretor_em IS NULL`,
  ).bind(agora, u.email, revisaoId).run().catch(() => null);
  if (r && r.meta.changes > 0) {
    await registrarAuditoria(env.DB, u, 'orcamento.revisao_visualizada_diretor',
      'orcamento_revisao', revisaoId, { visualizada_em: agora });
    return true;
  }
  return false;
}

async function contextoRevisao(env: Env, revisao: RevisaoLinha) {
  const variante = await env.DB.prepare('SELECT * FROM orcamento_variantes WHERE id = ?')
    .bind(revisao.variante_id)
    .first<{ id: string; solicitacao_id: string; ficha_id: string; nome: string; status: string }>();
  const ficha = variante ? await carregarFicha(env, variante.ficha_id) : null;
  return { variante, ficha };
}

/** Decisão de Theophanes (17/12/2026): a mensagem "Frete embutido no
 * preço" não aparece em texto visível (planilha do diretor, condições,
 * resumo). Revisões antigas já gravadas com a frase são limpas na
 * leitura; o cálculo interno de transporte não muda. */
export const semMensagemFreteEmbutido = semMensagemFrete;

/** Esconde a referência da planilha de quem não pode vê-la (diretor inclusive). */
function revisaoVisivel(u: Usuario, r: RevisaoLinha, resumoCorrigido?: string): Record<string, unknown> {
  const { planilha_arquivo_id, ...resto } = r;
  return {
    ...resto,
    condicoes: semMensagemFreteEmbutido(r.condicoes),
    resumo: semMensagemFreteEmbutido(resumoCorrigido ?? r.resumo),
    rotulo: rotuloRevisao(r.numero),
    planilha_arquivo_id: u.permissoes.includes('orcamento.planilha_ver') ? planilha_arquivo_id : null,
    tem_planilha: !!planilha_arquivo_id,
  };
}

async function sincronizarSolicitacao(env: Env, solicitacaoId: string, status: string): Promise<void> {
  await env.DB.prepare('UPDATE solicitacoes_orcamento SET status = ?, atualizado_em = ? WHERE id = ?')
    .bind(status, new Date().toISOString(), solicitacaoId)
    .run();
}

export const orcamento = new Hono<Ctx>();

// Variantes lado a lado + revisões + descontos, já filtrados por permissão.
orcamento.get('/obras/:fichaId/orcamento', exigirPermissao('ficha.ver'), async (c) => {
  const u = c.get('usuario');
  const ficha = await carregarFicha(c.env, c.req.param('fichaId'));
  if (!ficha) return c.json({ erro: 'obra não encontrada' }, 404);
  const solicitacao = await solicitacaoDaFicha(c.env, ficha.id);
  if (!solicitacao) return c.json({ solicitacao: null, variantes: [] });
  const { results: variantes } = await c.env.DB.prepare(
    'SELECT * FROM orcamento_variantes WHERE solicitacao_id = ? ORDER BY criado_em',
  )
    .bind(solicitacao.id)
    .all<{ id: string } & Record<string, unknown>>();
  const saida = [];
  // Revisão em rascunho é trabalho interno do engenheiro: o diretor só
  // vê revisão publicada (valor/resumo congelados). Sem isso, rascunho
  // antigo aparece para o diretor com valor que o engenheiro já mudou
  // no cálculo (conflito TESTE-001, 17/12/2026).
  const veRascunho = ehEngenheiro(u);
  if (!variantes.length) return c.json({ solicitacao, variantes: [] });

  // Onda 4A [E-03]: consultas em lote (elimina N+1 por variante/revisão).
  const varIds = variantes.map((v) => v.id);
  const phVar = varIds.map(() => '?').join(', ');
  const { results: todasRevisoes } = await c.env.DB.prepare(
    `SELECT * FROM orcamento_revisoes WHERE variante_id IN (${phVar}) ORDER BY numero`,
  )
    .bind(...varIds)
    .all<RevisaoLinha>();

  const revisoesPorVariante = new Map<string, RevisaoLinha[]>();
  for (const r of todasRevisoes) {
    const lista = revisoesPorVariante.get(r.variante_id) ?? [];
    lista.push(r);
    revisoesPorVariante.set(r.variante_id, lista);
  }

  const revisoesVisiveisTodas = veRascunho
    ? todasRevisoes.filter((r) => !r.excluida_em)
    : todasRevisoes.filter((r) => r.status !== 'rascunho' && !r.excluida_em);

  const descontosPorRevisao = new Map<string, Record<string, unknown>[]>();
  const motorAplicadoPorRevisao = new Map<string, { itens: string; total_centavos: number; area_m2: number | null }>();
  const arquivosPorId = new Map<string, { id: string; nome: string; tamanho: number; pasta: string; criado_em: string }>();

  if (revisoesVisiveisTodas.length) {
    const revIds = revisoesVisiveisTodas.map((r) => r.id);
    const phRev = revIds.map(() => '?').join(', ');
    const { results: todosDescontos } = await c.env.DB.prepare(
      `SELECT * FROM descontos_comerciais WHERE revisao_id IN (${phRev}) ORDER BY criado_em`,
    )
      .bind(...revIds)
      .all<Record<string, unknown>>();
    for (const d of todosDescontos) {
      const rid = String(d.revisao_id ?? '');
      const lista = descontosPorRevisao.get(rid) ?? [];
      lista.push(d);
      descontosPorRevisao.set(rid, lista);
    }

    const arqIds = [...new Set(
      revisoesVisiveisTodas
        .flatMap((r) => [r.pdf_arquivo_id, r.xlsx_arquivo_id, r.anteprojeto_arquivo_id])
        .filter((x): x is string => typeof x === 'string' && x.length > 0),
    )];
    if (arqIds.length) {
      const phArq = arqIds.map(() => '?').join(', ');
      const { results: arqs } = await c.env.DB.prepare(
        `SELECT id, nome, tamanho, pasta, criado_em FROM arquivos_obra
          WHERE id IN (${phArq}) AND excluido_em IS NULL AND status = 'pronto'`,
      )
        .bind(...arqIds)
        .all<{ id: string; nome: string; tamanho: number; pasta: string; criado_em: string }>()
        .catch(() => ({ results: [] as { id: string; nome: string; tamanho: number; pasta: string; criado_em: string }[] }));
      for (const a of arqs) arquivosPorId.set(a.id, a);
    }

    const revIdsResumoMotor = revisoesVisiveisTodas
      .filter((r) => /^Variante "/.test(r.resumo) && r.resumo.includes('Planilha com valor em anexo'))
      .map((r) => r.id);
    if (revIdsResumoMotor.length) {
      const phMot = revIdsResumoMotor.map(() => '?').join(', ');
      const { results: aplicados } = await c.env.DB.prepare(
        `SELECT revisao_id, itens, total_centavos, area_m2 FROM motor_orcamentos
          WHERE revisao_id IN (${phMot}) AND status = 'aplicado'
          ORDER BY aplicado_em DESC`,
      )
        .bind(...revIdsResumoMotor)
        .all<{ revisao_id: string; itens: string; total_centavos: number; area_m2: number | null }>()
        .catch(() => ({ results: [] as { revisao_id: string; itens: string; total_centavos: number; area_m2: number | null }[] }));
      for (const a of aplicados) {
        if (!motorAplicadoPorRevisao.has(a.revisao_id)) {
          motorAplicadoPorRevisao.set(a.revisao_id, a);
        }
      }
    }
  }

  for (const v of variantes) {
    const revisoesTodas = revisoesPorVariante.get(v.id) ?? [];
    const revisoesAtivas = revisoesTodas.filter((r) => !r.excluida_em);
    const revisoes = veRascunho ? revisoesAtivas : revisoesAtivas.filter((r) => r.status !== 'rascunho');
    const revisoesExcluidas = veRascunho
      ? revisoesTodas
          .filter((r) => !!r.excluida_em && !r.arquivada_em)
          .map((r) => ({
            id: r.id,
            numero: r.numero,
            rotulo: rotuloRevisao(r.numero),
            valor_centavos: r.valor_centavos,
            excluida_em: r.excluida_em,
            excluida_por: r.excluida_por,
          }))
      : [];
    const revisoesSaida = [];
    for (const r of revisoes) {
      const descontos = descontosPorRevisao.get(r.id) ?? [];
      const descontoAtivo = descontos.length ? descontos[descontos.length - 1] : null;
      const valorFinalCentavos = descontoAtivo && typeof descontoAtivo.valor_final_centavos === 'number'
        ? descontoAtivo.valor_final_centavos
        : r.valor_centavos;
      // Resumo gerado pelo motor em revisão antiga pode trazer a
      // composição velha (baldrame em adicionais). Recalcula só a
      // classificação a partir dos itens aplicados, sem mudar valor
      // nem publicar nada: a Rev. 01 corrigida continua em rascunho
      // até o engenheiro publicar.
      let resumoCorrigido: string | undefined;
      const aplicado = motorAplicadoPorRevisao.get(r.id);
      if (aplicado) {
        try {
          const itens = normalizarComposicao(
            JSON.parse(aplicado.itens || '[]') as ItemCalculado[]);
          if (itens.length) {
            resumoCorrigido = resumoPublico(
              { itens, secoes: [], total_centavos: r.valor_centavos ?? aplicado.total_centavos,
                area_m2: r.area_m2 ?? aplicado.area_m2, avisos: [], completo: true },
              String(v.nome ?? ''));
          }
        } catch { /* resumo gravado continua valendo */ }
      }
      revisoesSaida.push({
        ...revisaoVisivel(u, r, resumoCorrigido),
        pdf_arquivo: r.pdf_arquivo_id ? arquivosPorId.get(r.pdf_arquivo_id) ?? null : null,
        xlsx_arquivo: r.xlsx_arquivo_id ? arquivosPorId.get(r.xlsx_arquivo_id) ?? null : null,
        anteprojeto_arquivo: r.anteprojeto_arquivo_id ? arquivosPorId.get(r.anteprojeto_arquivo_id) ?? null : null,
        descontos,
        desconto_ativo: descontoAtivo,
        valor_final_centavos: valorFinalCentavos,
        pode_excluir_publicacao: ehEngenheiro(u) && r.status === 'publicada'
          && !r.visualizada_diretor_em && !r.arquivada_em,
        pode_arquivar: ehEngenheiro(u) && r.status === 'publicada'
          && !!r.visualizada_diretor_em && !r.arquivada_em,
      });
    }
    saida.push({
      ...v, revisoes: revisoesSaida,
      revisoes_excluidas: revisoesExcluidas,
      // Só a existência do rascunho atravessa (sem valor/resumo): a tela
      // do diretor mostra "aguardando publicação" em vez de valor velho.
      tem_rascunho: revisoesAtivas.some((r) => r.status === 'rascunho'),
    });
  }
  return c.json({ solicitacao, variantes: saida });
});

orcamento.post('/obras/:fichaId/orcamento/variantes', exigirPermissao('orcamento.elaborar'), async (c) => {
  const u = c.get('usuario');
  const ficha = await carregarFicha(c.env, c.req.param('fichaId'));
  if (!ficha) return c.json({ erro: 'obra não encontrada' }, 404);
  const solicitacao = await solicitacaoDaFicha(c.env, ficha.id);
  if (!solicitacao) {
    return c.json({ erro: 'envie a ficha primeiro: a variante vive dentro da solicitação de orçamento' }, 409);
  }
  if (solicitacao.status === 'aguardando_ciencia') {
    return c.json({ erro: 'dê ciência da solicitação antes de elaborar o orçamento' }, 409);
  }
  const corpo = (await c.req.json().catch(() => null)) as { nome?: unknown; descricao?: unknown } | null;
  const nome = String(corpo?.nome ?? '').trim().slice(0, 120);
  if (!nome) return c.json({ erro: 'dê um nome à variante (ex.: com baldrame)' }, 400);
  const id = crypto.randomUUID();
  const agora = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO orcamento_variantes (id, solicitacao_id, ficha_id, nome, descricao, criado_por, criado_em, atualizado_em)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, solicitacao.id, ficha.id, nome, String(corpo?.descricao ?? '').trim().slice(0, 1000), u.email, agora, agora)
    .run();
  return c.json({ id, nome, status: 'ativa' }, 201);
});

/**
 * Excluir variante (pedido dele, 16/12/2026): some a variante com
 * revisões em rascunho e cálculos internos dela. Variante com revisão
 * publicada/aprovada/aceita não exclui: é histórico do diretor/cliente.
 */
orcamento.delete('/orcamento/variantes/:varianteId', exigirPermissao('orcamento.elaborar'), async (c) => {
  const u = c.get('usuario');
  if (!ehEngenheiro(u)) return c.json({ erro: 'só o engenheiro exclui variante' }, 403);
  const variante = await c.env.DB.prepare('SELECT * FROM orcamento_variantes WHERE id = ?')
    .bind(c.req.param('varianteId'))
    .first<{ id: string; ficha_id: string; nome: string; status: string }>();
  if (!variante) return c.json({ erro: 'variante não encontrada' }, 404);
  const publicada = await c.env.DB.prepare(
    "SELECT COUNT(*) AS n FROM orcamento_revisoes WHERE variante_id = ? AND status != 'rascunho' AND excluida_em IS NULL AND arquivada_em IS NULL",
  ).bind(variante.id).first<{ n: number }>();
  if ((publicada?.n ?? 0) > 0 || variante.status === 'aprovada') {
    return c.json({ erro: 'variante com revisão publicada ativa ou aprovada não pode ser excluída' }, 409);
  }
  // Cálculo legado sem variante da mesma obra: se esta é a última
  // variante, ele é órfão dela e some junto — senão ressuscita na
  // próxima variante criada (conflito TESTE-001, 17/12/2026).
  const outras = await c.env.DB.prepare(
    'SELECT COUNT(*) AS n FROM orcamento_variantes WHERE ficha_id = ? AND id != ?',
  ).bind(variante.ficha_id, variante.id).first<{ n: number }>();
  // Ordem obrigatória de FK: desvincular/apagar filhos (motor_orcamentos, descontos, arquivos, quantitativos)
  // ANTES de apagar orcamento_revisoes e orcamento_variantes.
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM descontos_comerciais WHERE revisao_id IN (SELECT id FROM orcamento_revisoes WHERE variante_id = ?)').bind(variante.id),
    c.env.DB.prepare('UPDATE arquivos_obra SET revisao_id = NULL WHERE revisao_id IN (SELECT id FROM orcamento_revisoes WHERE variante_id = ?)').bind(variante.id),
    c.env.DB.prepare('UPDATE motor_quantitativos SET revisao_id = NULL WHERE revisao_id IN (SELECT id FROM orcamento_revisoes WHERE variante_id = ?)').bind(variante.id),
    c.env.DB.prepare('UPDATE motor_orcamentos SET revisao_id = NULL WHERE revisao_id IN (SELECT id FROM orcamento_revisoes WHERE variante_id = ?)').bind(variante.id),
    c.env.DB.prepare('DELETE FROM motor_orcamentos WHERE variante_id = ?').bind(variante.id),
    ...((outras?.n ?? 0) === 0
      ? [c.env.DB.prepare(
          'DELETE FROM motor_orcamentos WHERE ficha_id = ? AND variante_id IS NULL AND revisao_id IS NULL',
        ).bind(variante.ficha_id)]
      : []),
    c.env.DB.prepare('UPDATE motor_quantitativos SET variante_id = NULL WHERE variante_id = ?').bind(variante.id),
    c.env.DB.prepare('DELETE FROM orcamento_revisoes WHERE variante_id = ?').bind(variante.id),
    c.env.DB.prepare('DELETE FROM orcamento_variantes WHERE id = ?').bind(variante.id),
  ]);
  await registrarAuditoria(c.env.DB, u, 'variante.excluir', 'orcamento_variantes', variante.id, { nome: variante.nome, ficha_id: variante.ficha_id });
  return c.json({ ok: true });
});

/** Renomear variante (pedido dele, 17/12/2026): nome é do engenheiro;
 * revisão já publicada continua congelada com o resumo da época. */
orcamento.put('/orcamento/variantes/:varianteId', exigirPermissao('orcamento.elaborar'), async (c) => {
  const u = c.get('usuario');
  if (!ehEngenheiro(u)) return c.json({ erro: 'só o engenheiro renomeia variante' }, 403);
  const variante = await c.env.DB.prepare('SELECT * FROM orcamento_variantes WHERE id = ?')
    .bind(c.req.param('varianteId'))
    .first<{ id: string; ficha_id: string; nome: string; descricao: string }>();
  if (!variante) return c.json({ erro: 'variante não encontrada' }, 404);
  const corpo = (await c.req.json().catch(() => null)) as { nome?: unknown; descricao?: unknown } | null;
  const nome = String(corpo?.nome ?? '').trim().slice(0, 120);
  if (!nome) return c.json({ erro: 'dê um nome à variante (ex.: com baldrame)' }, 400);
  const descricao = corpo?.descricao == null
    ? variante.descricao
    : String(corpo.descricao).trim().slice(0, 1000);
  await c.env.DB.prepare(
    'UPDATE orcamento_variantes SET nome = ?, descricao = ?, atualizado_em = ? WHERE id = ?',
  ).bind(nome, descricao, new Date().toISOString(), variante.id).run();
  await registrarAuditoria(c.env.DB, u, 'variante.renomear', 'orcamento_variantes', variante.id,
    { de: variante.nome, para: nome, ficha_id: variante.ficha_id });
  return c.json({ ok: true, id: variante.id, nome, descricao });
});

/** Duplicar variante (pedido de Theophanes, 18/12/2026): cria cópia completa
 * como nova variante em rascunho (itens, preços, notas, ordem, cláusulas,
 * prazo, distância e quantitativo). */
orcamento.post('/orcamento/variantes/:varianteId/duplicar', exigirPermissao('orcamento.elaborar'), async (c) => {
  const u = c.get('usuario');
  if (!ehEngenheiro(u)) return c.json({ erro: 'só o engenheiro duplica variante' }, 403);
  const origem = await c.env.DB.prepare('SELECT * FROM orcamento_variantes WHERE id = ?')
    .bind(c.req.param('varianteId'))
    .first<{ id: string; solicitacao_id: string; ficha_id: string; nome: string; descricao: string }>();
  if (!origem) return c.json({ erro: 'variante não encontrada' }, 404);
  const corpo = (await c.req.json().catch(() => ({}))) as { nome?: unknown };
  const nome = String(corpo?.nome ?? '').trim().slice(0, 120) || `${origem.nome} (cópia)`.slice(0, 120);
  const novaVarId = crypto.randomUUID();
  const novaRevId = crypto.randomUUID();
  const agora = new Date().toISOString();

  const ultRev = await c.env.DB.prepare(
    'SELECT * FROM orcamento_revisoes WHERE variante_id = ? AND excluida_em IS NULL ORDER BY numero DESC LIMIT 1',
  ).bind(origem.id).first<RevisaoLinha>();
  const ultQuant = await c.env.DB.prepare(
    'SELECT * FROM motor_quantitativos WHERE variante_id = ? ORDER BY criado_em DESC LIMIT 1',
  ).bind(origem.id).first<Record<string, unknown>>().catch(() => null);
  const ultOrc = await c.env.DB.prepare(
    'SELECT * FROM motor_orcamentos WHERE variante_id = ? ORDER BY criado_em DESC LIMIT 1',
  ).bind(origem.id).first<Record<string, unknown>>().catch(() => null);

  const novoQuantId = ultQuant ? crypto.randomUUID() : null;
  const novoOrcId = ultOrc ? crypto.randomUUID() : null;

  const stmts = [
    c.env.DB.prepare(
      `INSERT INTO orcamento_variantes (id, solicitacao_id, ficha_id, nome, descricao, status, criado_por, criado_em, atualizado_em)
       VALUES (?, ?, ?, ?, ?, 'ativa', ?, ?, ?)`,
    ).bind(novaVarId, origem.solicitacao_id, origem.ficha_id, nome, origem.descricao, u.email, agora, agora),
    c.env.DB.prepare(
      `INSERT INTO orcamento_revisoes (id, variante_id, numero, status, valor_centavos, area_m2, prazo_dias, prazo_a_combinar,
         condicoes, resumo, criado_por, criado_em, atualizado_em)
       VALUES (?, ?, 0, 'rascunho', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      novaRevId, novaVarId,
      ultRev?.valor_centavos ?? (ultOrc?.total_centavos as number | null) ?? null,
      ultRev?.area_m2 ?? (ultOrc?.area_m2 as number | null) ?? null,
      ultRev?.prazo_dias ?? (ultOrc?.prazo_dias as number | null) ?? null,
      ultRev?.prazo_a_combinar ?? (ultOrc?.prazo_a_combinar as number | null) ?? 0,
      ultRev?.condicoes ?? '', ultRev?.resumo ?? '',
      u.email, agora, agora,
    ),
  ];

  if (ultQuant && novoQuantId) {
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO motor_quantitativos (id, ficha_id, variante_id, revisao_id, origem, identificacao, itens, avisos, criado_por, criado_em)
         VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        novoQuantId, origem.ficha_id, novaVarId, ultQuant.origem, ultQuant.identificacao,
        ultQuant.itens, ultQuant.avisos, u.email, agora,
      ),
    );
  }
  if (ultOrc && novoOrcId) {
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO motor_orcamentos (id, ficha_id, variante_id, revisao_id, tabela_id, quantitativo_id,
           itens, avisos, total_centavos, area_m2, prazo_dias, prazo_a_combinar, pagamento, validade_dias, condicoes,
           status, criado_por, criado_em, atualizado_em,
           distancia, interruptores, nao_inclui, textos_versao, insumos_snapshot, clausulas_custom)
         VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'rascunho', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        novoOrcId, origem.ficha_id, novaVarId, ultOrc.tabela_id, novoQuantId ?? ultOrc.quantitativo_id,
        ultOrc.itens, ultOrc.avisos, ultOrc.total_centavos, ultOrc.area_m2,
        ultOrc.prazo_dias, ultOrc.prazo_a_combinar ?? 0, ultOrc.pagamento, ultOrc.validade_dias, ultOrc.condicoes,
        u.email, agora, agora,
        ultOrc.distancia ?? '{}', ultOrc.interruptores ?? '{}', ultOrc.nao_inclui ?? '[]',
        ultOrc.textos_versao ?? 1, ultOrc.insumos_snapshot ?? '{}', ultOrc.clausulas_custom ?? null,
      ),
    );
  }

  await c.env.DB.batch(stmts);
  await registrarAuditoria(c.env.DB, u, 'variante.duplicar', 'orcamento_variantes', novaVarId, {
    origem_id: origem.id, origem_nome: origem.nome, nome, ficha_id: origem.ficha_id,
  });
  return c.json({ ok: true, id: novaVarId, nome, revisao_id: novaRevId, orcamento_id: novoOrcId }, 201);
});

/** Nova revisão em rascunho (a primeira é a Rev. 00). */
orcamento.post('/orcamento/variantes/:varianteId/revisoes', exigirPermissao('orcamento.elaborar'), async (c) => {
  const u = c.get('usuario');
  const variante = await c.env.DB.prepare('SELECT * FROM orcamento_variantes WHERE id = ?')
    .bind(c.req.param('varianteId'))
    .first<{ id: string; solicitacao_id: string; ficha_id: string; nome: string }>();
  if (!variante) return c.json({ erro: 'variante não encontrada' }, 404);
  const corpo = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const ultima = await c.env.DB.prepare(
    'SELECT * FROM orcamento_revisoes WHERE variante_id = ? ORDER BY numero DESC LIMIT 1',
  )
    .bind(variante.id)
    .first<RevisaoLinha>();
  if (ultima?.status === 'rascunho') {
    return c.json({ erro: `já existe ${rotuloRevisao(ultima.numero)} em rascunho: publique ou edite ela` }, 409);
  }
  const numero = ultima ? ultima.numero + 1 : 0;
  const id = crypto.randomUUID();
  const agora = new Date().toISOString();
  // Rascunho novo parte do resumo anterior (mudança de item ajusta o que mudou).
  await c.env.DB.prepare(
    `INSERT INTO orcamento_revisoes (id, variante_id, numero, status, valor_centavos, area_m2, prazo_dias,
       condicoes, resumo, mudanca_item, criado_por, criado_em, atualizado_em)
     VALUES (?, ?, ?, 'rascunho', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id, variante.id, numero,
      ultima?.valor_centavos ?? null, ultima?.area_m2 ?? null, ultima?.prazo_dias ?? null,
      ultima?.condicoes ?? '', ultima?.resumo ?? '',
      String(corpo.mudanca_item ?? '').trim().slice(0, 1000) || null,
      u.email, agora, agora,
    )
    .run();
  return c.json({ id, numero, rotulo: rotuloRevisao(numero), status: 'rascunho' }, 201);
});

/** Editar só o rascunho; revisão publicada está congelada. */
orcamento.put('/orcamento/revisoes/:id', exigirPermissao('orcamento.elaborar'), async (c) => {
  const revisao = await carregarRevisao(c.env, c.req.param('id'));
  if (!revisao) return c.json({ erro: 'revisão não encontrada' }, 404);
  const pode = podeAcaoRevisao(revisao.status, 'editar');
  if (!pode.ok) return c.json({ erro: pode.erro }, 409);
  const { variante } = await contextoRevisao(c.env, revisao);
  if (!variante) return c.json({ erro: 'variante não encontrada' }, 404);
  const corpo = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  // Valor/área/prazo nascem do cálculo do motor: se a tela não manda,
  // preserva os que já estão na revisão (não se digita na mão).
  const entrada = corpo ?? {};
  const mesclado = {
    condicoes: revisao.condicoes, resumo: revisao.resumo,
    ...entrada,
    ...(entrada.valor == null && entrada.valor_centavos == null
      ? { valor_centavos: revisao.valor_centavos ?? undefined } : {}),
    ...(entrada.area_m2 == null ? { area_m2: revisao.area_m2 ?? undefined } : {}),
    ...(entrada.prazo_dias == null ? { prazo_dias: revisao.prazo_dias ?? undefined } : {}),
  };
  const resumo = validarResumo(mesclado);
  if (!resumo) return c.json({ erro: 'complete o cálculo no motor (valor, área e prazo) e o resumo antes de salvar' }, 400);
  const aplicado = await c.env.DB.prepare(
    "SELECT total_centavos, area_m2, prazo_dias FROM motor_orcamentos WHERE revisao_id = ? AND status = 'aplicado' ORDER BY aplicado_em DESC LIMIT 1",
  ).bind(revisao.id).first<{ total_centavos: number; area_m2: number | null; prazo_dias: number | null }>().catch(() => null);
  if (aplicado) {
    const mudouValor = (entrada.valor != null || entrada.valor_centavos != null)
      && resumo.valor_centavos !== aplicado.total_centavos;
    const mudouArea = entrada.area_m2 != null && aplicado.area_m2 != null
      && resumo.area_m2 !== aplicado.area_m2;
    const mudouPrazo = entrada.prazo_dias != null && aplicado.prazo_dias != null
      && resumo.prazo_dias !== aplicado.prazo_dias;
    if (mudouValor || mudouArea || mudouPrazo) {
      return c.json({
        erro: 'esta revisão já tem cálculo aplicado do motor: edite ou recalcule no motor para alterar valor, área ou prazo',
      }, 409);
    }
  }
  const planilhaId = corpo?.planilha_arquivo_id ? String(corpo.planilha_arquivo_id) : revisao.planilha_arquivo_id;
  const anteprojetoId = corpo?.anteprojeto_arquivo_id ? String(corpo.anteprojeto_arquivo_id) : revisao.anteprojeto_arquivo_id;
  for (const [arquivoId, tipo] of [[planilhaId, 'planilha_orcamento'], [anteprojetoId, 'anteprojeto']] as const) {
    if (!arquivoId) continue;
    const a = await c.env.DB.prepare(
      'SELECT id FROM arquivos_obra WHERE id = ? AND ficha_id = ? AND tipo_documento = ? AND excluido_em IS NULL',
    )
      .bind(arquivoId, variante.ficha_id, tipo)
      .first();
    if (!a) return c.json({ erro: `arquivo de ${tipo === 'planilha_orcamento' ? 'planilha' : 'anteprojeto'} não encontrado` }, 400);
  }
  await c.env.DB.prepare(
    `UPDATE orcamento_revisoes SET valor_centavos = ?, area_m2 = ?, prazo_dias = ?, condicoes = ?,
       resumo = ?, planilha_arquivo_id = ?, anteprojeto_arquivo_id = ?, atualizado_em = ?
     WHERE id = ? AND status = 'rascunho'`,
  )
    .bind(resumo.valor_centavos, resumo.area_m2, resumo.prazo_dias, resumo.condicoes, resumo.resumo,
      planilhaId, anteprojetoId, new Date().toISOString(), revisao.id)
    .run();
  return c.json({ ok: true, ...resumo });
});

/** Publicar congela a revisão com data e avisa o diretor. */
orcamento.post('/orcamento/revisoes/:id/publicar', exigirPermissao('orcamento.elaborar'), async (c) => {
  const u = c.get('usuario');
  const revisao = await carregarRevisao(c.env, c.req.param('id'));
  if (!revisao) return c.json({ erro: 'revisão não encontrada' }, 404);
  const pode = podeAcaoRevisao(revisao.status, 'publicar');
  if (!pode.ok) return c.json({ erro: pode.erro }, 409);
  if (!revisao.valor_centavos || !revisao.area_m2 || (!revisao.prazo_dias && !revisao.prazo_a_combinar) || !revisao.resumo.trim()) {
    return c.json({ erro: 'complete valor, área, prazo (ou A combinar) e resumo antes de publicar' }, 422);
  }
  // Decisão de Theophanes (16/12/2026): pode publicar valor/resumo e
  // anexar o anteprojeto depois. Planilha do motor aplicada também vale.
  if (!revisao.planilha_arquivo_id) {
    const doMotor = await c.env.DB.prepare(
      "SELECT id FROM motor_orcamentos WHERE revisao_id = ? AND status = 'aplicado' LIMIT 1",
    ).bind(revisao.id).first().catch(() => null);
    if (!doMotor) {
      return c.json({ erro: 'aplique o cálculo do motor ou suba a planilha antes de publicar (o anteprojeto pode ser anexado depois)' }, 422);
    }
  }
  const { variante, ficha } = await contextoRevisao(c.env, revisao);
  const agora = new Date().toISOString();
  const r = await c.env.DB.prepare(
    `UPDATE orcamento_revisoes SET status = 'publicada', publicada_por = ?, publicada_em = ?, atualizado_em = ?
     WHERE id = ? AND status = 'rascunho'`,
  )
    .bind(u.email, agora, agora, revisao.id)
    .run();
  if (r.meta.changes === 0) return c.json({ erro: 'revisão já publicada' }, 409);
  if (variante) await sincronizarSolicitacao(c.env, variante.solicitacao_id, 'aguardando_aprovacao');

  // Fatia 1 (Issue #21): gerar e salvar automaticamente PDF + Excel na pasta Comercial.
  // Se o Drive estiver desconectado ou falhar, a publicação segue normalmente com aviso_drive.
  let pdfArquivoId: string | null = null;
  let xlsxArquivoId: string | null = null;
  let pdfNome: string | null = null;
  let xlsxNome: string | null = null;
  let avisoDrive: string | null = null;
  if (ficha) {
    try {
      const docs = await gerarDocumentosRevisaoMotor(c.env, revisao.id);
      if (docs) {
        const resPdf = await salvarArquivoObra(c.env, u, {
          fichaId: ficha.id,
          pasta: 'Comercial',
          tipo: 'geral',
          nome: docs.pdf.nome,
          mime: docs.pdf.mime,
          conteudo: docs.pdf.bytes,
          revisaoId: revisao.id,
        });
        if (resPdf.ok) {
          pdfArquivoId = resPdf.id;
          pdfNome = resPdf.nome;
        } else {
          avisoDrive = resPdf.erro;
        }
        if (!avisoDrive) {
          const resXlsx = await salvarArquivoObra(c.env, u, {
            fichaId: ficha.id,
            pasta: 'Comercial',
            tipo: 'geral',
            nome: docs.xlsx.nome,
            mime: docs.xlsx.mime,
            conteudo: docs.xlsx.bytes,
            revisaoId: revisao.id,
          });
          if (resXlsx.ok) {
            xlsxArquivoId = resXlsx.id;
            xlsxNome = resXlsx.nome;
          } else {
            avisoDrive = resXlsx.erro;
          }
        }
        if (pdfArquivoId || xlsxArquivoId) {
          await c.env.DB.prepare(
            'UPDATE orcamento_revisoes SET pdf_arquivo_id = ?, xlsx_arquivo_id = ? WHERE id = ?',
          )
            .bind(pdfArquivoId, xlsxArquivoId, revisao.id)
            .run()
            .catch(() => null);
        }
      }
    } catch (e) {
      avisoDrive = e instanceof Error ? e.message : 'falha ao salvar PDF/Excel no Drive';
    }
  }

  await registrarEvento(c.env.DB, u, {
    tipo: 'orcamento.revisao_publicada', entidade: 'ficha', entidadeId: ficha?.id ?? revisao.id,
    titulo: `Orçamento ${rotuloRevisao(revisao.numero)} publicado`,
    mensagem: `${u.nome} publicou a ${rotuloRevisao(revisao.numero)} da variante "${variante?.nome ?? ''}"${ficha?.codigo ? ` da obra ${ficha.codigo}` : ''}. Aprove internamente ou peça revisão com motivo.`,
    link: ficha ? `/#obra/${ficha.id}/orcamento` : '/#lista',
    destinatarios: ['diretor'],
  });
  return c.json({
    ok: true,
    status: 'publicada',
    rotulo: rotuloRevisao(revisao.numero),
    publicada_em: agora,
    pdf_arquivo_id: pdfArquivoId,
    xlsx_arquivo_id: xlsxArquivoId,
    pdf_nome: pdfNome,
    xlsx_nome: xlsxNome,
    ...(avisoDrive ? { aviso_drive: avisoDrive } : {}),
  });
});

/** Anexar ou substituir anteprojeto (PDF) vinculado à revisão, salvo em Arquitetonico. */
orcamento.post('/orcamento/revisoes/:id/anteprojeto', exigirPermissao('orcamento.elaborar'), async (c) => {
  const u = c.get('usuario');
  if (!ehEngenheiro(u)) return c.json({ erro: 'só o engenheiro anexa ou substitui o anteprojeto' }, 403);
  const revisao = await carregarRevisao(c.env, c.req.param('id'));
  if (!revisao) return c.json({ erro: 'revisão não encontrada' }, 404);
  const { variante, ficha } = await contextoRevisao(c.env, revisao);
  if (!ficha) return c.json({ erro: 'obra não encontrada' }, 404);

  const form = await c.req.formData().catch(() => null);
  const arquivo = form?.get('arquivo');
  if (!form || !(arquivo instanceof File)) {
    return c.json({ erro: 'envie o arquivo PDF do anteprojeto' }, 400);
  }
  const ehPdf = arquivo.type === 'application/pdf' || arquivo.name.toLowerCase().endsWith('.pdf');
  if (!ehPdf) {
    return c.json({ erro: 'o anteprojeto deve ser um arquivo PDF' }, 400);
  }
  const ehSim = ehArmazenamentoSimulado(c.env);
  const limite = ehSim ? LIMITE_SIMULADO_BYTES : LIMITE_WORKER_BYTES;
  if (arquivo.size <= 0) return c.json({ erro: 'arquivo PDF vazio' }, 400);
  if (arquivo.size > limite) {
    return c.json(
      { erro: `arquivo acima do limite de ${limite / 1024 / 1024} MB`, limite_bytes: limite },
      413,
    );
  }

  const conteudo = await arquivo.arrayBuffer();
  const salvo = await salvarArquivoObra(c.env, u, {
    fichaId: ficha.id,
    pasta: 'Arquitetonico',
    tipo: 'anteprojeto',
    nome: arquivo.name,
    mime: 'application/pdf',
    conteudo,
    revisaoId: revisao.id,
  });
  if (!salvo.ok) return c.json({ erro: salvo.erro }, salvo.status);

  const agora = new Date().toISOString();
  const anteriorId = revisao.anteprojeto_arquivo_id;
  let avisoDrive: string | null = null;
  if (anteriorId && anteriorId !== salvo.id) {
    await c.env.DB.prepare(
      `UPDATE arquivos_obra SET excluido_em = ?, excluido_por = ?, motivo_exclusao = 'substituído'
        WHERE id = ? AND excluido_em IS NULL`,
    )
      .bind(agora, u.email, anteriorId)
      .run();
    avisoDrive = await moverArquivosParaPastaArquivo(c.env, ficha, [anteriorId]);
  }
  await c.env.DB.prepare(
    'UPDATE orcamento_revisoes SET anteprojeto_arquivo_id = ?, atualizado_em = ? WHERE id = ?',
  )
    .bind(salvo.id, agora, revisao.id)
    .run();

  await registrarAuditoria(c.env.DB, u, anteriorId ? 'orcamento.anteprojeto_substituido' : 'orcamento.anteprojeto_anexado',
    'orcamento_revisao', revisao.id, {
      arquivo_id: salvo.id,
      nome: salvo.nome,
      anterior_id: anteriorId ?? null,
      ficha_id: ficha.id,
    });
  await registrarEvento(c.env.DB, u, {
    tipo: anteriorId ? 'orcamento.anteprojeto_substituido' : 'orcamento.anteprojeto_anexado',
    entidade: 'ficha',
    entidadeId: ficha.id,
    titulo: anteriorId ? `Anteprojeto da ${rotuloRevisao(revisao.numero)} substituído` : `Anteprojeto anexado à ${rotuloRevisao(revisao.numero)}`,
    mensagem: `${u.nome} ${anteriorId ? 'substituiu' : 'anexou'} o anteprojeto (${salvo.nome}) da ${rotuloRevisao(revisao.numero)}${variante ? ` (${variante.nome})` : ''}${ficha.codigo ? ` na obra ${ficha.codigo}` : ''}.`,
    link: `/#obra/${ficha.id}/orcamento`,
    destinatarios: ['diretor'],
  });
  return c.json({
    ok: true,
    id: salvo.id,
    nome: salvo.nome,
    tamanho: salvo.tamanho,
    armazenamento: salvo.armazenamento,
    criado_em: salvo.criado_em,
    substituido_id: anteriorId ?? null,
    ...(avisoDrive ? { aviso_drive: avisoDrive } : {}),
  }, 201);
});

/** Excluir anteprojeto vinculado à revisão (marca excluido_em, limpa referência e move para Arquivo). */
orcamento.delete('/orcamento/revisoes/:id/anteprojeto', exigirPermissao('orcamento.elaborar'), async (c) => {
  const u = c.get('usuario');
  if (!ehEngenheiro(u)) return c.json({ erro: 'só o engenheiro exclui o anteprojeto' }, 403);
  const revisao = await carregarRevisao(c.env, c.req.param('id'));
  if (!revisao) return c.json({ erro: 'revisão não encontrada' }, 404);
  if (!revisao.anteprojeto_arquivo_id) {
    return c.json({ erro: 'esta revisão não tem anteprojeto anexado' }, 404);
  }
  const { variante, ficha } = await contextoRevisao(c.env, revisao);
  const agora = new Date().toISOString();
  const arqId = revisao.anteprojeto_arquivo_id;
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE arquivos_obra SET excluido_em = ?, excluido_por = ?, motivo_exclusao = 'excluído'
        WHERE id = ? AND excluido_em IS NULL`,
    ).bind(agora, u.email, arqId),
    c.env.DB.prepare(
      'UPDATE orcamento_revisoes SET anteprojeto_arquivo_id = NULL, atualizado_em = ? WHERE id = ?',
    ).bind(agora, revisao.id),
  ]);
  const avisoDrive = await moverArquivosParaPastaArquivo(c.env, ficha, [arqId]);
  await registrarAuditoria(c.env.DB, u, 'orcamento.anteprojeto_excluido',
    'orcamento_revisao', revisao.id, { arquivo_id: arqId, ficha_id: ficha?.id ?? null });
  if (ficha) {
    await registrarEvento(c.env.DB, u, {
      tipo: 'orcamento.anteprojeto_excluido',
      entidade: 'ficha',
      entidadeId: ficha.id,
      titulo: `Anteprojeto removido da ${rotuloRevisao(revisao.numero)}`,
      mensagem: `${u.nome} removeu o anteprojeto da ${rotuloRevisao(revisao.numero)}${variante ? ` (${variante.nome})` : ''}${ficha.codigo ? ` da obra ${ficha.codigo}` : ''}.`,
      link: `/#obra/${ficha.id}/orcamento`,
      destinatarios: ['diretor'],
    });
  }
  return c.json({ ok: true, arquivo_id: arqId, ...(avisoDrive ? { aviso_drive: avisoDrive } : {}) });
});

/** Lista IDs de arquivos ativos vinculados a uma revisão (PDF, Excel, anteprojeto). */
async function arquivosAtivosDaRevisao(env: Env, revisao: RevisaoLinha): Promise<string[]> {
  const { results } = await env.DB.prepare(
    'SELECT id FROM arquivos_obra WHERE revisao_id = ? AND excluido_em IS NULL',
  ).bind(revisao.id).all<{ id: string }>();
  const set = new Set<string>(results.map((r) => r.id));
  for (const id of [revisao.pdf_arquivo_id, revisao.xlsx_arquivo_id, revisao.anteprojeto_arquivo_id]) {
    if (id) set.add(id);
  }
  return [...set];
}

/** Excluir publicação em pacote (Fatia 2, Issue #20): só o engenheiro, só revisão
 * publicada que o diretor ainda NÃO visualizou. Marca excluida_em na revisão,
 * exclui PDF + Excel + anteprojeto juntos e move fisicamente para Arquivo no Drive. */
orcamento.delete('/orcamento/revisoes/:id/publicacao', exigirPermissao('orcamento.elaborar'), async (c) => {
  const u = c.get('usuario');
  if (!ehEngenheiro(u)) return c.json({ erro: 'só o engenheiro exclui a publicação' }, 403);
  const revisao = await carregarRevisao(c.env, c.req.param('id'));
  if (!revisao || revisao.excluida_em) return c.json({ erro: 'revisão não encontrada' }, 404);
  if (revisao.status === 'rascunho') {
    return c.json({ erro: 'esta revisão ainda não foi publicada: não há publicação para excluir' }, 409);
  }
  if (revisao.arquivada_em) {
    return c.json({ erro: `a ${rotuloRevisao(revisao.numero)} já está arquivada como registro histórico` }, 409);
  }
  if (revisao.status !== 'publicada' || revisao.visualizada_diretor_em) {
    return c.json({
      erro: `o diretor já visualizou a ${rotuloRevisao(revisao.numero)}: a publicação não pode ser excluída. Arquive esta revisão para abrir uma revisão nova.`,
      visualizada_diretor_em: revisao.visualizada_diretor_em ?? null,
    }, 409);
  }
  const { variante, ficha } = await contextoRevisao(c.env, revisao);
  const agora = new Date().toISOString();
  const arqIds = await arquivosAtivosDaRevisao(c.env, revisao);

  const stmts = [
    c.env.DB.prepare(
      `UPDATE motor_orcamentos SET revisao_id = NULL, status = 'rascunho', aplicado_em = NULL
        WHERE revisao_id = ?`,
    ).bind(revisao.id),
    c.env.DB.prepare('UPDATE motor_quantitativos SET revisao_id = NULL WHERE revisao_id = ?').bind(revisao.id),
    c.env.DB.prepare(
      `UPDATE orcamento_revisoes SET excluida_em = ?, excluida_por = ?, atualizado_em = ?
        WHERE id = ? AND status = 'publicada' AND visualizada_diretor_em IS NULL AND excluida_em IS NULL`,
    ).bind(agora, u.email, agora, revisao.id),
    ...(arqIds.length
      ? [c.env.DB.prepare(
          `UPDATE arquivos_obra SET excluido_em = ?, excluido_por = ?, motivo_exclusao = 'orçamento excluído'
            WHERE id IN (${arqIds.map(() => '?').join(', ')}) AND excluido_em IS NULL`,
        ).bind(agora, u.email, ...arqIds)]
      : []),
  ];
  await c.env.DB.batch(stmts).catch(async () => {
    await c.env.DB.prepare(
      `UPDATE orcamento_revisoes SET excluida_em = ?, excluida_por = ?, atualizado_em = ?
        WHERE id = ? AND status = 'publicada' AND visualizada_diretor_em IS NULL AND excluida_em IS NULL`,
    ).bind(agora, u.email, agora, revisao.id).run();
    if (arqIds.length) {
      await c.env.DB.prepare(
        `UPDATE arquivos_obra SET excluido_em = ?, excluido_por = ?, motivo_exclusao = 'orçamento excluído'
          WHERE id IN (${arqIds.map(() => '?').join(', ')}) AND excluido_em IS NULL`,
      ).bind(agora, u.email, ...arqIds).run();
    }
  });

  const apos = await carregarRevisao(c.env, revisao.id);
  if (!apos?.excluida_em) {
    return c.json({
      erro: `o diretor já visualizou a ${rotuloRevisao(revisao.numero)}: a publicação não pode ser excluída. Arquive esta revisão para abrir uma revisão nova.`,
    }, 409);
  }

  const avisoDrive = await moverArquivosParaPastaArquivo(c.env, ficha, arqIds);

  if (variante) {
    const outra = await c.env.DB.prepare(
      `SELECT COUNT(*) AS n FROM orcamento_revisoes r
         JOIN orcamento_variantes v ON v.id = r.variante_id
        WHERE v.solicitacao_id = ? AND r.status <> 'rascunho' AND r.excluida_em IS NULL AND r.arquivada_em IS NULL`,
    ).bind(variante.solicitacao_id).first<{ n: number }>().catch(() => null);
    if (!outra || outra.n === 0) {
      await sincronizarSolicitacao(c.env, variante.solicitacao_id, 'em_elaboracao');
    }
  }
  await registrarAuditoria(c.env.DB, u, 'orcamento.publicacao_excluida',
    'orcamento_revisao', revisao.id, {
      rotulo: rotuloRevisao(revisao.numero), variante: variante?.nome ?? null,
      ficha_id: ficha?.id ?? null, valor_centavos: revisao.valor_centavos,
      publicada_em: revisao.publicada_em ?? null, arquivos_movidos: arqIds.length,
    });
  return c.json({
    ok: true,
    excluida: rotuloRevisao(revisao.numero),
    revisao_id: revisao.id,
    arquivos_movidos: arqIds.length,
    ...(avisoDrive ? { aviso_drive: avisoDrive } : {}),
  });
});

/** Arquivar revisão após visualização do diretor (Fatia 2, Issue #20):
 * marca arquivada_em (registro permanente, não restaurável como ativa),
 * move os arquivos para Arquivo no Drive e cria automaticamente Rev. N+1 em rascunho. */
orcamento.post('/orcamento/revisoes/:id/arquivar', exigirPermissao('orcamento.elaborar'), async (c) => {
  const u = c.get('usuario');
  if (!ehEngenheiro(u)) return c.json({ erro: 'só o engenheiro arquiva uma revisão' }, 403);
  const revisao = await carregarRevisao(c.env, c.req.param('id'));
  if (!revisao || revisao.excluida_em) return c.json({ erro: 'revisão não encontrada' }, 404);
  if (revisao.status === 'rascunho') {
    return c.json({ erro: 'revisão em rascunho não precisa ser arquivada' }, 409);
  }
  if (revisao.arquivada_em) {
    return c.json({ erro: `${rotuloRevisao(revisao.numero)} já está arquivada` }, 409);
  }
  if (!revisao.visualizada_diretor_em && revisao.status === 'publicada') {
    return c.json({ erro: 'o diretor ainda não visualizou esta revisão: você pode excluir a publicação diretamente' }, 409);
  }
  const { variante, ficha } = await contextoRevisao(c.env, revisao);
  if (!variante) return c.json({ erro: 'variante não encontrada' }, 404);

  const agora = new Date().toISOString();
  const arqIds = await arquivosAtivosDaRevisao(c.env, revisao);

  const rascunhoExistente = await c.env.DB.prepare(
    "SELECT id, numero FROM orcamento_revisoes WHERE variante_id = ? AND status = 'rascunho' AND excluida_em IS NULL LIMIT 1",
  ).bind(variante.id).first<{ id: string; numero: number }>();

  let novaRevisao: { id: string; numero: number; rotulo: string } | null = null;
  const stmts = [
    c.env.DB.prepare(
      `UPDATE orcamento_revisoes SET arquivada_em = ?, arquivada_por = ?, atualizado_em = ?
        WHERE id = ? AND arquivada_em IS NULL`,
    ).bind(agora, u.email, agora, revisao.id),
    ...(arqIds.length
      ? [c.env.DB.prepare(
          `UPDATE arquivos_obra SET excluido_em = ?, excluido_por = ?, motivo_exclusao = 'revisão arquivada'
            WHERE id IN (${arqIds.map(() => '?').join(', ')}) AND excluido_em IS NULL`,
        ).bind(agora, u.email, ...arqIds)]
      : []),
  ];

  if (!rascunhoExistente) {
    const maxRow = await c.env.DB.prepare(
      'SELECT MAX(numero) AS max_num FROM orcamento_revisoes WHERE variante_id = ?',
    ).bind(variante.id).first<{ max_num: number | null }>();
    const novoNum = (maxRow?.max_num ?? revisao.numero) + 1;
    const novoId = crypto.randomUUID();
    novaRevisao = { id: novoId, numero: novoNum, rotulo: rotuloRevisao(novoNum) };
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO orcamento_revisoes (id, variante_id, numero, status, valor_centavos, area_m2, prazo_dias,
           condicoes, resumo, mudanca_item, criado_por, criado_em, atualizado_em)
         VALUES (?, ?, ?, 'rascunho', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        novoId, variante.id, novoNum, revisao.valor_centavos, revisao.area_m2, revisao.prazo_dias,
        revisao.condicoes, revisao.resumo, `Revisão aberta após arquivamento da ${rotuloRevisao(revisao.numero)}`,
        u.email, agora, agora,
      ),
    );
    // Clona o cálculo aplicado da revisão arquivada como rascunho editável para a nova revisão.
    const motorAnt = await c.env.DB.prepare(
      "SELECT * FROM motor_orcamentos WHERE revisao_id = ? AND status = 'aplicado' ORDER BY aplicado_em DESC LIMIT 1",
    ).bind(revisao.id).first<Record<string, unknown>>().catch(() => null);
    if (motorAnt) {
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO motor_orcamentos (id, ficha_id, variante_id, revisao_id, tabela_id, quantitativo_id,
             itens, avisos, total_centavos, area_m2, prazo_dias, prazo_a_combinar, pagamento, validade_dias, condicoes,
             status, criado_por, criado_em, atualizado_em,
             distancia, interruptores, nao_inclui, textos_versao, insumos_snapshot, clausulas_custom)
           VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'rascunho', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          crypto.randomUUID(), motorAnt.ficha_id, motorAnt.variante_id, motorAnt.tabela_id, motorAnt.quantitativo_id,
          motorAnt.itens, motorAnt.avisos, motorAnt.total_centavos, motorAnt.area_m2,
          motorAnt.prazo_dias, motorAnt.prazo_a_combinar ?? 0, motorAnt.pagamento, motorAnt.validade_dias, motorAnt.condicoes,
          u.email, agora, agora,
          motorAnt.distancia ?? '{}', motorAnt.interruptores ?? '{}', motorAnt.nao_inclui ?? '[]',
          motorAnt.textos_versao ?? 1, motorAnt.insumos_snapshot ?? '{}', motorAnt.clausulas_custom ?? null,
        ),
      );
    }
  }
  await c.env.DB.batch(stmts);
  await sincronizarSolicitacao(c.env, variante.solicitacao_id, 'em_elaboracao');
  const avisoDrive = await moverArquivosParaPastaArquivo(c.env, ficha, arqIds);

  await registrarAuditoria(c.env.DB, u, 'orcamento.revisao_arquivada', 'orcamento_revisao', revisao.id, {
    rotulo: rotuloRevisao(revisao.numero),
    nova_revisao: novaRevisao?.rotulo ?? null,
    arquivos_movidos: arqIds.length,
    ficha_id: ficha?.id ?? null,
  });
  if (ficha) {
    await registrarEvento(c.env.DB, u, {
      tipo: 'orcamento.revisao_arquivada',
      entidade: 'ficha',
      entidadeId: ficha.id,
      titulo: `${rotuloRevisao(revisao.numero)} arquivada`,
      mensagem: `${u.nome} arquivou a ${rotuloRevisao(revisao.numero)} (${variante.nome})${novaRevisao ? ` e abriu a ${novaRevisao.rotulo} em elaboração` : ''}.`,
      link: `/#obra/${ficha.id}/orcamento`,
      destinatarios: ['diretor'],
    });
  }
  return c.json({
    ok: true,
    arquivada: rotuloRevisao(revisao.numero),
    nova_revisao: novaRevisao,
    arquivos_movidos: arqIds.length,
    ...(avisoDrive ? { aviso_drive: avisoDrive } : {}),
  });
});

/** Restaurar revisão excluída antes de o diretor ver (pacote inteiro + devolução no Drive). */
orcamento.post('/orcamento/revisoes/:id/restaurar', exigirPermissao('orcamento.elaborar'), async (c) => {
  const u = c.get('usuario');
  if (!ehEngenheiro(u)) return c.json({ erro: 'só o engenheiro restaura uma revisão excluída' }, 403);
  const revisao = await carregarRevisao(c.env, c.req.param('id'));
  if (!revisao) return c.json({ erro: 'revisão não encontrada' }, 404);
  if (revisao.arquivada_em) {
    return c.json({
      erro: `${rotuloRevisao(revisao.numero)} foi arquivada após visualização do diretor: é registro histórico e não pode voltar como ativa`,
    }, 409);
  }
  if (!revisao.excluida_em) {
    return c.json({ erro: `${rotuloRevisao(revisao.numero)} não está excluída` }, 409);
  }
  const { variante, ficha } = await contextoRevisao(c.env, revisao);
  const agora = new Date().toISOString();

  const { results: arqsPacote } = await c.env.DB.prepare(
    `SELECT id FROM arquivos_obra
      WHERE revisao_id = ? AND excluido_em IS NOT NULL AND motivo_exclusao = 'orçamento excluído'`,
  ).bind(revisao.id).all<{ id: string }>();
  const arqIds = arqsPacote.map((a) => a.id);

  await c.env.DB.batch([
    c.env.DB.prepare(
      'UPDATE orcamento_revisoes SET excluida_em = NULL, excluida_por = NULL, atualizado_em = ? WHERE id = ?',
    ).bind(agora, revisao.id),
    ...(arqIds.length
      ? [c.env.DB.prepare(
          `UPDATE arquivos_obra SET excluido_em = NULL, excluido_por = NULL, motivo_exclusao = NULL
            WHERE id IN (${arqIds.map(() => '?').join(', ')})`,
        ).bind(...arqIds)]
      : []),
  ]);

  const avisoDrive = await restaurarArquivosNoDrive(c.env, ficha, arqIds);
  if (variante && revisao.status === 'publicada') {
    await sincronizarSolicitacao(c.env, variante.solicitacao_id, 'aguardando_aprovacao');
  }
  await registrarAuditoria(c.env.DB, u, 'orcamento.revisao_restaurada', 'orcamento_revisao', revisao.id, {
    rotulo: rotuloRevisao(revisao.numero),
    arquivos_restaurados: arqIds.length,
    ficha_id: ficha?.id ?? null,
  });
  return c.json({
    ok: true,
    restaurada: rotuloRevisao(revisao.numero),
    arquivos_restaurados: arqIds.length,
    ...(avisoDrive ? { aviso_drive: avisoDrive } : {}),
  });
});

/** Diretor pede revisão com motivo; a publicada continua congelada. */
orcamento.post('/orcamento/revisoes/:id/pedir-revisao', exigirPermissao('orcamento.aprovar_interno'), async (c) => {
  const u = c.get('usuario');
  if (!ehDiretor(u)) return c.json({ erro: 'quem pede revisão é o diretor' }, 403);
  const revisao = await carregarRevisao(c.env, c.req.param('id'));
  if (!revisao) return c.json({ erro: 'revisão não encontrada' }, 404);
  const pode = podeAcaoRevisao(revisao.status, 'pedir_revisao');
  if (!pode.ok) return c.json({ erro: pode.erro }, 409);
  const corpo = (await c.req.json().catch(() => null)) as { motivo?: unknown } | null;
  const motivo = String(corpo?.motivo ?? '').trim().slice(0, 2000);
  if (!motivo) return c.json({ erro: 'informe o motivo do pedido de revisão' }, 400);
  const { variante, ficha } = await contextoRevisao(c.env, revisao);
  const agora = new Date().toISOString();
  const [resRev] = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE orcamento_revisoes SET status = 'revisao_pedida', motivo_revisao = ?,
         revisao_pedida_por = ?, revisao_pedida_em = ?, atualizado_em = ? WHERE id = ? AND status = 'publicada'`,
    ).bind(motivo, u.email, agora, agora, revisao.id),
    ...(variante ? [c.env.DB.prepare(
      `UPDATE solicitacoes_orcamento SET status = 'revisao_pedida', atualizado_em = ?
        WHERE id = ? AND EXISTS (SELECT 1 FROM orcamento_revisoes WHERE id = ? AND status = 'revisao_pedida' AND atualizado_em = ?)`,
    ).bind(agora, variante.solicitacao_id, revisao.id, agora)] : []),
  ]);
  if (resRev.meta.changes === 0) return c.json({ erro: 'revisão não está mais publicada' }, 409);
  await registrarEvento(c.env.DB, u, {
    tipo: 'orcamento.revisao_pedida', entidade: 'ficha', entidadeId: ficha?.id ?? revisao.id,
    titulo: `Revisão pedida na ${rotuloRevisao(revisao.numero)}`,
    mensagem: `${u.nome} pediu revisão${ficha?.codigo ? ` da obra ${ficha.codigo}` : ''}: ${motivo}`,
    link: ficha ? `/#obra/${ficha.id}/orcamento` : '/#lista',
    destinatarios: ['engenheiro'],
  });
  return c.json({ ok: true, status: 'revisao_pedida', motivo });
});

/** Aprovação interna do diretor: aprova UMA variante; as demais ficam registradas. */
orcamento.post('/orcamento/revisoes/:id/aprovar-interna', exigirPermissao('orcamento.aprovar_interno'), async (c) => {
  const u = c.get('usuario');
  if (u.ator_tipo === 'agente') return c.json({ erro: 'confirmação humana necessária para aprovar' }, 403);
  if (!ehDiretor(u)) return c.json({ erro: 'quem aprova internamente é o diretor' }, 403);
  const revisao = await carregarRevisao(c.env, c.req.param('id'));
  if (!revisao) return c.json({ erro: 'revisão não encontrada' }, 404);
  const pode = podeAcaoRevisao(revisao.status, 'aprovar_interna');
  if (!pode.ok) return c.json({ erro: pode.erro }, 409);
  const { variante, ficha } = await contextoRevisao(c.env, revisao);
  const agora = new Date().toISOString();
  const [resRev] = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE orcamento_revisoes SET status = 'aprovada_interna', aprovada_interna_por = ?,
         aprovada_interna_em = ?, atualizado_em = ? WHERE id = ? AND status = 'publicada'`,
    ).bind(u.email, agora, agora, revisao.id),
    ...(variante ? [
      c.env.DB.prepare(
        `UPDATE orcamento_variantes SET status = 'aprovada', atualizado_em = ?
          WHERE id = ? AND EXISTS (SELECT 1 FROM orcamento_revisoes WHERE id = ? AND status = 'aprovada_interna' AND atualizado_em = ?)`,
      ).bind(agora, variante.id, revisao.id, agora),
      c.env.DB.prepare(
        `UPDATE orcamento_variantes SET status = 'nao_escolhida', atualizado_em = ?
          WHERE solicitacao_id = ? AND id != ? AND status = 'ativa'
            AND EXISTS (SELECT 1 FROM orcamento_revisoes WHERE id = ? AND status = 'aprovada_interna' AND atualizado_em = ?)`,
      ).bind(agora, variante.solicitacao_id, variante.id, revisao.id, agora),
      c.env.DB.prepare(
        `UPDATE solicitacoes_orcamento SET status = 'aprovada_interna', atualizado_em = ?
          WHERE id = ? AND EXISTS (SELECT 1 FROM orcamento_revisoes WHERE id = ? AND status = 'aprovada_interna' AND atualizado_em = ?)`,
      ).bind(agora, variante.solicitacao_id, revisao.id, agora),
    ] : []),
  ]);
  if (resRev.meta.changes === 0) return c.json({ erro: 'revisão não está mais publicada' }, 409);
  await registrarEvento(c.env.DB, u, {
    tipo: 'orcamento.aprovado_interno', entidade: 'ficha', entidadeId: ficha?.id ?? revisao.id,
    titulo: 'Orçamento aprovado internamente',
    mensagem: `${u.nome} aprovou a ${rotuloRevisao(revisao.numero)} da variante "${variante?.nome ?? ''}"${ficha?.codigo ? ` da obra ${ficha.codigo}` : ''}. Falta o aceite do cliente.`,
    link: ficha ? `/#obra/${ficha.id}/orcamento` : '/#lista',
    destinatarios: ['engenheiro', 'diretor'],
  });
  return c.json({ ok: true, status: 'aprovada_interna', aprovada_interna_em: agora });
});

/** Aceite do cliente: registro à parte, depois da aprovação interna. */
orcamento.post('/orcamento/revisoes/:id/aceite-cliente', exigirPermissao('orcamento.aceite_registrar'), async (c) => {
  const u = c.get('usuario');
  if (u.ator_tipo === 'agente') return c.json({ erro: 'confirmação humana necessária para registrar aceite' }, 403);
  const revisao = await carregarRevisao(c.env, c.req.param('id'));
  if (!revisao) return c.json({ erro: 'revisão não encontrada' }, 404);
  const pode = podeAcaoRevisao(revisao.status, 'registrar_aceite');
  if (!pode.ok) return c.json({ erro: pode.erro }, 409);
  const corpo = (await c.req.json().catch(() => ({}))) as { observacao?: unknown };
  const { variante, ficha } = await contextoRevisao(c.env, revisao);
  const agora = new Date().toISOString();
  const [resRev] = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE orcamento_revisoes SET status = 'aceita_cliente', aceite_cliente_por = ?,
         aceite_cliente_em = ?, aceite_cliente_obs = ?, atualizado_em = ?
       WHERE id = ? AND status = 'aprovada_interna'`,
    ).bind(u.email, agora, String(corpo.observacao ?? '').trim().slice(0, 1000) || null, agora, revisao.id),
    ...(variante ? [c.env.DB.prepare(
      `UPDATE solicitacoes_orcamento SET status = 'aceita_cliente', atualizado_em = ?
        WHERE id = ? AND EXISTS (SELECT 1 FROM orcamento_revisoes WHERE id = ? AND status = 'aceita_cliente' AND atualizado_em = ?)`,
    ).bind(agora, variante.solicitacao_id, revisao.id, agora)] : []),
  ]);
  if (resRev.meta.changes === 0) return c.json({ erro: 'revisão não está mais aguardando aceite do cliente' }, 409);
  await registrarEvento(c.env.DB, u, {
    tipo: 'orcamento.aceite_cliente', entidade: 'ficha', entidadeId: ficha?.id ?? revisao.id,
    titulo: 'Cliente aceitou o orçamento',
    mensagem: `Aceite do cliente registrado por ${u.nome}${ficha?.codigo ? ` na obra ${ficha.codigo}` : ''} (${rotuloRevisao(revisao.numero)}, variante "${variante?.nome ?? ''}").`,
    link: ficha ? `/#obra/${ficha.id}/orcamento` : '/#lista',
    destinatarios: ['diretor', 'engenheiro'],
  });
  return c.json({ ok: true, status: 'aceita_cliente', aceite_cliente_em: agora });
});

/** Desconto: registro comercial sobre a revisão aprovada, sem gerar revisão. */
orcamento.post('/orcamento/revisoes/:id/desconto', exigirPermissao('orcamento.desconto'), async (c) => {
  const u = c.get('usuario');
  if (u.ator_tipo === 'agente') return c.json({ erro: 'confirmação humana necessária para desconto' }, 403);
  const revisao = await carregarRevisao(c.env, c.req.param('id'));
  if (!revisao) return c.json({ erro: 'revisão não encontrada' }, 404);
  const pode = podeAcaoRevisao(revisao.status, 'desconto');
  if (!pode.ok) return c.json({ erro: pode.erro }, 409);
  const corpo = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const calculo = calcularDesconto(revisao.valor_centavos ?? 0, corpo);
  if (!calculo.ok) return c.json({ erro: calculo.erro }, 400);
  const id = crypto.randomUUID();
  const agora = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO descontos_comerciais (id, revisao_id, tipo, percentual, valor_desconto_centavos,
       valor_final_centavos, motivo, registrado_por, criado_em)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, revisao.id, calculo.tipo, calculo.percentual, calculo.desconto_centavos,
      calculo.final_centavos, String(corpo?.motivo ?? '').trim().slice(0, 1000), u.email, agora)
    .run();
  const { ficha } = await contextoRevisao(c.env, revisao);
  await registrarAuditoria(c.env.DB, u, 'orcamento.desconto', 'orcamento_revisao', revisao.id, calculo);
  await registrarEvento(c.env.DB, u, {
    tipo: 'orcamento.desconto', entidade: 'ficha', entidadeId: ficha?.id ?? revisao.id,
    titulo: 'Desconto registrado',
    mensagem: `${u.nome} registrou desconto na ${rotuloRevisao(revisao.numero)}${ficha?.codigo ? ` da obra ${ficha.codigo}` : ''}. A revisão continua a mesma; desconto é registro comercial.`,
    link: ficha ? `/#obra/${ficha.id}/orcamento` : '/#lista',
    destinatarios: ['diretor', 'engenheiro'],
  });
  return c.json({ id, ...calculo, revisao_status: revisao.status }, 201);
});

/** Mudança de item (acréscimo/decréscimo): gera a revisão seguinte em rascunho. */
orcamento.post('/orcamento/revisoes/:id/nova-revisao', exigirPermissao('orcamento.elaborar'), async (c) => {
  const u = c.get('usuario');
  const revisao = await carregarRevisao(c.env, c.req.param('id'));
  if (!revisao) return c.json({ erro: 'revisão não encontrada' }, 404);
  const pode = podeAcaoRevisao(revisao.status, 'nova_revisao');
  if (!pode.ok) return c.json({ erro: pode.erro }, 409);
  const corpo = (await c.req.json().catch(() => null)) as { mudanca_item?: unknown } | null;
  const mudanca = String(corpo?.mudanca_item ?? '').trim().slice(0, 1000);
  if (!mudanca) return c.json({ erro: 'descreva a mudança de item que gera a revisão nova' }, 400);
  const rascunho = await c.env.DB.prepare(
    "SELECT id, numero FROM orcamento_revisoes WHERE variante_id = ? AND status = 'rascunho' LIMIT 1",
  )
    .bind(revisao.variante_id)
    .first<{ id: string; numero: number }>();
  if (rascunho) return c.json({ erro: `já existe ${rotuloRevisao(rascunho.numero)} em rascunho` }, 409);
  const maxRow = await c.env.DB.prepare(
    'SELECT MAX(numero) AS max_num FROM orcamento_revisoes WHERE variante_id = ?',
  )
    .bind(revisao.variante_id)
    .first<{ max_num: number | null }>();
  const numero = (maxRow?.max_num ?? revisao.numero) + 1;
  const id = crypto.randomUUID();
  const agora = new Date().toISOString();
  const { variante, ficha } = await contextoRevisao(c.env, revisao);
  const [resIns] = await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO orcamento_revisoes (id, variante_id, numero, status, valor_centavos, area_m2, prazo_dias,
         condicoes, resumo, mudanca_item, criado_por, criado_em, atualizado_em)
       SELECT ?, ?, ?, 'rascunho', ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE NOT EXISTS (SELECT 1 FROM orcamento_revisoes WHERE variante_id = ? AND status = 'rascunho')`,
    ).bind(id, revisao.variante_id, numero, revisao.valor_centavos, revisao.area_m2, revisao.prazo_dias,
      revisao.condicoes, revisao.resumo, mudanca, u.email, agora, agora, revisao.variante_id),
    ...(variante ? [
      // Item mudou depois de aprovado: volta ao ciclo de aprovação.
      c.env.DB.prepare(
        `UPDATE orcamento_variantes SET status = 'ativa', atualizado_em = ?
          WHERE id = ? AND status = 'aprovada' AND EXISTS (SELECT 1 FROM orcamento_revisoes WHERE id = ?)`,
      ).bind(agora, variante.id, id),
      c.env.DB.prepare(
        `UPDATE solicitacoes_orcamento SET status = 'em_elaboracao', atualizado_em = ?
          WHERE id = ? AND EXISTS (SELECT 1 FROM orcamento_revisoes WHERE id = ?)`,
      ).bind(agora, variante.solicitacao_id, id),
    ] : []),
  ]);
  if (resIns.meta.changes === 0) {
    return c.json({ erro: 'já existe revisão em rascunho para esta variante' }, 409);
  }
  await registrarEvento(c.env.DB, u, {
    tipo: 'orcamento.nova_revisao', entidade: 'ficha', entidadeId: ficha?.id ?? revisao.id,
    titulo: `${rotuloRevisao(numero)} em elaboração`,
    mensagem: `Mudança de item gerou a ${rotuloRevisao(numero)}${ficha?.codigo ? ` da obra ${ficha.codigo}` : ''}: ${mudanca}`,
    link: ficha ? `/#obra/${ficha.id}/orcamento` : '/#lista',
    destinatarios: ['diretor', 'engenheiro'],
  });
  return c.json({ id, numero, rotulo: rotuloRevisao(numero), status: 'rascunho' }, 201);
});
