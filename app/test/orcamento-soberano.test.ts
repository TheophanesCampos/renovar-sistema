import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import app from '../src/index';
import type { Env } from '../src/types';
import { criarBancoDeTeste } from './helpers/d1-mock';

function criarEnv() {
  const { env, db } = criarBancoDeTeste();
  db.exec(`
    INSERT INTO fichas (id, codigo, status, cliente, cidade, dados, versao, criado_por, criado_em, atualizado_em, origem)
    VALUES ('obra-sob', '2026-100', 'enviada', 'Cliente Soberano', 'Eunápolis',
      '{"cliente":{"nome":"Cliente Soberano"},"obra":{"cidade":"Eunápolis"},"galpao":{"largura":20,"comprimento":40,"peDireito":6,"telhado":{"aguas":2,"inclinacaoPct":20}},"adicionais":{"piso":{"tem":true},"baldrame":{"tem":true}},"lados":{"frente":{"calha":true}}}',
      2, 'diretor@exemplo.com', '2026-12-18T00:00:00.000Z', '2026-12-18T00:00:00.000Z', 'solicitacao');
    INSERT INTO solicitacoes_orcamento (id, ficha_id, cliente, cidade, descricao, status, origem, solicitado_por, criado_em, atualizado_em)
    VALUES ('sol-sob', 'obra-sob', 'Cliente Soberano', 'Eunápolis', 'Galpão 20x40', 'em_elaboracao', 'solicitacao', 'diretor@exemplo.com', '2026-12-18T00:00:00.000Z', '2026-12-18T00:00:00.000Z');
  `);
  return { env: { ...env, AMBIENTE_TESTE: '1', ARQUIVOS_SIMULADOS: '1' } as Env, db };
}

async function req(env: Env, metodo: string, caminho: string, corpo?: unknown, atuarComo = 'engenheiro') {
  const headers: Record<string, string> = { 'X-Atuar-Como': atuarComo };
  let body: string | undefined;
  if (corpo !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(corpo);
  }
  const r = await app.request(`http://localhost${caminho}`, { method: metodo, headers, body }, env);
  const texto = await r.text();
  let json: any = null;
  try { json = JSON.parse(texto); } catch { /* não-JSON */ }
  return { status: r.status, corpo: json, texto };
}

