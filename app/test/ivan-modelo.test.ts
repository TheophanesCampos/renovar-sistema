import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import app from '../src/index';
import {
  calcularOrcamentoMotor, conferirQuantitativos, dadosFichaMotor, normalizarComposicao,
  pesoPecasToneladas, pesoTransportavelDetalhe, tabelaOficialEunapolis2025,
  validarQuantitativos, type ItemCalculado,
} from '../src/motor-calculo';
import { aplicarSugestoesModelo, gerarSugestoesModelo } from '../src/modelo-sugestoes';
import type { Env } from '../src/types';

// Caso Ivan Moura 2026-001 (17/12/2026): ficha pé-direito 7,50 e
// mezanino total marcado em campos separados; modelo pé-direito 7,80,
// mezanino em 4,80, laje 976,5 m², peso transportável 489 t só das
// pré-moldadas (sapatas/cálices moldados no local fora do transporte).

const dadosIvan = () => ({
  cliente: { nome: 'Ivan Moura' },
  obra: { cidade: 'Eunápolis', uf: 'BA' },
  galpao: {
    largura: 33, comprimento: 30, peDireito: 7.5,
    naves: { quantidade: 3, larguras: [11, 11, 11] },
    telhado: { aguas: 2, inclinacaoPct: 20 },
  },
  adicionais: { baldrame: true, mezanino: true },
  baldrame: { onde: 'perimetro' },
  mezanino: { tipo: 'total' },
  lados: {
    frente: { calha: false }, fundo: { calha: false },
    esquerda: { calha: true }, direita: { calha: true },
  },
  tecnico: { inclinacaoPct: 20, pilaresIntermediarios: 1 },
});

const quantIvan = (comModelo = true) => ({
  versao: '2.1',
  identificacao: { obraCodigo: '2026-001', variante: 'Mezanino total', revisao: 'Rev. 00' },
  ...(comModelo ? {
    modelo: {
      largura_m: 33, comprimento_m: 30, pe_direito_m: 7.8,
      naves: { quantidade: 3, larguras_m: [11, 11, 11] },
      aguas: 2, inclinacao_pct: 20,
      mezanino: { tem: true, tipo: 'total', altura_m: 4.8, escada: true },
      adicionais: { baldrame: true, mezanino: true },
      baldrame_onde: 'perimetro',
      calha_lados: ['esquerda', 'direita'],
    },
  } : {}),
  areas: { projecao_m2: 990, cobertura_m2: 1009.6, laje_m2: 976.5 },
  comprimentos: { calha_m: 180 },
  volumes: { baldrame_m3: 12.734, fundacao_m3: 45 },
  escada: { quantidade: 1 },
  pecas: [
    { tipo: 'pilar_lateral', descricao: 'Pilares laterais', quantidade: 12, volume_m3: 30 },
    { tipo: 'tesoura', descricao: 'Tesouras', quantidade: 6, volume_m3: 25 },
    { tipo: 'terca', descricao: 'Terças', quantidade: 90, volume_m3: 8 },
    { tipo: 'sapata', descricao: 'Sapatas moldadas no local', quantidade: 20, volume_m3: 28 },
    { tipo: 'calice', descricao: 'Cálices dos pilares e tocos', quantidade: 24, volume_m3: 8 },
    { tipo: 'toco_baldrame', descricao: 'Tocos do baldrame', quantidade: 4, volume_m3: 2.167 },
    { tipo: 'calice_toco', descricao: 'Cálices dos tocos', quantidade: 4, volume_m3: 2.167 },
    { tipo: 'viga_mezanino', descricao: 'Vigas do mezanino', quantidade: 18, volume_m3: 29.166, secao: 'ADICIONAIS' },
  ],
  peso_total_t: 560,
  peso_transportavel_t: 489,
  peso_fundacao_local_t: 71,
  peso_telha_incluido: false,
});

