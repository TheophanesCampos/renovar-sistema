import { describe, expect, it } from 'vitest';
import app from '../src/index';
import type { Env } from '../src/types';
import {
  INTERRUPTORES_PADRAO,
  TEXTOS_V1,
  montarBlocoFinal,
  validarTextos,
} from '../src/motor-textos';
import { gerarPlanilhaImpressaHtml } from '../src/motor-planilha';
import type { ItemCalculado } from '../src/motor-calculo';
import { criarBancoDeTeste } from './helpers/d1-mock';

function criarChamador(envBase: Env) {
  return async (
    metodo: string,
    caminho: string,
    corpo?: unknown,
    opcoes: { atuarComo?: string } = {},
  ): Promise<{ status: number; corpo: any; texto: string }> => {
    const headers: Record<string, string> = {};
    if (opcoes.atuarComo) headers['X-Atuar-Como'] = opcoes.atuarComo;
    let body: BodyInit | undefined;
    if (corpo !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(corpo);
    }
    const r = await app.request(`http://localhost${caminho}`, { method: metodo, headers, body }, envBase);
    const texto = await r.text();
    let json: any = null;
    try { json = JSON.parse(texto); } catch { /* resposta não-JSON */ }
    return { status: r.status, corpo: json, texto };
  };
}

describe('Onda 4A — [E-03] índices de performance no D1', () => {
  it('migration 0013 cria todos os índices esperados no banco', () => {
    const { db } = criarBancoDeTeste();
    const indices = (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all() as Array<{ name: string }>
    ).map((r) => r.name);

    for (const esperado of [
      'idx_eventos_entidade_criado',
      'idx_historico_ficha_quando',
      'idx_motor_orcamentos_revisao_status',
      'idx_motor_orcamentos_variante',
      'idx_motor_quantitativos_variante',
      'idx_motor_quantitativos_revisao',
      'idx_motor_insumos_status_versao',
      'idx_motor_textos_status_versao',
      'idx_descontos_revisao_criado',
      'idx_motor_comp_itens_comp_ordem',
    ]) {
      expect(indices).toContain(esperado);
    }
  });
});

describe('Onda 4A — [E-01] interruptores de textos por chave explícita', () => {
  it('desliga cláusula mesmo quando o texto é totalmente reescrito pelo engenheiro', () => {
    const contratanteEditado = [...TEXTOS_V1.obrigacoesContratante];
    contratanteEditado[4] = 'Infraestrutura de apoio em obra sob responsabilidade da contratante.';
    contratanteEditado[7] = 'Estadia e refeições da equipe de montagem por conta do cliente.';
    contratanteEditado[8] = 'Insumos básicos de concreto da fundação fornecidos no local.';
    const consideracoesEditadas = [...TEXTOS_V1.consideracoes];
    consideracoesEditadas[4] = 'Direito de fixar placa institucional da {contratado} durante a montagem.';

    const textos = validarTextos({
      obrigacoesContratante: contratanteEditado,
      consideracoes: consideracoesEditadas,
    });

    const bloco = montarBlocoFinal(textos, {
      prazoDias: 60,
      pagamento: 'A combinar',
      validadeDias: 15,
      validadeData: '31/12/2026',
      contratado: 'RENOVAR',
      interruptores: {
        hospedagem: false,
        materiaisFundacao: false,
        canteiro: false,
        placa: false,
      },
      naoInclui: [],
    });

    const tudo = bloco.map((l) => l.texto).join('\n');
    expect(tudo).not.toContain('Infraestrutura de apoio em obra');
    expect(tudo).not.toContain('Estadia e refeições');
    expect(tudo).not.toContain('Insumos básicos de concreto');
    expect(tudo).not.toContain('placa institucional');
  });

  it('mantém fallback legado para bibliotecas antigas sem chavesContratante', () => {
    const legado = {
      ...TEXTOS_V1,
      chavesContratante: undefined,
      chavesConsideracoes: undefined,
    };
    const bloco = montarBlocoFinal(legado, {
      prazoDias: 60,
      pagamento: 'A combinar',
      validadeDias: 15,
      validadeData: '31/12/2026',
      contratado: 'RENOVAR',
      interruptores: { ...INTERRUPTORES_PADRAO, hospedagem: false, placa: false },
      naoInclui: [],
    });
    const tudo = bloco.map((l) => l.texto).join('\n');
    expect(tudo).not.toContain('Fornecer hospedagem');
    expect(tudo).not.toContain('placa de publicidade');
    expect(tudo).toContain('Canteiro de obras');
  });
});

describe('Onda 4A — [E-02] detalhe público indexado por código', () => {
  it('exibe detalhe público pelo código mesmo com descrição customizada', () => {
    const itemCustom: ItemCalculado = {
      secao: 'COBERTURA',
      codigo: 'cobertura_m2',
      descricao: 'Cobertura metálica termoacústica personalizada',
      unidade: 'm2',
      quantidade: 800,
      preco_unit_centavos: 12000,
      total_centavos: 9_600_000,
      origem: 'tabela',
    };
    const html = gerarPlanilhaImpressaHtml(
      {
        codigoObra: '2026-010',
        cliente: 'Cliente E02',
        cidade: 'Eunápolis',
        variante: 'Padrão',
        revisaoRotulo: 'Rev. 00',
        dataEmissao: '2026-12-17T12:00:00Z',
        validadeDias: 15,
        largura: 20,
        comprimento: 40,
        peDireito: 6,
        areaM2: 800,
        prazoDias: 60,
        pagamento: 'A combinar',
        condicoes: '',
      },
      [itemCustom],
    );
    expect(html).toContain('Cobertura metálica termoacústica personalizada');
    expect(html).toContain('Telhas e terças já incluídas.');
  });
});

