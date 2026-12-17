import { Hono, type MiddlewareHandler } from 'hono';
import { registrarAuditoria } from './auditoria';
import {
  calcularDistancia, calcularOrcamentoMotor, conferirQuantitativos, dadosFichaMotor,
  embutirAcrescimoSimplificado, gerarMemorialCalculo, INSUMOS_PADRAO, itensPublicos, MODELO_PRECOS, naoIncluiDoEscopo,
  normalizarComposicao, pesoPecasToneladas, pesoTransportavelDetalhe, resumoPublico, validarEntradaDistancia, validarInsumos,
  validarQuantitativos,
  UNIDADES, type InsumosMotor, type ItemCalculado, type ItemQuantitativo, type PrecoTabela, type Quantitativos, type Unidade,
} from './motor-calculo';
import { TEXTOS_V1, validarInterruptores, validarTextos, type TextosBiblioteca } from './motor-textos';
import { aplicarSugestoesModelo, gerarSugestoesModelo, type SugestaoModelo } from './modelo-sugestoes';
import { rotuloDocumento } from './cliente-dados';
import { gerarPlanilhaImpressaHtml, gerarPlanilhaValorPdf, gerarPlanilhaValorXlsx, nomeArquivoPlanilha, type CabecalhoPlanilha } from './motor-planilha';
import { carregarFicha, dadosDaFicha } from './obra-base';
import { registrarVisualizacaoDiretor, rotuloRevisao, semMensagemFreteEmbutido } from './orcamento';
import type { Env, Usuario } from './types';

// Motor interno de orçamento: ferramenta do engenheiro (Theophanes).
// Fronteira dura: diretor, cliente, encarregado, vendedor, financeiro e o
// agente de IA NUNCA veem tabela, faixas, composições, custos ou memória.
// Não basta a permissão: a função também é conferida, para administrador
// não se conceder acesso pelo painel. Diretor só recebe a planilha com
// valor/resumo da revisão, pelas rotas públicas do orçamento.

type Ctx = { Bindings: Env; Variables: { usuario: Usuario } };

export const podeUsarMotor = (u: Usuario): boolean =>
  u.ator_tipo === 'usuario'
  && (u.perfil === 'engenheiro' || u.perfil === 'desenvolvedor')
  && u.permissoes.includes('orcamento.motor');

const exigirMotor: MiddlewareHandler<Ctx> = async (c, next) => {
  if (!podeUsarMotor(c.get('usuario'))) {
    return c.json({ erro: 'motor de orçamento é ferramenta interna do engenheiro', permissao: 'orcamento.motor' }, 403);
  }
  await next();
};

export const motor = new Hono<Ctx>();
motor.use('/motor/*', exigirMotor);
motor.use('/obras/:fichaId/motor/*', exigirMotor);

// ---------- Tabela de preços interna versionada ----------
interface TabelaLinha {
  id: string; nome: string; regiao: string; ano: number; versao: number;
  status: string; criado_por: string; criado_em: string;
}

async function precosDaTabela(env: Env, tabelaId: string): Promise<PrecoTabela[]> {
  const { results } = await env.DB.prepare(
    'SELECT codigo, descricao, secao, unidade, preco_min_centavos, preco_max_centavos, preco_padrao_centavos, ordem FROM motor_precos WHERE tabela_id = ? ORDER BY ordem',
  ).bind(tabelaId).all<PrecoTabela>();
  return results;
}

motor.get('/motor/tabelas', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM motor_tabelas_preco ORDER BY ano DESC, versao DESC, criado_em DESC LIMIT 100',
  ).all<TabelaLinha>();
  return c.json({ tabelas: results });
});

motor.post('/motor/tabelas', async (c) => {
  const u = c.get('usuario');
  const corpo = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const nome = String(corpo?.nome ?? '').trim().slice(0, 120);
  const regiao = String(corpo?.regiao ?? '').trim().slice(0, 80);
  const ano = Number(corpo?.ano ?? new Date().getFullYear());
  if (!nome || !Number.isInteger(ano) || ano < 2020 || ano > 2100) {
    return c.json({ erro: 'informe nome e ano da tabela (ex.: Padrão Eunápolis 2026)' }, 400);
  }
  const id = crypto.randomUUID();
  const agora = new Date().toISOString();
  await c.env.DB.prepare(
    'INSERT INTO motor_tabelas_preco (id, nome, regiao, ano, versao, status, criado_por, criado_em) VALUES (?, ?, ?, ?, 1, ?, ?, ?)',
  ).bind(id, nome, regiao, ano, 'ativa', u.email, agora).run();
  for (const modelo of MODELO_PRECOS) {
    await c.env.DB.prepare(
      `INSERT INTO motor_precos (id, tabela_id, codigo, descricao, secao, unidade,
         preco_min_centavos, preco_max_centavos, preco_padrao_centavos, ordem)
       VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, ?)`,
    ).bind(crypto.randomUUID(), id, modelo.codigo, modelo.descricao, modelo.secao, modelo.unidade, modelo.ordem).run();
  }
  await registrarAuditoria(c.env.DB, u, 'motor.tabela_criada', 'motor_tabela', id, { nome, regiao, ano });
  return c.json({ id, nome, regiao, ano, versao: 1, precos: await precosDaTabela(c.env, id) }, 201);
});

motor.get('/motor/tabelas/:id', async (c) => {
  const tabela = await c.env.DB.prepare('SELECT * FROM motor_tabelas_preco WHERE id = ?')
    .bind(c.req.param('id')).first<TabelaLinha>();
  if (!tabela) return c.json({ erro: 'tabela não encontrada' }, 404);
  return c.json({ tabela, precos: await precosDaTabela(c.env, tabela.id) });
});

/** Voltar a usar versão antiga: cria versão nova copiando os preços dela.
 * Nada é apagado nem reativado no lugar; o histórico inteiro continua. */
motor.post('/motor/tabelas/:id/restaurar', async (c) => {
  const u = c.get('usuario');
  const origem = await c.env.DB.prepare('SELECT * FROM motor_tabelas_preco WHERE id = ?')
    .bind(c.req.param('id')).first<TabelaLinha>();
  if (!origem) return c.json({ erro: 'tabela não encontrada' }, 404);
  if (origem.status === 'ativa') return c.json({ erro: 'esta já é a tabela padrão atual' }, 409);
  const maior = await c.env.DB.prepare(
    'SELECT MAX(versao) AS versao FROM motor_tabelas_preco WHERE nome = ? AND regiao = ? AND ano = ?',
  ).bind(origem.nome, origem.regiao, origem.ano).first<{ versao: number }>();
  const versao = (maior?.versao ?? origem.versao) + 1;
  const id = crypto.randomUUID();
  const agora = new Date().toISOString();
  await c.env.DB.prepare("UPDATE motor_tabelas_preco SET status = 'arquivada' WHERE status = 'ativa'").run();
  await c.env.DB.prepare(
    'INSERT INTO motor_tabelas_preco (id, nome, regiao, ano, versao, status, criado_por, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(id, origem.nome, origem.regiao, origem.ano, versao, 'ativa', u.email, agora).run();
  for (const preco of await precosDaTabela(c.env, origem.id)) {
    await c.env.DB.prepare(
      `INSERT INTO motor_precos (id, tabela_id, codigo, descricao, secao, unidade,
         preco_min_centavos, preco_max_centavos, preco_padrao_centavos, ordem)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(crypto.randomUUID(), id, preco.codigo, preco.descricao, preco.secao, preco.unidade,
      preco.preco_min_centavos, preco.preco_max_centavos, preco.preco_padrao_centavos, preco.ordem).run();
  }
  await registrarAuditoria(c.env.DB, u, 'motor.tabela_restaurada', 'motor_tabela', id,
    { de: origem.id, versao_origem: origem.versao, versao });
  return c.json({ id, versao, restaurada_de: origem.id, versao_origem: origem.versao,
    precos: await precosDaTabela(c.env, id) }, 201);
});

/** Editar preço gera VERSÃO NOVA da tabela; a antiga fica para rastrear
 * qual tabela precificou cada orçamento. */
motor.put('/motor/tabelas/:id/precos', async (c) => {
  const u = c.get('usuario');
  const tabela = await c.env.DB.prepare('SELECT * FROM motor_tabelas_preco WHERE id = ?')
    .bind(c.req.param('id')).first<TabelaLinha>();
  if (!tabela) return c.json({ erro: 'tabela não encontrada' }, 404);
  const corpo = (await c.req.json().catch(() => null)) as { precos?: unknown } | null;
  if (!Array.isArray(corpo?.precos)) return c.json({ erro: 'informe os preços' }, 400);
  const atuais = new Map((await precosDaTabela(c.env, tabela.id)).map((p) => [p.codigo, p]));
  const centavos = (v: unknown): number | null => {
    const n = Number(v);
    return Number.isInteger(n) && n >= 0 && n <= 100_000_000 ? n : null;
  };
  const novos: PrecoTabela[] = [];
  for (const bruto of corpo.precos.slice(0, 200)) {
    const b = (bruto ?? {}) as Record<string, unknown>;
    const base = atuais.get(String(b.codigo ?? ''));
    if (!base) continue;
    const min = centavos(b.preco_min_centavos ?? base.preco_min_centavos);
    const max = centavos(b.preco_max_centavos ?? base.preco_max_centavos);
    const padrao = centavos(b.preco_padrao_centavos ?? base.preco_padrao_centavos);
    if (min == null || max == null || padrao == null) return c.json({ erro: `preço inválido em ${base.codigo}` }, 400);
    if (max > 0 && min > max) return c.json({ erro: `faixa invertida em ${base.codigo}` }, 400);
    novos.push({
      ...base,
      descricao: String(b.descricao ?? base.descricao).trim().slice(0, 200) || base.descricao,
      preco_min_centavos: min, preco_max_centavos: max, preco_padrao_centavos: padrao,
    });
  }
  const id = crypto.randomUUID();
  const agora = new Date().toISOString();
  await c.env.DB.prepare(
    'INSERT INTO motor_tabelas_preco (id, nome, regiao, ano, versao, status, criado_por, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(id, tabela.nome, tabela.regiao, tabela.ano, tabela.versao + 1, 'ativa', u.email, agora).run();
  for (const p of novos.length ? novos : [...atuais.values()]) {
    await c.env.DB.prepare(
      `INSERT INTO motor_precos (id, tabela_id, codigo, descricao, secao, unidade,
         preco_min_centavos, preco_max_centavos, preco_padrao_centavos, ordem)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(crypto.randomUUID(), id, p.codigo, p.descricao, p.secao, p.unidade,
      p.preco_min_centavos, p.preco_max_centavos, p.preco_padrao_centavos, p.ordem).run();
  }
  await c.env.DB.prepare("UPDATE motor_tabelas_preco SET status = 'arquivada' WHERE id = ?").bind(tabela.id).run();
  await registrarAuditoria(c.env.DB, u, 'motor.tabela_nova_versao', 'motor_tabela', id, { de: tabela.id, versao: tabela.versao + 1 });
  return c.json({ id, versao: tabela.versao + 1, precos: await precosDaTabela(c.env, id) }, 201);
});

// ---------- Insumos e biblioteca de textos (só engenheiro) ----------
async function executarLote(env: Env, comandos: any[]): Promise<void> {
  if (typeof (env.DB as any).batch === 'function') { await (env.DB as any).batch(comandos); return; }
  for (const comando of comandos) await comando.run();
}

async function insumosAtuais(env: Env): Promise<{ id: string | null; versao: number; insumos: InsumosMotor }> {
  const linha = await env.DB.prepare(
    "SELECT id, versao, valores FROM motor_insumos WHERE status = 'ativa' ORDER BY versao DESC LIMIT 1",
  ).first<{ id: string; versao: number; valores: string }>().catch(() => null);
  if (!linha) return { id: null, versao: 0, insumos: INSUMOS_PADRAO };
  return { id: linha.id, versao: linha.versao, insumos: validarInsumos(JSON.parse(linha.valores || '{}')) };
}

motor.get('/motor/insumos', async (c) => c.json(await insumosAtuais(c.env)));

motor.get('/motor/insumos/historico', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT id, versao, valores, status, criado_por, criado_em FROM motor_insumos ORDER BY versao DESC LIMIT 100',
  ).all<any>().catch(() => ({ results: [] as any[] }));
  return c.json({ versoes: results.map((r) => ({ ...r, insumos: validarInsumos(JSON.parse(r.valores || '{}')), valores: undefined })) });
});