describe('Ivan Moura: mezanino, composição e peso transportável', () => {
  it('adicionais.mezanino=true + mezanino.tipo=total não gera aviso falso de laje', () => {
    const ficha = dadosFichaMotor(dadosIvan());
    expect(ficha.adicionais.mezanino).toBe(true);
    expect(ficha.mezaninoTipo).toBe('total');
    const q = validarQuantitativos(quantIvan())!;
    const avisos = conferirQuantitativos(ficha, q);
    expect(avisos.some((a) => a.includes('sem mezanino marcado'))).toBe(false);
    // Outros formatos aceitos sem quebrar.
    expect(dadosFichaMotor({ adicionais: { mezanino: { tipo: 'parcial' } } }).adicionais.mezanino).toBe(true);
    expect(dadosFichaMotor({ mezanino: { tem: true, tipo: 'total' } }).mezaninoTipo).toBe('total');
    expect(dadosFichaMotor({ adicionais: { mezanino: false }, mezanino: { tipo: 'nao' } }).adicionais.mezanino).toBe(false);
  });

  it('prévia R$ 1.230.255,80 sem duplicar; vigas/laje/escada no mezanino', () => {
    const q = validarQuantitativos(quantIvan())!;
    const r = calcularOrcamentoMotor(dadosFichaMotor(dadosIvan()), q, tabelaOficialEunapolis2025());
    expect(r.total_centavos).toBe(123_025_580);
    const porSecao = new Map(r.secoes.map((s) => [s.secao, s.total_centavos]));
    expect(porSecao.get('ESTRUTURA GERAL')).toBe(56_665_200);
    expect(porSecao.get('ADICIONAIS')).toBe(9_728_760);
    expect(porSecao.get('MEZANINO')).toBe(56_631_620);
    const descricoes = r.itens.map((i) => i.descricao);
    for (const fora of ['Pilares laterais', 'Tesouras', 'Terças', 'Sapatas moldadas']) {
      expect(descricoes.some((d) => d.includes(fora))).toBe(false);
    }
    expect(r.itens.find((i) => i.descricao.includes('Vigas do mezanino'))?.secao).toBe('MEZANINO');
    expect(r.itens.find((i) => i.codigo === 'laje_m2')?.secao).toBe('MEZANINO');
    expect(r.itens.find((i) => i.codigo === 'escada_un')?.secao).toBe('MEZANINO');
    expect(r.itens.find((i) => i.codigo === 'baldrame_m3')?.secao).toBe('ADICIONAIS');
    expect(r.avisos.some((a) => a.includes('sem mezanino marcado'))).toBe(false);
  });

  it('com fechamento, baldrame/tocos/cálices dos tocos sobem para FECHAMENTOS', () => {
    const bruto = quantIvan() as any;
    bruto.areas.fechamento_m2 = 500;
    const q = validarQuantitativos(bruto)!;
    const r = calcularOrcamentoMotor(dadosFichaMotor(dadosIvan()), q, tabelaOficialEunapolis2025());
    expect(r.itens.find((i) => i.codigo === 'fechamento_m2')?.secao).toBe('FECHAMENTOS');
    expect(r.itens.find((i) => i.codigo === 'baldrame_m3')?.secao).toBe('FECHAMENTOS');
    expect(r.itens.find((i) => i.descricao.includes('Tocos do baldrame'))?.secao).toBe('FECHAMENTOS');
    expect(r.itens.find((i) => i.descricao.includes('Cálices dos tocos'))?.secao).toBe('FECHAMENTOS');
    expect(r.itens.find((i) => i.descricao.includes('Vigas do mezanino'))?.secao).toBe('MEZANINO');
  });

  it('normalização corrige cálculo antigo: vigas do mezanino fora de adicionais', () => {
    const item = (descricao: string, secao: string): ItemCalculado => ({
      secao, codigo: 'peca_m3', descricao, unidade: 'm3', quantidade: 1,
      preco_unit_centavos: 100, total_centavos: 100, origem: 'tabela',
    });
    const normalizados = normalizarComposicao([
      item('Vigas do mezanino (18 un)', 'ADICIONAIS'),
      item('Vigas baldrames (peças)', 'FECHAMENTOS'),
      item('Tocos do baldrame (4 un)', 'FECHAMENTOS'),
    ]);
    expect(normalizados.find((i) => i.descricao.includes('mezanino'))?.secao).toBe('MEZANINO');
    expect(normalizados.find((i) => i.descricao.includes('baldrames'))?.secao).toBe('ADICIONAIS');
    expect(normalizados.find((i) => i.descricao.includes('Tocos'))?.secao).toBe('ADICIONAIS');
  });

  it('peso transportável exclui fundação local em todos os formatos', () => {
    const q = validarQuantitativos(quantIvan())!;
    expect(pesoPecasToneladas(q)).toBe(489);
    expect(pesoTransportavelDetalhe(q)).toMatchObject({
      transportavel_t: 489, total_t: 560, fundacao_local_t: 71,
      telha_incluido: false, origem: 'transportavel_explicito',
    });
    const brutoMenosLocal = validarQuantitativos({
      areas: { projecao_m2: 990 }, peso_total_t: 560, peso_fundacao_local_t: 71,
    })!;
    expect(pesoPecasToneladas(brutoMenosLocal)).toBe(489);
    const legado = validarQuantitativos({ areas: { projecao_m2: 990 }, peso_total_t: 489 })!;
    expect(pesoPecasToneladas(legado)).toBe(489);
    const inconsistente = validarQuantitativos({
      areas: { projecao_m2: 990 }, peso_total_t: 100, peso_fundacao_local_t: 100,
    })!;
    expect(pesoPecasToneladas(inconsistente)).toBeNull();
  });

  it('sugestão pé-direito 7,50 -> 7,80 e altura do mezanino, sem sobrescrever', () => {
    const dados = dadosIvan();
    const q = validarQuantitativos(quantIvan())!;
    const sugestoes = gerarSugestoesModelo(dados, q);
    expect(sugestoes.map((s) => s.campo)).toEqual(['pe_direito', 'mezanino_altura', 'escada']);
    expect(sugestoes[0]).toMatchObject({ valor_ficha: '7,50 m', valor_modelo: '7,80 m', aplicavel: true });
    expect(dados.galpao.peDireito).toBe(7.5);
    const aplicado = aplicarSugestoesModelo(dados, [sugestoes[0]]);
    expect((aplicado.dados.galpao as any).peDireito).toBe(7.8);
    expect(dados.galpao.peDireito).toBe(7.5);
    const tudo = aplicarSugestoesModelo(dados, sugestoes);
    expect((tudo.dados.mezanino as any).altura).toBe(4.8);
  });
});

