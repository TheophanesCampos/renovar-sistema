import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import app from '../src/index';
import {
  calcularOrcamentoMotor, dadosFichaMotor, itensPublicos, pesoPecasToneladas,
  tabelaOficialEunapolis2025, TABELA_OFICIAL_NOME, validarQuantitativos,
} from '../src/motor-calculo';
import { nomeArquivoPlanilha, sanitizarNomeArquivo } from '../src/motor-planilha';
import type { Env } from '../src/types';

// Pacote orçamento (16/12/2026): tabela oficial Eunápolis 2025,
// conversões interno->cliente, peso obrigatório, catálogo de itens
// especiais, página Orçamentos só do engenheiro e nome do arquivo.

const ficha = dadosFichaMotor({
  galpao: { largura: 20, comprimento: 40, peDireito: 6, telhado: { aguas: 2, inclinacaoPct: 20 } },
  adicionais: { piso: { tem: true } },
  lados: { frente: { calha: true, portoes: [{ qtd: 1, largura: 5, altura: 6 }] } },
});

describe('tabela oficial Eunápolis 2025 (planilha modelo)', () => {
  it('valores da aba PREÇOS PADRÃO, padrão=máximo, +25/-15 só sem faixa', () => {
    const tabela = new Map(tabelaOficialEunapolis2025().map((p) => [p.codigo, p]));
    const faixa = (codigo: string, min: number, max: number) => {
      expect(tabela.get(codigo)).toMatchObject({
        preco_min_centavos: min * 100, preco_max_centavos: max * 100,
        preco_padrao_centavos: max * 100,
      });
    };
    faixa('fundacao_m2', 55, 70);
    faixa('fundacao_m3', 1250, 1350);
    faixa('estrutura_m2', 270, 300);
    faixa('cobertura_m2', 110, 120);
    faixa('fechamento_m2', 240, 260);
    faixa('peca_m3', 5550, 5700);
    faixa('calha_m', 350, 440);
    faixa('laje_m2', 350, 380);
    faixa('piso_m2', 230, 250);
    faixa('escada_un', 25000, 29000);
    // Valor único na planilha: padrão = valor, mínima -15%, máxima +25%.
    expect(tabela.get('porta_un')).toMatchObject({
      preco_min_centavos: 1_275_000, preco_max_centavos: 1_875_000, preco_padrao_centavos: 1_500_000,
    });
    expect(tabela.get('banheiro_un')).toMatchObject({
      preco_min_centavos: 1_700_000, preco_max_centavos: 2_500_000, preco_padrao_centavos: 2_000_000,
    });
    // Sem Eunápolis (só INCOLAJES): zerado, sem inventar.
    for (const codigo of ['anexo_m2', 'marquise_m2', 'lanternim_m2']) {
      expect(tabela.get(codigo)?.preco_padrao_centavos).toBe(0);
    }
  });

  it('seed idempotente: fictícia arquivada no histórico, oficial ativa, rodar de novo não duplica', () => {
    const db = new DatabaseSync(':memory:');
    for (const arquivo of readdirSync('migrations').sort()) {
      db.exec(readFileSync(`migrations/${arquivo}`, 'utf8'));
    }
    db.exec(`INSERT INTO motor_tabelas_preco VALUES
      ('tabela-exemplo-motor', 'Exemplo de teste (fictícia)', 'Eunápolis', 2026, 1, 'ativa', 'teste', '2026-12-16')`);
    const seed = readFileSync('scripts/seed-tabela-oficial-eunapolis-2025.sql', 'utf8');
    db.exec(seed);
    db.exec(seed); // idempotente
    const tabelas = db.prepare('SELECT id, nome, status, versao FROM motor_tabelas_preco ORDER BY criado_em, id')
      .all() as any[];
    expect(tabelas).toHaveLength(2); // histórico preservado, nada apagado
    expect(tabelas.find((t) => t.id === 'tabela-exemplo-motor').status).toBe('arquivada');
    const oficial = tabelas.find((t) => t.nome === TABELA_OFICIAL_NOME);
    expect(oficial.status).toBe('ativa');
    const precos = db.prepare('SELECT codigo, preco_padrao_centavos FROM motor_precos WHERE tabela_id = ?')
      .all(oficial.id) as any[];
    expect(precos).toHaveLength(tabelaOficialEunapolis2025().length);
    expect(precos.find((p) => p.codigo === 'estrutura_m2').preco_padrao_centavos).toBe(30_000);
    // Versão nova do engenheiro: seed de novo não atropela.
    db.exec(`UPDATE motor_tabelas_preco SET status = 'arquivada' WHERE id = '${oficial.id}';
      INSERT INTO motor_tabelas_preco VALUES ('v2', '${TABELA_OFICIAL_NOME}', 'Eunápolis', 2025, 2, 'ativa', 'eng', '2026-12-17')`);
    db.exec(seed);
    const depois = db.prepare("SELECT status FROM motor_tabelas_preco WHERE id = 'v2'").get() as any;
    expect(depois.status).toBe('ativa');
  });
});