motor.post('/motor/insumos/:id/restaurar', async (c) => {
  const u = c.get('usuario');
  const origem = await c.env.DB.prepare('SELECT * FROM motor_insumos WHERE id = ?')
    .bind(c.req.param('id')).first<any>().catch(() => null);
  if (!origem) return c.json({ erro: 'versão de insumos não encontrada' }, 404);
  if (origem.status === 'ativa') return c.json({ erro: 'esta já é a versão atual dos insumos' }, 409);
  const atual = await insumosAtuais(c.env);
  const versao = atual.versao + 1;
  const id = crypto.randomUUID();
  await executarLote(c.env, [
    c.env.DB.prepare("UPDATE motor_insumos SET status = 'arquivada' WHERE status = 'ativa'"),
    c.env.DB.prepare(
      "INSERT INTO motor_insumos (id, versao, valores, status, criado_por, criado_em) VALUES (?, ?, ?, 'ativa', ?, ?)",
    ).bind(id, versao, origem.valores, u.email, new Date().toISOString()),
  ]);
  await registrarAuditoria(c.env.DB, u, 'motor.insumos_restaurados', 'motor_insumos', id,
    { de: origem.id, versao_origem: origem.versao, versao });
  return c.json({ id, versao, versao_origem: origem.versao, insumos: validarInsumos(JSON.parse(origem.valores || '{}')) }, 201);
});

motor.put('/motor/insumos', async (c) => {
  const u = c.get('usuario');
  const corpo = await c.req.json().catch(() => null);
  const atual = await insumosAtuais(c.env);
  const insumos = validarInsumos((corpo as any)?.insumos ?? corpo, atual.insumos);
  const versao = atual.versao + 1;
  const id = crypto.randomUUID();
  await executarLote(c.env, [
    c.env.DB.prepare("UPDATE motor_insumos SET status = 'arquivada' WHERE status = 'ativa'"),
    c.env.DB.prepare(
      "INSERT INTO motor_insumos (id, versao, valores, status, criado_por, criado_em) VALUES (?, ?, ?, 'ativa', ?, ?)",
    ).bind(id, versao, JSON.stringify(insumos), u.email, new Date().toISOString()),
  ]);
  await registrarAuditoria(c.env.DB, u, 'motor.insumos_nova_versao', 'motor_insumos', id, { versao });
  return c.json({ id, versao, insumos }, 201);
});

async function textosAtuais(env: Env): Promise<{ id: string | null; versao: number; textos: TextosBiblioteca }> {
  const linha = await env.DB.prepare(
    "SELECT id, versao, textos FROM motor_textos WHERE status = 'ativa' ORDER BY versao DESC LIMIT 1",
  ).first<{ id: string; versao: number; textos: string }>().catch(() => null);
  if (!linha) return { id: null, versao: 1, textos: TEXTOS_V1 };
  return { id: linha.id, versao: linha.versao, textos: validarTextos(JSON.parse(linha.textos || '{}')) };
}

motor.get('/motor/textos', async (c) => c.json(await textosAtuais(c.env)));

motor.get('/motor/textos/historico', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT id, versao, textos, status, criado_por, criado_em FROM motor_textos ORDER BY versao DESC LIMIT 100',
  ).all<any>().catch(() => ({ results: [] as any[] }));
  return c.json({ versoes: results.map((r) => ({ ...r, textos: validarTextos(JSON.parse(r.textos || '{}')) })) });
});

motor.post('/motor/textos/:id/restaurar', async (c) => {
  const u = c.get('usuario');
  const origem = await c.env.DB.prepare('SELECT * FROM motor_textos WHERE id = ?')
    .bind(c.req.param('id')).first<any>().catch(() => null);
  if (!origem) return c.json({ erro: 'versão de textos não encontrada' }, 404);
  if (origem.status === 'ativa') return c.json({ erro: 'esta já é a versão atual dos textos' }, 409);
  const atual = await textosAtuais(c.env);
  const versao = atual.versao + 1;
  const id = crypto.randomUUID();
  await executarLote(c.env, [
    c.env.DB.prepare("UPDATE motor_textos SET status = 'arquivada' WHERE status = 'ativa'"),
    c.env.DB.prepare(
      "INSERT INTO motor_textos (id, versao, textos, status, criado_por, criado_em) VALUES (?, ?, ?, 'ativa', ?, ?)",
    ).bind(id, versao, origem.textos, u.email, new Date().toISOString()),
  ]);
  await registrarAuditoria(c.env.DB, u, 'motor.textos_restaurados', 'motor_textos', id,
    { de: origem.id, versao_origem: origem.versao, versao });
  return c.json({ id, versao, versao_origem: origem.versao, textos: validarTextos(JSON.parse(origem.textos || '{}')) }, 201);
});

motor.put('/motor/textos', async (c) => {
  const u = c.get('usuario');
  const corpo = await c.req.json().catch(() => null);
  const atual = await textosAtuais(c.env);
  const textos = validarTextos((corpo as any)?.textos ?? corpo, atual.textos);
  const versao = atual.versao + 1;
  const id = crypto.randomUUID();
  await executarLote(c.env, [
    c.env.DB.prepare("UPDATE motor_textos SET status = 'arquivada' WHERE status = 'ativa'"),
    c.env.DB.prepare(
      "INSERT INTO motor_textos (id, versao, textos, status, criado_por, criado_em) VALUES (?, ?, ?, 'ativa', ?, ?)",
    ).bind(id, versao, JSON.stringify(textos), u.email, new Date().toISOString()),
  ]);
  await registrarAuditoria(c.env.DB, u, 'motor.textos_nova_versao', 'motor_textos', id, { versao });
  return c.json({ id, versao, textos }, 201);
});

// ---------- Catálogo de itens especiais + composições (só engenheiro) ----------
// Itens especiais recorrentes (muro de arrimo, estaca, secador...) num
// cadastro dele; composições são a base futura do OrçaObra, hoje cadastro
// manual vazio e honesto, sem integração fingida.
const unidadeValida = (v: unknown): Unidade =>
  UNIDADES.includes(v as Unidade) ? (v as Unidade) : 'vb';
const centavosValidos = (v: unknown): number => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 1_000_000_000 ? n : 0;
};

motor.get('/motor/itens-especiais', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT id, descricao, unidade, preco_centavos, secao, ativo, criado_em, atualizado_em FROM motor_itens_especiais WHERE ativo = 1 ORDER BY descricao',
  ).all<any>().catch(() => ({ results: [] as any[] }));
  return c.json({ itens: results });
});

