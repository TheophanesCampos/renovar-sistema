import { describe, expect, it } from 'vitest';
import app from '../src/index';
import type { Env } from '../src/types';
import { criarBancoDeTeste } from './helpers/d1-mock';

// Testes de regressão da Onda 1:
// - F-28: desenvolvedor trocando direto de atuação via /api/v1/desenvolvedor/atuar
// - F-02: /api/v1/obras/:fichaId/historico sem vazamento para encarregado
// - F-03: /api/v1/arquivos/:id/confirmar validando permissão de pasta e autor do upload
// - Decisão A4: DELETE /api/v1/arquivos/:id bloqueado para encarregado
// - F-04 + F-12 + Decisão A5: tabelas de preço (merge parcial, 409 arquivada, única ativa)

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

describe('Onda 1 — [F-28] desenvolvedor troca de atuação diretamente', () => {
  it('desenvolvedor atuando como diretor troca para engenheiro, encarregado e volta para desenvolvedor (todos 200)', async () => {
    const { env } = criarBancoDeTeste();
    const chamar = criarChamador(env);

    // Atuando como diretor -> troca direto para engenheiro
    const r1 = await chamar('POST', '/api/v1/desenvolvedor/atuar', { funcao: 'engenheiro' }, { atuarComo: 'diretor' });
    expect(r1.status).toBe(200);
    expect(r1.corpo.ok).toBe(true);
    expect(r1.corpo.atuando_como).toBe('engenheiro');
    expect(r1.corpo.usuario.perfil).toBe('engenheiro');

    // Atuando como engenheiro -> troca direto para encarregado
    const r2 = await chamar('POST', '/api/v1/desenvolvedor/atuar', { funcao: 'encarregado' }, { atuarComo: 'engenheiro' });
    expect(r2.status).toBe(200);
    expect(r2.corpo.ok).toBe(true);
    expect(r2.corpo.atuando_como).toBe('encarregado');
    expect(r2.corpo.usuario.perfil).toBe('encarregado');

    // Atuando como encarregado -> volta para desenvolvedor
    const r3 = await chamar('POST', '/api/v1/desenvolvedor/atuar', { funcao: 'desenvolvedor' }, { atuarComo: 'encarregado' });
    expect(r3.status).toBe(200);
    expect(r3.corpo.ok).toBe(true);
    expect(r3.corpo.atuando_como).toBeNull();
    expect(r3.corpo.usuario.perfil).toBe('desenvolvedor');
  });
});