describe('Onda 4A — [E-03] consulta em lote de composições e orçamento sem N+1', () => {
  it('GET /api/v1/motor/composicoes carrega itens de múltiplas composições em lote na ordem correta', async () => {
    const { env } = criarBancoDeTeste();
    const chamar = criarChamador(env);

    const c1 = await chamar('POST', '/api/v1/motor/composicoes', {
      codigo: 'COMP-1',
      descricao: 'Composição Alfa',
      unidade: 'm2',
      itens: [
        { descricao: 'Insumo A', unidade: 'un', quantidade: 2, preco_centavos: 1500 },
        { descricao: 'Insumo B', unidade: 'm', quantidade: 3, preco_centavos: 1000 },
      ],
    }, { atuarComo: 'engenheiro' });
    expect(c1.status).toBe(201);

    const c2 = await chamar('POST', '/api/v1/motor/composicoes', {
      codigo: 'COMP-2',
      descricao: 'Composição Beta',
      unidade: 'un',
      itens: [
        { descricao: 'Insumo C', unidade: 'un', quantidade: 1, preco_centavos: 5000 },
      ],
    }, { atuarComo: 'engenheiro' });
    expect(c2.status).toBe(201);

    const lista = await chamar('GET', '/api/v1/motor/composicoes', undefined, { atuarComo: 'engenheiro' });
    expect(lista.status).toBe(200);
    expect(lista.corpo.composicoes).toHaveLength(2);
    expect(lista.corpo.composicoes[0].descricao).toBe('Composição Alfa');
    expect(lista.corpo.composicoes[0].itens).toHaveLength(2);
    expect(lista.corpo.composicoes[0].total_centavos).toBe(6000);
    expect(lista.corpo.composicoes[1].descricao).toBe('Composição Beta');
    expect(lista.corpo.composicoes[1].itens).toHaveLength(1);
    expect(lista.corpo.composicoes[1].total_centavos).toBe(5000);
  });

  it('GET /api/v1/obras/:fichaId/orcamento retorna múltiplas variantes e revisões corretamente', async () => {
    const { env } = criarBancoDeTeste();
    const chamar = criarChamador(env);

    const f = await chamar('POST', '/api/v1/fichas', {}, { atuarComo: 'diretor' });
    const fichaId: string = f.corpo.id;
    const lado = { divisa: false, alvenaria: 'nao', platibanda: false, calha: false };
    await chamar('PUT', `/api/v1/fichas/${fichaId}`, {
      versao: 1,
      dados: {
        cliente: { nome: 'Cliente Lote', telefone: '(73) 99999-0000' },
        obra: { cidade: 'Eunápolis', prazoDesejadoData: '2026-12-30' },
        galpao: { largura: 20, comprimento: 40, peDireito: 6 },
        lados: { frente: lado, fundo: lado, esquerda: lado, direita: lado },
      },
    }, { atuarComo: 'diretor' });
    const enviada = await chamar('POST', `/api/v1/fichas/${fichaId}/enviar`, { versao: 2 }, { atuarComo: 'diretor' });
    expect(enviada.status).toBe(200);
    const sol = await chamar('GET', `/api/v1/obras/${fichaId}`, undefined, { atuarComo: 'engenheiro' });
    const solId: string = sol.corpo.solicitacao.id;
    const ciencia = await chamar('POST', `/api/v1/solicitacoes/${solId}/ciencia`, { acao: 'confirmar' }, { atuarComo: 'engenheiro' });
    expect(ciencia.status).toBe(200);

    const v1 = await chamar('POST', `/api/v1/obras/${fichaId}/orcamento/variantes`, { nome: 'Sem baldrame' }, { atuarComo: 'engenheiro' });
    const v2 = await chamar('POST', `/api/v1/obras/${fichaId}/orcamento/variantes`, { nome: 'Com baldrame' }, { atuarComo: 'engenheiro' });
    expect(v1.status).toBe(201);
    expect(v2.status).toBe(201);

    const r1 = await chamar('POST', `/api/v1/orcamento/variantes/${v1.corpo.id}/revisoes`, {}, { atuarComo: 'engenheiro' });
    const r2 = await chamar('POST', `/api/v1/orcamento/variantes/${v2.corpo.id}/revisoes`, {}, { atuarComo: 'engenheiro' });
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    await chamar('PUT', `/api/v1/orcamento/revisoes/${r1.corpo.id}`, {
      valor_centavos: 10000000, area_m2: 800, prazo_dias: 60, resumo: 'Rev 00 v1',
    }, { atuarComo: 'engenheiro' });
    await chamar('PUT', `/api/v1/orcamento/revisoes/${r2.corpo.id}`, {
      valor_centavos: 12000000, area_m2: 800, prazo_dias: 60, resumo: 'Rev 00 v2',
    }, { atuarComo: 'engenheiro' });

    const orc = await chamar('GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, { atuarComo: 'engenheiro' });
    expect(orc.status).toBe(200);
    expect(orc.corpo.variantes).toHaveLength(2);
    expect(orc.corpo.variantes[0].revisoes).toHaveLength(1);
    expect(orc.corpo.variantes[1].revisoes).toHaveLength(1);
    expect(orc.corpo.variantes[0].revisoes[0].valor_centavos).toBe(10000000);
    expect(orc.corpo.variantes[1].revisoes[0].valor_centavos).toBe(12000000);
  });
});