motor.post('/motor/itens-especiais', async (c) => {
  const u = c.get('usuario');
  const corpo = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const descricao = String(corpo?.descricao ?? '').trim().slice(0, 200);
  if (!descricao) return c.json({ erro: 'informe a descrição do item especial' }, 400);
  const id = crypto.randomUUID();
  const agora = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO motor_itens_especiais (id, descricao, unidade, preco_centavos, secao, ativo, criado_por, criado_em, atualizado_em)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`,
  ).bind(id, descricao, unidadeValida(corpo?.unidade), centavosValidos(corpo?.preco_centavos),
    String(corpo?.secao ?? '').trim().slice(0, 80) || 'SERVIÇOS ADICIONAIS/OBRAS CIVIS',
    u.email, agora, agora).run();
  await registrarAuditoria(c.env.DB, u, 'motor.item_especial_criado', 'motor_item_especial', id, { descricao });
  return c.json({ id, descricao }, 201);
});

motor.put('/motor/itens-especiais/:id', async (c) => {
  const u = c.get('usuario');
  const corpo = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const descricao = String(corpo?.descricao ?? '').trim().slice(0, 200);
  if (!descricao) return c.json({ erro: 'informe a descrição do item especial' }, 400);
  const r = await c.env.DB.prepare(
    `UPDATE motor_itens_especiais SET descricao = ?, unidade = ?, preco_centavos = ?,
       secao = ?, atualizado_em = ? WHERE id = ? AND ativo = 1`,
  ).bind(descricao, unidadeValida(corpo?.unidade), centavosValidos(corpo?.preco_centavos),
    String(corpo?.secao ?? '').trim().slice(0, 80) || 'SERVIÇOS ADICIONAIS/OBRAS CIVIS',
    new Date().toISOString(), c.req.param('id')).run() as any;
  if (!r?.meta?.changes) return c.json({ erro: 'item especial não encontrado' }, 404);
  await registrarAuditoria(c.env.DB, u, 'motor.item_especial_editado', 'motor_item_especial', c.req.param('id'), { descricao });
  return c.json({ ok: true });
});

motor.delete('/motor/itens-especiais/:id', async (c) => {
  const u = c.get('usuario');
  const r = await c.env.DB.prepare(
    'UPDATE motor_itens_especiais SET ativo = 0, atualizado_em = ? WHERE id = ? AND ativo = 1',
  ).bind(new Date().toISOString(), c.req.param('id')).run() as any;
  if (!r?.meta?.changes) return c.json({ erro: 'item especial não encontrado' }, 404);
  await registrarAuditoria(c.env.DB, u, 'motor.item_especial_arquivado', 'motor_item_especial', c.req.param('id'), {});
  return c.json({ ok: true });
});

motor.get('/motor/composicoes', async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT id, codigo, descricao, unidade, fonte, status, criado_em, atualizado_em FROM motor_composicoes WHERE status = 'ativa' ORDER BY descricao",
  ).all<any>().catch(() => ({ results: [] as any[] }));
  const composicoes = [];
  for (const comp of results) {
    const { results: itens } = await c.env.DB.prepare(
      'SELECT id, descricao, unidade, quantidade, preco_centavos, ordem FROM motor_composicao_itens WHERE composicao_id = ? ORDER BY ordem',
    ).bind(comp.id).all<any>().catch(() => ({ results: [] as any[] }));
    composicoes.push({
      ...comp, itens,
      total_centavos: itens.reduce((soma: number, i: any) => soma + Math.round(i.quantidade * i.preco_centavos), 0),
    });
  }
  return c.json({
    composicoes,
    integracao_orcaobra: false,
    aviso: 'Base de composições para o futuro OrçaObra. Hoje é cadastro manual; nenhuma integração está ligada.',
  });
});

motor.post('/motor/composicoes', async (c) => {
  const u = c.get('usuario');
  const corpo = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const descricao = String(corpo?.descricao ?? '').trim().slice(0, 200);
  if (!descricao) return c.json({ erro: 'informe a descrição da composição' }, 400);
  const id = crypto.randomUUID();
  const agora = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO motor_composicoes (id, codigo, descricao, unidade, fonte, status, criado_por, criado_em, atualizado_em)
     VALUES (?, ?, ?, ?, 'manual', 'ativa', ?, ?, ?)`,
  ).bind(id, String(corpo?.codigo ?? '').trim().slice(0, 60), descricao,
    unidadeValida(corpo?.unidade), u.email, agora, agora).run();
  const itensBrutos = Array.isArray(corpo?.itens) ? corpo.itens.slice(0, 200) : [];
  let ordem = 0;
  for (const bruto of itensBrutos) {
    const b = (bruto ?? {}) as Record<string, unknown>;
    const descItem = String(b.descricao ?? '').trim().slice(0, 200);
    if (!descItem) continue;
    const qtd = Number(b.quantidade);
    await c.env.DB.prepare(
      `INSERT INTO motor_composicao_itens (id, composicao_id, descricao, unidade, quantidade, preco_centavos, ordem)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(crypto.randomUUID(), id, descItem, unidadeValida(b.unidade),
      Number.isFinite(qtd) && qtd > 0 ? qtd : 1, centavosValidos(b.preco_centavos), ordem++).run();
  }
  await registrarAuditoria(c.env.DB, u, 'motor.composicao_criada', 'motor_composicao', id, { descricao, itens: ordem });
  return c.json({ id, descricao, itens: ordem }, 201);
});

/** Simulador de transporte da página Orçamentos: mesma conta do cálculo,
 * sem gravar orçamento. Peso explícito é obrigatório com distância. */
motor.post('/motor/transporte/simular', async (c) => {
  const corpo = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const entrada = validarEntradaDistancia(corpo?.distancia ?? corpo);
  const quantSim = corpo?.quantitativos ? validarQuantitativos(corpo.quantitativos) : null;
  const peso = entrada.pesoPecasT ?? (quantSim ? pesoPecasToneladas(quantSim) : null);
  if (entrada.distanciaKm && entrada.distanciaKm > 0 && !peso) {
    return c.json({
      erro: 'Informe o peso transportável explícito das peças pré-moldadas (Revit) para calcular o transporte. Sapatas/cálices moldados no local não viajam e não estimamos peso por volume.',
      codigo: 'peso_obrigatorio',
    }, 422);
  }
  const { insumos, versao } = await insumosAtuais(c.env);
  return c.json({ distancia: calcularDistancia(entrada, insumos, peso), insumos_versao: versao });
});

// ---------- Quantitativos (Revit ou manual assistido) ----------
motor.post('/obras/:fichaId/motor/quantitativos', async (c) => {
  const u = c.get('usuario');
  const ficha = await carregarFicha(c.env, c.req.param('fichaId'));
  if (!ficha) return c.json({ erro: 'obra não encontrada' }, 404);
  const corpo = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const quantitativos = validarQuantitativos(corpo?.quantitativos ?? corpo);
  if (!quantitativos) return c.json({ erro: 'quantitativos inválidos: envie o JSON do anteprojeto ou preencha as áreas/peças' }, 400);
  const origem = corpo?.origem === 'revit' ? 'revit' : 'manual';
  const dadosFicha = dadosDaFicha(ficha);
  const avisos = conferirQuantitativos(dadosFichaMotor(dadosFicha), quantitativos);
  const id = crypto.randomUUID();
  const agora = new Date().toISOString();
  const varianteId = corpo?.variante_id ? String(corpo.variante_id) : null;
  const revisaoId = corpo?.revisao_id ? String(corpo.revisao_id) : null;
  await c.env.DB.prepare(
    `INSERT INTO motor_quantitativos (id, ficha_id, variante_id, revisao_id, origem, identificacao, itens, avisos, criado_por, criado_em)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id, ficha.id, varianteId, revisaoId,
    origem, JSON.stringify(quantitativos.identificacao), JSON.stringify(quantitativos),
    JSON.stringify(avisos), u.email, agora).run();
  // Interligação: divergência modelo x ficha vira sugestão revisável.
  // Importar nunca sobrescreve a solicitação; só o aceite altera.
  const camposSugeridos = gerarSugestoesModelo(dadosFicha, quantitativos);
  let sugestoesModelo: Record<string, unknown> | null = null;
  if (camposSugeridos.length) {
    const sugestaoId = crypto.randomUUID();
    await c.env.DB.prepare(
      `INSERT INTO motor_sugestoes_modelo
         (id, ficha_id, quantitativo_id, variante_id, revisao_id, campos, decisoes, status, criado_por, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, '{}', 'pendente', ?, ?)`,
    ).bind(sugestaoId, ficha.id, id, varianteId, revisaoId,
      JSON.stringify(camposSugeridos), u.email, agora).run();
    sugestoesModelo = {
      id: sugestaoId, ficha_id: ficha.id, quantitativo_id: id,
      variante_id: varianteId, revisao_id: revisaoId,
      campos: camposSugeridos, decisoes: {}, status: 'pendente', criado_em: agora,
    };
  }
  const pesoDetalhe = pesoTransportavelDetalhe(quantitativos);
  await registrarAuditoria(c.env.DB, u, 'motor.quantitativos', 'ficha', ficha.id,
    { origem, avisos: avisos.length, sugestoes_modelo: camposSugeridos.length,
      peso_transportavel_t: pesoDetalhe.transportavel_t });
  return c.json({
    id, origem, quantitativos, avisos,
    peso_transportavel_t: pesoDetalhe.transportavel_t,
    peso_detalhe: pesoDetalhe,
    sugestoes_modelo: sugestoesModelo,
  }, 201);
});

motor.get('/obras/:fichaId/motor/quantitativos', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT id, variante_id, revisao_id, origem, identificacao, itens, avisos, criado_por, criado_em FROM motor_quantitativos WHERE ficha_id = ? ORDER BY criado_em DESC LIMIT 50',
  ).bind(c.req.param('fichaId')).all<Record<string, unknown>>();
  return c.json({
    quantitativos: results.map((r) => {
      const itens = JSON.parse(String(r.itens || '{}'));
      const validado = validarQuantitativos(itens);
      return {
        ...r,
        identificacao: JSON.parse(String(r.identificacao || '{}')),
        itens,
        avisos: JSON.parse(String(r.avisos || '[]')),
        peso_transportavel_t: validado ? pesoPecasToneladas(validado) : null,
      };
    }),
  });
});

// ---------- Cálculo ----------
interface MotorOrcamentoLinha {
  id: string; ficha_id: string; variante_id: string | null; revisao_id: string | null;
  tabela_id: string | null; quantitativo_id: string | null; itens: string; avisos: string;
  total_centavos: number; area_m2: number | null; prazo_dias: number | null;
  pagamento: string; validade_dias: number; condicoes: string; status: string;
  distancia?: string; interruptores?: string; nao_inclui?: string;
  textos_versao?: number; insumos_snapshot?: string; cabecalho_snapshot?: string | null;
  aplicado_em: string | null; criado_por: string; criado_em: string;
}