// ---------- Integração: importar, revisar, publicar congelado ----------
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

function bancoIvan(): { env: Env; db: DatabaseSync } {
  const db = new DatabaseSync(':memory:');
  for (const arquivo of readdirSync('migrations').sort()) {
    db.exec(readFileSync(`migrations/${arquivo}`, 'utf8'));
  }
  db.prepare(`INSERT INTO usuarios (email, nome, perfil, ativo, telefone, administrador, eh_teste)
    VALUES (?, ?, ?, 1, NULL, ?, 1)`).run('dev@exemplo.com', 'Dev', 'desenvolvedor', 1);
  for (const [email, nome, perfil, adm] of [
    ['diretor@exemplo.com', 'Diretor', 'diretor', 1],
    ['engenheiro@exemplo.com', 'Engenheiro', 'engenheiro', 0],
    ['encarregado@exemplo.com', 'Encarregado', 'encarregado', 0],
  ] as const) {
    db.prepare(`INSERT INTO usuarios (email, nome, perfil, ativo, telefone, administrador, eh_teste)
      VALUES (?, ?, ?, 1, NULL, ?, 1)`).run(email, nome, perfil, adm);
  }
  db.prepare(`INSERT INTO fichas
    (id, codigo, status, cliente, cidade, dados, versao, criado_por, criado_em, atualizado_em, origem)
    VALUES (?, ?, 'enviada', ?, ?, ?, 1, ?, ?, ?, 'solicitacao')`)
    .run('obra-ivan', '2026-001', 'Ivan Moura', 'Eunápolis', JSON.stringify(dadosIvan()),
      'diretor@exemplo.com', '2026-12-17T12:00:00.000Z', '2026-12-17T12:00:00.000Z');
  db.prepare(`INSERT INTO solicitacoes_orcamento
    (id, ficha_id, cliente, cidade, descricao, status, origem, solicitado_por, criado_em, atualizado_em)
    VALUES (?, ?, ?, ?, ?, 'em_elaboracao', 'solicitacao', ?, ?, ?)`)
    .run('sol-ivan', 'obra-ivan', 'Ivan Moura', 'Eunápolis', 'Galpão com mezanino total',
      'diretor@exemplo.com', '2026-12-17T12:00:00.000Z', '2026-12-17T12:00:00.000Z');
  db.exec(readFileSync('scripts/seed-tabela-oficial-eunapolis-2025.sql', 'utf8'));
  const env = {
    DB: {
      prepare: (sql: string) => new Preparado(db, sql),
      batch: async (comandos: Preparado[]) => {
        for (const comando of comandos) await comando.run();
      },
    },
    ASSETS: { fetch: async () => new Response('asset') },
    ACCESS_TEAM_DOMAIN: 'teste.cloudflareaccess.com', ACCESS_AUD: 'teste',
    GOOGLE_CLIENT_ID: 'teste', GOOGLE_REDIRECT_URI: 'http://localhost/api/drive/callback',
    GOOGLE_CLIENT_SECRET: 'teste',
    DEV_EMAIL: 'dev@exemplo.com', AMBIENTE_TESTE: '1', ARQUIVOS_SIMULADOS: '1',
  } as unknown as Env;
  return { env, db };
}