describe('Onda 1 — [F-02] histórico da obra filtrado para encarregado', () => {
  it('encarregado não vê orcamento.*, cliente.*, ficha.* nem arquivo Comercial, mas vê arquivo Tecnico/Montagem', async () => {
    const { env } = criarBancoDeTeste();
    const chamar = criarChamador(env);

    // 1. Cria ficha, grava dados e envia (gera eventos ficha.* e orcamento.*)
    const criada = await chamar('POST', '/api/fichas', {}, { atuarComo: 'diretor' });
    expect(criada.status).toBe(201);
    const fichaId: string = criada.corpo.id;

    const gravada = await chamar('PUT', `/api/fichas/${fichaId}`, {
      versao: 1,
      dados: {
        cliente: { nome: 'Obra Filtro LTDA', telefone: '(73) 90000-0000' },
        obra: { cidade: 'Eunápolis', prazoDesejadoData: '2026-12-23' },
        galpao: { largura: 20, comprimento: 40, peDireito: 6 },
      },
    }, { atuarComo: 'diretor' });
    expect(gravada.status).toBe(200);

    const enviada = await chamar('POST', `/api/fichas/${fichaId}/enviar`, { versao: 2 }, { atuarComo: 'diretor' });
    expect(enviada.status).toBe(200);
    const solicitacaoId: string = enviada.corpo.solicitacao_id;

    // 2. Engenheiro dá ciência, obtém variante, cria revisão com planilha, publica e diretor pede revisão com motivo
    const ciencia = await chamar('POST', `/api/v1/solicitacoes/${solicitacaoId}/ciencia`, {}, { atuarComo: 'engenheiro' });
    expect(ciencia.status).toBe(200);

    const varRes = await chamar('POST', `/api/v1/obras/${fichaId}/orcamento/variantes`, { nome: 'Principal' }, { atuarComo: 'engenheiro' });
    expect(varRes.status).toBe(201);
    const varianteId: string = varRes.corpo.id;

    const formPlan = new FormData();
    formPlan.append('pasta', 'Comercial');
    formPlan.append('tipo_documento', 'planilha_orcamento');
    formPlan.append('arquivo', new File(['planilha'], 'planilha-comercial.xlsx', { type: 'application/octet-stream' }));
    const planRes = await chamar('POST', `/api/v1/obras/${fichaId}/arquivos`, formPlan, { atuarComo: 'engenheiro' });
    expect(planRes.status).toBe(201);

    const revRes = await chamar('POST', `/api/v1/orcamento/variantes/${varianteId}/revisoes`, {}, { atuarComo: 'engenheiro' });
    expect(revRes.status).toBe(201);
    const revId: string = revRes.corpo.id;

    const putRev = await chamar('PUT', `/api/v1/orcamento/revisoes/${revId}`, {
      valor: 1_200_000,
      area_m2: 800,
      prazo_dias: 90,
      condicoes: 'Entrada + parcelas',
      resumo: 'Galpão 20x40 principal.',
      planilha_arquivo_id: planRes.corpo.id,
    }, { atuarComo: 'engenheiro' });
    expect(putRev.status).toBe(200);

    const pubRes = await chamar('POST', `/api/v1/orcamento/revisoes/${revId}/publicar`, {}, { atuarComo: 'engenheiro' });
    expect(pubRes.status).toBe(200);

    const pedirRev = await chamar('POST', `/api/v1/orcamento/revisoes/${revId}/pedir-revisao`, {
      motivo: 'Conferir valor confidencial de margem comercial',
    }, { atuarComo: 'diretor' });
    expect(pedirRev.status).toBe(200);

    // 3. Sobe arquivo em Comercial e em Tecnico/Montagem
    const formCom = new FormData();
    formCom.append('pasta', 'Comercial');
    formCom.append('arquivo', new File(['proposta'], 'proposta-secreta.pdf', { type: 'application/pdf' }));
    expect((await chamar('POST', `/api/v1/obras/${fichaId}/arquivos`, formCom, { atuarComo: 'diretor' })).status).toBe(201);

    const formMont = new FormData();
    formMont.append('pasta', 'Tecnico/Montagem');
    formMont.append('arquivo', new File(['montagem'], 'plano-montagem-obra.pdf', { type: 'application/pdf' }));
    expect((await chamar('POST', `/api/v1/obras/${fichaId}/arquivos`, formMont, { atuarComo: 'engenheiro' })).status).toBe(201);

    // 4. Diretor vê o histórico completo
    const histDir = await chamar('GET', `/api/v1/obras/${fichaId}/historico`, undefined, { atuarComo: 'diretor' });
    expect(histDir.status).toBe(200);
    const textoDir = JSON.stringify(histDir.corpo.historico);
    expect(textoDir).toContain('proposta-secreta.pdf');
    expect(textoDir).toContain('plano-montagem-obra.pdf');
    expect(textoDir).toContain('margem comercial');

    // 5. Encarregado só vê o evento do arquivo de Tecnico/Montagem
    const histEnc = await chamar('GET', `/api/v1/obras/${fichaId}/historico`, undefined, { atuarComo: 'encarregado' });
    expect(histEnc.status).toBe(200);
    const itensEnc: Array<{ titulo: string; mensagem: string }> = histEnc.corpo.historico;
    expect(itensEnc.length).toBeGreaterThan(0);
    const textoEnc = JSON.stringify(itensEnc);
    expect(textoEnc).toContain('plano-montagem-obra.pdf');
    expect(textoEnc).toContain('Tecnico/Montagem');
    expect(textoEnc).not.toContain('proposta-secreta.pdf');
    expect(textoEnc).not.toContain('planilha-comercial.xlsx');
    expect(textoEnc).not.toContain('Comercial');
    expect(textoEnc).not.toContain('margem comercial');
    expect(textoEnc).not.toContain('Rev. 00');
    for (const item of itensEnc) {
      expect(item.titulo).not.toMatch(/^(orcamento|cliente|ficha|permissao)\./);
      expect(item.titulo.toLowerCase()).not.toContain('orçamento');
      expect(item.titulo.toLowerCase()).not.toContain('revisão');
    }
  });
});