motor.post('/obras/:fichaId/motor/calcular', async (c) => {
  const u = c.get('usuario');
  const ficha = await carregarFicha(c.env, c.req.param('fichaId'));
  if (!ficha) return c.json({ erro: 'obra não encontrada' }, 404);
  const corpo = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!corpo) return c.json({ erro: 'corpo inválido' }, 400);

  let quantitativos: Quantitativos | null = null;
  let quantitativoId: string | null = null;
  if (corpo.quantitativo_id) {
    const linha = await c.env.DB.prepare(
      'SELECT id, itens FROM motor_quantitativos WHERE id = ? AND ficha_id = ?',
    ).bind(String(corpo.quantitativo_id), ficha.id).first<{ id: string; itens: string }>();
    if (!linha) return c.json({ erro: 'quantitativo não encontrado nesta obra' }, 404);
    quantitativoId = linha.id;
    quantitativos = validarQuantitativos(JSON.parse(linha.itens));
  } else if (corpo.quantitativos) {
    quantitativos = validarQuantitativos(corpo.quantitativos);
  }
  if (!quantitativos) return c.json({ erro: 'informe quantitativo_id ou quantitativos (JSON do Revit/manual)' }, 400);

  const tabelaId = corpo.tabela_id ? String(corpo.tabela_id) : null;
  let tabela: PrecoTabela[] = [];
  if (tabelaId) {
    const existe = await c.env.DB.prepare('SELECT id FROM motor_tabelas_preco WHERE id = ?').bind(tabelaId).first();
    if (!existe) return c.json({ erro: 'tabela de preços não encontrada' }, 404);
    tabela = await precosDaTabela(c.env, tabelaId);
  }
  const escolhidos: Record<string, number> = {};
  if (corpo.precos_escolhidos && typeof corpo.precos_escolhidos === 'object') {
    for (const [codigo, valor] of Object.entries(corpo.precos_escolhidos as Record<string, unknown>)) {
      const n = Number(valor);
      if (Number.isInteger(n) && n >= 0) escolhidos[codigo] = n;
    }
  }
  const manuaisBrutos = Array.isArray(corpo.itens_manuais) ? corpo.itens_manuais : [];
  const manuais: ItemQuantitativo[] = (validarQuantitativos({ itens: manuaisBrutos })?.itens ?? []);
  // Itens especiais: linha do cadastro resolve descrição/unidade/preço
  // dele; item novo com "adicionar ao cadastro" entra no catálogo.
  for (const item of manuais) {
    if (item.catalogo_id) {
      const catalogo = await c.env.DB.prepare(
        'SELECT descricao, unidade, preco_centavos, secao FROM motor_itens_especiais WHERE id = ? AND ativo = 1',
      ).bind(item.catalogo_id).first<any>().catch(() => null);
      if (!catalogo) return c.json({ erro: `item especial do cadastro não encontrado: ${item.descricao}` }, 404);
      item.descricao = catalogo.descricao;
      item.unidade = catalogo.unidade;
      item.secao = catalogo.secao;
      if (item.preco_centavos == null) item.preco_centavos = catalogo.preco_centavos;
    } else if (item.adicionar_ao_catalogo && item.descricao) {
      const existente = await c.env.DB.prepare(
        'SELECT id FROM motor_itens_especiais WHERE ativo = 1 AND descricao = ? AND unidade = ?',
      ).bind(item.descricao, item.unidade).first<any>().catch(() => null);
      const agoraCatalogo = new Date().toISOString();
      if (existente) {
        await c.env.DB.prepare(
          'UPDATE motor_itens_especiais SET preco_centavos = ?, atualizado_em = ? WHERE id = ?',
        ).bind(item.preco_centavos ?? 0, agoraCatalogo, existente.id).run().catch(() => null);
        item.catalogo_id = existente.id;
      } else {
        const novoId = crypto.randomUUID();
        await c.env.DB.prepare(
          `INSERT INTO motor_itens_especiais (id, descricao, unidade, preco_centavos, secao, ativo, criado_por, criado_em, atualizado_em)
           VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        ).bind(novoId, item.descricao, item.unidade, item.preco_centavos ?? 0,
          item.secao || 'SERVIÇOS ADICIONAIS/OBRAS CIVIS', u.email, agoraCatalogo, agoraCatalogo)
          .run().catch(() => null);
        item.catalogo_id = novoId;
      }
    }
  }
  const dadosFicha = dadosDaFicha(ficha);
  const fichaMotor = dadosFichaMotor(dadosFicha);
  const { insumos } = await insumosAtuais(c.env);
  const entradaDistancia = validarEntradaDistancia(corpo.distancia);
  if (entradaDistancia.distanciaKm == null) {
    const obraDados = (dadosFicha.obra ?? {}) as Record<string, unknown>;
    const km = Number(obraDados.distanciaKm);
    if (Number.isFinite(km) && km > 0) entradaDistancia.distanciaKm = km;
  }
  // Peso transportável obrigatório do Revit para transporte: só peças
  // pré-moldadas. Sapatas/cálices moldados no local ficam fora; sem
  // peso explícito (quantitativos ou manual), distância bloqueia.
  const pesoExplicito = entradaDistancia.pesoPecasT ?? pesoPecasToneladas(quantitativos);
  if (entradaDistancia.distanciaKm && entradaDistancia.distanciaKm > 0 && !pesoExplicito) {
    return c.json({
      erro: 'Informe o peso transportável explícito das peças pré-moldadas (Revit) para calcular com distância/transporte. Sapatas/cálices moldados no local não viajam e não estimamos peso por volume.',
      codigo: 'peso_obrigatorio',
    }, 422);
  }
  const base = calcularOrcamentoMotor(fichaMotor, quantitativos, tabela, escolhidos, manuais, {
    cubCentavosM2: insumos.cubCentavosM2,
    portaoCentavosM2: insumos.portaoCentavosM2,
  });
  // Custo de distância incremental sobre o preço padrão Eunápolis,
  // embutido nos itens; memória fica só aqui (engenheiro).
  // Peso da telha estimado (insumo editável, padrão 8 kg/m²): o Revit
  // ainda não devolve; entra no peso de transporte marcado como estimativa.
  const coberturaM2 = quantitativos.areas.cobertura_m2 ?? quantitativos.areas.projecao_m2 ?? null;
  const pesoTelhaT = coberturaM2 && insumos.pesoTelhaKgM2 > 0
    && quantitativos.peso_telha_incluido !== true
    ? Math.round(coberturaM2 * insumos.pesoTelhaKgM2 / 10) / 100 : 0;
  const entradaComTelha = pesoTelhaT && entradaDistancia.distanciaKm
    ? { ...entradaDistancia, pesoPecasT: (pesoExplicito ?? 0) + pesoTelhaT }
    : entradaDistancia;
  const distancia = calcularDistancia(entradaComTelha, insumos, pesoPecasToneladas(quantitativos));
  if (pesoTelhaT && entradaDistancia.distanciaKm) {
    distancia.pesoTelhaEstimadoT = pesoTelhaT;
    distancia.avisos.push(`Peso da telha estimado em ${String(pesoTelhaT).replace('.', ',')} t (${String(coberturaM2).replace('.', ',')} m² × ${String(insumos.pesoTelhaKgM2).replace('.', ',')} kg/m², insumo editável) somado ao peso transportável das peças pré-moldadas. Sapatas/cálices moldados no local ficam fora.`);
  }
  const itensFinais = normalizarComposicao(embutirAcrescimoSimplificado(
    base.itens, distancia.transporteLiquidoCentavos, distancia.montagemCentavos));
  const totalFinal = itensFinais.reduce((soma, i) => soma + i.total_centavos, 0);
  const secoesMap = new Map<string, number>();
  for (const i of itensFinais) secoesMap.set(i.secao, (secoesMap.get(i.secao) ?? 0) + i.total_centavos);
  const resultado = {
    ...base,
    itens: itensFinais,
    secoes: [...secoesMap.entries()].map(([secao, total_centavos]) => ({ secao, total_centavos })),
    total_centavos: totalFinal,
    avisos: [...new Set([...base.avisos, ...distancia.avisos])],
  };
  const interruptores = validarInterruptores(corpo.interruptores);
  const naoInclui = Array.isArray(corpo.nao_inclui)
    ? corpo.nao_inclui.map((x) => String(x).trim().slice(0, 120)).filter(Boolean).slice(0, 30)
    : naoIncluiDoEscopo(fichaMotor, base.itens,
        typeof dadosFicha.captacaoAgua === 'boolean' ? dadosFicha.captacaoAgua : null);
  const textosInfo = await textosAtuais(c.env);
  const prazo = Number(corpo.prazo_dias);
  const validade = Number(corpo.validade_dias ?? 15);
  const id = crypto.randomUUID();
  const agora = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO motor_orcamentos (id, ficha_id, variante_id, revisao_id, tabela_id, quantitativo_id,
       itens, avisos, total_centavos, area_m2, prazo_dias, pagamento, validade_dias, condicoes,
       status, criado_por, criado_em, atualizado_em,
       distancia, interruptores, nao_inclui, textos_versao, insumos_snapshot)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'rascunho', ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id, ficha.id,
    corpo.variante_id ? String(corpo.variante_id) : null,
    corpo.revisao_id ? String(corpo.revisao_id) : null,
    tabelaId, quantitativoId,
    JSON.stringify(resultado.itens), JSON.stringify(resultado.avisos),
    resultado.total_centavos, resultado.area_m2,
    Number.isInteger(prazo) && prazo > 0 ? prazo : null,
    String(corpo.pagamento ?? '').trim().slice(0, 500),
    Number.isInteger(validade) && validade > 0 && validade <= 365 ? validade : 15,
    String(corpo.condicoes ?? '').trim().slice(0, 2000),
    u.email, agora, agora,
    JSON.stringify({ entrada: entradaDistancia, resultado: distancia }),
    JSON.stringify(interruptores), JSON.stringify(naoInclui),
    textosInfo.versao, JSON.stringify(insumos)).run();
  await registrarAuditoria(c.env.DB, u, 'motor.calculado', 'ficha', ficha.id,
    { total_centavos: resultado.total_centavos, completo: resultado.completo });
  const tabelaUsada = tabelaId
    ? await c.env.DB.prepare('SELECT id, nome, regiao, ano, versao FROM motor_tabelas_preco WHERE id = ?')
        .bind(tabelaId).first<any>()
    : null;
  return c.json({ id, ...resultado, distancia, nao_inclui: naoInclui,
    textos_versao: textosInfo.versao, tabela: tabelaUsada }, 201);
});

motor.get('/obras/:fichaId/motor/orcamentos', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT o.*, t.nome AS tabela_nome, t.regiao AS tabela_regiao,
       t.ano AS tabela_ano, t.versao AS tabela_versao
     FROM motor_orcamentos o LEFT JOIN motor_tabelas_preco t ON t.id = o.tabela_id
     WHERE o.ficha_id = ? ORDER BY o.criado_em DESC LIMIT 50`,
  ).bind(c.req.param('fichaId')).all<any>();
  return c.json({
    orcamentos: results.map((r) => ({
      ...r, itens: JSON.parse(r.itens || '[]'), avisos: JSON.parse(r.avisos || '[]'),
      distancia: JSON.parse(r.distancia || '{}'), interruptores: JSON.parse(r.interruptores || '{}'),
      nao_inclui: JSON.parse(r.nao_inclui || '[]'),
    })),
  });
});

async function cabecalhoDaObra(env: Env, orc: MotorOrcamentoLinha): Promise<CabecalhoPlanilha | null> {
  if (orc.cabecalho_snapshot) {
    try {
      const snapshot = JSON.parse(orc.cabecalho_snapshot) as CabecalhoPlanilha;
      if (snapshot && typeof snapshot === 'object' && snapshot.cliente) return snapshot;
    } catch { /* snapshot ilegível: monta do estado atual */ }
  }
  const ficha = await carregarFicha(env, orc.ficha_id);
  if (!ficha) return null;
  const dados = dadosDaFicha(ficha);
  const motorFicha = dadosFichaMotor(dados);
  const clienteDados = (dados.cliente ?? {}) as Record<string, unknown>;
  const obraDados = (dados.obra ?? {}) as Record<string, unknown>;
  const cliente = clienteDados.nome;
  const insumosSnapshot = validarInsumos(JSON.parse(orc.insumos_snapshot || '{}'));
  const textosLinha = orc.textos_versao
    ? await env.DB.prepare('SELECT textos FROM motor_textos WHERE versao = ? ORDER BY criado_em DESC LIMIT 1')
        .bind(orc.textos_versao).first<{ textos: string }>().catch(() => null)
    : null;
  let varianteNome = 'Galpão';
  let revisaoRotulo = 'Rev. 00';
  if (orc.variante_id) {
    const v = await env.DB.prepare('SELECT nome FROM orcamento_variantes WHERE id = ?')
      .bind(orc.variante_id).first<{ nome: string }>();
    if (v) varianteNome = v.nome;
  }
  if (orc.revisao_id) {
    const r = await env.DB.prepare('SELECT numero FROM orcamento_revisoes WHERE id = ?')
      .bind(orc.revisao_id).first<{ numero: number }>();
    if (r) revisaoRotulo = rotuloRevisao(r.numero);
  }
  return {
    cliente: String(cliente ?? ficha.cliente ?? 'Cliente'),
    documentoRotulo: rotuloDocumento(clienteDados.tipoPessoa, clienteDados.documento),
    telefone: String(clienteDados.telefone ?? '').trim() || null,
    email: String(clienteDados.email ?? '').trim() || null,
    cidade: ficha.cidade,
    uf: String(obraDados.uf ?? '').trim() || null,
    ruaBairro: String(obraDados.ruaBairro ?? '').trim() || null,
    quadraLote: String(obraDados.quadraLote ?? '').trim() || null,
    referencia: String(obraDados.referencia ?? '').trim() || null,
    naoInclui: JSON.parse(orc.nao_inclui || '[]'),
    interruptores: validarInterruptores(JSON.parse(orc.interruptores || '{}')),
    textos: textosLinha ? validarTextos(JSON.parse(textosLinha.textos || '{}')) : TEXTOS_V1,
    textosVersao: orc.textos_versao ?? 1,
    responsavelTecnico: insumosSnapshot.responsavelTecnico,
    creaResponsavel: insumosSnapshot.creaResponsavel,
    codigoObra: ficha.codigo,
    variante: varianteNome,
    revisaoRotulo,
    dataEmissao: orc.aplicado_em ?? orc.criado_em,
    validadeDias: orc.validade_dias,
    largura: motorFicha.largura,
    comprimento: motorFicha.comprimento,
    peDireito: motorFicha.peDireito,
    aguas: motorFicha.aguas,
    inclinacaoPct: motorFicha.inclinacaoPct,
    navesQuantidade: motorFicha.naves.quantidade,
    areaM2: orc.area_m2,
    prazoDias: orc.prazo_dias,
    pagamento: orc.pagamento,
    condicoes: semMensagemFreteEmbutido(orc.condicoes),
  };
}

const carregarMotorOrcamento = (env: Env, id: string): Promise<MotorOrcamentoLinha | null> =>
  env.DB.prepare('SELECT * FROM motor_orcamentos WHERE id = ?').bind(id).first<MotorOrcamentoLinha>();

// ---------- Sugestões do modelo (interligação quantitativos -> ficha) ----------
// Só engenheiro (middleware do motor). Importar não sobrescreve: cada
// divergência espera aceite/recusa campo a campo ou Aceitar tudo.
// Aceitar atualiza ficha/prévia e gera cálculo novo em rascunho para a
// variante, preservando histórico; revisão publicada e planilha do
// diretor ficam congeladas (snapshot do cabeçalho).
interface SugestaoModeloLinha {
  id: string; ficha_id: string; quantitativo_id: string;
  variante_id: string | null; revisao_id: string | null;
  campos: string; decisoes: string; status: string;
  criado_por: string; criado_em: string; revisado_em: string | null;
}

const parseSugestaoModelo = (r: SugestaoModeloLinha) => ({
  ...r,
  campos: JSON.parse(r.campos || '[]') as SugestaoModelo[],
  decisoes: JSON.parse(r.decisoes || '{}') as Record<string, unknown>,
});

async function congelarCabecalhosAplicados(
  env: Env, fichaId: string, varianteId: string | null,
): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT * FROM motor_orcamentos
      WHERE ficha_id = ? AND status = 'aplicado' AND cabecalho_snapshot IS NULL
        AND (? IS NULL OR variante_id = ? OR variante_id IS NULL)`,
  ).bind(fichaId, varianteId, varianteId).all<MotorOrcamentoLinha>().catch(() => ({ results: [] as MotorOrcamentoLinha[] }));
  for (const orc of results) {
    const cab = await cabecalhoDaObra(env, { ...orc, cabecalho_snapshot: null });
    if (!cab) continue;
    await env.DB.prepare('UPDATE motor_orcamentos SET cabecalho_snapshot = ? WHERE id = ?')
      .bind(JSON.stringify(cab), orc.id).run().catch(() => null);
  }
}

async function recalcularAposSugestaoModelo(
  env: Env, u: Usuario, fichaId: string,
  varianteId: string | null, quantitativoId: string,
): Promise<{ id: string; total_centavos: number; area_m2: number | null } | null> {
  let atual: MotorOrcamentoLinha | null = null;
  if (varianteId) {
    atual = await env.DB.prepare(
      `SELECT * FROM motor_orcamentos WHERE ficha_id = ? AND variante_id = ?
        ORDER BY criado_em DESC LIMIT 1`,
    ).bind(fichaId, varianteId).first<MotorOrcamentoLinha>();
    if (!atual) {
      const totalVariantes = await env.DB.prepare(
        `SELECT COUNT(*) AS total FROM orcamento_variantes v
          JOIN solicitacoes_orcamento s ON s.id = v.solicitacao_id
          WHERE s.ficha_id = ?`,
      ).bind(fichaId).first<{ total: number }>().catch(() => null);
      if ((totalVariantes?.total ?? 0) <= 1) {
        atual = await env.DB.prepare(
          `SELECT * FROM motor_orcamentos WHERE ficha_id = ? AND variante_id IS NULL
            ORDER BY criado_em DESC LIMIT 1`,
        ).bind(fichaId).first<MotorOrcamentoLinha>();
      }
    }
  } else {
    atual = await env.DB.prepare(
      'SELECT * FROM motor_orcamentos WHERE ficha_id = ? ORDER BY criado_em DESC LIMIT 1',
    ).bind(fichaId).first<MotorOrcamentoLinha>();
  }
  if (!atual?.tabela_id) return null;
  const quantLinha = await env.DB.prepare(
    'SELECT id, itens FROM motor_quantitativos WHERE id = ? AND ficha_id = ?',
  ).bind(quantitativoId || atual.quantitativo_id || '', fichaId)
    .first<{ id: string; itens: string }>();
  if (!quantLinha) return null;
  const quantitativos = validarQuantitativos(JSON.parse(quantLinha.itens));
  const ficha = await carregarFicha(env, fichaId);
  if (!quantitativos || !ficha) return null;
  const dadosFicha = dadosDaFicha(ficha);
  const fichaMotor = dadosFichaMotor(dadosFicha);
  const tabela = await precosDaTabela(env, atual.tabela_id);
  const itensAtuais = JSON.parse(atual.itens || '[]') as ItemCalculado[];
  const manuais: ItemQuantitativo[] = itensAtuais
    .filter((i) => i.codigo.startsWith('manual') || i.codigo.startsWith('catalogo:')
      || i.codigo.startsWith('padrao:'))
    .map((i) => ({
      codigo: i.codigo.startsWith('catalogo:') ? 'manual' : i.codigo,
      descricao: i.descricao, secao: i.secao, unidade: i.unidade,
      quantidade: i.quantidade,
      preco_centavos: i.preco_base_unit_centavos ?? i.preco_unit_centavos,
      catalogo_id: i.codigo.startsWith('catalogo:') ? i.codigo.slice(9) : null,
      adicionar_ao_catalogo: false,
    }));
  const ajustes = itensAtuais.filter((i) => i.ajuste_manual
    && !i.codigo.startsWith('manual') && !i.codigo.startsWith('catalogo:')
    && !i.codigo.startsWith('padrao:'));
  const insumos = validarInsumos(JSON.parse(atual.insumos_snapshot || '{}'));
  const base = calcularOrcamentoMotor(fichaMotor, quantitativos, tabela, {}, manuais, {
    cubCentavosM2: insumos.cubCentavosM2,
    portaoCentavosM2: insumos.portaoCentavosM2,
  });
  const memoria = JSON.parse(atual.distancia || '{}') as any;
  const entradaDistancia = validarEntradaDistancia(memoria?.entrada ?? {});
  const pesoTransportavel = pesoPecasToneladas(quantitativos);
  // Peso antigo igual ao total bruto (com fundação local) não pode
  // continuar viajando: volta para o transportável do modelo.
  if (entradaDistancia.pesoPecasT && quantitativos.peso_total_t && pesoTransportavel
    && Math.abs(entradaDistancia.pesoPecasT - quantitativos.peso_total_t) < 0.001
    && Math.abs(pesoTransportavel - quantitativos.peso_total_t) >= 0.001) {
    entradaDistancia.pesoPecasT = pesoTransportavel;
  }
  const pesoExplicito = entradaDistancia.pesoPecasT ?? pesoTransportavel;
  const coberturaM2 = quantitativos.areas.cobertura_m2 ?? quantitativos.areas.projecao_m2 ?? null;
  const pesoTelhaT = coberturaM2 && insumos.pesoTelhaKgM2 > 0
    && quantitativos.peso_telha_incluido !== true
    ? Math.round(coberturaM2 * insumos.pesoTelhaKgM2 / 10) / 100 : 0;
  const entradaComTelha = pesoTelhaT && entradaDistancia.distanciaKm
    ? { ...entradaDistancia, pesoPecasT: (pesoExplicito ?? 0) + pesoTelhaT }
    : entradaDistancia;
  const distancia = calcularDistancia(entradaComTelha, insumos, pesoTransportavel);
  if (pesoTelhaT && entradaDistancia.distanciaKm) {
    distancia.pesoTelhaEstimadoT = pesoTelhaT;
    distancia.avisos.push(`Peso da telha estimado em ${String(pesoTelhaT).replace('.', ',')} t somado ao peso transportável das peças pré-moldadas. Sapatas/cálices moldados no local ficam fora.`);
  }
  let itensFinais = normalizarComposicao(embutirAcrescimoSimplificado(
    base.itens, distancia.transporteLiquidoCentavos, distancia.montagemCentavos));
  if (ajustes.length) {
    const porCodigo = new Map(ajustes.map((i) => [i.codigo, i]));
    itensFinais = normalizarComposicao(itensFinais.map((i) => {
      const ajuste = porCodigo.get(i.codigo);
      if (!ajuste) return i;
      const precoBase = ajuste.preco_base_unit_centavos ?? ajuste.preco_unit_centavos;
      const unitT = i.acrescimo_transporte_unit_centavos ?? 0;
      const unitM = i.acrescimo_montagem_unit_centavos ?? 0;
      const total = Math.round(ajuste.quantidade * precoBase)
        + Math.round(ajuste.quantidade * (unitT + unitM));
      return {
        ...i, descricao: ajuste.descricao, quantidade: ajuste.quantidade,
        unidade: ajuste.unidade, preco_base_unit_centavos: precoBase,
        ajuste_manual: true, preco_unit_centavos: Math.round(total / ajuste.quantidade),
        total_centavos: total,
      };
    }));
  }
  const totalCentavos = itensFinais.reduce((soma, i) => soma + i.total_centavos, 0);
  const avisos = [...new Set([...base.avisos, ...distancia.avisos,
    'Recalculado após aceite de sugestão do modelo; cálculo anterior ficou no histórico.'])];
  const naoInclui = naoIncluiDoEscopo(fichaMotor, base.itens,
    typeof dadosFicha.captacaoAgua === 'boolean' ? dadosFicha.captacaoAgua : null);
  let revisaoRascunhoId: string | null = atual.status === 'rascunho' ? atual.revisao_id : null;
  if (!revisaoRascunhoId && varianteId) {
    const rev = await env.DB.prepare(
      `SELECT id FROM orcamento_revisoes WHERE variante_id = ? AND status = 'rascunho'
        ORDER BY numero DESC LIMIT 1`,
    ).bind(varianteId).first<{ id: string }>().catch(() => null);
    revisaoRascunhoId = rev?.id ?? null;
  }
  const id = crypto.randomUUID();
  const agora = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO motor_orcamentos (id, ficha_id, variante_id, revisao_id, tabela_id, quantitativo_id,
       itens, avisos, total_centavos, area_m2, prazo_dias, pagamento, validade_dias, condicoes,
       status, criado_por, criado_em, atualizado_em,
       distancia, interruptores, nao_inclui, textos_versao, insumos_snapshot)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'rascunho', ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id, fichaId, varianteId ?? atual.variante_id, revisaoRascunhoId,
    atual.tabela_id, quantLinha.id,
    JSON.stringify(itensFinais), JSON.stringify(avisos), totalCentavos, base.area_m2,
    atual.prazo_dias, atual.pagamento, atual.validade_dias, atual.condicoes,
    u.email, agora, agora,
    JSON.stringify({ entrada: entradaDistancia, resultado: distancia }),
    atual.interruptores ?? '{}', JSON.stringify(naoInclui),
    atual.textos_versao ?? 1, atual.insumos_snapshot ?? '{}').run();
  await registrarAuditoria(env.DB, u, 'motor.recalculado_sugestao_modelo', 'ficha', fichaId,
    { motor_orcamento_id: id, anterior_id: atual.id, total_centavos: totalCentavos });
  return { id, total_centavos: totalCentavos, area_m2: base.area_m2 };
}

async function decidirSugestoesModelo(
  env: Env, u: Usuario, sugestaoId: string,
  selecao: { campo: string; decisao: 'aceitar' | 'recusar' }[] | 'aceitar-tudo',
): Promise<{ statusHttp: number; corpo: Record<string, unknown> }> {
  const linha = await env.DB.prepare('SELECT * FROM motor_sugestoes_modelo WHERE id = ?')
    .bind(sugestaoId).first<SugestaoModeloLinha>().catch(() => null);
  if (!linha) return { statusHttp: 404, corpo: { erro: 'sugestão do modelo não encontrada' } };
  const sugestao = parseSugestaoModelo(linha);
  const pendentes = sugestao.campos.filter((campo) => !(campo.campo in sugestao.decisoes));
  const escolhidas = selecao === 'aceitar-tudo'
    ? pendentes.map((campo) => ({
        campo: campo.campo,
        decisao: campo.aplicavel ? 'aceitar' as const : 'ciente' as const,
      }))
    : selecao;
  if (!escolhidas.length) {
    return { statusHttp: 409, corpo: { erro: 'nenhum campo pendente nesta sugestão do modelo' } };
  }
  for (const escolha of escolhidas) {
    const campo = sugestao.campos.find((c) => c.campo === escolha.campo);
    if (!campo) return { statusHttp: 400, corpo: { erro: `campo não veio nesta sugestão: ${escolha.campo}` } };
    if (escolha.campo in sugestao.decisoes) {
      return { statusHttp: 409, corpo: { erro: `campo já revisado: ${campo.rotulo}` } };
    }
    if (escolha.decisao === 'aceitar' && !campo.aplicavel) {
      return { statusHttp: 422, corpo: { erro: `"${campo.rotulo}" é só conferência e não atualiza a ficha automaticamente` } };
    }
  }
  const agora = new Date().toISOString();
  const aceitar = escolhidas.filter((e) => e.decisao === 'aceitar')
    .map((e) => sugestao.campos.find((c) => c.campo === e.campo)!)
    .filter(Boolean);
  let aplicadas: ReturnType<typeof aplicarSugestoesModelo>['aplicadas'] = [];
  if (aceitar.length) {
    const ficha = await carregarFicha(env, linha.ficha_id);
    if (!ficha) return { statusHttp: 404, corpo: { erro: 'obra não encontrada' } };
    await congelarCabecalhosAplicados(env, linha.ficha_id, linha.variante_id);
    const resultado = aplicarSugestoesModelo(dadosDaFicha(ficha), aceitar);
    aplicadas = resultado.aplicadas;
    if (!aplicadas.length) {
      return { statusHttp: 422, corpo: { erro: 'não foi possível aplicar a sugestão do modelo à ficha' } };
    }
    await env.DB.prepare(
      'UPDATE fichas SET dados = ?, versao = versao + 1, atualizado_em = ? WHERE id = ?',
    ).bind(JSON.stringify(resultado.dados), agora, ficha.id).run();
    await env.DB.prepare('INSERT INTO historico (ficha_id, usuario, quando, mudou) VALUES (?, ?, ?, ?)')
      .bind(ficha.id, u.email, agora,
        `aceitou sugestão do modelo: ${aplicadas.map((a) => `${a.rotulo} ${a.antes} → ${a.depois}`).join('; ')}`)
      .run();
  }
  const decisoes = { ...sugestao.decisoes } as Record<string, unknown>;
  for (const escolha of escolhidas) {
    const campo = sugestao.campos.find((c) => c.campo === escolha.campo)!;
    decisoes[escolha.campo] = {
      decisao: escolha.decisao, por: u.email, em: agora,
      valor_ficha: campo.valor_ficha, valor_modelo: campo.valor_modelo,
    };
  }
  const completa = sugestao.campos.every((campo) => campo.campo in decisoes);
  const status = completa ? 'revisada' : 'parcial';
  await env.DB.prepare(
    'UPDATE motor_sugestoes_modelo SET decisoes = ?, status = ?, revisado_em = ? WHERE id = ?',
  ).bind(JSON.stringify(decisoes), status, completa ? agora : null, linha.id).run();
  await registrarAuditoria(env.DB, u,
    selecao === 'aceitar-tudo' ? 'motor.sugestao_modelo_aceitar_tudo' : 'motor.sugestao_modelo_decidida',
    'motor_sugestao_modelo', linha.id,
    { ficha_id: linha.ficha_id, quantitativo_id: linha.quantitativo_id,
      escolhas: escolhidas, aplicadas });
  let recalculo: Awaited<ReturnType<typeof recalcularAposSugestaoModelo>> = null;
  let recalculoErro: string | null = null;
  if (aplicadas.length) {
    try {
      recalculo = await recalcularAposSugestaoModelo(
        env, u, linha.ficha_id, linha.variante_id, linha.quantitativo_id);
    } catch (e) {
      recalculoErro = e instanceof Error ? e.message : 'falha ao recalcular o orçamento em rascunho';
    }
  }
  return {
    statusHttp: 200,
    corpo: {
      ok: true, id: linha.id, status, decisoes,
      aceitos: aplicadas.map((a) => a.campo), aplicadas,
      recalculo, recalculo_erro: recalculoErro,
      revisao_publicada_intacta: true,
    },
  };
}

motor.get('/obras/:fichaId/motor/sugestoes-modelo', async (c) => {
  const ficha = await carregarFicha(c.env, c.req.param('fichaId'));
  if (!ficha) return c.json({ erro: 'obra não encontrada' }, 404);
  const varianteId = c.req.query('variante_id') || null;
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM motor_sugestoes_modelo
      WHERE ficha_id = ? AND (? IS NULL OR variante_id = ? OR variante_id IS NULL)
      ORDER BY criado_em DESC LIMIT 20`,
  ).bind(ficha.id, varianteId, varianteId).all<SugestaoModeloLinha>()
    .catch(() => ({ results: [] as SugestaoModeloLinha[] }));
  return c.json({ sugestoes: results.map(parseSugestaoModelo) });
});

