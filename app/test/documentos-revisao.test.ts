import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { cifrar } from '../src/drive';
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
    expect(html).toContain('Lixeira / Arquivo da obra');
    expect(html).toContain('Sim, excluir tudo');
    expect(html).toContain('Sim, arquivar');
    expect(html).toContain('data-act="arquivar-revisao"');
    expect(html).toContain('data-act="restaurar-revisao"');
    expect(html).toContain('data-act="restaurar-arquivo"');
    expect(html).toContain('editar-orcamento');
    expect(html).toContain('abaEditarOrcamento');
    expect(html).toContain('class="docs-grid"');
    expect(html).toContain('class="decision-box"');
    expect(html).toContain('class="rev-req-row"');
    expect(html).toContain('Versões anteriores');
    expect(css).toContain('.docs-rev');
    expect(css).toContain('.docs-grid');
    expect(css).toContain('.decision-box');
    expect(css).toContain('.var-item');
    expect(css).toContain('.lixeira-sec');
  });
});

describe('Fatia 2 (Issue #20) — Lixeira, Arquivamento e Drive físico', () => {
  it('migration 0015 cria colunas e índice esperados', () => {
    const { db } = criarBancoDeTeste();
    const colsArq = (db.prepare('PRAGMA table_info(arquivos_obra)').all() as Array<{ name: string }>).map((c) => c.name);
    const colsRev = (db.prepare('PRAGMA table_info(orcamento_revisoes)').all() as Array<{ name: string }>).map((c) => c.name);
    const indices = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all() as Array<{ name: string }>).map((i) => i.name);

    expect(colsArq).toContain('pasta_drive_ativa_id');
    expect(colsRev).toContain('arquivada_em');
    expect(colsRev).toContain('arquivada_por');
    expect(colsRev).toContain('excluida_em');
    expect(colsRev).toContain('excluida_por');
    expect(indices).toContain('idx_revisoes_variante_excluida');
  });

  it('excluir pacote sem visualização do diretor + lixeira filtrada + restaurar tudo', async () => {
    const { env } = criarEnv(true);
    const { fichaId, revisaoId } = await prepararRevisaoAplicada(env);
    const pub = await req(env, 'POST', `/api/v1/orcamento/revisoes/${revisaoId}/publicar`, {});
    expect(pub.status).toBe(200);

    const fd = new FormData();
    fd.append('arquivo', new File(['%PDF-1.4\nante'], 'ante.pdf', { type: 'application/pdf' }));
    const ante = await req(env, 'POST', `/api/v1/orcamento/revisoes/${revisaoId}/anteprojeto`, fd);
    expect(ante.status).toBe(201);

    // Excluir publicação em pacote (diretor ainda não viu)
    const del = await req(env, 'DELETE', `/api/v1/orcamento/revisoes/${revisaoId}/publicacao`);
    expect(del.status).toBe(200);
    expect(del.corpo.arquivos_movidos).toBe(3);

    // Sumiu das revisões ativas, mas aparece em revisoes_excluidas para o engenheiro
    const orcEng = await req(env, 'GET', `/api/v1/obras/${fichaId}/orcamento`);
    expect(orcEng.corpo.variantes[0].revisoes).toHaveLength(0);
    expect(orcEng.corpo.variantes[0].revisoes_excluidas).toHaveLength(1);

    // Lixeira mostra 3 itens para engenheiro e 0 itens de Comercial para encarregado
    const lixEng = await req(env, 'GET', `/api/v1/obras/${fichaId}/arquivos/lixeira`);
    expect(lixEng.status).toBe(200);
    expect(lixEng.corpo.arquivos).toHaveLength(3);
    expect(lixEng.corpo.arquivos.every((a: any) => a.motivo_exclusao === 'orçamento excluído')).toBe(true);

    const lixEnc = await req(env, 'GET', `/api/v1/obras/${fichaId}/arquivos/lixeira`, undefined, { atuarComo: 'encarregado' });
    expect(lixEnc.status).toBe(200);
    expect(lixEnc.corpo.arquivos.some((a: any) => a.pasta === 'Comercial')).toBe(false);

    // Restaurar revisão inteira devolve os 3 arquivos
    const rest = await req(env, 'POST', `/api/v1/orcamento/revisoes/${revisaoId}/restaurar`, {});
    expect(rest.status).toBe(200);
    expect(rest.corpo.arquivos_restaurados).toBe(3);

    const orcDepois = await req(env, 'GET', `/api/v1/obras/${fichaId}/orcamento`);
    expect(orcDepois.corpo.variantes[0].revisoes).toHaveLength(1);
    expect(orcDepois.corpo.variantes[0].revisoes[0].pdf_arquivo?.id).toBe(pub.corpo.pdf_arquivo_id);
    expect(orcDepois.corpo.variantes[0].revisoes[0].anteprojeto_arquivo?.id).toBe(ante.corpo.id);
  });

  it('arquivar após visualização do diretor cria Rev. 01 em rascunho e bloqueia restauração como ativa', async () => {
    const { env } = criarEnv(true);
    const { fichaId, revisaoId } = await prepararRevisaoAplicada(env);
    const pub = await req(env, 'POST', `/api/v1/orcamento/revisoes/${revisaoId}/publicar`, {});
    expect(pub.status).toBe(200);

    // Diretor visualiza a planilha -> trava exclusão e habilita arquivamento
    const vis = await req(env, 'GET', `/api/v1/orcamento/revisoes/${revisaoId}/planilha-diretor`, undefined, { atuarComo: 'diretor' });
    expect(vis.status).toBe(200);
    expect((await req(env, 'DELETE', `/api/v1/orcamento/revisoes/${revisaoId}/publicacao`)).status).toBe(409);

    // Arquivar cria Rev. 01 em rascunho e move PDF+Excel como registro
    const arq = await req(env, 'POST', `/api/v1/orcamento/revisoes/${revisaoId}/arquivar`, {});
    expect(arq.status).toBe(200);
    expect(arq.corpo.arquivada).toBe('Rev. 00');
    expect(arq.corpo.nova_revisao?.rotulo).toBe('Rev. 01');
    expect(arq.corpo.arquivos_movidos).toBe(2);

    // Lixeira marca como registro não restaurável
    const lix = await req(env, 'GET', `/api/v1/obras/${fichaId}/arquivos/lixeira`);
    expect(lix.corpo.arquivos).toHaveLength(2);
    expect(lix.corpo.arquivos.every((a: any) => a.eh_registro === true && a.restauravel === false)).toBe(true);

    // Bloqueia restauração da revisão arquivada e de seus arquivos (409)
    expect((await req(env, 'POST', `/api/v1/orcamento/revisoes/${revisaoId}/restaurar`, {})).status).toBe(409);
    expect((await req(env, 'POST', `/api/v1/arquivos/${pub.corpo.pdf_arquivo_id}/restaurar`, {})).status).toBe(409);

    // Variante com apenas revisão arquivada + rascunho pode ser excluída sem erro de FK (cenário REV00)
    const orcAntesDel = await req(env, 'GET', `/api/v1/obras/${fichaId}/orcamento`);
    const varId = orcAntesDel.corpo.variantes[0].id as string;
    const delVar = await req(env, 'DELETE', `/api/v1/orcamento/variantes/${varId}`);
    expect(delVar.status).toBe(200);
  });

  it('restaurar anteprojeto excluído da revisão ativa re-vincula à revisão', async () => {
    const { env } = criarEnv(true);
    const { fichaId, revisaoId } = await prepararRevisaoAplicada(env);
    await req(env, 'POST', `/api/v1/orcamento/revisoes/${revisaoId}/publicar`, {});

    const fd = new FormData();
    fd.append('arquivo', new File(['%PDF-1.4\nante'], 'ante-rest.pdf', { type: 'application/pdf' }));
    const ante = await req(env, 'POST', `/api/v1/orcamento/revisoes/${revisaoId}/anteprojeto`, fd);
    const anteId = ante.corpo.id as string;

    expect((await req(env, 'DELETE', `/api/v1/orcamento/revisoes/${revisaoId}/anteprojeto`)).status).toBe(200);
    expect((await req(env, 'POST', `/api/v1/arquivos/${anteId}/restaurar`, {})).status).toBe(200);

    const orc = await req(env, 'GET', `/api/v1/obras/${fichaId}/orcamento`);
    expect(orc.corpo.variantes[0].revisoes[0].anteprojeto_arquivo?.id).toBe(anteId);
  });

  it('movimentação física no Google Drive faz PATCH para Arquivo ao excluir e devolve para pasta ativa ao restaurar', async () => {
    const { env, db } = criarEnv(false);
    const encKey = btoa('12345678901234567890123456789012');
    const envDrive: Env = {
      ...env,
      ENC_KEY: encKey,
      GOOGLE_CLIENT_ID: 'cid',
      GOOGLE_CLIENT_SECRET: 'csec',
      GOOGLE_REDIRECT_URI: 'http://localhost/cb',
    };
    const refreshCifrado = await cifrar('refresh-fake', encKey);
    db.prepare(
      "INSERT INTO drive_config (id, refresh_token, conta, atualizado_em) VALUES (1, ?, 'eng@renovar.test', '2026-12-17T00:00:00Z')",
    ).run(refreshCifrado);
    db.prepare("UPDATE fichas SET drive_pasta = 'pasta-obra-1' WHERE id = 'obra-docs'").run();
    db.prepare(
      `INSERT INTO arquivos_obra
        (id, ficha_id, pasta, tipo_documento, nome, mime, tamanho, armazenamento, drive_id, drive_pasta_id, status, enviado_por, criado_em)
       VALUES ('arq-drive-1', 'obra-docs', 'Arquitetonico', 'anteprojeto', 'ante.pdf', 'application/pdf', 123, 'drive', 'drive-file-1', 'pasta-arq-ativa', 'pronto', 'dev@renovar.test', '2026-12-17T00:00:00Z')`,
    ).run();

    const chamadasPatch: string[] = [];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'tok-fake', expires_in: 3600 }), { status: 200 });
      }
      if (url.includes('/drive/v3/files?') && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ files: [{ id: 'pasta-arquivo-1', webViewLink: 'https://drive/arquivo' }] }), { status: 200 });
      }
      if (init?.method === 'PATCH' && url.includes('/drive/v3/files/drive-file-1')) {
        chamadasPatch.push(url);
        return new Response(JSON.stringify({ id: 'drive-file-1', parents: ['ok'] }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    try {
      // Excluir move de pasta-arq-ativa -> pasta-arquivo-1
      const del = await req(envDrive, 'DELETE', '/api/v1/arquivos/arq-drive-1');
      expect(del.status).toBe(200);
      expect(del.corpo.aviso_drive).toBeUndefined();
      expect(chamadasPatch[0]).toContain('addParents=pasta-arquivo-1');
      expect(chamadasPatch[0]).toContain('removeParents=pasta-arq-ativa');

      // Restaurar devolve de pasta-arquivo-1 -> pasta-arq-ativa
      const rest = await req(envDrive, 'POST', '/api/v1/arquivos/arq-drive-1/restaurar', {});
      expect(rest.status).toBe(200);
      expect(rest.corpo.aviso_drive).toBeUndefined();
      expect(chamadasPatch[1]).toContain('addParents=pasta-arq-ativa');
      expect(chamadasPatch[1]).toContain('removeParents=pasta-arquivo-1');
    } finally {
      fetchMock.mockRestore();
    }
  });
});