describe('Ivan Moura: importação com sugestões e revisão publicada congelada', () => {
  const { env, db } = bancoIvan();
  const chamar = async (metodo: string, caminho: string, corpo?: unknown, atuarComo?: string) => {
    const headers: Record<string, string> = {};
    if (atuarComo) headers['X-Atuar-Como'] = atuarComo;
    let body: string | undefined;
    if (corpo !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(corpo); }
    const r = await app.request(`http://localhost${caminho}`, { method: metodo, headers, body }, env);
    const texto = await r.text();
    let json: any = null;
    try { json = JSON.parse(texto); } catch { /* binário */ }
    return { status: r.status, corpo: json, texto };
  };

  it('importa, calcula com 489 t + telha, publica e só depois aceita 7,80', async () => {
    const variante = await chamar('POST', '/api/v1/obras/obra-ivan/orcamento/variantes',
      { nome: 'Mezanino total' }, 'engenheiro');
    expect(variante.status).toBe(201);
    const revisao = await chamar('POST', `/api/v1/orcamento/variantes/${variante.corpo.id}/revisoes`,
      {}, 'engenheiro');
    expect(revisao.status).toBe(201);

    const quant = await chamar('POST', '/api/v1/obras/obra-ivan/motor/quantitativos', {
      origem: 'revit', variante_id: variante.corpo.id, quantitativos: quantIvan(false),
    }, 'engenheiro');
    expect(quant.status).toBe(201);
    expect(quant.corpo.peso_transportavel_t).toBe(489);
    expect(quant.corpo.avisos.some((a: string) => a.includes('sem mezanino marcado'))).toBe(false);

    const calc = await chamar('POST', '/api/v1/obras/obra-ivan/motor/calcular', {
      variante_id: variante.corpo.id,
      tabela_id: 'tabela-oficial-eunapolis-2025',
      quantitativo_id: quant.corpo.id,
      prazo_dias: 120, pagamento: 'a combinar',
      distancia: { distanciaKm: 10, pessoasEquipe: 0, diasMontagem: 0 },
    }, 'engenheiro');
    expect(calc.status).toBe(201);
    // 489 t pré-moldadas + 8,08 t de telha estimada = 497,08 t -> 63 viagens.
    // Fundação local (71 t) não viaja.
    expect(calc.corpo.distancia.pesoPecasT).toBeCloseTo(497.08, 2);
    expect(calc.corpo.distancia.viagensCaminhao).toBe(63);
    expect(calc.corpo.distancia.pesoTelhaEstimadoT).toBeCloseTo(8.08, 2);

    const aplicada = await chamar('POST', `/api/v1/motor/orcamentos/${calc.corpo.id}/aplicar-revisao`,
      { revisao_id: revisao.corpo.id }, 'engenheiro');
    expect(aplicada.status).toBe(200);
    expect((await chamar('POST', `/api/v1/orcamento/revisoes/${revisao.corpo.id}/publicar`,
      {}, 'engenheiro')).status).toBe(200);
    const diretorAntes = await chamar('GET',
      `/api/v1/orcamento/revisoes/${revisao.corpo.id}/planilha-diretor`, undefined, 'diretor');
    expect(diretorAntes.status).toBe(200);
    expect(diretorAntes.corpo.cabecalho.pe_direito_m).toBe(7.5);
    const totalPublicado = diretorAntes.corpo.total_centavos;

    // Nova importação com o modelo divergente: ficha continua 7,50.
    const importado = await chamar('POST', '/api/v1/obras/obra-ivan/motor/quantitativos', {
      origem: 'revit', variante_id: variante.corpo.id, quantitativos: quantIvan(true),
    }, 'engenheiro');
    expect(importado.status).toBe(201);
    const sugestao = importado.corpo.sugestoes_modelo;
    expect(sugestao.campos.map((c: any) => c.campo)).toEqual(['pe_direito', 'mezanino_altura', 'escada']);
    const obraAntes = await chamar('GET', '/api/v1/obras/obra-ivan', undefined, 'engenheiro');
    expect(obraAntes.corpo.obra.dados.galpao.peDireito).toBe(7.5);

    for (const funcao of ['diretor', 'encarregado']) {
      expect((await chamar('GET',
        `/api/v1/obras/obra-ivan/motor/sugestoes-modelo?variante_id=${variante.corpo.id}`,
        undefined, funcao)).status).toBe(403);
      expect((await chamar('POST',
        `/api/v1/motor/sugestoes-modelo/${sugestao.id}/campos/pe_direito`,
        { decisao: 'aceitar' }, funcao)).status).toBe(403);
    }

    const aceito = await chamar('POST',
      `/api/v1/motor/sugestoes-modelo/${sugestao.id}/campos/pe_direito`,
      { decisao: 'aceitar' }, 'engenheiro');
    expect(aceito.status).toBe(200);
    expect(aceito.corpo.aceitos).toEqual(['pe_direito']);
    expect(aceito.corpo.recalculo?.id).toBeTruthy();
    const obraDepois = await chamar('GET', '/api/v1/obras/obra-ivan', undefined, 'engenheiro');
    expect(obraDepois.corpo.obra.dados.galpao.peDireito).toBe(7.8);

    // Publicado congelado: diretor continua vendo 7,50 e o mesmo total.
    const diretorDepois = await chamar('GET',
      `/api/v1/orcamento/revisoes/${revisao.corpo.id}/planilha-diretor`, undefined, 'diretor');
    expect(diretorDepois.corpo.cabecalho.pe_direito_m).toBe(7.5);
    expect(diretorDepois.corpo.total_centavos).toBe(totalPublicado);
    const orcDiretor = await chamar('GET', '/api/v1/obras/obra-ivan/orcamento', undefined, 'diretor');
    const revPublicada = orcDiretor.corpo.variantes
      .flatMap((v: any) => v.revisoes).find((r: any) => r.id === revisao.corpo.id);
    expect(revPublicada.valor_centavos).toBe(totalPublicado);

    const tudo = await chamar('POST',
      `/api/v1/motor/sugestoes-modelo/${sugestao.id}/aceitar-tudo`, {}, 'engenheiro');
    expect(tudo.status).toBe(200);
    expect(tudo.corpo.status).toBe('revisada');
    expect(tudo.corpo.aceitos).toEqual(['mezanino_altura', 'escada']);
    const obraFinal = await chamar('GET', '/api/v1/obras/obra-ivan', undefined, 'engenheiro');
    expect(obraFinal.corpo.obra.dados.mezanino.altura).toBe(4.8);

    const historico = await chamar('GET', '/api/v1/obras/obra-ivan/historico', undefined, 'engenheiro');
    expect(JSON.stringify(historico.corpo)).toContain('aceitou sugestão do modelo: Pé-direito 7,50 m → 7,80 m');
    const auditoria = db.prepare(
      "SELECT acao FROM auditoria WHERE acao LIKE 'motor.sugestao_modelo%' ORDER BY quando",
    ).all() as any[];
    expect(auditoria.length).toBeGreaterThanOrEqual(2);

    // Recusar não altera a ficha.
    const divergente = quantIvan(true) as any;
    divergente.modelo.comprimento_m = 31;
    divergente.modelo.pe_direito_m = 7.8;
    const importado2 = await chamar('POST', '/api/v1/obras/obra-ivan/motor/quantitativos', {
      origem: 'revit', variante_id: variante.corpo.id, quantitativos: divergente,
    }, 'engenheiro');
    const sugestao2 = importado2.corpo.sugestoes_modelo;
    expect(sugestao2.campos.map((c: any) => c.campo)).toContain('comprimento');
    const recusado = await chamar('POST',
      `/api/v1/motor/sugestoes-modelo/${sugestao2.id}/campos/comprimento`,
      { decisao: 'recusar' }, 'engenheiro');
    expect(recusado.status).toBe(200);
    const obraRecusa = await chamar('GET', '/api/v1/obras/obra-ivan', undefined, 'engenheiro');
    expect(obraRecusa.corpo.obra.dados.galpao.comprimento).toBe(30);
  });
});