motor.post('/motor/sugestoes-modelo/:id/campos/:campo', async (c) => {
  const corpo = (await c.req.json().catch(() => null)) as { decisao?: unknown } | null;
  if (corpo?.decisao !== 'aceitar' && corpo?.decisao !== 'recusar') {
    return c.json({ erro: 'decisão deve ser aceitar ou recusar' }, 400);
  }
  const r = await decidirSugestoesModelo(c.env, c.get('usuario'), c.req.param('id'),
    [{ campo: c.req.param('campo'), decisao: corpo.decisao }]);
  return c.json(r.corpo, r.statusHttp as 200);
});

motor.post('/motor/sugestoes-modelo/:id/aceitar-tudo', async (c) => {
  const r = await decidirSugestoesModelo(c.env, c.get('usuario'), c.req.param('id'), 'aceitar-tudo');
  return c.json(r.corpo, r.statusHttp as 200);
});


/** Edita a planilha pronta do cálculo ainda em rascunho (só engenheiro):
 * descrição, quantidade, unidade, preço-base e acréscimo de
 * entrega/montagem por linha. O servidor recalcula total e preço final;
 * memória/faixas continuam internas e não atravessam para o cliente. */
motor.put('/motor/orcamentos/:id/itens', async (c) => {
  const u = c.get('usuario');
  const orc = await carregarMotorOrcamento(c.env, c.req.param('id'));
  if (!orc) return c.json({ erro: 'cálculo não encontrado' }, 404);
  if (orc.status !== 'rascunho') {
    return c.json({ erro: 'cálculo já aplicado: recalcule para gerar um rascunho editável, sem alterar a revisão publicada' }, 409);
  }
  const corpo = (await c.req.json().catch(() => null)) as { itens?: unknown } | null;
  const brutos = Array.isArray(corpo?.itens) ? corpo.itens.slice(0, 300) : [];
  if (!brutos.length) return c.json({ erro: 'informe ao menos um item do orçamento' }, 400);
  const existentes = JSON.parse(orc.itens || '[]') as ItemCalculado[];
  const porCodigo = new Map(existentes.map((i) => [i.codigo, i]));
  const itens: ItemCalculado[] = [];
  for (const bruto of brutos) {
    const b = (bruto && typeof bruto === 'object' ? bruto : {}) as Record<string, unknown>;
    const descricao = String(b.descricao ?? '').trim().slice(0, 240);
    const quantidade = Number(b.quantidade);
    const unidade = String(b.unidade ?? 'vb') as Unidade;
    const precoBase = Number(b.preco_base_unit_centavos);
    const unitTransporte = Number(b.acrescimo_transporte_unit_centavos ?? 0);
    const unitMontagem = Number(b.acrescimo_montagem_unit_centavos ?? 0);
    const acrescimoLegado = Number(b.acrescimo_entrega_montagem_centavos ?? 0);
    const acrescimo = (unitTransporte || unitMontagem)
      ? Math.round(quantidade * (unitTransporte + unitMontagem)) : acrescimoLegado;
    if (!descricao || !Number.isFinite(quantidade) || quantidade <= 0 || quantidade > 1_000_000
      || !UNIDADES.includes(unidade)
      || !Number.isInteger(precoBase) || precoBase < 0 || precoBase > 1_000_000_000
      || !Number.isInteger(acrescimo) || acrescimo < 0 || acrescimo > 1_000_000_000
      || !Number.isInteger(unitTransporte) || unitTransporte < 0
      || !Number.isInteger(unitMontagem) || unitMontagem < 0) {
      return c.json({ erro: `item inválido: confira descrição, quantidade, unidade, preço-base e acréscimo de "${descricao || 'sem descrição'}"` }, 400);
    }
    const codigo = String(b.codigo ?? '').trim().slice(0, 120)
      || `manual-${itens.length + 1}`;
    const anterior = porCodigo.get(codigo);
    const total = Math.round(quantidade * precoBase) + acrescimo;
    itens.push({
      secao: String(b.secao ?? anterior?.secao ?? 'SERVIÇOS ADICIONAIS/OBRAS CIVIS').trim().slice(0, 120),
      codigo,
      descricao,
      unidade,
      quantidade: Math.round(quantidade * 100) / 100,
      preco_base_unit_centavos: precoBase,
      acrescimo_transporte_unit_centavos: unitTransporte,
      acrescimo_montagem_unit_centavos: unitMontagem,
      acrescimo_entrega_montagem_centavos: acrescimo,
      ajuste_manual: b.ajuste_manual === true || undefined,
      preco_unit_centavos: Math.round(total / quantidade),
      total_centavos: total,
      origem: anterior?.origem ?? 'manual',
      faixa_min_centavos: anterior?.faixa_min_centavos,
      faixa_max_centavos: anterior?.faixa_max_centavos,
      memoria: anterior?.memoria,
    });
  }
  // Item novo marcado na planilha entra no cadastro p/ próximas obras.
  for (const bruto of brutos) {
    const b = (bruto && typeof bruto === 'object' ? bruto : {}) as Record<string, unknown>;
    if (b.adicionar_ao_catalogo !== true) continue;
    const descricao = String(b.descricao ?? '').trim().slice(0, 240);
    if (!descricao) continue;
    const unidade = String(b.unidade ?? 'vb');
    const preco = Number(b.preco_base_unit_centavos) || 0;
    const existente = await c.env.DB.prepare(
      'SELECT id FROM motor_itens_especiais WHERE ativo = 1 AND descricao = ? AND unidade = ?',
    ).bind(descricao, unidade).first<any>().catch(() => null);
    const agoraCat = new Date().toISOString();
    if (!existente) {
      await c.env.DB.prepare(
        `INSERT INTO motor_itens_especiais (id, descricao, unidade, preco_centavos, secao, ativo, criado_por, criado_em, atualizado_em)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      ).bind(crypto.randomUUID(), descricao, unidade, preco,
        String(b.secao ?? 'SERVIÇOS ADICIONAIS/OBRAS CIVIS'), u.email, agoraCat, agoraCat)
        .run().catch(() => null);
    }
  }
  // Regra de composição também no item editado/adicionado à mão:
  // com fechamento, baldrame/tocos/cálices dos tocos vão para
  // FECHAMENTOS (não ficam em adicionais por virem do catálogo).
  const itensNormalizados = normalizarComposicao(itens);
  const totalCentavos = itensNormalizados.reduce((soma, i) => soma + i.total_centavos, 0);
  const agora = new Date().toISOString();
  await c.env.DB.prepare(
    'UPDATE motor_orcamentos SET itens = ?, total_centavos = ?, atualizado_em = ? WHERE id = ? AND status = ?',
  ).bind(JSON.stringify(itensNormalizados), totalCentavos, agora, orc.id, 'rascunho').run();
  await registrarAuditoria(c.env.DB, u, 'motor.itens_editados', 'ficha', orc.ficha_id,
    { motor_orcamento_id: orc.id, total_centavos: totalCentavos, itens: itensNormalizados.length });
  return c.json({ ok: true, id: orc.id, itens: itensNormalizados, total_centavos: totalCentavos });
});

/** Aplica o cálculo numa revisão em rascunho: só o resumo público atravessa
 * a fronteira (total, área, prazo, condições, seções com valor). */
motor.post('/motor/orcamentos/:id/aplicar-revisao', async (c) => {
  const u = c.get('usuario');
  const orc = await carregarMotorOrcamento(c.env, c.req.param('id'));
  if (!orc) return c.json({ erro: 'cálculo não encontrado' }, 404);
  const corpo = (await c.req.json().catch(() => ({}))) as { revisao_id?: unknown };
  const revisaoId = String(corpo.revisao_id ?? orc.revisao_id ?? '');
  if (!revisaoId) return c.json({ erro: 'informe a revisão em rascunho que recebe o cálculo' }, 400);
  const revisao = await c.env.DB.prepare(
    `SELECT r.id, r.numero, r.status, v.nome AS variante_nome, v.ficha_id
     FROM orcamento_revisoes r JOIN orcamento_variantes v ON v.id = r.variante_id WHERE r.id = ?`,
  ).bind(revisaoId).first<{ id: string; numero: number; status: string; variante_nome: string; ficha_id: string }>();
  if (!revisao || revisao.ficha_id !== orc.ficha_id) return c.json({ erro: 'revisão não encontrada nesta obra' }, 404);
  if (revisao.status !== 'rascunho') {
    return c.json({ erro: 'revisão congelada: mudança de item gera revisão nova antes de aplicar' }, 409);
  }
  if (orc.total_centavos <= 0 || !orc.area_m2 || !orc.prazo_dias) {
    return c.json({ erro: 'complete preços, área e prazo do cálculo antes de aplicar' }, 422);
  }
  // Fechar exige peso transportável explícito das peças pré-moldadas
  // (Revit ou manual conferido), guardado na memória do cálculo.
  // Sapatas/cálices moldados no local não entram nesse peso.
  const memoriaDistancia = JSON.parse(orc.distancia || '{}') as any;
  const pesoFechamento = memoriaDistancia?.resultado?.pesoPecasT
    ?? memoriaDistancia?.entrada?.pesoPecasT ?? null;
  if (!pesoFechamento || !(pesoFechamento > 0)) {
    return c.json({
      erro: 'Informe o peso transportável explícito das peças pré-moldadas (Revit) e recalcule antes de fechar/aplicar na revisão. Sapatas/cálices moldados no local não viajam e não estimamos peso por volume.',
      codigo: 'peso_obrigatorio',
    }, 422);
  }
  const itens = JSON.parse(orc.itens || '[]') as ItemCalculado[];
  const secoesMap = new Map<string, number>();
  for (const i of itens) secoesMap.set(i.secao, (secoesMap.get(i.secao) ?? 0) + i.total_centavos);
  const resumo = resumoPublico(
    { itens, secoes: [...secoesMap.entries()].map(([secao, total_centavos]) => ({ secao, total_centavos })),
      total_centavos: orc.total_centavos, area_m2: orc.area_m2, avisos: [], completo: true },
    revisao.variante_nome,
  );
  const condicoes = [
    orc.pagamento ? `Pagamento: ${orc.pagamento}.` : '',
    `Validade: ${orc.validade_dias} dias, até ${new Date(Date.now() + orc.validade_dias * 86_400_000).toLocaleDateString('pt-BR')}. Prazo em dias corridos da mais tarde entre assinatura e pagamento.`,
    semMensagemFreteEmbutido(orc.condicoes),
  ].filter(Boolean).join(' ');
  const agora = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE orcamento_revisoes SET valor_centavos = ?, area_m2 = ?, prazo_dias = ?,
       condicoes = ?, resumo = ?, atualizado_em = ? WHERE id = ? AND status = 'rascunho'`,
  ).bind(orc.total_centavos, orc.area_m2, orc.prazo_dias, condicoes, resumo, agora, revisao.id).run();
  const cabecalhoSnapshot = await cabecalhoDaObra(c.env,
    { ...orc, revisao_id: revisao.id, aplicado_em: agora, cabecalho_snapshot: null });
  await c.env.DB.prepare(
    `UPDATE motor_orcamentos SET status = 'aplicado', revisao_id = ?, aplicado_em = ?,
       atualizado_em = ?, cabecalho_snapshot = ? WHERE id = ?`,
  ).bind(revisao.id, agora, agora,
    cabecalhoSnapshot ? JSON.stringify(cabecalhoSnapshot) : null, orc.id).run();
  await registrarAuditoria(c.env.DB, u, 'motor.aplicado_revisao', 'orcamento_revisao', revisao.id,
    { motor_orcamento_id: orc.id, total_centavos: orc.total_centavos });
  return c.json({ ok: true, revisao_id: revisao.id, rotulo: rotuloRevisao(revisao.numero), resumo, total_centavos: orc.total_centavos });
});

/** Restaura cálculo do histórico como atual: cria cópia rascunho nova,
 * sem apagar nada. Histórico é somente leitura. */
motor.post('/motor/orcamentos/:id/restaurar', async (c) => {
  const u = c.get('usuario');
  const orc = await carregarMotorOrcamento(c.env, c.req.param('id'));
  if (!orc) return c.json({ erro: 'cálculo não encontrado' }, 404);
  const id = crypto.randomUUID();
  const agora = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO motor_orcamentos (id, ficha_id, variante_id, revisao_id, tabela_id, quantitativo_id,
       itens, avisos, total_centavos, area_m2, prazo_dias, pagamento, validade_dias, condicoes,
       status, criado_por, criado_em, atualizado_em,
       distancia, interruptores, nao_inclui, textos_versao, insumos_snapshot)
     VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'rascunho', ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id, orc.ficha_id, orc.variante_id, orc.tabela_id, orc.quantitativo_id,
    orc.itens, orc.avisos, orc.total_centavos, orc.area_m2, orc.prazo_dias,
    orc.pagamento, orc.validade_dias, orc.condicoes, u.email, agora, agora,
    orc.distancia ?? '{}', orc.interruptores ?? '{}', orc.nao_inclui ?? '[]',
    orc.textos_versao ?? 1, orc.insumos_snapshot ?? '{}').run();
  await registrarAuditoria(c.env.DB, u, 'motor.calculo_restaurado', 'ficha', orc.ficha_id,
    { origem_id: orc.id, novo_id: id });
  return c.json({ ok: true, id }, 201);
});

/** Memorial de cálculo didático do cálculo (só engenheiro). */
async function memorialDoCalculo(env: Env, orc: MotorOrcamentoLinha): Promise<string | null> {
  const cab = await cabecalhoDaObra(env, orc);
  if (!cab) return null;
  const tabela = orc.tabela_id
    ? await env.DB.prepare('SELECT nome, versao FROM motor_tabelas_preco WHERE id = ?')
        .bind(orc.tabela_id).first<{ nome: string; versao: number }>()
    : null;
  const quant = orc.quantitativo_id
    ? await env.DB.prepare('SELECT origem, itens FROM motor_quantitativos WHERE id = ?')
        .bind(orc.quantitativo_id).first<{ origem: string; itens: string }>()
    : null;
  const itensQuant = quant ? JSON.parse(quant.itens || '{}') : {};
  const insumos = validarInsumos(JSON.parse(orc.insumos_snapshot || '{}'));
  const dist = JSON.parse(orc.distancia || '{}');
  return gerarMemorialCalculo({
    obra: `${cab.codigoObra ?? ''} ${cab.cliente}`.trim(),
    variante: cab.variante, criadoEm: orc.criado_em,
    tabelaNome: tabela?.nome ?? null, tabelaVersao: tabela?.versao ?? null,
    quantitativoOrigem: quant ? (quant.origem === 'revit' ? 'JSON do plugin Revit' : 'preenchido à mão') : null,
    itens: JSON.parse(orc.itens || '[]') as ItemCalculado[],
    totalCentavos: orc.total_centavos, areaM2: orc.area_m2,
    distancia: dist.resultado ?? null,
    avisos: JSON.parse(orc.avisos || '[]'),
    pesoTelhaKgM2: insumos.pesoTelhaKgM2,
    coberturaM2: itensQuant?.areas?.cobertura_m2 ?? itensQuant?.areas?.projecao_m2 ?? null,
  });
}

motor.get('/motor/orcamentos/:id/memorial', async (c) => {
  const orc = await carregarMotorOrcamento(c.env, c.req.param('id'));
  if (!orc) return c.json({ erro: 'cálculo não encontrado' }, 404);
  const memorial = await memorialDoCalculo(c.env, orc);
  if (!memorial) return c.json({ erro: 'obra não encontrada' }, 404);
  return c.json({ memorial });
});

motor.get('/motor/orcamentos/:id/memorial.txt', async (c) => {
  const orc = await carregarMotorOrcamento(c.env, c.req.param('id'));
  if (!orc) return c.json({ erro: 'cálculo não encontrado' }, 404);
  const memorial = await memorialDoCalculo(c.env, orc);
  if (!memorial) return c.json({ erro: 'obra não encontrada' }, 404);
  const cab = await cabecalhoDaObra(c.env, orc);
  const nome = cab ? nomeArquivoPlanilha(cab, 'pdf').replace(/\.pdf$/, '-memorial.txt') : 'memorial-calculo.txt';
  return new Response(memorial, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="${nome}"` },
  });
});

// Planilha com valor do cálculo (engenheiro baixa e confere; o diretor
// baixa a mesma planilha pela revisão aplicada, rota abaixo).
motor.get('/motor/orcamentos/:id/planilha.xlsx', async (c) => {
  const orc = await carregarMotorOrcamento(c.env, c.req.param('id'));
  if (!orc) return c.json({ erro: 'cálculo não encontrado' }, 404);
  const cab = await cabecalhoDaObra(c.env, orc);
  if (!cab) return c.json({ erro: 'obra não encontrada' }, 404);
  const itens = itensPublicos(JSON.parse(orc.itens || '[]') as ItemCalculado[]) as ItemCalculado[];
  return new Response(gerarPlanilhaValorXlsx(cab, itens) as BodyInit, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nomeArquivoPlanilha(cab, 'xlsx')}"`,
    },
  });
});