describe('Orçamento v2 — Fatia B (planilha soberana, notas, prazo A combinar e cláusulas)', () => {
  it('migration 0016 cria colunas prazo_a_combinar e clausulas_custom', () => {
    const { db } = criarBancoDeTeste();
    const colsMot = (db.prepare('PRAGMA table_info(motor_orcamentos)').all() as Array<{ name: string }>).map((c) => c.name);
    const colsRev = (db.prepare('PRAGMA table_info(orcamento_revisoes)').all() as Array<{ name: string }>).map((c) => c.name);
    expect(colsMot).toContain('prazo_a_combinar');
    expect(colsMot).toContain('clausulas_custom');
    expect(colsRev).toContain('prazo_a_combinar');
  });

  it('edição soberana (nota no item 1.4), prazo A combinar e cláusulas customizadas refletem na Prévia HTML e na planilha do diretor', async () => {
    const { env } = criarEnv();

    const tab = await req(env, 'POST', '/api/v1/motor/tabelas', { nome: 'Padrão', regiao: 'Eunápolis', ano: 2026 });
    const precos = (tab.corpo.precos as any[]).map((p) => ({
      codigo: p.codigo, preco_min_centavos: 10_000, preco_max_centavos: 90_000, preco_padrao_centavos: 50_000,
    }));
    const tabV2 = await req(env, 'PUT', `/api/v1/motor/tabelas/${tab.corpo.id}/precos`, { precos });

    const quant = await req(env, 'POST', '/api/v1/obras/obra-sob/motor/quantitativos', {
      origem: 'revit',
      quantitativos: {
        areas: { projecao_m2: 800, cobertura_m2: 840 },
        comprimentos: { calha_m: 40 },
        peso_total_t: 80,
      },
    });
    const v = await req(env, 'POST', '/api/v1/obras/obra-sob/orcamento/variantes', { nome: 'Padrão' });
    const rev = await req(env, 'POST', `/api/v1/orcamento/variantes/${v.corpo.id}/revisoes`, {});

    // Calcula já com prazo "A combinar" (sem prazo_dias!)
    const calc = await req(env, 'POST', '/api/v1/obras/obra-sob/motor/calcular', {
      variante_id: v.corpo.id,
      tabela_id: tabV2.corpo.id,
      quantitativo_id: quant.corpo.id,
      prazo_a_combinar: true,
      pagamento: 'A combinar',
    });
    expect(calc.status).toBe(201);
    const orcId = calc.corpo.id as string;

    // Edição soberana: edita nota customizada na calha e adiciona item novo
    const itensEdit = (calc.corpo.itens as any[]).map((i) => ({
      ...i,
      nota: i.codigo === 'calha_m' ? 'Inclui vedação especial e descidas em PVC 150mm.' : undefined,
    }));
    const putItens = await req(env, 'PUT', `/api/v1/motor/orcamentos/${orcId}/itens`, {
      itens: itensEdit,
      prazo_a_combinar: true,
    });
    expect(putItens.status).toBe(200);
    expect(putItens.corpo.prazo_a_combinar).toBe(true);

    // Configura cláusulas via engrenagem (PUT /clausulas)
    const putCl = await req(env, 'PUT', `/api/v1/motor/orcamentos/${orcId}/clausulas`, {
      clausulas: {
        condicoes: [{ on: true, txt: 'Condição personalizada de pagamento 50/50.' }, { on: false, txt: 'Cláusula desligada não deve aparecer.' }],
        contratante: [{ on: true, txt: 'Terreno nivelado pela contratante.' }],
        contratado: [{ on: true, txt: 'ART de estrutura incluída.' }],
        consideracoes: [{ on: true, txt: 'Observação final customizada.' }],
      },
    });
    expect(putCl.status).toBe(200);

    // Diretor recebe 403 na rota de cláusulas
    expect((await req(env, 'PUT', `/api/v1/motor/orcamentos/${orcId}/clausulas`, { clausulas: {} }, 'diretor')).status).toBe(403);

    // Prévia impressa HTML reflete nota do item, Prazo "A combinar" e cláusulas marcadas (e omite a desligada)
    const previa = await req(env, 'GET', `/api/v1/motor/orcamentos/${orcId}/planilha-impressa`);
    expect(previa.status).toBe(200);
    expect(previa.texto).toContain('A combinar');
    expect(previa.texto).toContain('Inclui vedação especial e descidas em PVC 150mm.');
    expect(previa.texto).toContain('Condição personalizada de pagamento 50/50.');
    expect(previa.texto).not.toContain('Cláusula desligada não deve aparecer.');

    // Aplicar revisão e publicar funcionam com prazo_a_combinar (sem exigir prazo_dias)
    const apl = await req(env, 'POST', `/api/v1/motor/orcamentos/${orcId}/aplicar-revisao`, { revisao_id: rev.corpo.id });
    expect(apl.status).toBe(200);
    const pub = await req(env, 'POST', `/api/v1/orcamento/revisoes/${rev.corpo.id}/publicar`, {});
    expect(pub.status).toBe(200);

    // Duplicar variante clona cálculo (itens, notas, cláusulas, prazo) em rascunho; diretor recebe 403
    expect((await req(env, 'POST', `/api/v1/orcamento/variantes/${v.corpo.id}/duplicar`, { nome: 'Cópia' }, 'diretor')).status).toBe(403);
    const dup = await req(env, 'POST', `/api/v1/orcamento/variantes/${v.corpo.id}/duplicar`, { nome: 'Padrão (cópia)' });
    expect(dup.status).toBe(201);
    expect(dup.corpo.nome).toBe('Padrão (cópia)');
    expect(dup.corpo.orcamento_id).toBeTruthy();

    // Planilha do diretor mostra prazo_a_combinar e a nota editada no item
    const pd = await req(env, 'GET', `/api/v1/orcamento/revisoes/${rev.corpo.id}/planilha-diretor`, undefined, 'diretor');
    expect(pd.status).toBe(200);
    expect(pd.corpo.cabecalho.prazo_a_combinar).toBe(true);
    const todosItens = (pd.corpo.secoes as any[]).flatMap((s) => s.itens);
    expect(todosItens.some((i: any) => i.nota === 'Inclui vedação especial e descidas em PVC 150mm.')).toBe(true);
  });

  it('cálices excedentes dos pilares de oitão (6 un) entram em Adicionais', async () => {
    const { env } = criarEnv();
    const tab = await req(env, 'POST', '/api/v1/motor/tabelas', { nome: 'Padrão', regiao: 'Eunápolis', ano: 2026 });
    const precos = (tab.corpo.precos as any[]).map((p) => ({
      codigo: p.codigo, preco_min_centavos: 10_000, preco_max_centavos: 90_000, preco_padrao_centavos: 50_000,
    }));
    const tabV2 = await req(env, 'PUT', `/api/v1/motor/tabelas/${tab.corpo.id}/precos`, { precos });
    const quant = await req(env, 'POST', '/api/v1/obras/obra-sob/motor/quantitativos', {
      origem: 'revit',
      quantitativos: {
        areas: { projecao_m2: 990, cobertura_m2: 1009.6 },
        peso_total_t: 530.4,
        pecas: [
          { tipo: 'pilar_lateral', descricao: 'Pilar lateral', quantidade: 12, volume_m3: 12.01 },
          { tipo: 'pilar_geminado', descricao: 'Pilar geminado', quantidade: 12, volume_m3: 13.665 },
          { tipo: 'pilar_oitao', descricao: 'Pilar de oitão 30x30cm', quantidade: 6, volume_m3: 0.887, comprimento_m: 1.65 },
          { tipo: 'calice', descricao: 'Cálice', quantidade: 30, volume_m3: 17.234 },
          { tipo: 'sapata', descricao: 'Sapata', quantidade: 30, volume_m3: 32.4 },
        ],
      },
    });
    const calc = await req(env, 'POST', '/api/v1/obras/obra-sob/motor/calcular', {
      tabela_id: tabV2.corpo.id, quantitativo_id: quant.corpo.id, prazo_a_combinar: true,
    });
    expect(calc.status).toBe(201);
    const caliceItem = (calc.corpo.itens as any[]).find((i) => /Cálices dos tocos/i.test(i.descricao));
    expect(caliceItem).toBeTruthy();
    expect(caliceItem.secao).toBe('ADICIONAIS');
    expect(caliceItem.quantidade).toBeCloseTo(3.45, 2);
  });

  it('Fatia C: Memorial de cálculo em PDF (com logo/desenhos) e Excel (com fórmulas reais), 403 para diretor/encarregado', async () => {
    const { env } = criarEnv();
    const tab = await req(env, 'POST', '/api/v1/motor/tabelas', { nome: 'Padrão', regiao: 'Eunápolis', ano: 2026 });
    const precos = (tab.corpo.precos as any[]).map((p) => ({
      codigo: p.codigo, preco_min_centavos: 10_000, preco_max_centavos: 90_000, preco_padrao_centavos: 50_000,
    }));
    const tabV2 = await req(env, 'PUT', `/api/v1/motor/tabelas/${tab.corpo.id}/precos`, { precos });
    const quant = await req(env, 'POST', '/api/v1/obras/obra-sob/motor/quantitativos', {
      origem: 'revit',
      quantitativos: { areas: { projecao_m2: 800, cobertura_m2: 840 }, peso_total_t: 80 },
    });
    const calc = await req(env, 'POST', '/api/v1/obras/obra-sob/motor/calcular', {
      tabela_id: tabV2.corpo.id, quantitativo_id: quant.corpo.id, prazo_dias: 90,
      distancia: { distanciaKm: 120, pesoPecasT: 80, pessoasEquipe: 6, diasMontagem: 10 },
    });
    const orcId = calc.corpo.id as string;

    // Fronteira dura: diretor e encarregado recebem 403
    for (const perfil of ['diretor', 'encarregado']) {
      expect((await req(env, 'GET', `/api/v1/motor/orcamentos/${orcId}/memorial.pdf`, undefined, perfil)).status).toBe(403);
      expect((await req(env, 'GET', `/api/v1/motor/orcamentos/${orcId}/memorial.xlsx`, undefined, perfil)).status).toBe(403);
    }

    // Engenheiro baixa Memorial PDF (%PDF-) e Memorial Excel (PK com fórmulas reais)
    const rPdf = await app.request(`http://localhost/api/v1/motor/orcamentos/${orcId}/memorial.pdf`,
      { headers: { 'X-Atuar-Como': 'engenheiro' } }, env);
    expect(rPdf.status).toBe(200);
    expect(rPdf.headers.get('content-type')).toContain('application/pdf');
    const pdfBytes = new Uint8Array(await rPdf.arrayBuffer());
    expect(new TextDecoder().decode(pdfBytes.slice(0, 5))).toBe('%PDF-');
    expect(pdfBytes.byteLength).toBeGreaterThan(2000);

    const rXlsx = await app.request(`http://localhost/api/v1/motor/orcamentos/${orcId}/memorial.xlsx`,
      { headers: { 'X-Atuar-Como': 'engenheiro' } }, env);
    expect(rXlsx.status).toBe(200);
    expect(rXlsx.headers.get('content-type')).toContain('spreadsheetml');
    const xlsxBytes = new Uint8Array(await rXlsx.arrayBuffer());
    expect(xlsxBytes[0]).toBe(0x50); // 'P'
    expect(xlsxBytes[1]).toBe(0x4b); // 'K'
    // ZIP stored permite inspecionar as fórmulas diretamente no conteúdo XML
    const xlsxTxt = new TextDecoder().decode(xlsxBytes);
    expect(xlsxTxt).toContain('SUMIF(');
    expect(xlsxTxt).toContain('ROUND(D2*I2,2)');
    expect(xlsxTxt).toContain('ROUNDUP(');
    expect(xlsxTxt).toContain('MAX(0,B11-B12)');
  });

  it('UI expõe R$/m² ao vivo, notas editáveis, seletor A combinar e engrenagem de cláusulas', () => {
    const html = readFileSync(resolve(__dirname, '../public/index.html'), 'utf8');
    const css = readFileSync(resolve(__dirname, '../public/css/app.css'), 'utf8');
    expect(html).toContain('ind-grid-ed');
    expect(html).toContain('res-nota');
    expect(html).toContain('motor-prazo-modo');
    expect(html).toContain('data-act="motor-cfg-clausulas"');
    expect(html).toContain('abrirModalClausulas');
    expect(html).toContain('/^#obra\\/([\\w-]+)(?:\\/([\\w-]+))?$/');
    expect(css).toContain('.ind-grid-ed');
    expect(css).toContain('.cfg-modal');
  });
});