describe('Onda 1 — [F-03] confirmar upload em partes + [Decisão A4] exclusão de arquivos', () => {
  it('valida permissão de pasta e autor no /arquivos/:id/confirmar e grava evento arquivo.enviado', async () => {
    const { env, db } = criarBancoDeTeste({
      seedSql: `
        INSERT INTO fichas (id, codigo, status, cliente, cidade, dados, versao, criado_por, criado_em, atualizado_em, origem)
        VALUES ('obra-f03', '2026-F03', 'enviada', 'Cliente F03', 'Eunápolis', '{}', 1, 'diretor@exemplo.com', '2026-12-17T10:00:00.000Z', '2026-12-17T10:00:00.000Z', 'solicitacao');
        INSERT INTO arquivos_obra (id, ficha_id, pasta, tipo_documento, nome, mime, tamanho, armazenamento, status, enviado_por, criado_em)
        VALUES ('arq-pend-com', 'obra-f03', 'Comercial', 'geral', 'proposta-grande.pdf', 'application/pdf', 123456, 'drive', 'pendente_upload', 'engenheiro@exemplo.com', '2026-12-17T10:05:00.000Z');
      `,
    });
    const chamar = criarChamador(env);

    // Encarregado tentando confirmar upload da pasta Comercial -> 403
    const rEnc = await chamar(
      'POST',
      '/api/v1/arquivos/arq-pend-com/confirmar',
      { drive_id: 'DriveIdValido123456' },
      { email: 'encarregado@exemplo.com' },
    );
    expect(rEnc.status).toBe(403);

    // Diretor tentando confirmar upload iniciado pelo engenheiro -> 403
    const rDir = await chamar(
      'POST',
      '/api/v1/arquivos/arq-pend-com/confirmar',
      { drive_id: 'DriveIdValido123456' },
      { email: 'diretor@exemplo.com' },
    );
    expect(rDir.status).toBe(403);
    expect(rDir.corpo.erro).toContain('só quem iniciou o upload pode confirmar');

    // Próprio engenheiro consegue confirmar -> 200 e grava evento arquivo.enviado
    const rEng = await chamar(
      'POST',
      '/api/v1/arquivos/arq-pend-com/confirmar',
      { drive_id: 'DriveIdValido123456' },
      { email: 'engenheiro@exemplo.com' },
    );
    expect(rEng.status).toBe(200);
    expect(rEng.corpo.ok).toBe(true);

    const evento = db.prepare(
      "SELECT tipo, entidade_id, payload FROM eventos WHERE tipo = 'arquivo.enviado' AND entidade_id = 'obra-f03'",
    ).get() as { tipo: string; entidade_id: string; payload: string } | undefined;
    expect(evento).toBeDefined();
    expect(evento!.tipo).toBe('arquivo.enviado');
    expect(evento!.payload).toContain('proposta-grande.pdf');
    expect(evento!.payload).toContain('Comercial');
  });

  it('[Decisão A4] DELETE /api/v1/arquivos/:id: encarregado recebe 403 até em Tecnico/Montagem; engenheiro e diretor excluem (200)', async () => {
    const { env } = criarBancoDeTeste({
      seedSql: `
        INSERT INTO fichas (id, codigo, status, cliente, cidade, dados, versao, criado_por, criado_em, atualizado_em, origem)
        VALUES ('obra-a4', '2026-A4', 'enviada', 'Cliente A4', 'Eunápolis', '{}', 1, 'diretor@exemplo.com', '2026-12-17T10:00:00.000Z', '2026-12-17T10:00:00.000Z', 'solicitacao');
        INSERT INTO arquivos_obra (id, ficha_id, pasta, tipo_documento, nome, mime, tamanho, armazenamento, status, enviado_por, criado_em) VALUES
          ('arq-mont-1', 'obra-a4', 'Tecnico/Montagem', 'geral', 'montagem-1.pdf', 'application/pdf', 100, 'simulado', 'pronto', 'engenheiro@exemplo.com', '2026-12-17T10:05:00.000Z'),
          ('arq-mont-2', 'obra-a4', 'Tecnico/Montagem', 'geral', 'montagem-2.pdf', 'application/pdf', 100, 'simulado', 'pronto', 'engenheiro@exemplo.com', '2026-12-17T10:06:00.000Z');
      `,
    });
    const chamar = criarChamador(env);

    // Encarregado tentando excluir arquivo da própria pasta Tecnico/Montagem -> 403
    const rEnc = await chamar('DELETE', '/api/v1/arquivos/arq-mont-1', undefined, { atuarComo: 'encarregado' });
    expect(rEnc.status).toBe(403);

    // Engenheiro exclui -> 200
    const rEng = await chamar('DELETE', '/api/v1/arquivos/arq-mont-1', undefined, { atuarComo: 'engenheiro' });
    expect(rEng.status).toBe(200);
    expect(rEng.corpo.ok).toBe(true);

    // Diretor exclui -> 200
    const rDir = await chamar('DELETE', '/api/v1/arquivos/arq-mont-2', undefined, { atuarComo: 'diretor' });
    expect(rDir.status).toBe(200);
    expect(rDir.corpo.ok).toBe(true);
  });
});