motor.get('/motor/orcamentos/:id/planilha.pdf', async (c) => {
  const orc = await carregarMotorOrcamento(c.env, c.req.param('id'));
  if (!orc) return c.json({ erro: 'cálculo não encontrado' }, 404);
  const cab = await cabecalhoDaObra(c.env, orc);
  if (!cab) return c.json({ erro: 'obra não encontrada' }, 404);
  const itens = itensPublicos(JSON.parse(orc.itens || '[]') as ItemCalculado[]) as ItemCalculado[];
  return new Response(gerarPlanilhaValorPdf(cab, itens) as BodyInit, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${nomeArquivoPlanilha(cab, 'pdf')}"`,
    },
  });
});

// Prévia imprimível do cliente (mockup aprovado 17/12/2026): mesma
// planilha do PDF/Excel em HTML responsivo, para conferir e imprimir.
motor.get('/motor/orcamentos/:id/planilha-impressa', async (c) => {
  const orc = await carregarMotorOrcamento(c.env, c.req.param('id'));
  if (!orc) return c.json({ erro: 'cálculo não encontrado' }, 404);
  const cab = await cabecalhoDaObra(c.env, orc);
  if (!cab) return c.json({ erro: 'obra não encontrada' }, 404);
  const itens = itensPublicos(JSON.parse(orc.itens || '[]') as ItemCalculado[]) as ItemCalculado[];
  return new Response(gerarPlanilhaImpressaHtml(cab, itens), {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
});

// ---------- Planilha com valor para o diretor (revisão aplicada) ----------
// Fora do prefixo /motor: quem tem ficha.ver (diretor/engenheiro) baixa a
// planilha com valor da revisão. Só itens públicos; encarregado não tem
// ficha.ver e recebe 403.
export const planilhaValor = new Hono<Ctx>();

async function orcamentoDaRevisao(env: Env, revisaoId: string): Promise<MotorOrcamentoLinha | null> {
  return env.DB.prepare(
    "SELECT * FROM motor_orcamentos WHERE revisao_id = ? AND status = 'aplicado' ORDER BY aplicado_em DESC LIMIT 1",
  ).bind(revisaoId).first<MotorOrcamentoLinha>();
}

/** Revisão em rascunho é interna do engenheiro: diretor só baixa
 * planilha com valor de revisão publicada (17/12/2026). */
async function revisaoVisivelParaPlanilha(env: Env, revisaoId: string, perfil: string): Promise<boolean> {
  if (perfil === 'engenheiro' || perfil === 'desenvolvedor') return true;
  const rev = await env.DB.prepare('SELECT status FROM orcamento_revisoes WHERE id = ?')
    .bind(revisaoId).first<{ status: string }>();
  return !!rev && rev.status !== 'rascunho';
}

planilhaValor.get('/orcamento/revisoes/:id/planilha-valor.xlsx', async (c) => {
  const u = c.get('usuario');
  if (!u.permissoes.includes('ficha.ver')) return c.json({ erro: 'sem permissão' }, 403);
  if (!(await revisaoVisivelParaPlanilha(c.env, c.req.param('id'), u.perfil))) {
    return c.json({ erro: 'revisão ainda não publicada para o diretor' }, 403);
  }
  await registrarVisualizacaoDiretor(c.env, u, c.req.param('id'));
  const orc = await orcamentoDaRevisao(c.env, c.req.param('id'));
  if (!orc) return c.json({ erro: 'esta revisão não tem planilha com valor gerada pelo motor' }, 404);
  const cab = await cabecalhoDaObra(c.env, orc);
  if (!cab) return c.json({ erro: 'obra não encontrada' }, 404);
  const itens = itensPublicos(JSON.parse(orc.itens || '[]') as ItemCalculado[]) as ItemCalculado[];
  return new Response(gerarPlanilhaValorXlsx(cab, itens) as BodyInit, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nomeArquivoPlanilha(cab, 'xlsx')}"`,
    },
  });
});