describe('conversões interno -> cliente', () => {
  it('escada m³->un, piso m³->m², banheiro m² CUB->un, portão m²->unitário', () => {
    const q = validarQuantitativos({
      areas: { projecao_m2: 800, cobertura_m2: 840 },
      peso_total_t: 80,
      escada: { quantidade: 1, volume_m3: 5 },
      piso: { area_m2: 800, volume_m3: 96, espessura_m: 0.12 },
      banheiro: { quantidade: 1, area_m2: 10 },
      portoes: [{ descricao: 'Portão frontal (execução)', quantidade: 1, largura_m: 5, altura_m: 6 }],
    })!;
    const r = calcularOrcamentoMotor(ficha, q, tabelaOficialEunapolis2025(), {}, [], {
      cubCentavosM2: 250_000, // R$ 2.500/m² informado pelo engenheiro
      portaoCentavosM2: 50_000, // R$ 500/m² informado pelo engenheiro
    });
    const porCodigo = (codigo: string) => r.itens.find((i) => i.codigo === codigo)!;
    // Escada: 5 m³ x R$ 5.700 = R$ 28.500 -> 1 un (dentro da faixa 25-29 mil)
    expect(porCodigo('escada_un')).toMatchObject({ unidade: 'un', quantidade: 1, total_centavos: 2_850_000 });
    expect(porCodigo('escada_un').memoria).toContain('m³');
    // Piso: 96 m³, espessura 12 cm -> 800 m² a R$ 250/m²
    expect(porCodigo('piso_m2')).toMatchObject({ unidade: 'm2', quantidade: 800, total_centavos: 20_000_000 });
    expect(porCodigo('piso_m2').memoria).toContain('m³');
    // Banheiro: 10 m² x CUB R$ 2.500 = R$ 25.000 -> 1 un
    expect(porCodigo('banheiro_un')).toMatchObject({ unidade: 'un', quantidade: 1, total_centavos: 2_500_000 });
    expect(porCodigo('banheiro_un').memoria).toContain('CUB');
    // Portão: 30 m² x R$ 500 = R$ 15.000 -> valor unitário
    expect(porCodigo('porta_un')).toMatchObject({ unidade: 'un', quantidade: 1, total_centavos: 1_500_000 });
    expect(porCodigo('porta_un').memoria).toContain('m²');
    // Planilha/resumo do cliente: sem memória, sem CUB, sem m³ interno.
    const publicos = JSON.stringify(itensPublicos(r.itens));
    expect(publicos).not.toMatch(/memoria|CUB|Interno/);
  });

  it('sem CUB/preço do portão: cai na tabela e avisa, sem inventar', () => {
    const q = validarQuantitativos({
      areas: { projecao_m2: 800 },
      peso_total_t: 80,
      banheiro: { quantidade: 1, area_m2: 10 },
      portoes: [{ descricao: 'Portão (execução)', quantidade: 2, area_m2: 30 }],
    })!;
    const r = calcularOrcamentoMotor(ficha, q, tabelaOficialEunapolis2025());
    expect(r.itens.find((i) => i.codigo === 'banheiro_un')?.total_centavos).toBe(2_000_000);
    expect(r.itens.find((i) => i.codigo === 'porta_un')?.total_centavos).toBe(3_000_000);
    expect(r.avisos.some((a) => a.includes('CUB vazio'))).toBe(true);
    expect(r.avisos.some((a) => a.includes('preço por m² vazio'))).toBe(true);
  });

  it('portão da ficha é vão: avisa e não entra automático', () => {
    const q = validarQuantitativos({ areas: { projecao_m2: 800 }, peso_total_t: 80 })!;
    const r = calcularOrcamentoMotor(ficha, q, tabelaOficialEunapolis2025());
    expect(r.itens.some((i) => i.codigo === 'porta_un')).toBe(false);
    expect(r.avisos.some((a) => a.includes('vão') && a.includes('não entrou automática'))).toBe(true);
  });

  it('composição sem duplicar: índices incluem pilares/tesouras/terças/sapatas/cálices', () => {
    const q = validarQuantitativos({
      areas: { projecao_m2: 800, cobertura_m2: 815.84, fechamento_m2: 760, laje_m2: 240 },
      comprimentos: { calha_m: 80, baldrame_m: 120 },
      volumes: { baldrame_m3: 9.6, fundacao_m3: 18 },
      peso_total_t: 103.9,
      pecas: [
        { tipo: 'pilar_lateral', descricao: 'Pilares laterais', quantidade: 14, volume_m3: 11.39 },
        { tipo: 'pilar_oitao', descricao: 'Pilares intermediários de oitão', quantidade: 2, volume_m3: 1.76 },
        { tipo: 'toco_baldrame', descricao: 'Tocos do baldrame', quantidade: 4, volume_m3: 0.59 },
        { tipo: 'tesoura', descricao: 'Tesouras de cobertura', quantidade: 7, volume_m3: 8.4 },
        { tipo: 'terca', descricao: 'Terças de cobertura', quantidade: 72, volume_m3: 4.8 },
        { tipo: 'baldrame', descricao: 'Vigas baldrame frente/fundo', quantidade: 8, volume_m3: 2.4 },
        { tipo: 'baldrame', descricao: 'Vigas baldrame laterais', quantidade: 12, volume_m3: 7.2 },
        { tipo: 'sapata', descricao: 'Sapatas dos pilares e tocos', quantidade: 20, volume_m3: 13 },
        { tipo: 'calice', descricao: 'Cálices dos pilares e tocos', quantidade: 20, volume_m3: 5 },
        { tipo: 'pilar_mezanino', descricao: 'Pilares de apoio do mezanino', quantidade: 4, volume_m3: 2 },
      ],
    })!;
    const r = calcularOrcamentoMotor(ficha, q, tabelaOficialEunapolis2025());
    const descricoes = r.itens.map((i) => i.descricao);
    // Incluídas nos índices: não repetem como peça adicional.
    for (const fora of ['Pilares laterais', 'Tesouras de cobertura', 'Terças de cobertura',
      'Sapatas dos pilares', 'Vigas baldrame frente', 'Vigas baldrame laterais']) {
      expect(descricoes.some((d) => d.includes(fora))).toBe(false);
    }
    expect(r.itens.some((i) => i.codigo === 'fundacao_m3')).toBe(false);
    // Fechamento com nome correto; baldrame uma vez (9,6 m³) sobe para
    // FECHAMENTOS por sustentar a alvenaria/placas, junto de tocos e
    // cálices dos tocos (4/20 de 5 m³ = 1 m³). Oitão em adicionais.
    const fechamento = r.itens.find((i) => i.codigo === 'fechamento_m2')!;
    expect(fechamento.descricao)
      .toBe('Fechamento em alvenaria de blocos de concreto ou placas de concreto');
    expect(fechamento.secao).toBe('FECHAMENTOS');
    const baldrame = r.itens.filter((i) => i.codigo === 'baldrame_m3');
    expect(baldrame).toHaveLength(1);
    expect(baldrame[0].quantidade).toBe(9.6);
    expect(baldrame[0].secao).toBe('FECHAMENTOS');
    expect(descricoes.some((d) => d.includes('Pilares intermediários de oitão'))).toBe(true);
    const tocos = r.itens.find((i) => i.descricao.includes('Tocos do baldrame'))!;
    expect(tocos.secao).toBe('FECHAMENTOS');
    const calicesTocos = r.itens.find((i) => i.descricao.includes('Cálices dos tocos'))!;
    expect(calicesTocos.quantidade).toBe(1);
    expect(calicesTocos.secao).toBe('FECHAMENTOS');
    // Apoio do mezanino no item/seção do mezanino.
    const apoio = r.itens.find((i) => i.descricao.includes('apoio do mezanino'))!;
    expect(apoio.secao).toBe('MEZANINO');
    expect(r.avisos.some((a) => a.includes('não repetidas em adicionais'))).toBe(true);
  });

  it('sem fechamento: baldrame e tocos ficam em adicionais', () => {
    const q = validarQuantitativos({
      areas: { projecao_m2: 800, cobertura_m2: 815.84 },
      volumes: { baldrame_m3: 9.6 },
      peso_total_t: 103.9,
      pecas: [
        { tipo: 'toco_baldrame', descricao: 'Tocos do baldrame', quantidade: 4, volume_m3: 0.59 },
        { tipo: 'calice_toco', descricao: 'Cálices dos tocos', quantidade: 4, volume_m3: 1 },
      ],
    })!;
    const r = calcularOrcamentoMotor(ficha, q, tabelaOficialEunapolis2025());
    expect(r.itens.some((i) => i.codigo === 'fechamento_m2')).toBe(false);
    expect(r.itens.find((i) => i.codigo === 'baldrame_m3')?.secao).toBe('ADICIONAIS');
    expect(r.itens.find((i) => i.descricao.includes('Tocos do baldrame'))?.secao)
      .toBe('ADICIONAIS');
    expect(r.itens.find((i) => i.descricao.includes('Cálices dos tocos'))?.secao)
      .toBe('ADICIONAIS');
  });

  it('peso só explícito: volume não estima', () => {
    const semPeso = validarQuantitativos({
      areas: { projecao_m2: 800 },
      pecas: [{ tipo: 'pilar', descricao: 'Pilares', quantidade: 10, volume_m3: 20 }],
    })!;
    expect(pesoPecasToneladas(semPeso)).toBeNull();
    const comPeso = validarQuantitativos({ areas: { projecao_m2: 800 }, peso_total_t: 80 })!;
    expect(pesoPecasToneladas(comPeso)).toBe(80);
  });
});

