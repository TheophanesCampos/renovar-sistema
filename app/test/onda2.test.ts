import { describe, expect, it } from 'vitest';
import app from '../src/index';
import type { Env } from '../src/types';
import {
  calcularDistancia,
  calcularOrcamentoMotor,
  dadosFichaMotor,
  INSUMOS_PADRAO,
  normalizarComposicao,
  tabelaOficialEunapolis2025,
  validarEntradaDistancia,
  validarQuantitativos,
  type ItemCalculado,
} from '../src/motor-calculo';
import { gerarPlanilhaValorXlsx, valorPorExtenso, type CabecalhoPlanilha } from '../src/motor-planilha';
import { criarBancoDeTeste } from './helpers/d1-mock';

// Testes de regressão completos da Onda 2:
// - F-05: piso por volume (20 cm vs 12 cm)
// - F-07: peca.tipo com espaço/hífen reconhecida como esqueleto
// - F-17: normalizarComposicao preserva descrição manual mas corrige "alvenaria ou telha"
// - F-18: calcularDistancia com pesoTelhaEstimadoT > 10% sem aviso falso de peso manual
// - F-06, F-19, F-20: valorPorExtenso + XLSX sem fórmula divergente + estilos s="20"/s="21"
// - F-08: nova-revisao chamada na Rev. 00 com Rev. 01 existente gera Rev. 02
// - S-01: DELETE publicacao e DELETE variante com motor_quantitativos apontando para revisao_id
// - S-02 + F-15: PUT revisao 409 com cálculo aplicado e 400 com arquivo de outra obra
// - Decisão A2 + F-14: visualização por revisão do diretor (GET /orcamento não trava; planilha-diretor trava só aquela; 404 não trava)
// - Decisão A1: múltiplos descontos na mesma revisão (histórico + desconto_ativo + valor_final_centavos)
// - S-04: aceitar sugestão de cidade (individual e aceitar-tudo) atualiza fichas.cidade
// - S-05: DELETE /api/v1/fichas/:id oculta solicitação em GET /api/v1/solicitacoes
// - S-06 + E-04: POST /api/v1/avisos/:id/lido com X-Atuar-Como + bloqueio 403 de agente em CONFIRMACAO_HUMANA
// - F-16: PUT /api/v1/motor/orcamentos/:id/itens preserva memoria distinta entre duas peças com codigo 'peca_m3'

function criarChamador(envBase: Env) {
  return async (
    metodo: string,
    caminho: string,
    corpo?: unknown,
    opcoes: { atuarComo?: string; email?: string; cabecalhos?: Record<string, string> } = {},
  ): Promise<{ status: number; corpo: any; texto: string }> => {
    const env = opcoes.email ? ({ ...envBase, DEV_EMAIL: opcoes.email } as Env) : envBase;
    const headers: Record<string, string> = { ...(opcoes.cabecalhos ?? {}) };
    if (opcoes.atuarComo) headers['X-Atuar-Como'] = opcoes.atuarComo;
    let body: BodyInit | undefined;
    if (corpo instanceof FormData) body = corpo;
    else if (corpo !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(corpo);
    }
    const r = await app.request(`http://localhost${caminho}`, { method: metodo, headers, body }, env);
    const texto = await r.text();
    let json: any = null;
    try { json = JSON.parse(texto); } catch { /* resposta não-JSON */ }
    return { status: r.status, corpo: json, texto };
  };
}

