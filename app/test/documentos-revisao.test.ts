import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import app from '../src/index';
import type { Env } from '../src/types';
import { criarBancoDeTeste } from './helpers/d1-mock';

function criarEnv(simulado = true) {
  const { env, db } = criarBancoDeTeste();
  db.exec(`
    INSERT INTO fichas (id, codigo, status, cliente, cidade, dados, versao, criado_por, criado_em, atualizado_em, origem)
    VALUES ('obra-docs', '2026-099', 'enviada', 'Cliente Docs', 'Eunápolis',
      '{"cliente":{"nome":"Cliente Docs"},"obra":{"cidade":"Eunápolis"},"galpao":{"largura":20,"comprimento":40,"peDireito":6,"telhado":{"aguas":2,"inclinacaoPct":20}},"adicionais":{"piso":{"tem":true},"baldrame":{"tem":true}},"lados":{"frente":{"calha":true}}}',
      2, 'diretor@exemplo.com', '2026-12-16T12:00:00.000Z', '2026-12-16T12:00:00.000Z', 'solicitacao');
    INSERT INTO solicitacoes_orcamento (id, ficha_id, cliente, cidade, descricao, status, origem, solicitado_por, criado_em, atualizado_em)
    VALUES ('sol-docs', 'obra-docs', 'Cliente Docs', 'Eunápolis', 'Galpão 20x40', 'em_elaboracao', 'solicitacao', 'diretor@exemplo.com', '2026-12-16T12:00:00.000Z', '2026-12-16T12:00:00.000Z');
  `);
  return {
    env: {
      ...env,
      AMBIENTE_TESTE: '1',
      ARQUIVOS_SIMULADOS: simulado ? '1' : '0',
    } as Env,
    db,
  };
}

async function req(
  env: Env,
  metodo: string,
  caminho: string,
  corpo?: unknown,
  opcoes: { atuarComo?: string } = {},
) {
  const headers: Record<string, string> = {};
  if (opcoes.atuarComo) headers['X-Atuar-Como'] = opcoes.atuarComo;
  let body: BodyInit | undefined;
  if (corpo instanceof FormData) {
    body = corpo;
  } else if (corpo !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(corpo);
  }
  const r = await app.request(`http://localhost${caminho}`, { method: metodo, headers, body }, env);
  const buf = await r.arrayBuffer();
  const texto = new TextDecoder().decode(buf);
  let json: any = null;
  try { json = JSON.parse(texto); } catch { /* binário ou texto */ }
  return { status: r.status, corpo: json, texto, bytes: new Uint8Array(buf) };
}

/** Cria tabela + quantitativo + variante + Rev. 00 + cálculo do motor aplicado. */
async function prepararRevisaoAplicada(env: Env) {
  const fichaId = 'obra-docs';

  const criada = await req(env, 'POST', '/api/v1/motor/tabelas', {
    nome: 'Padrão Eunápolis', regiao: 'Eunápolis', ano: 2026,
  }, { atuarComo: 'engenheiro' });
  expect(criada.status).toBe(201);
  const precos = (criada.corpo.precos as any[]).map((p) => ({
    codigo: p.codigo, preco_min_centavos: 10_000,
    preco_max_centavos: 90_000, preco_padrao_centavos: 50_000,
  }));
  const salva = await req(env, 'PUT', `/api/v1/motor/tabelas/${criada.corpo.id}/precos`, { precos }, { atuarComo: 'engenheiro' });
  expect(salva.status).toBe(201);
  const tabelaId = salva.corpo.id as string;

  const quant = await req(env, 'POST', `/api/v1/obras/${fichaId}/motor/quantitativos`, {
    origem: 'revit',
    quantitativos: {
      identificacao: { obraCodigo: '2026-099', variante: 'Padrão', revisao: 'Rev. 00' },
      areas: { projecao_m2: 800, cobertura_m2: 840, piso_m2: 800 },
      comprimentos: { calha_m: 40 },
      volumes: { baldrame_m3: 12 },
      peso_total_t: 80,
      pecas: [{ tipo: 'pilar', descricao: 'Pilares', quantidade: 14, volume_m3: 8.4 }],
      tecnico: { vaosPorticos: [6.67, 6.67] },
    },
  }, { atuarComo: 'engenheiro' });
  expect(quant.status).toBe(201);
  const quantId = quant.corpo.id as string;

  const v = await req(env, 'POST', `/api/v1/obras/${fichaId}/orcamento/variantes`, { nome: 'Galpão Padrão' }, { atuarComo: 'engenheiro' });
  expect(v.status).toBe(201);
  const varianteId = v.corpo.id as string;

  const rev = await req(env, 'POST', `/api/v1/orcamento/variantes/${varianteId}/revisoes`, {}, { atuarComo: 'engenheiro' });
  expect(rev.status).toBe(201);
  const revisaoId = rev.corpo.id as string;

  const calc = await req(env, 'POST', `/api/v1/obras/${fichaId}/motor/calcular`, {
    tabela_id: tabelaId,
    quantitativo_id: quantId,
    revisao_id: revisaoId,
    prazo_dias: 60,
    pagamento: '50% entrada + 50% entrega',
    validade_dias: 15,
  }, { atuarComo: 'engenheiro' });
  expect(calc.status).toBe(201);
  const motorId = calc.corpo.id as string;

  const apl = await req(env, 'POST', `/api/v1/motor/orcamentos/${motorId}/aplicar-revisao`, {
    revisao_id: revisaoId,
  }, { atuarComo: 'engenheiro' });
  expect(apl.status).toBe(200);

  return { fichaId, varianteId, revisaoId, motorId };
}