describe('nome do arquivo cliente-projeto-revisão-obra-cidade', () => {
  it('sanitiza acento, espaço e símbolo', () => {
    expect(sanitizarNomeArquivo('Agrospice Agrícola LTDA')).toBe('Agrospice-Agricola-LTDA');
    expect(sanitizarNomeArquivo('  Rev. 00 / teste ')).toBe('Rev-00-teste');
    expect(sanitizarNomeArquivo('')).toBe('sem-nome');
    const nome = nomeArquivoPlanilha({
      cliente: 'Cliente Exemplo LTDA', variante: 'Com baldrame', revisaoRotulo: 'Rev. 00',
      codigoObra: '2026-010', cidade: 'Porto Seguro', dataEmissao: '2026-12-16',
      validadeDias: 15, largura: 20, comprimento: 40, peDireito: 6, areaM2: 800,
      prazoDias: 90, pagamento: '', condicoes: '',
    }, 'xlsx');
    expect(nome).toBe('Cliente-Exemplo-LTDA-Com-baldrame-Rev-00-2026-010-Porto-Seguro.xlsx');
  });
});

// ---------- Integração: rotas novas + fronteira + bloqueios ----------
class Preparado {
  constructor(private db: DatabaseSync, private sql: string, private params: unknown[] = []) {}
  bind(...params: unknown[]): Preparado { return new Preparado(this.db, this.sql, params); }
  async first<T>(): Promise<T | null> {
    return (this.db.prepare(this.sql).get(...(this.params as never[])) as T) ?? null;
  }
  async all<T>(): Promise<{ results: T[] }> {
    return { results: this.db.prepare(this.sql).all(...(this.params as never[])) as T[] };
  }
  async run(): Promise<{ meta: { changes: number; last_row_id: number } }> {
    const r = this.db.prepare(this.sql).run(...(this.params as never[]));
    return { meta: { changes: Number(r.changes), last_row_id: 0 } };
  }
}