async function sha256hex(texto: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function criarObraEnviada(chamar: ReturnType<typeof criarChamador>, nome = 'Obra Onda 2') {
  const criada = await chamar('POST', '/api/fichas', {}, { atuarComo: 'diretor' });
  expect(criada.status).toBe(201);
  const fichaId: string = criada.corpo.id;
  const gravada = await chamar('PUT', `/api/fichas/${fichaId}`, {
    versao: 1,
    dados: {
      cliente: { nome, telefone: '(73) 99999-1111' },
      obra: { cidade: 'Eunápolis', prazoDesejadoData: '2026-12-30' },
      galpao: { largura: 20, comprimento: 40, peDireito: 6 },
    },
  }, { atuarComo: 'diretor' });
  expect(gravada.status).toBe(200);
  const enviada = await chamar('POST', `/api/fichas/${fichaId}/enviar`, { versao: 2 }, { atuarComo: 'diretor' });
  expect(enviada.status).toBe(200);
  const solicitacaoId: string = enviada.corpo.solicitacao_id;
  const ciencia = await chamar('POST', `/api/v1/solicitacoes/${solicitacaoId}/ciencia`, {}, { atuarComo: 'engenheiro' });
  expect(ciencia.status).toBe(200);
  return { fichaId, solicitacaoId };
}

async function subirPlanilha(chamar: ReturnType<typeof criarChamador>, fichaId: string, nome = 'planilha.xlsx') {
  const form = new FormData();
  form.append('pasta', 'Comercial');
  form.append('tipo_documento', 'planilha_orcamento');
  form.append('arquivo', new File(['xlsx'], nome, { type: 'application/octet-stream' }));
  const r = await chamar('POST', `/api/v1/obras/${fichaId}/arquivos`, form, { atuarComo: 'engenheiro' });
  expect(r.status).toBe(201);
  return r.corpo.id as string;
}

describe('Onda 2 — cálculos do motor (F-05, F-07, F-17, F-18)', () => {
  const fichaBase = dadosFichaMotor({
    galpao: { largura: 10, comprimento: 10, peDireito: 6, telhado: { aguas: 2, inclinacaoPct: 20 } },
    adicionais: { piso: { tem: true } },
  });
  const tabela = tabelaOficialEunapolis2025();

  it('[F-05] piso por volume com 20 cm custa proporcionalmente mais que 12 cm', () => {
    const q12 = validarQuantitativos({
      areas: { projecao_m2: 100, cobertura_m2: 102, piso_m2: 100 },
      volumes: { piso_m3: 12 },
      piso: { area_m2: 100, espessura_m: 0.12, volume_m3: 12 },
    })!;
    const q20 = validarQuantitativos({
      areas: { projecao_m2: 100, cobertura_m2: 102, piso_m2: 100 },
      volumes: { piso_m3: 20 },
      piso: { area_m2: 100, espessura_m: 0.20, volume_m3: 20 },
    })!;
    const r12 = calcularOrcamentoMotor(fichaBase, q12, tabela);
    const r20 = calcularOrcamentoMotor(fichaBase, q20, tabela);
    const piso12 = r12.itens.find((i) => i.codigo === 'piso_m2');
    const piso20 = r20.itens.find((i) => i.codigo === 'piso_m2');
    expect(piso12).toBeDefined();
    expect(piso20).toBeDefined();
    expect(piso20!.total_centavos).toBeGreaterThan(piso12!.total_centavos);
    const razao = piso20!.total_centavos / piso12!.total_centavos;
    expect(razao).toBeCloseTo(20 / 12, 1);
  });

  it('[F-07] peca.tipo com espaço ou hífen é reconhecida como já incluída no esqueleto (não cobra em dobro)', () => {
    const q = validarQuantitativos({
      areas: { projecao_m2: 100, cobertura_m2: 102 },
      pecas: [
        { tipo: 'Pilar Lateral', quantidade: 6, volume_m3: 4.5 },
        { tipo: 'viga-tesoura', quantidade: 3, volume_m3: 3.2 },
      ],
    })!;
    const res = calcularOrcamentoMotor(fichaBase, q, tabela);
    const pecasExtras = res.itens.filter((i) => i.codigo === 'peca_m3');
    expect(pecasExtras).toHaveLength(0);
  });

  it('[F-17] normalizarComposicao preserva descrição editada manualmente do fechamento, mas corrige "alvenaria ou telha"', () => {
    const baseItem = (descricao: string): ItemCalculado => ({
      secao: 'FECHAMENTO LATERAL',
      codigo: 'fechamento_m2',
      descricao,
      unidade: 'm2',
      quantidade: 200,
      preco_base_unit_centavos: 26000,
      acrescimo_entrega_montagem_centavos: 0,
      preco_unit_centavos: 26000,
      total_centavos: 5_200_000,
      origem: 'tabela',
    });
    const custom = normalizarComposicao([baseItem('Fechamento em placa pré-moldada até 4,00 m')]);
    expect(custom[0].descricao).toBe('Fechamento em placa pré-moldada até 4,00 m');

    const legado = normalizarComposicao([baseItem('Fechamento lateral em alvenaria ou telha')]);
    expect(legado[0].descricao).not.toContain('alvenaria ou telha');
  });

  it('[F-18] calcularDistancia com pesoTelhaEstimadoT > 10% do peso das peças NÃO dispara aviso falso de peso manual', () => {
    const entrada = validarEntradaDistancia({ distanciaKm: 120, pesoPecasT: 20, diasMontagem: 4, pessoasEquipe: 4 });
    const res = calcularDistancia(entrada, INSUMOS_PADRAO, 20, 5); // telha 5 t = 25% de 20 t
    expect(res.avisos.some((a) => a.includes('Peso manual'))).toBe(false);
    expect(res.viagensCaminhao).toBeGreaterThan(0);

    // Mas quando o peso manual realmente difere > 10% do anteprojeto, o aviso continua aparecendo.
    const entradaDif = validarEntradaDistancia({ distanciaKm: 120, pesoPecasT: 30, diasMontagem: 4, pessoasEquipe: 4 });
    const resDif = calcularDistancia(entradaDif, INSUMOS_PADRAO, 20, 5);
    expect(resDif.avisos.some((a) => a.includes('Peso manual'))).toBe(true);
  });
});

describe('Onda 2 — extenso e planilha XLSX (F-06, F-19, F-20)', () => {
  it('[F-06] valorPorExtenso acerta milhão exato, mil e centenas, milhão+mil+dezenas', () => {
    expect(valorPorExtenso(1_000_000_00)).toBe('Um milhão de reais.');
    expect(valorPorExtenso(1_200_00)).toBe('Mil e duzentos reais.');
    expect(valorPorExtenso(1_002_050_00)).toBe('Um milhão, dois mil e cinquenta reais.');
  });

  it('[F-19, F-20] XLSX omite fórmula divergente quando round(qtd*unit) != total e usa s="20"/s="21" nos títulos/legendas', () => {
    const cab: CabecalhoPlanilha = {
      codigoObra: '2026-099',
      cliente: 'Cliente XLSX',
      cidade: 'Eunápolis',
      largura: 10,
      comprimento: 10,
      peDireito: 6,
      variante: 'Principal',
      revisaoRotulo: 'Rev. 00',
      dataEmissao: '2026-12-17',
      validadeDias: 15,
      prazoDias: 60,
      areaM2: 100,
      pagamento: 'Entrada + parcelas',
      condicoes: 'Condições padrão',
    };
    const itens: ItemCalculado[] = [
      {
        secao: 'ESTRUTURA',
        codigo: 'estrutura_m2',
        descricao: 'Estrutura com arredondamento divergente',
        unidade: 'm2',
        quantidade: 3,
        preco_base_unit_centavos: 1000,
        acrescimo_entrega_montagem_centavos: 0,
        preco_unit_centavos: 3333, // 3 * 3333 = 9999 != 10000
        total_centavos: 10000,
        origem: 'tabela',
      },
      {
        secao: 'ESTRUTURA',
        codigo: 'cobertura_m2',
        descricao: 'Cobertura exata',
        unidade: 'm2',
        quantidade: 10,
        preco_base_unit_centavos: 12000,
        acrescimo_entrega_montagem_centavos: 0,
        preco_unit_centavos: 12000,
        total_centavos: 120000,
        origem: 'tabela',
      },
    ];
    const bytes = gerarPlanilhaValorXlsx(cab, itens);
    const xml = new TextDecoder().decode(bytes);
    // Estilos s="20" (títulos de cliente/obra) e s="21" (legendas do cabeçalho)
    expect(xml).toContain('s="20"');
    expect(xml).toContain('s="21"');
    // Linha da estrutura divergente: 100.00 como valor estático (sem <f>C...*E...</f> na célula do total 100)
    expect(xml).toContain('<v>100</v>');
    // Deve haver exatamente uma fórmula de multiplicação C*E (para o item exato, não para o divergente)
    const formulasMult = xml.match(/<f>C\d+\*E\d+<\/f>/g) ?? [];
    expect(formulasMult).toHaveLength(1);
  });
});

describe('Onda 2 — orçamento, revisões, descontos e visualização do diretor (F-08, S-01, S-02, F-15, A2, F-14, A1)', () => {
  it('[F-08] nova-revisao chamada na Rev. 00 quando Rev. 01 já existe gera Rev. 02 sem erro 500', async () => {
    const { env } = criarBancoDeTeste();
    const chamar = criarChamador(env);
    const { fichaId } = await criarObraEnviada(chamar, 'Obra F-08');
    const planilhaId = await subirPlanilha(chamar, fichaId);

    const v = await chamar('POST', `/api/v1/obras/${fichaId}/orcamento/variantes`, { nome: 'Principal' }, { atuarComo: 'engenheiro' });
    const varId: string = v.corpo.id;
    const resumo = { valor: 400000, area_m2: 800, prazo_dias: 90, condicoes: 'Padrão', resumo: 'Galpão 20x40', planilha_arquivo_id: planilhaId };

    // Rev. 00 publicada
    const r0 = await chamar('POST', `/api/v1/orcamento/variantes/${varId}/revisoes`, {}, { atuarComo: 'engenheiro' });
    await chamar('PUT', `/api/v1/orcamento/revisoes/${r0.corpo.id}`, resumo, { atuarComo: 'engenheiro' });
    await chamar('POST', `/api/v1/orcamento/revisoes/${r0.corpo.id}/publicar`, {}, { atuarComo: 'engenheiro' });

    // Rev. 01 criada a partir da Rev. 00 e publicada
    const r1 = await chamar('POST', `/api/v1/orcamento/revisoes/${r0.corpo.id}/nova-revisao`, { mudanca_item: 'Ajuste 1' }, { atuarComo: 'engenheiro' });
    expect(r1.status).toBe(201);
    expect(r1.corpo.numero).toBe(1);
    await chamar('PUT', `/api/v1/orcamento/revisoes/${r1.corpo.id}`, resumo, { atuarComo: 'engenheiro' });
    await chamar('POST', `/api/v1/orcamento/revisoes/${r1.corpo.id}/publicar`, {}, { atuarComo: 'engenheiro' });

    // Chama nova-revisao novamente na Rev. 00 -> deve gerar Rev. 02 (sem 500)
    const r2 = await chamar('POST', `/api/v1/orcamento/revisoes/${r0.corpo.id}/nova-revisao`, { mudanca_item: 'Ajuste 2' }, { atuarComo: 'engenheiro' });
    expect(r2.status).toBe(201);
    expect(r2.corpo.numero).toBe(2);
    expect(r2.corpo.rotulo).toBe('Rev. 02');
  });

  it('[S-01] DELETE publicacao e DELETE variante funcionam quando há motor_quantitativos apontando para revisao_id', async () => {
    const { env, db } = criarBancoDeTeste();
    const chamar = criarChamador(env);
    const { fichaId } = await criarObraEnviada(chamar, 'Obra S-01');
    const planilhaId = await subirPlanilha(chamar, fichaId);
    const resumo = { valor: 350000, area_m2: 700, prazo_dias: 80, condicoes: 'Padrão', resumo: 'Resumo S-01', planilha_arquivo_id: planilhaId };
    const agora = new Date().toISOString();

    // Caso 1: DELETE /publicacao com motor_quantitativos ligado à revisao_id
    const v1 = await chamar('POST', `/api/v1/obras/${fichaId}/orcamento/variantes`, { nome: 'Var Pub' }, { atuarComo: 'engenheiro' });
    const r1 = await chamar('POST', `/api/v1/orcamento/variantes/${v1.corpo.id}/revisoes`, {}, { atuarComo: 'engenheiro' });
    await chamar('PUT', `/api/v1/orcamento/revisoes/${r1.corpo.id}`, resumo, { atuarComo: 'engenheiro' });
    await chamar('POST', `/api/v1/orcamento/revisoes/${r1.corpo.id}/publicar`, {}, { atuarComo: 'engenheiro' });
    db.prepare(
      `INSERT INTO motor_quantitativos (id, ficha_id, variante_id, revisao_id, origem, itens, criado_por, criado_em)
       VALUES ('mq-pub', ?, ?, ?, 'manual', '{}', 'engenheiro@exemplo.com', ?)`,
    ).run(fichaId, v1.corpo.id, r1.corpo.id, agora);

    const delPub = await chamar('DELETE', `/api/v1/orcamento/revisoes/${r1.corpo.id}/publicacao`, undefined, { atuarComo: 'engenheiro' });
    expect(delPub.status).toBe(200);
    expect(delPub.corpo.ok).toBe(true);

    // Caso 2: DELETE /variantes/:id com motor_quantitativos ligado à revisao_id (em rascunho)
    const v2 = await chamar('POST', `/api/v1/obras/${fichaId}/orcamento/variantes`, { nome: 'Var Draft' }, { atuarComo: 'engenheiro' });
    const r2 = await chamar('POST', `/api/v1/orcamento/variantes/${v2.corpo.id}/revisoes`, {}, { atuarComo: 'engenheiro' });
    db.prepare(
      `INSERT INTO motor_quantitativos (id, ficha_id, variante_id, revisao_id, origem, itens, criado_por, criado_em)
       VALUES ('mq-var', ?, ?, ?, 'manual', '{}', 'engenheiro@exemplo.com', ?)`,
    ).run(fichaId, v2.corpo.id, r2.corpo.id, agora);

    const delVar = await chamar('DELETE', `/api/v1/orcamento/variantes/${v2.corpo.id}`, undefined, { atuarComo: 'engenheiro' });
    expect(delVar.status).toBe(200);
    expect(delVar.corpo.ok).toBe(true);
  });

  it('[S-02 + F-15] PUT revisao retorna 409 ao tentar alterar valor/área/prazo com cálculo aplicado e 400 ao vincular arquivo de outra obra', async () => {
    const { env, db } = criarBancoDeTeste();
    const chamar = criarChamador(env);
    const obraA = await criarObraEnviada(chamar, 'Obra A');
    const obraB = await criarObraEnviada(chamar, 'Obra B');
    const arqObraB = await subirPlanilha(chamar, obraB.fichaId, 'planilha-b.xlsx');

    const v = await chamar('POST', `/api/v1/obras/${obraA.fichaId}/orcamento/variantes`, { nome: 'Principal' }, { atuarComo: 'engenheiro' });
    const r = await chamar('POST', `/api/v1/orcamento/variantes/${v.corpo.id}/revisoes`, {}, { atuarComo: 'engenheiro' });
    const revId: string = r.corpo.id;

    // [F-15] Vincular arquivo de outra obra -> 400
    const arqOutro = await chamar('PUT', `/api/v1/orcamento/revisoes/${revId}`, {
      valor: 500000, area_m2: 800, prazo_dias: 90,
      condicoes: 'Padrão', resumo: 'Teste',
      planilha_arquivo_id: arqObraB,
    }, { atuarComo: 'engenheiro' });
    expect(arqOutro.status).toBe(400);

    // [S-02] Com cálculo aplicado do motor, tentar alterar valor/área/prazo manualmente -> 409
    const agora = new Date().toISOString();
    db.prepare(
      `UPDATE orcamento_revisoes SET valor_centavos = 50000000, area_m2 = 800, prazo_dias = 90, resumo = 'Resumo aplicado do motor', condicoes = 'Padrão' WHERE id = ?`,
    ).run(revId);
    db.prepare(
      `INSERT INTO motor_orcamentos
        (id, ficha_id, variante_id, revisao_id, itens, avisos, total_centavos, area_m2, prazo_dias, status, aplicado_em, criado_por, criado_em, atualizado_em)
       VALUES ('mo-s02', ?, ?, ?, '[]', '[]', 50000000, 800, 90, 'aplicado', ?, 'engenheiro@exemplo.com', ?, ?)`,
    ).run(obraA.fichaId, v.corpo.id, revId, agora, agora, agora);

    const alteraValor = await chamar('PUT', `/api/v1/orcamento/revisoes/${revId}`, {
      valor: 600000,
    }, { atuarComo: 'engenheiro' });
    expect(alteraValor.status).toBe(409);

    const alteraArea = await chamar('PUT', `/api/v1/orcamento/revisoes/${revId}`, {
      area_m2: 900,
    }, { atuarComo: 'engenheiro' });
    expect(alteraArea.status).toBe(409);

    const alteraPrazo = await chamar('PUT', `/api/v1/orcamento/revisoes/${revId}`, {
      prazo_dias: 120,
    }, { atuarComo: 'engenheiro' });
    expect(alteraPrazo.status).toBe(409);

    // Alterar apenas condições/resumo sem mexer em valor/área/prazo continua permitido (200)
    const alteraTexto = await chamar('PUT', `/api/v1/orcamento/revisoes/${revId}`, {
      condicoes: 'Entrada 30% + 5x',
      resumo: 'Resumo atualizado',
    }, { atuarComo: 'engenheiro' });
    expect(alteraTexto.status).toBe(200);
  });

  it('[Decisão A2 + F-14] GET /orcamento como diretor NÃO trava; planilha-diretor trava apenas aquela revisão; 404 não trava', async () => {
    const { env, db } = criarBancoDeTeste();
    const chamar = criarChamador(env);
    const { fichaId } = await criarObraEnviada(chamar, 'Obra A2');
    const planilhaId = await subirPlanilha(chamar, fichaId);
    const resumo = { valor: 450000, area_m2: 800, prazo_dias: 90, condicoes: 'Padrão', resumo: 'Resumo A2', planilha_arquivo_id: planilhaId };

    // Duas variantes publicadas: v1 (com motor aplicado) e v2 (sem motor aplicado)
    const v1 = await chamar('POST', `/api/v1/obras/${fichaId}/orcamento/variantes`, { nome: 'Com motor' }, { atuarComo: 'engenheiro' });
    const r1 = await chamar('POST', `/api/v1/orcamento/variantes/${v1.corpo.id}/revisoes`, {}, { atuarComo: 'engenheiro' });
    await chamar('PUT', `/api/v1/orcamento/revisoes/${r1.corpo.id}`, resumo, { atuarComo: 'engenheiro' });
    await chamar('POST', `/api/v1/orcamento/revisoes/${r1.corpo.id}/publicar`, {}, { atuarComo: 'engenheiro' });

    const v2 = await chamar('POST', `/api/v1/obras/${fichaId}/orcamento/variantes`, { nome: 'Sem motor' }, { atuarComo: 'engenheiro' });
    const r2 = await chamar('POST', `/api/v1/orcamento/variantes/${v2.corpo.id}/revisoes`, {}, { atuarComo: 'engenheiro' });
    await chamar('PUT', `/api/v1/orcamento/revisoes/${r2.corpo.id}`, resumo, { atuarComo: 'engenheiro' });
    await chamar('POST', `/api/v1/orcamento/revisoes/${r2.corpo.id}/publicar`, {}, { atuarComo: 'engenheiro' });

    const agora = new Date().toISOString();
    db.prepare(
      `INSERT INTO motor_orcamentos
        (id, ficha_id, variante_id, revisao_id, itens, avisos, total_centavos, area_m2, prazo_dias, status, aplicado_em, criado_por, criado_em, atualizado_em)
       VALUES ('mo-a2', ?, ?, ?, '[]', '[]', 45000000, 800, 90, 'aplicado', ?, 'engenheiro@exemplo.com', ?, ?)`,
    ).run(fichaId, v1.corpo.id, r1.corpo.id, agora, agora, agora);

    // 1. Diretor abre GET /obras/:fichaId/orcamento -> NÃO trava nenhuma revisão
    expect((await chamar('GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, { atuarComo: 'diretor' })).status).toBe(200);
    const eng1 = await chamar('GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, { atuarComo: 'engenheiro' });
    const rev1Eng1 = eng1.corpo.variantes.find((x: any) => x.id === v1.corpo.id).revisoes[0];
    const rev2Eng1 = eng1.corpo.variantes.find((x: any) => x.id === v2.corpo.id).revisoes[0];
    expect(rev1Eng1.pode_excluir_publicacao).toBe(true);
    expect(rev2Eng1.pode_excluir_publicacao).toBe(true);

    // 2. Diretor tenta abrir planilha-diretor da r2 (sem motor) -> 404 e NÃO trava visualização
    const planR2 = await chamar('GET', `/api/v1/orcamento/revisoes/${r2.corpo.id}/planilha-diretor`, undefined, { atuarComo: 'diretor' });
    expect(planR2.status).toBe(404);
    const eng2 = await chamar('GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, { atuarComo: 'engenheiro' });
    expect(eng2.corpo.variantes.find((x: any) => x.id === v2.corpo.id).revisoes[0].pode_excluir_publicacao).toBe(true);

    // 3. Diretor abre planilha-diretor da r1 -> 200 e trava APENAS r1 (r2 continua destravada)
    const planR1 = await chamar('GET', `/api/v1/orcamento/revisoes/${r1.corpo.id}/planilha-diretor`, undefined, { atuarComo: 'diretor' });
    expect(planR1.status).toBe(200);
    const eng3 = await chamar('GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, { atuarComo: 'engenheiro' });
    const rev1Eng3 = eng3.corpo.variantes.find((x: any) => x.id === v1.corpo.id).revisoes[0];
    const rev2Eng3 = eng3.corpo.variantes.find((x: any) => x.id === v2.corpo.id).revisoes[0];
    expect(rev1Eng3.pode_excluir_publicacao).toBe(false);
    expect(rev1Eng3.visualizada_diretor_em).toBeTruthy();
    expect(rev2Eng3.pode_excluir_publicacao).toBe(true);
    expect(rev2Eng3.visualizada_diretor_em).toBeFalsy();
  });

  it('[Decisão A1] dois descontos na mesma revisão mantêm histórico em descontos[] e retornam desconto_ativo/valor_final_centavos do último', async () => {
    const { env } = criarBancoDeTeste();
    const chamar = criarChamador(env);
    const { fichaId } = await criarObraEnviada(chamar, 'Obra A1');
    const planilhaId = await subirPlanilha(chamar, fichaId);

    const v = await chamar('POST', `/api/v1/obras/${fichaId}/orcamento/variantes`, { nome: 'Principal' }, { atuarComo: 'engenheiro' });
    const r = await chamar('POST', `/api/v1/orcamento/variantes/${v.corpo.id}/revisoes`, {}, { atuarComo: 'engenheiro' });
    await chamar('PUT', `/api/v1/orcamento/revisoes/${r.corpo.id}`, {
      valor: 500000, area_m2: 800, prazo_dias: 90,
      condicoes: 'Padrão', resumo: 'Resumo A1', planilha_arquivo_id: planilhaId,
    }, { atuarComo: 'engenheiro' });
    await chamar('POST', `/api/v1/orcamento/revisoes/${r.corpo.id}/publicar`, {}, { atuarComo: 'engenheiro' });
    await chamar('POST', `/api/v1/orcamento/revisoes/${r.corpo.id}/aprovar-interna`, {}, { atuarComo: 'diretor' });

    // Primeiro desconto: 5% -> R$ 475.000,00 (47_500_000 centavos)
    const d1 = await chamar('POST', `/api/v1/orcamento/revisoes/${r.corpo.id}/desconto`, {
      tipo: 'percentual', percentual: 5, motivo: 'Negociação inicial',
    }, { atuarComo: 'diretor' });
    expect(d1.status).toBe(201);

    // Segundo desconto: R$ 40.000,00 fixo -> R$ 460.000,00 (46_000_000 centavos)
    const d2 = await chamar('POST', `/api/v1/orcamento/revisoes/${r.corpo.id}/desconto`, {
      tipo: 'valor', valor_desconto: 40000, motivo: 'Fechamento à vista',
    }, { atuarComo: 'diretor' });
    expect(d2.status).toBe(201);

    const orc = await chamar('GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, { atuarComo: 'diretor' });
    const rev = orc.corpo.variantes[0].revisoes[0];
    expect(rev.descontos).toHaveLength(2);
    expect(rev.desconto_ativo).toBeDefined();
    expect(rev.desconto_ativo.id).toBe(d2.corpo.id);
    expect(rev.desconto_ativo.motivo).toBe('Fechamento à vista');
    expect(rev.valor_final_centavos).toBe(46_000_000);
  });
});

describe('Onda 2 — sincronização, permissões e motor itens (S-04, S-05, S-06, E-04, F-16)', () => {
  it('[S-04] aceitar sugestão de cidade (individual e aceitar-tudo) atualiza fichas.cidade na tabela fichas', async () => {
    const { env, db } = criarBancoDeTeste();
    const chamar = criarChamador(env);

    // Caso 1: aceite individual de cidade
    const obra1 = await criarObraEnviada(chamar, 'Obra S04 Individual');
    const link1 = await chamar('POST', `/api/v1/obras/${obra1.fichaId}/links-cliente`, {}, { atuarComo: 'diretor' });
    expect(link1.status).toBe(201);
    const token1: string = link1.corpo.url.split('/cliente/')[1];
    const envio1 = await chamar('POST', `/cliente/${token1}/enviar`, {
      cidade: 'Porto Seguro',
    });
    expect(envio1.status).toBe(201);
    const sug1 = await chamar('GET', `/api/v1/obras/${obra1.fichaId}/sugestoes`, undefined, { atuarComo: 'diretor' });
    const sug1Id: string = sug1.corpo.sugestoes[0].id;
    const aceitar1 = await chamar('POST', `/api/v1/sugestoes/${sug1Id}/campos/cidade`, { decisao: 'aceitar' }, { atuarComo: 'diretor' });
    expect(aceitar1.status).toBe(200);
    const row1 = db.prepare('SELECT cidade FROM fichas WHERE id = ?').get(obra1.fichaId) as { cidade: string };
    expect(row1.cidade).toBe('Porto Seguro');

    // Caso 2: aceitar-tudo com cidade
    const obra2 = await criarObraEnviada(chamar, 'Obra S04 Lote');
    const link2 = await chamar('POST', `/api/v1/obras/${obra2.fichaId}/links-cliente`, {}, { atuarComo: 'diretor' });
    expect(link2.status).toBe(201);
    const token2: string = link2.corpo.url.split('/cliente/')[1];
    const envio2 = await chamar('POST', `/cliente/${token2}/enviar`, {
      cidade: 'Teixeira de Freitas',
    });
    expect(envio2.status).toBe(201);
    const sug2 = await chamar('GET', `/api/v1/obras/${obra2.fichaId}/sugestoes`, undefined, { atuarComo: 'diretor' });
    const sug2Id: string = sug2.corpo.sugestoes[0].id;
    const aceitarTudo = await chamar('POST', `/api/v1/sugestoes/${sug2Id}/aceitar-tudo`, {}, { atuarComo: 'diretor' });
    expect(aceitarTudo.status).toBe(200);
    const row2 = db.prepare('SELECT cidade FROM fichas WHERE id = ?').get(obra2.fichaId) as { cidade: string };
    expect(row2.cidade).toBe('Teixeira de Freitas');
  });

  it('[S-05] excluir ficha (DELETE /api/v1/fichas/:id) oculta a solicitação vinculada em GET /api/v1/solicitacoes', async () => {
    const { env } = criarBancoDeTeste();
    const chamar = criarChamador(env);
    const { fichaId, solicitacaoId } = await criarObraEnviada(chamar, 'Obra S05');

    const antes = await chamar('GET', '/api/v1/solicitacoes', undefined, { atuarComo: 'engenheiro' });
    expect(antes.status).toBe(200);
    expect(antes.corpo.solicitacoes.some((s: any) => s.id === solicitacaoId)).toBe(true);

    const del = await chamar('DELETE', `/api/v1/fichas/${fichaId}`, undefined, { atuarComo: 'diretor' });
    expect(del.status).toBe(200);

    const depois = await chamar('GET', '/api/v1/solicitacoes', undefined, { atuarComo: 'engenheiro' });
    expect(depois.status).toBe(200);
    expect(depois.corpo.solicitacoes.some((s: any) => s.id === solicitacaoId)).toBe(false);
  });

  it('[S-06 + E-04] POST /api/v1/avisos/:id/lido funciona com X-Atuar-Como; agente de IA é bloqueado (403) em CONFIRMACAO_HUMANA', async () => {
    const { env, db } = criarBancoDeTeste();
    const chamar = criarChamador(env);
    const { fichaId } = await criarObraEnviada(chamar, 'Obra S06');

    // [S-06] Aviso gerado ao enviar a ficha para o engenheiro -> marcar lido com X-Atuar-Como: engenheiro
    const listaAvisos = await chamar('GET', '/api/v1/avisos', undefined, { atuarComo: 'engenheiro' });
    expect(listaAvisos.status).toBe(200);
    expect(listaAvisos.corpo.avisos.length).toBeGreaterThan(0);
    const avisoId: string = listaAvisos.corpo.avisos[0].id;

    const lido = await chamar('POST', `/api/v1/avisos/${avisoId}/lido`, {}, { atuarComo: 'engenheiro' });
    expect(lido.status).toBe(200);
    expect(lido.corpo.ok).toBe(true);

    // [E-04] Agente de IA com permissão de CONFIRMACAO_HUMANA na chave é bloqueado (403) pelo middleware
    const chave = 'chave-agente-onda2-confirmacao-humana';
    db.prepare('INSERT INTO chaves_servico (id, nome, hash, permissoes, criado_em) VALUES (?, ?, ?, ?, ?)')
      .run(
        'agente-onda2',
        'Agente Onda 2',
        await sha256hex(chave),
        JSON.stringify(['ficha.ver', 'ficha.excluir', 'orcamento.aprovar_interno', 'orcamento.desconto']),
        new Date().toISOString(),
      );
    const auth = { Authorization: `Bearer ${chave}` };

    // fiha.excluir está em CONFIRMACAO_HUMANA -> 403
    const delAgente = await chamar('DELETE', `/api/v1/fichas/${fichaId}`, undefined, { cabecalhos: auth });
    expect(delAgente.status).toBe(403);
    expect(delAgente.corpo.erro).toContain('confirmação humana');
  });

  it('[F-16] PUT /api/v1/motor/orcamentos/:id/itens preserva memoria distinta entre duas peças que compartilham codigo peca_m3', async () => {
    const { env, db } = criarBancoDeTeste();
    const chamar = criarChamador(env);
    const { fichaId } = await criarObraEnviada(chamar, 'Obra F16');
    const agora = new Date().toISOString();
    const itensIniciais: ItemCalculado[] = [
      {
        secao: 'PEÇAS AVULSAS',
        codigo: 'peca_m3',
        descricao: 'Pilar especial A',
        unidade: 'm3',
        quantidade: 4,
        preco_base_unit_centavos: 570000,
        acrescimo_entrega_montagem_centavos: 0,
        preco_unit_centavos: 570000,
        total_centavos: 2_280_000,
        origem: 'tabela',
        memoria: 'Memória exclusiva do Pilar A (4 m³)',
      },
      {
        secao: 'PEÇAS AVULSAS',
        codigo: 'peca_m3',
        descricao: 'Viga especial B',
        unidade: 'm3',
        quantidade: 6,
        preco_base_unit_centavos: 570000,
        acrescimo_entrega_montagem_centavos: 0,
        preco_unit_centavos: 570000,
        total_centavos: 3_420_000,
        origem: 'tabela',
        memoria: 'Memória exclusiva da Viga B (6 m³)',
      },
    ];
    db.prepare(
      `INSERT INTO motor_orcamentos
        (id, ficha_id, itens, avisos, total_centavos, area_m2, prazo_dias, status, criado_por, criado_em, atualizado_em)
       VALUES ('mo-f16', ?, ?, '[]', 5700000, 800, 90, 'rascunho', 'engenheiro@exemplo.com', ?, ?)`,
    ).run(fichaId, JSON.stringify(itensIniciais), agora, agora);

    const put = await chamar('PUT', '/api/v1/motor/orcamentos/mo-f16/itens', {
      itens: [
        {
          secao: 'PEÇAS AVULSAS',
          codigo: 'peca_m3',
          descricao: 'Pilar especial A',
          unidade: 'm3',
          quantidade: 5,
          preco_base_unit_centavos: 570000,
        },
        {
          secao: 'PEÇAS AVULSAS',
          codigo: 'peca_m3',
          descricao: 'Viga especial B',
          unidade: 'm3',
          quantidade: 7,
          preco_base_unit_centavos: 570000,
        },
      ],
    }, { atuarComo: 'engenheiro' });
    expect(put.status).toBe(200);
    const salvos = put.corpo.itens as ItemCalculado[];
    expect(salvos).toHaveLength(2);
    expect(salvos[0].descricao).toBe('Pilar especial A');
    expect(salvos[0].memoria).toBe('Memória exclusiva do Pilar A (4 m³)');
    expect(salvos[1].descricao).toBe('Viga especial B');
    expect(salvos[1].memoria).toBe('Memória exclusiva da Viga B (6 m³)');
  });
});