describe('Fatia 1 (Issue #21) — Documentos da revisão', () => {
  it('migration 0014 cria colunas e índices esperados', () => {
    const { db } = criarBancoDeTeste();
    const colsArq = (db.prepare('PRAGMA table_info(arquivos_obra)').all() as Array<{ name: string }>).map((c) => c.name);
    const colsRev = (db.prepare('PRAGMA table_info(orcamento_revisoes)').all() as Array<{ name: string }>).map((c) => c.name);
    const indices = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all() as Array<{ name: string }>).map((i) => i.name);

    expect(colsArq).toContain('revisao_id');
    expect(colsArq).toContain('motivo_exclusao');
    expect(colsRev).toContain('pdf_arquivo_id');
    expect(colsRev).toContain('xlsx_arquivo_id');
    expect(indices).toContain('idx_arquivos_obra_revisao');
    expect(indices).toContain('idx_arquivos_obra_ficha_excluido');
  });

  it('publicar gera e salva PDF + Excel em Comercial vinculados à revisão; encarregado recebe 403', async () => {
    const { env, db } = criarEnv(true);
    const { fichaId, revisaoId } = await prepararRevisaoAplicada(env);

    const pub = await req(env, 'POST', `/api/v1/orcamento/revisoes/${revisaoId}/publicar`, {});
    expect(pub.status).toBe(200);
    expect(pub.corpo.status).toBe('publicada');
    expect(pub.corpo.pdf_arquivo_id).toBeTruthy();
    expect(pub.corpo.xlsx_arquivo_id).toBeTruthy();
    expect(pub.corpo.aviso_drive).toBeUndefined();

    // Verifica registros em arquivos_obra
    const arqs = db.prepare('SELECT id, pasta, tipo_documento, revisao_id, nome FROM arquivos_obra WHERE revisao_id = ?')
      .all(revisaoId) as Array<{ id: string; pasta: string; tipo_documento: string; revisao_id: string; nome: string }>;
    expect(arqs).toHaveLength(2);
    expect(arqs.every((a) => a.pasta === 'Comercial' && a.tipo_documento === 'geral')).toBe(true);
    expect(arqs.some((a) => a.nome.endsWith('.pdf'))).toBe(true);
    expect(arqs.some((a) => a.nome.endsWith('.xlsx'))).toBe(true);

    // GET /orcamento expõe pdf_arquivo e xlsx_arquivo para o diretor
    const orcDir = await req(env, 'GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, { atuarComo: 'diretor' });
    expect(orcDir.status).toBe(200);
    const revDir = orcDir.corpo.variantes[0].revisoes[0];
    expect(revDir.pdf_arquivo?.id).toBe(pub.corpo.pdf_arquivo_id);
    expect(revDir.xlsx_arquivo?.id).toBe(pub.corpo.xlsx_arquivo_id);

    // Diretor consegue baixar PDF (%PDF-) e Excel (PK)
    const dlPdf = await req(env, 'GET', `/api/v1/arquivos/${pub.corpo.pdf_arquivo_id}/baixar`, undefined, { atuarComo: 'diretor' });
    expect(dlPdf.status).toBe(200);
    expect(new TextDecoder().decode(dlPdf.bytes.slice(0, 5))).toBe('%PDF-');

    const dlXlsx = await req(env, 'GET', `/api/v1/arquivos/${pub.corpo.xlsx_arquivo_id}/baixar`, undefined, { atuarComo: 'diretor' });
    expect(dlXlsx.status).toBe(200);
    expect(dlXlsx.bytes[0]).toBe(0x50); // 'P'
    expect(dlXlsx.bytes[1]).toBe(0x4b); // 'K'

    // Encarregado nunca acessa Comercial (403)
    const dlEnc = await req(env, 'GET', `/api/v1/arquivos/${pub.corpo.pdf_arquivo_id}/baixar`, undefined, { atuarComo: 'encarregado' });
    expect(dlEnc.status).toBe(403);
  });

  it('se o Drive estiver desconectado, publicar não trava e devolve aviso_drive', async () => {
    const { env } = criarEnv(false);
    const { revisaoId } = await prepararRevisaoAplicada(env);

    const pub = await req(env, 'POST', `/api/v1/orcamento/revisoes/${revisaoId}/publicar`, {});
    expect(pub.status).toBe(200);
    expect(pub.corpo.status).toBe('publicada');
    expect(pub.corpo.pdf_arquivo_id).toBeNull();
    expect(pub.corpo.xlsx_arquivo_id).toBeNull();
    expect(String(pub.corpo.aviso_drive)).toContain('Drive');
  });

  it('anteprojeto: anexar, substituir (marca anterior como substituído), excluir e fronteira de permissões', async () => {
    const { env, db } = criarEnv(true);
    const { fichaId, revisaoId } = await prepararRevisaoAplicada(env);
    await req(env, 'POST', `/api/v1/orcamento/revisoes/${revisaoId}/publicar`, {});

    // Arquivo não-PDF é rejeitado (400)
    const fdTxt = new FormData();
    fdTxt.append('arquivo', new File(['nao pdf'], 'notas.txt', { type: 'text/plain' }));
    const rTxt = await req(env, 'POST', `/api/v1/orcamento/revisoes/${revisaoId}/anteprojeto`, fdTxt);
    expect(rTxt.status).toBe(400);

    // Encarregado e diretor recebem 403 ao tentar anexar
    const fdBloq = new FormData();
    fdBloq.append('arquivo', new File(['%PDF-1.4\n'], 'ante.pdf', { type: 'application/pdf' }));
    expect((await req(env, 'POST', `/api/v1/orcamento/revisoes/${revisaoId}/anteprojeto`, fdBloq, { atuarComo: 'encarregado' })).status).toBe(403);
    expect((await req(env, 'POST', `/api/v1/orcamento/revisoes/${revisaoId}/anteprojeto`, fdBloq, { atuarComo: 'diretor' })).status).toBe(403);

    // Engenheiro anexa o 1º anteprojeto
    const fd1 = new FormData();
    fd1.append('arquivo', new File(['%PDF-1.4\nv1'], 'anteprojeto-v1.pdf', { type: 'application/pdf' }));
    const r1 = await req(env, 'POST', `/api/v1/orcamento/revisoes/${revisaoId}/anteprojeto`, fd1);
    expect(r1.status).toBe(201);
    expect(r1.corpo.substituido_id).toBeNull();
    const id1 = r1.corpo.id as string;

    // Diretor vê e baixa o anteprojeto
    const orcDir = await req(env, 'GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, { atuarComo: 'diretor' });
    expect(orcDir.corpo.variantes[0].revisoes[0].anteprojeto_arquivo?.id).toBe(id1);
    const dlDir = await req(env, 'GET', `/api/v1/arquivos/${id1}/baixar`, undefined, { atuarComo: 'diretor' });
    expect(dlDir.status).toBe(200);
    expect(dlDir.texto).toContain('v1');

    // Engenheiro substitui pelo 2º anteprojeto
    const fd2 = new FormData();
    fd2.append('arquivo', new File(['%PDF-1.4\nv2'], 'anteprojeto-v2.pdf', { type: 'application/pdf' }));
    const r2 = await req(env, 'POST', `/api/v1/orcamento/revisoes/${revisaoId}/anteprojeto`, fd2);
    expect(r2.status).toBe(201);
    expect(r2.corpo.substituido_id).toBe(id1);
    const id2 = r2.corpo.id as string;

    const arq1 = db.prepare('SELECT excluido_em, motivo_exclusao, pasta, tipo_documento FROM arquivos_obra WHERE id = ?')
      .get(id1) as { excluido_em: string | null; motivo_exclusao: string | null; pasta: string; tipo_documento: string };
    expect(arq1.excluido_em).toBeTruthy();
    expect(arq1.motivo_exclusao).toBe('substituído');
    expect(arq1.pasta).toBe('Arquitetonico');
    expect(arq1.tipo_documento).toBe('anteprojeto');

    // Encarregado recebe 403 ao tentar excluir
    expect((await req(env, 'DELETE', `/api/v1/orcamento/revisoes/${revisaoId}/anteprojeto`, undefined, { atuarComo: 'encarregado' })).status).toBe(403);

    // Engenheiro exclui o anteprojeto atual
    const del = await req(env, 'DELETE', `/api/v1/orcamento/revisoes/${revisaoId}/anteprojeto`);
    expect(del.status).toBe(200);
    expect(del.corpo.arquivo_id).toBe(id2);

    const arq2 = db.prepare('SELECT excluido_em, motivo_exclusao FROM arquivos_obra WHERE id = ?')
      .get(id2) as { excluido_em: string | null; motivo_exclusao: string | null };
    expect(arq2.excluido_em).toBeTruthy();
    expect(arq2.motivo_exclusao).toBe('excluído');

    const orcDepois = await req(env, 'GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, { atuarComo: 'diretor' });
    expect(orcDepois.corpo.variantes[0].revisoes[0].anteprojeto_arquivo).toBeNull();
  });

  it('UI expõe cartão Documentos da revisão e estilos correspondentes', () => {
    const html = readFileSync(resolve(__dirname, '../public/index.html'), 'utf8');
    const css = readFileSync(resolve(__dirname, '../public/css/app.css'), 'utf8');
    expect(html).toContain('Documentos da revisão');
    expect(html).toContain('data-act="rev-ante-anexar"');
    expect(html).toContain('data-act="rev-ante-excluir"');
    expect(html).toContain('Anteprojeto ainda não anexado.');
    expect(css).toContain('.docs-rev');
    expect(css).toContain('.doc-badge.ante');
  });
});