planilhaValor.get('/orcamento/revisoes/:id/planilha-valor.pdf', async (c) => {
  const u = c.get('usuario');
  if (!u.permissoes.includes('ficha.ver')) return c.json({ erro: 'sem permissão' }, 403);
  if (!(await revisaoVisivelParaPlanilha(c.env, c.req.param('id'), u.perfil))) {
    return c.json({ erro: 'revisão ainda não publicada para o diretor' }, 403);
  }
  await registrarVisualizacaoDiretor(c.env, u, c.req.param('id'));
  const orc = await orcamentoDaRevisao(c.env, c.req.param('id'));
  if (!orc) return c.json({ erro: 'esta revisão não tem planilha com valor gerada pelo motor' }, 404);
  const cab = await cabecalhoDaObra(c.env, orc);
  if (!cab) return c.json({ erro: 'obra não encontrada' }, 404);
  const itens = itensPublicos(JSON.parse(orc.itens || '[]') as ItemCalculado[]) as ItemCalculado[];
  return new Response(gerarPlanilhaValorPdf(cab, itens) as BodyInit, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${nomeArquivoPlanilha(cab, 'pdf')}"`,
    },
  });
});

// Prévia imprimível da revisão publicada (diretor/engenheiro): a
// planilha do cliente, sem indicadores internos nem simulação.
planilhaValor.get('/orcamento/revisoes/:id/planilha-impressa', async (c) => {
  const u = c.get('usuario');
  if (!u.permissoes.includes('ficha.ver')
    || !['diretor', 'engenheiro', 'desenvolvedor'].includes(u.perfil)) {
    return c.json({ erro: 'sem permissão' }, 403);
  }
  if (!(await revisaoVisivelParaPlanilha(c.env, c.req.param('id'), u.perfil))) {
    return c.json({ erro: 'revisão ainda não publicada para o diretor' }, 403);
  }
  await registrarVisualizacaoDiretor(c.env, u, c.req.param('id'));
  const orc = await orcamentoDaRevisao(c.env, c.req.param('id'));
  if (!orc) return c.json({ erro: 'esta revisão não tem planilha gerada pelo motor' }, 404);
  const cab = await cabecalhoDaObra(c.env, orc);
  if (!cab) return c.json({ erro: 'obra não encontrada' }, 404);
  const itens = itensPublicos(JSON.parse(orc.itens || '[]') as ItemCalculado[]) as ItemCalculado[];
  return new Response(gerarPlanilhaImpressaHtml(cab, itens), {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
});

/**
 * Planilha do diretor (mockup aprovado 17/12/2026): a mesma planilha
 * organizada que o engenheiro vê, somente leitura, para diretor e
 * engenheiro depois de publicar. Só itens públicos da revisão congelada
 * (sem preço-base, transporte/montagem separados, faixa, memória, tabela
 * ou insumos — motor/memorial continuam só do engenheiro). Indicadores
 * internos de R$/m² por seção são só desta tela: não vão para o cliente
 * nem para o PDF/Excel da planilha com valor. A simulação de
 * desconto/acréscimo é local na tela e não altera o publicado.
 */
planilhaValor.get('/orcamento/revisoes/:id/planilha-diretor', async (c) => {
  const u = c.get('usuario');
  if (!u.permissoes.includes('ficha.ver')
    || !['diretor', 'engenheiro', 'desenvolvedor'].includes(u.perfil)) {
    return c.json({ erro: 'sem permissão' }, 403);
  }
  const revisao = await c.env.DB.prepare(
    `SELECT r.id, r.numero, r.status, r.valor_centavos, r.area_m2, r.prazo_dias,
            r.condicoes, r.publicada_em, v.nome AS variante_nome
       FROM orcamento_revisoes r
       JOIN orcamento_variantes v ON v.id = r.variante_id
      WHERE r.id = ?`,
  ).bind(c.req.param('id')).first<{
    id: string; numero: number; status: string; valor_centavos: number | null;
    area_m2: number | null; prazo_dias: number | null; condicoes: string;
    publicada_em: string | null; variante_nome: string;
  }>();
  if (!revisao) return c.json({ erro: 'revisão não encontrada' }, 404);
  if (revisao.status === 'rascunho') {
    return c.json({ erro: 'revisão ainda não publicada' }, 403);
  }
  await registrarVisualizacaoDiretor(c.env, u, revisao.id);
  const orc = await orcamentoDaRevisao(c.env, revisao.id);
  if (!orc) return c.json({ erro: 'esta revisão não tem planilha gerada pelo motor' }, 404);
  const cab = await cabecalhoDaObra(c.env, orc);
  if (!cab) return c.json({ erro: 'obra não encontrada' }, 404);
  const itens = itensPublicos(JSON.parse(orc.itens || '[]') as ItemCalculado[]);
  const areaM2 = revisao.area_m2 ?? cab.areaM2;
  const totalCentavos = revisao.valor_centavos ?? orc.total_centavos;

  // Seções numeradas na ordem da planilha (primeira aparição do item).
  const ordem: string[] = [];
  const porSecao = new Map<string, typeof itens>();
  for (const item of itens) {
    if (!porSecao.has(item.secao)) { porSecao.set(item.secao, []); ordem.push(item.secao); }
    porSecao.get(item.secao)!.push(item);
  }
  const secoes = ordem.map((nome, indice) => {
    const daSecao = porSecao.get(nome)!;
    const total = daSecao.reduce((soma, i) => soma + i.total_centavos, 0);
    // Base do indicador: m² do galpão; fechamento também por m² de
    // parede e mezanino também por m² de laje, quando existem.
    const paredeM2 = daSecao
      .filter((i) => i.unidade === 'm2' && /fechamento|alvenaria|placa/i.test(i.descricao))
      .reduce((soma, i) => soma + i.quantidade, 0);
    const lajeM2 = daSecao
      .filter((i) => i.unidade === 'm2' && /laje|mezanino/i.test(i.descricao))
      .reduce((soma, i) => soma + i.quantidade, 0);
    return {
      numero: indice + 1,
      nome,
      total_centavos: total,
      rs_m2_galpao_centavos: areaM2 ? Math.round(total / areaM2) : null,
      rs_m2_parede_centavos: paredeM2 ? Math.round(total / paredeM2) : null,
      parede_m2: paredeM2 || null,
      rs_m2_laje_centavos: lajeM2 ? Math.round(total / lajeM2) : null,
      laje_m2: lajeM2 || null,
      itens: daSecao.map((i) => ({
        descricao: i.descricao,
        quantidade: i.quantidade,
        unidade: i.unidade,
        preco_unit_centavos: i.preco_unit_centavos,
        total_centavos: i.total_centavos,
      })),
    };
  });

  return c.json({
    uso_interno: true,
    cabecalho: {
      cliente: cab.cliente,
      documento_rotulo: cab.documentoRotulo ?? null,
      telefone: cab.telefone ?? null,
      email: cab.email ?? null,
      cidade: cab.cidade,
      uf: cab.uf ?? null,
      local_obra: [cab.ruaBairro, cab.quadraLote, cab.referencia]
        .map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ') || null,
      codigo_obra: cab.codigoObra,
      variante: revisao.variante_nome,
      revisao_rotulo: rotuloRevisao(revisao.numero),
      status: revisao.status,
      publicada_em: revisao.publicada_em,
      largura_m: cab.largura,
      comprimento_m: cab.comprimento,
      pe_direito_m: cab.peDireito,
      aguas: cab.aguas ?? null,
      inclinacao_pct: cab.inclinacaoPct ?? null,
      naves: cab.navesQuantidade ?? null,
      area_m2: areaM2,
      prazo_dias: revisao.prazo_dias ?? cab.prazoDias,
      condicoes: semMensagemFreteEmbutido(revisao.condicoes),
    },
    total_centavos: totalCentavos,
    rs_m2_total_centavos: areaM2 ? Math.round(totalCentavos / areaM2) : null,
    secoes,
  });
});