function bancoDeTeste(): Env {
  const db = new DatabaseSync(':memory:');
  for (const arquivo of readdirSync('migrations').sort()) {
    db.exec(readFileSync(`migrations/${arquivo}`, 'utf8'));
  }
  db.exec(`
    INSERT INTO usuarios (email, nome, perfil, ativo, telefone, administrador, eh_teste) VALUES
      ('dev@exemplo.com', 'Dev (teste)', 'desenvolvedor', 1, NULL, 1, 1),
      ('diretor@exemplo.com', 'Diretor (teste)', 'diretor', 1, NULL, 1, 1),
      ('engenheiro@exemplo.com', 'Engenheiro (teste)', 'engenheiro', 1, NULL, 0, 1),
      ('encarregado@exemplo.com', 'Encarregado (teste)', 'encarregado', 1, NULL, 0, 1);
    INSERT INTO fichas (id, codigo, status, cliente, cidade, dados, versao, criado_por, criado_em, atualizado_em, origem)
    VALUES ('obra-pacote', '2026-010', 'enviada', 'Cliente Exemplo LTDA', 'Porto Seguro',
      '{"cliente":{"nome":"Cliente Exemplo LTDA"},"obra":{"cidade":"Porto Seguro","uf":"BA","distanciaKm":62},"galpao":{"largura":20,"comprimento":40,"peDireito":6,"telhado":{"aguas":2,"inclinacaoPct":20}},"adicionais":{"piso":{"tem":true}},"lados":{"frente":{"calha":true,"portoes":[{"qtd":1,"largura":5,"altura":6}]}}}',
      2, 'diretor@exemplo.com', '2026-12-16T12:00:00.000Z', '2026-12-16T12:00:00.000Z', 'solicitacao');
    INSERT INTO solicitacoes_orcamento (id, ficha_id, cliente, cidade, descricao, status, origem, solicitado_por, criado_em, atualizado_em)
    VALUES ('sol-pacote', 'obra-pacote', 'Cliente Exemplo LTDA', 'Porto Seguro', 'Galpão 20x40', 'em_elaboracao', 'solicitacao', 'diretor@exemplo.com', '2026-12-16T12:00:00.000Z', '2026-12-16T12:00:00.000Z');
  `);
  db.exec(readFileSync('scripts/seed-tabela-oficial-eunapolis-2025.sql', 'utf8'));
  return {
    DB: { prepare: (sql: string) => new Preparado(db, sql) },
    ASSETS: { fetch: async () => new Response('asset') },
    ACCESS_TEAM_DOMAIN: 'teste.cloudflareaccess.com', ACCESS_AUD: 'teste',
    GOOGLE_CLIENT_ID: 'teste', GOOGLE_REDIRECT_URI: 'http://localhost/api/drive/callback',
    GOOGLE_CLIENT_SECRET: 'teste', ENC_KEY: btoa('01234567890123456789012345678901'),
    DEV_EMAIL: 'dev@exemplo.com', AMBIENTE_TESTE: '1', ARQUIVOS_SIMULADOS: '1',
  } as unknown as Env;
}