describe('Onda 1 — [F-04 + F-12 + Decisão A5] tabelas de preço no motor', () => {
  it('PUT parcial preserva os demais 17 códigos na mesma ordem; tabela arquivada retorna 409; POST arquiva ativa anterior', async () => {
    const { env, db } = criarBancoDeTeste();
    const chamar = criarChamador(env);

    // 1. Cria primeira tabela (18 itens do MODELO_PRECOS)
    const t1 = await chamar('POST', '/api/v1/motor/tabelas', {
      nome: 'Padrão Eunápolis',
      regiao: 'Eunápolis',
      ano: 2026,
    }, { atuarComo: 'engenheiro' });
    expect(t1.status).toBe(201);
    const precosIniciais: Array<{ codigo: string; ordem: number; preco_padrao_centavos: number }> = t1.corpo.precos;
    expect(precosIniciais.length).toBe(18);
    const primeiro = precosIniciais[0];

    // 2. PUT parcial (só 1 código) preserva os demais 17 códigos na mesma ordem
    const t2 = await chamar('PUT', `/api/v1/motor/tabelas/${t1.corpo.id}/precos`, {
      precos: [{
        codigo: primeiro.codigo,
        preco_min_centavos: 100_00,
        preco_max_centavos: 150_00,
        preco_padrao_centavos: 130_00,
      }],
    }, { atuarComo: 'engenheiro' });
    expect(t2.status).toBe(201);
    const precosV2: Array<{ codigo: string; ordem: number; preco_padrao_centavos: number }> = t2.corpo.precos;
    expect(precosV2.length).toBe(18);
    expect(precosV2.map((p) => p.codigo)).toEqual(precosIniciais.map((p) => p.codigo));
    expect(precosV2.map((p) => p.ordem)).toEqual(precosIniciais.map((p) => p.ordem));
    expect(precosV2[0].preco_padrao_centavos).toBe(130_00);
    for (let i = 1; i < precosIniciais.length; i++) {
      expect(precosV2[i].preco_padrao_centavos).toBe(precosIniciais[i].preco_padrao_centavos);
    }

    // 3. PUT em tabela já arquivada (t1) retorna 409
    const rArq = await chamar('PUT', `/api/v1/motor/tabelas/${t1.corpo.id}/precos`, {
      precos: [{ codigo: primeiro.codigo, preco_padrao_centavos: 200_00 }],
    }, { atuarComo: 'engenheiro' });
    expect(rArq.status).toBe(409);

    // 4. POST /api/v1/motor/tabelas arquiva a tabela ativa anterior -> sempre no máximo 1 ativa
    const t3 = await chamar('POST', '/api/v1/motor/tabelas', {
      nome: 'Padrão Porto Seguro',
      regiao: 'Porto Seguro',
      ano: 2026,
    }, { atuarComo: 'engenheiro' });
    expect(t3.status).toBe(201);

    const ativas = db.prepare("SELECT id, status FROM motor_tabelas_preco WHERE status = 'ativa'").all() as Array<{ id: string; status: string }>;
    expect(ativas.length).toBe(1);
    expect(ativas[0].id).toBe(t3.corpo.id);

    const t2Linha = db.prepare('SELECT status FROM motor_tabelas_preco WHERE id = ?').get(t2.corpo.id) as { status: string };
    expect(t2Linha.status).toBe('arquivada');
  });
});