describe('pacote de ponta a ponta + 403 do diretor', () => {
  const env = bancoDeTeste();
  const chamar = async (metodo: string, caminho: string, corpo?: unknown, atuarComo?: string) => {
    const headers: Record<string, string> = {};
    if (atuarComo) headers['X-Atuar-Como'] = atuarComo;
    let body: string | undefined;
    if (corpo !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(corpo); }
    const r = await app.request(`http://localhost${caminho}`, { method: metodo, headers, body }, env);
    const texto = await r.text();
    let json: any = null;
    try { json = JSON.parse(texto); } catch { /* binário */ }
    return { status: r.status, corpo: json, texto, disposicao: r.headers.get('content-disposition') ?? '' };
  };

  it('diretor/encarregado: 403 em catálogo, composições e transporte', async () => {
    for (const funcao of ['diretor', 'encarregado']) {
      expect((await chamar('GET', '/api/v1/motor/itens-especiais', undefined, funcao)).status).toBe(403);
      expect((await chamar('POST', '/api/v1/motor/itens-especiais', { descricao: 'X' }, funcao)).status).toBe(403);
      expect((await chamar('DELETE', '/api/v1/motor/itens-especiais/qualquer', undefined, funcao)).status).toBe(403);
      expect((await chamar('GET', '/api/v1/motor/composicoes', undefined, funcao)).status).toBe(403);
      expect((await chamar('POST', '/api/v1/motor/composicoes', { descricao: 'X' }, funcao)).status).toBe(403);
      expect((await chamar('POST', '/api/v1/motor/transporte/simular', { distancia: {} }, funcao)).status).toBe(403);
    }
  });

  it('catálogo: criar, usar no cálculo, item novo entra no cadastro', async () => {
    const criado = await chamar('POST', '/api/v1/motor/itens-especiais',
      { descricao: 'Muro de arrimo', unidade: 'vb', preco_centavos: 3_000_000 }, 'engenheiro');
    expect(criado.status).toBe(201);
    const lista = await chamar('GET', '/api/v1/motor/itens-especiais', undefined, 'engenheiro');
    expect(lista.corpo.itens).toHaveLength(1);

    const quant = await chamar('POST', '/api/v1/obras/obra-pacote/motor/quantitativos', {
      origem: 'revit',
      quantitativos: {
        areas: { projecao_m2: 800, cobertura_m2: 840 },
        comprimentos: { calha_m: 40 },
        peso_total_t: 80,
        escada: { quantidade: 1, volume_m3: 5 },
      },
    }, 'engenheiro');
    expect(quant.status).toBe(201);

    const calc = await chamar('POST', '/api/v1/obras/obra-pacote/motor/calcular', {
      tabela_id: 'tabela-oficial-eunapolis-2025', quantitativo_id: quant.corpo.id,
      prazo_dias: 90, pagamento: 'a combinar', validade_dias: 15,
      itens_manuais: [
        { descricao: 'Muro de arrimo', unidade: 'vb', quantidade: 1, catalogo_id: criado.corpo.id },
        { descricao: 'Fundação em estaca', unidade: 'vb', quantidade: 1, preco: 45000, adicionar_ao_catalogo: true },
      ],
      distancia: { distanciaKm: 0 },
    }, 'engenheiro');
    expect(calc.status).toBe(201);
    const muro = calc.corpo.itens.find((i: any) => i.descricao === 'Muro de arrimo');
    expect(muro.total_centavos).toBe(3_000_000);
    const escada = calc.corpo.itens.find((i: any) => i.codigo === 'escada_un');
    expect(escada).toMatchObject({ unidade: 'un', total_centavos: 2_850_000 });
    expect(escada.memoria).toContain('m³');
    const depois = await chamar('GET', '/api/v1/motor/itens-especiais', undefined, 'engenheiro');
    expect(depois.corpo.itens.map((i: any) => i.descricao)).toContain('Fundação em estaca');

    // Nome do arquivo: cliente-projeto-revisão-obra-cidade
    const xlsx = await chamar('GET', `/api/v1/motor/orcamentos/${calc.corpo.id}/planilha.xlsx`, undefined, 'engenheiro');
    expect(xlsx.status).toBe(200);
    expect(xlsx.disposicao).toContain('Cliente-Exemplo-LTDA-Galpao-Rev-00-2026-010-Porto-Seguro.xlsx');
    expect(xlsx.texto).not.toMatch(/CUB|Interno:|memoria/i);
  });

  it('resultado editável: salvar itens recalcula total e diretor não edita', async () => {
    const quant = await chamar('POST', '/api/v1/obras/obra-pacote/motor/quantitativos', {
      origem: 'revit',
      quantitativos: { areas: { projecao_m2: 800, cobertura_m2: 840 }, peso_total_t: 80 },
    }, 'engenheiro');
    const calc = await chamar('POST', '/api/v1/obras/obra-pacote/motor/calcular', {
      tabela_id: 'tabela-oficial-eunapolis-2025', quantitativo_id: quant.corpo.id,
      prazo_dias: 90, pagamento: 'a combinar', distancia: { distanciaKm: 0 },
    }, 'engenheiro');
    expect(calc.status).toBe(201);
    expect(calc.corpo.itens[0]).toHaveProperty('preco_base_unit_centavos');
    expect(calc.corpo.itens[0]).toHaveProperty('acrescimo_entrega_montagem_centavos', 0);
    const itens = calc.corpo.itens.map((i: any, idx: number) => ({
      codigo: i.codigo, secao: i.secao, descricao: i.descricao, unidade: i.unidade,
      quantidade: idx === 0 ? i.quantidade + 10 : i.quantidade,
      preco_base_unit_centavos: i.preco_base_unit_centavos,
      acrescimo_entrega_montagem_centavos: idx === 0 ? 123_456 : i.acrescimo_entrega_montagem_centavos,
    }));
    const proibido = await chamar('PUT', `/api/v1/motor/orcamentos/${calc.corpo.id}/itens`,
      { itens }, 'diretor');
    expect(proibido.status).toBe(403);
    const editado = await chamar('PUT', `/api/v1/motor/orcamentos/${calc.corpo.id}/itens`,
      { itens }, 'engenheiro');
    expect(editado.status).toBe(200);
    expect(editado.corpo.total_centavos).toBe(
      itens.reduce((soma: number, i: any) =>
        soma + Math.round(i.quantidade * i.preco_base_unit_centavos)
          + i.acrescimo_entrega_montagem_centavos, 0));
    const lista = await chamar('GET', '/api/v1/obras/obra-pacote/motor/orcamentos', undefined, 'engenheiro');
    expect(lista.corpo.orcamentos[0].total_centavos).toBe(editado.corpo.total_centavos);
  });

  it('composições: base vazia honesta, cadastro manual sem integração', async () => {
    const vazia = await chamar('GET', '/api/v1/motor/composicoes', undefined, 'engenheiro');
    expect(vazia.status).toBe(200);
    expect(vazia.corpo.integracao_orcaobra).toBe(false);
    const criada = await chamar('POST', '/api/v1/motor/composicoes', {
      descricao: 'Estaca escavada (composição)', codigo: 'COMP-001', unidade: 'm',
      itens: [{ descricao: 'Perfuração', unidade: 'm', quantidade: 1, preco_centavos: 18_000 }],
    }, 'engenheiro');
    expect(criada.status).toBe(201);
    const lista = await chamar('GET', '/api/v1/motor/composicoes', undefined, 'engenheiro');
    expect(lista.corpo.composicoes[0].total_centavos).toBe(18_000);
  });

  it('peso obrigatório: distância sem peso bloqueia; fechar sem peso bloqueia', async () => {
    const quantSemPeso = await chamar('POST', '/api/v1/obras/obra-pacote/motor/quantitativos', {
      origem: 'manual',
      quantitativos: { areas: { projecao_m2: 800, cobertura_m2: 840 } },
    }, 'engenheiro');
    const bloqueado = await chamar('POST', '/api/v1/obras/obra-pacote/motor/calcular', {
      tabela_id: 'tabela-oficial-eunapolis-2025', quantitativo_id: quantSemPeso.corpo.id,
      prazo_dias: 90, pagamento: 'a combinar',
      distancia: { distanciaKm: 62, pessoasEquipe: 6, diasMontagem: 10 },
    }, 'engenheiro');
    expect(bloqueado.status).toBe(422);
    expect(bloqueado.corpo.codigo).toBe('peso_obrigatorio');
    expect(bloqueado.corpo.erro).toContain('peso transportável');

    const sim = await chamar('POST', '/api/v1/motor/transporte/simular',
      { distancia: { distanciaKm: 62 } }, 'engenheiro');
    expect(sim.status).toBe(422);
    const simOk = await chamar('POST', '/api/v1/motor/transporte/simular',
      { distancia: { distanciaKm: 62, pesoPecasT: 80, jaInclusoCentavos: 200_000, pessoasEquipe: 6, diasMontagem: 10 } },
      'engenheiro');
    expect(simOk.status).toBe(200);
    expect(simOk.corpo.distancia.viagensCaminhao).toBe(10);

    // Cálculo local sem peso calcula, mas não fecha (aplicar bloqueia).
    const local = await chamar('POST', '/api/v1/obras/obra-pacote/motor/calcular', {
      tabela_id: 'tabela-oficial-eunapolis-2025', quantitativo_id: quantSemPeso.corpo.id,
      prazo_dias: 90, pagamento: 'a combinar', distancia: { distanciaKm: 0 },
    }, 'engenheiro');
    expect(local.status).toBe(201);
    const variante = await chamar('POST', '/api/v1/obras/obra-pacote/orcamento/variantes',
      { nome: 'Padrão' }, 'engenheiro');
    const revisao = await chamar('POST', `/api/v1/orcamento/variantes/${variante.corpo.id}/revisoes`,
      {}, 'engenheiro');
    const fechar = await chamar('POST', `/api/v1/motor/orcamentos/${local.corpo.id}/aplicar-revisao`,
      { revisao_id: revisao.corpo.id }, 'engenheiro');
    expect(fechar.status).toBe(422);
    expect(fechar.corpo.codigo).toBe('peso_obrigatorio');
  });

  it('resumo do diretor autocompletado do cálculo, sem memória', async () => {
    const quant = await chamar('POST', '/api/v1/obras/obra-pacote/motor/quantitativos', {
      origem: 'revit',
      quantitativos: {
        areas: { projecao_m2: 800, cobertura_m2: 840 },
        comprimentos: { calha_m: 40 }, peso_total_t: 80,
        banheiro: { quantidade: 1, area_m2: 10 },
      },
    }, 'engenheiro');
    const calc = await chamar('POST', '/api/v1/obras/obra-pacote/motor/calcular', {
      tabela_id: 'tabela-oficial-eunapolis-2025', quantitativo_id: quant.corpo.id,
      prazo_dias: 90, pagamento: '30/60/90', distancia: { distanciaKm: 0 },
    }, 'engenheiro');
    expect(calc.status).toBe(201);
    const variante = await chamar('POST', '/api/v1/obras/obra-pacote/orcamento/variantes',
      { nome: 'Com banheiro' }, 'engenheiro');
    const revisao = await chamar('POST', `/api/v1/orcamento/variantes/${variante.corpo.id}/revisoes`,
      {}, 'engenheiro');
    const aplicada = await chamar('POST', `/api/v1/motor/orcamentos/${calc.corpo.id}/aplicar-revisao`,
      { revisao_id: revisao.corpo.id }, 'engenheiro');
    expect(aplicada.status).toBe(200);
    expect(aplicada.corpo.resumo).toContain('ESTRUTURA GERAL');
    expect(aplicada.corpo.resumo).not.toMatch(/CUB|faixa|memoria/i);
    // Aplicada mas ainda em rascunho: diretor não vê valor/resumo.
    const antesPublicar = await chamar('GET', '/api/v1/obras/obra-pacote/orcamento', undefined, 'diretor');
    expect(antesPublicar.corpo.variantes
      .flatMap((v: any) => v.revisoes).find((r: any) => r.id === revisao.corpo.id)).toBeUndefined();
    expect((await chamar('POST', `/api/v1/orcamento/revisoes/${revisao.corpo.id}/publicar`,
      {}, 'engenheiro')).status).toBe(200);
    const orcamento = await chamar('GET', '/api/v1/obras/obra-pacote/orcamento', undefined, 'diretor');
    const rev = orcamento.corpo.variantes
      .flatMap((v: any) => v.revisoes).find((r: any) => r.id === revisao.corpo.id);
    expect(rev.valor_centavos).toBe(calc.corpo.total_centavos);
    expect(rev.area_m2).toBe(800);
    expect(rev.prazo_dias).toBe(90);
    expect(rev.resumo).toContain('Total');
  });
});
