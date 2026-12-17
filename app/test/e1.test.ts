import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { beforeAll, describe, expect, it } from 'vitest';
import { podeAcessarArquivo } from '../src/arquivos';
import { sha256hex } from '../src/autenticacao';
import { aplicarCampoAceito, estadoLink, validarSugestao } from '../src/cliente';
import app from '../src/index';
import { calcularDesconto, podeAcaoRevisao } from '../src/orcamento';
import { ladosPendentes } from '../src/obra-base';
import { resolverPermissoes } from '../src/permissoes';
import { gerarResumoPdf, LOGO_RENOVAR_SVG } from '../src/resumo-pdf';
import { apoiosBaldrameNave, alturaBaldrame, espessuraPiso, resumoDaFicha, svgPlanta, svgPortico } from '../public/previa/desenho.js';
import type { Env } from '../src/types';

// E1 (issue #2): link do cliente com sugestão revisável, arquivos por pasta
// com permissão e orçamento com variantes/revisões/aprovação/aceite/desconto.
// A integração roda o Worker inteiro sobre SQLite com as migrações reais.

describe('regras puras da E1', () => {
  it('token expirado, cancelado ou com envios esgotados não aceita mais', () => {
    const base = { expira_em: '2999-01-01T00:00:00.000Z', cancelado_em: null, max_envios: 5, envios: 0 };
    expect(estadoLink(base).ok).toBe(true);
    expect(estadoLink({ ...base, expira_em: '2000-01-01T00:00:00.000Z' })).toEqual({ ok: false, motivo: 'expirado' });
    expect(estadoLink({ ...base, cancelado_em: '2026-12-16T00:00:00.000Z' })).toEqual({ ok: false, motivo: 'cancelado' });
    expect(estadoLink({ ...base, envios: 5 })).toEqual({ ok: false, motivo: 'limite' });
  });

  it('sugestão aceita aplica numa cópia; o dado oficial não é sobrescrito', () => {
    const dados = { cliente: { nome: 'Antigo' }, galpao: { peDireito: 6 } };
    const { dados: novos, valorAnterior } = aplicarCampoAceito(dados, 'nome', 'Novo');
    expect(novos).toEqual({ cliente: { nome: 'Novo' }, galpao: { peDireito: 6 } });
    expect(dados.cliente.nome).toBe('Antigo');
    expect(valorAnterior).toBe('Antigo');
    expect(validarSugestao({ nome: 'A', campo_inventado: 'x' })).toEqual({ nome: 'A' });
    expect(validarSugestao({ email: 'não-é-email' })).toBeNull();
    expect(validarSugestao({ observacoes: 'x'.repeat(2001) })).toBeNull();
    expect(validarSugestao({})).toBeNull();
  });

  it('encarregado nunca vê Comercial/valores; planilha completa só do engenheiro', () => {
    const encarregado = { permissoes: resolverPermissoes('encarregado') };
    const diretor = { permissoes: resolverPermissoes('diretor') };
    const engenheiro = { permissoes: resolverPermissoes('engenheiro') };
    expect(podeAcessarArquivo(encarregado, 'Comercial')).toBe(false);
    expect(podeAcessarArquivo(encarregado, 'Cliente')).toBe(false);
    expect(podeAcessarArquivo(encarregado, 'Tecnico/Montagem')).toBe(true);
    expect(podeAcessarArquivo(encarregado, 'Tecnico/Fabricacao')).toBe(true);
    expect(podeAcessarArquivo(diretor, 'Comercial')).toBe(true);
    expect(podeAcessarArquivo(diretor, 'Comercial', 'planilha_orcamento')).toBe(false);
    expect(podeAcessarArquivo(engenheiro, 'Comercial', 'planilha_orcamento')).toBe(true);
  });

  it('revisão publicada está congelada; aceite exige aprovação interna antes', () => {
    expect(podeAcaoRevisao('rascunho', 'editar').ok).toBe(true);
    expect(podeAcaoRevisao('publicada', 'editar').ok).toBe(false);
    expect(podeAcaoRevisao('publicada', 'registrar_aceite').ok).toBe(false);
    expect(podeAcaoRevisao('aprovada_interna', 'registrar_aceite').ok).toBe(true);
    expect(podeAcaoRevisao('publicada', 'desconto').ok).toBe(false);
    expect(podeAcaoRevisao('aceita_cliente', 'desconto').ok).toBe(true);
    expect(podeAcaoRevisao('aceita_cliente', 'nova_revisao').ok).toBe(true);
  });

  it('desconto calcula o final sem alterar o valor da revisão', () => {
    const valor = 50_000_000;
    const d = calcularDesconto(valor, { percentual: 10 });
    expect(d).toMatchObject({ ok: true, desconto_centavos: 5_000_000, final_centavos: 45_000_000 });
    expect(valor).toBe(50_000_000);
    expect(calcularDesconto(valor, { percentual: 100 }).ok).toBe(false);
    expect(calcularDesconto(valor, { valor_desconto: 600_000 }).ok).toBe(false);
  });

  it('Lado a lado pendente: faltando sem "não sei" conta; completo ou não-sei não conta', () => {
    const vazio = { divisa: null, alvenaria: null, calha: null };
    const cheio = { divisa: false, alvenaria: 'blocos', calha: true };
    const cheioLateral = { ...cheio, platibanda: false };
    // Platibanda só nas laterais: frente/fundo completos sem o campo.
    expect(ladosPendentes({ lados: { frente: vazio, fundo: cheio, esquerda: cheioLateral, direita: cheioLateral }, ns: {} }))
      .toEqual(['frente']);
    expect(ladosPendentes({
      lados: { frente: vazio, fundo: cheio, esquerda: cheioLateral, direita: cheioLateral },
      ns: { 'lados.frente.divisa': true, 'lados.frente.alvenaria': true, 'lados.frente.calha': true },
    })).toEqual([]);
    expect(ladosPendentes({ lados: { frente: cheio, fundo: cheio, esquerda: cheio, direita: cheioLateral }, ns: {} }))
      .toEqual(['esquerda']);
    expect(ladosPendentes({})).toEqual(['frente', 'fundo', 'esquerda', 'direita']);
  });

  it('desenho do galpão: viga pré-moldada maciça, sem treliça, fonte única prévia/PDF', () => {
    const fichaUmaAgua = {
      galpao: { largura: 20, comprimento: 40, peDireito: 7, telhado: { aguas: 1, inclinacaoPct: 20 } },
      lados: {}, adicionais: {}, mezanino: { tipo: 'nao' },
    };
    const corte = svgPortico(resumoDaFicha(fichaUmaAgua));
    // Estilo de peças: viga maciça VT, pilares/sapatas identificados,
    // fundação abaixo do térreo, níveis e cotas vermelhas.
    expect(corte).toContain('class="d-tes"');
    expect(corte).toContain('VT1');
    expect(corte).toContain('INÍCIO DO CONSOLE');
    expect(corte).toContain('LADO ALTO');
    expect(corte).toContain('TÉRREO');
    expect(corte).toContain('0,00 m');
    expect(corte).toContain('FUNDAÇÃO');
    expect(corte).toContain('abaixo do térreo');
    expect(corte).toContain('topo do cálice junto ao térreo');
    expect(corte).toContain('inclinação 20,00 %');
    expect(corte).toContain('1 × 20,00 m');
    expect(corte).toContain('class="d-cota-vermelha"');
    expect(corte).not.toMatch(/treli/i);
    const corteDuas = svgPortico(resumoDaFicha({
      ...fichaUmaAgua,
      galpao: { ...fichaUmaAgua.galpao, telhado: { aguas: 2, inclinacaoPct: 20 } },
    }));
    expect(corteDuas).toContain('CUMEEIRA');
    expect(corteDuas).toContain('VT1');
    expect(corteDuas).toContain('VT2');
    expect(corteDuas.match(/class="d-tes"/g)).toHaveLength(2); // duas vigas maciças
    const planta = svgPlanta(resumoDaFicha({
      ...fichaUmaAgua,
      adicionais: { baldrame: true },
      baldrame: { onde: 'perimetro' },
      tecnico: { vaosPorticos: [6, 6, 6, 6, 6, 5, 5], profundidadeBasePilar: 1.75 },
    }));
    expect(planta).toContain('PLANTA DE LOCAÇÃO / COBERTURA — ESQUEMA DE PEÇAS');
    expect(planta).toContain('P1 · S1');
    expect(planta).toContain('V1');
    expect(planta).toContain('VT1');
    expect(planta).toContain('T1');
    expect(planta).toContain('FRENTE');
    expect(planta).toContain('RUA');
    expect(planta).toContain('FUNDO');
    expect(planta).toContain('class="d-cota-vermelha"');
    expect(planta).toContain('vãos de 6,00, 5,00 m = 40,00 m · 8 pórticos');
    const corteComFundacao = svgPortico(resumoDaFicha({
      ...fichaUmaAgua,
      adicionais: { baldrame: true },
      baldrame: { onde: 'perimetro' },
      tecnico: { profundidadeBasePilar: 1.75 },
    }));
    expect(corteComFundacao).toContain('-1,75 m');
    expect(corteComFundacao).toContain('V1 · BALDRAME');
    // Assimétrico: esquerda = de quem olha da rua. Platibanda só na
    // esquerda aparece à esquerda do corte e em cima na planta
    // (frente/rua à esquerda do desenho); caimento direita→esquerda
    // põe o lado alto na direita.
    const assimetrico = {
      galpao: { largura: 12, comprimento: 36, peDireito: 6, telhado: { aguas: 1, inclinacaoPct: 20, caimentoUmaAgua: 'direita_para_esquerda' } },
      lados: {
        esquerda: { platibanda: true, divisa: true, portoes: [] },
        direita: { platibanda: false, divisa: false, portoes: [{ qtd: 1, largura: 5, altura: 5 }] },
      },
      adicionais: {}, mezanino: { tipo: 'nao' },
      tecnico: { vaosPorticos: [7.2, 7.2, 7.2, 7.2, 7.2] },
    };
    const resumoAs = resumoDaFicha(assimetrico);
    expect(resumoAs.ladoAlto).toBe('dir');
    expect(resumoAs.caimentoUmaAgua).toBe('direita_para_esquerda');
    expect(resumoAs.espacos).toEqual([7.2, 7.2, 7.2, 7.2, 7.2]);
    const corteAs = svgPortico(resumoAs);
    const plat = /<text x="([\d.]+)"[^>]*>platibanda/.exec(corteAs);
    expect(plat).not.toBeNull();
    expect(Number(plat![1])).toBeLessThan(410); // metade esquerda do corte
    expect(corteAs.match(/platibanda/g)).toHaveLength(1);
    const plantaAs = svgPlanta(resumoAs);
    expect(plantaAs).toContain('ESQUERDA');
    expect(plantaAs).toContain('DIREITA');
    // Sem caimento informado, uma água cai da esquerda para a direita
    // (padrão da v1.0): lado alto na esquerda.
    expect(resumoDaFicha(fichaUmaAgua).ladoAlto).toBe('esq');
    // Módulos esquemáticos de até 7,20 m.
    expect(resumoDaFicha({ galpao: { largura: 10, comprimento: 36, peDireito: 6, telhado: { aguas: 2 } }, lados: {}, adicionais: {} }).espacos)
      .toEqual([7.2, 7.2, 7.2, 7.2, 7.2]);
  });

  it('baldrame/tocos e geminado: regra k, toco identificado, n naves na planta e no corte', () => {
    expect(alturaBaldrame(5)).toBe(0.4);
    expect(alturaBaldrame(7.2)).toBe(0.6);
    expect(espessuraPiso('leve')).toBe(0.1);
    expect(espessuraPiso('medio')).toBe(0.12);
    expect(espessuraPiso('pesado')).toBe(0.15);
    expect(espessuraPiso(null, false)).toBe(0.1);
    const b = apoiosBaldrameNave(20, 1);
    expect(b.k).toBe(4);
    expect(b.vao).toBe(5);
    expect(b.apoios.map((a: any) => a.tipo)).toEqual(['canto', 'toco', 'oitao', 'toco', 'canto']);
    // Vários oitões com viga: 22 m/2 oitões → k=6, vãos iguais.
    expect(apoiosBaldrameNave(22, 2).k).toBe(6);

    const geminado = {
      galpao: { largura: 38, naves: { quantidade: 2, larguras: [20, 18] }, comprimento: 35, peDireito: 6, telhado: { aguas: 2 } },
      lados: { esquerda: { platibanda: true }, direita: { platibanda: false } },
      adicionais: { baldrame: true, piso: true }, baldrame: { onde: 'perimetro' },
      piso: { tem: true, trafego: 'leve' }, mezanino: { tipo: 'nao' },
    };
    const resumo = resumoDaFicha(geminado);
    expect(resumo.nVaos).toBe(2);
    expect(resumo.eixosNaves).toEqual([0, 20, 38]);
    expect((resumo.baldrame as any).cotaTopo).toBe(-0.1);
    const planta = svgPlanta(resumo);
    expect(planta).toContain('2 calhas na divisa');
    expect(planta).toContain('T1 toco');
    expect(planta).toContain('geminado');
    expect(planta).toContain('2 naves (20,00 + 18,00)');
    // Pilar compartilhado uma vez: 3 eixos x 6 pórticos + 4 oitões.
    expect(planta.match(/P\d+ · S\d+/g)).toHaveLength(22);
    const corte = svgPortico(resumo);
    expect(corte).toContain('2 naves: 20,00 + 18,00 = 38,00 m');
    expect(corte).toContain('2 calhas na divisa');
    expect(corte).toContain('P2 geminado');
    expect(corte.match(/class="d-tes"/g)).toHaveLength(4); // 2 vigas por nave
    expect(corte).toContain('BALDRAME H=40');
    // PDF do geminado sai da mesma fonte, com toco e divisa.
    const pdf = Buffer.from(gerarResumoPdf({ codigo: '2026-100', dados: {
      cliente: { nome: 'Geminado' }, ...geminado,
    } })).toString('latin1');
    expect(pdf).toContain('2 naves \\(20+18\\)');
    expect(pdf).toContain('T = toco do baldrame');
  });

  it('raiz responde text/html mesmo se o asset vier text/plain', async () => {
    const env = {
      ASSETS: { fetch: async () => new Response('<html>ok</html>', { headers: { 'Content-Type': 'text/plain' } }) },
    } as unknown as Env;
    for (const caminho of ['/', '/index.html']) {
      const r = await app.request(`http://localhost${caminho}`, {}, env);
      expect(r.status).toBe(200);
      expect(r.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
      expect(await r.text()).toContain('<html>ok</html>');
    }
    const headers = readFileSync('public/_headers', 'utf8');
    expect(headers).toContain('Content-Type: text/javascript; charset=utf-8');
    expect(headers).toContain('Content-Type: image/svg+xml');
  });

  it('PDF do resumo: planta/corte EXATAMENTE os da prévia, com acentos', () => {
    const dados = {
      cliente: { nome: 'João Ribeiro' },
      obra: { cidade: 'Eunápolis', terrenoLargura: 30, terrenoComprimento: 60 },
      galpao: { largura: 20, comprimento: 40, peDireito: 7, telhado: { aguas: 1, inclinacaoPct: 20, telha: 'galvanizada' } },
      adicionais: { mezanino: true },
      mezanino: { tipo: 'parcial', de: 0, ate: 12 },
      lados: {
        frente: { divisa: false, alvenaria: 'blocos', portoes: [{ qtd: 1, largura: 5, altura: 5 }], beiral: 0, marquise: 1.5, platibanda: true, calha: true },
        fundo: { divisa: true, alvenaria: 'blocos', portoes: [], beiral: 0, marquise: 0, platibanda: false, calha: true },
        esquerda: { divisa: true, alvenaria: 'placas', portoes: [], beiral: 0.8, marquise: 0, platibanda: false, calha: true },
        direita: { divisa: false, alvenaria: 'blocos', portoes: [], beiral: 0.8, marquise: 0, platibanda: false, calha: true },
      },
    };
    const pdf = gerarResumoPdf({ codigo: '2026-099', dados });
    const texto = Buffer.from(pdf).toString('latin1');
    expect(texto.startsWith('%PDF-')).toBe(true);
    for (const trecho of ['Planta de locação / cobertura - esquema de peças', 'Corte do pórtico - esquema de peças', 'Página 1 de 2', 'Página 2 de 2',
      'Resumo da solicitação de orçamento', 'João Ribeiro', 'Eunápolis', 'Não é projeto']) {
      expect(texto).toContain(trecho);
    }
    // Todo rótulo de texto da planta/corte da prévia aparece no PDF:
    // é o mesmo desenho, da mesma fonte, não um esquema paralelo.
    const resumo = resumoDaFicha(dados);
    const rotulos = [svgPlanta(resumo), svgPortico(resumo)]
      .flatMap((svg: string) => [...svg.matchAll(/<text[^>]*>([^<]+)<\/text>/g)].map((m) => m[1]));
    expect(rotulos.length).toBeGreaterThan(15);
    for (const rotulo of rotulos) expect(texto).toContain(rotulo.replace(/[–—]/g, '-').replace(/([()\\])/g, '\\$1'));
    expect(texto).not.toMatch(/treli/i);
  });

  it('PDF traz a logotipo oficial da Renovar, idêntica ao arquivo', () => {
    const oficial = readFileSync('public/logo/renovar-logo-dark.svg', 'utf8').trim();
    expect(LOGO_RENOVAR_SVG).toBe(oficial);
  });
});

// ---------- D1 simulado sobre SQLite, com as migrações de verdade ----------
class Preparado {
  constructor(private db: DatabaseSync, private sql: string, private params: unknown[] = []) {}
  bind(...params: unknown[]): Preparado {
    return new Preparado(this.db, this.sql, params);
  }
  async first<T>(): Promise<T | null> {
    const linha = this.db.prepare(this.sql).get(...(this.params as never[]));
    return (linha as T) ?? null;
  }
  async all<T>(): Promise<{ results: T[] }> {
    return { results: this.db.prepare(this.sql).all(...(this.params as never[])) as T[] };
  }
  async run(): Promise<{ meta: { changes: number; last_row_id: number } }> {
    const r = this.db.prepare(this.sql).run(...(this.params as never[]));
    const id = this.db.prepare('SELECT last_insert_rowid() AS id').get() as { id: number };
    return { meta: { changes: Number(r.changes), last_row_id: Number(id.id) } };
  }
}

function bancoDeTeste(): { env: Env; db: DatabaseSync } {
  const db = new DatabaseSync(':memory:');
  for (const arquivo of readdirSync('migrations').sort()) {
    db.exec(readFileSync(`migrations/${arquivo}`, 'utf8'));
  }
  db.exec(`
    INSERT INTO usuarios (email, nome, perfil, ativo, telefone, administrador, eh_teste) VALUES
      ('dev@exemplo.com', 'Dev (teste)', 'desenvolvedor', 1, '73999990000', 1, 1),
      ('diretor@exemplo.com', 'Diretor (teste)', 'diretor', 1, '73999990001', 1, 1),
      ('engenheiro@exemplo.com', 'Engenheiro (teste)', 'engenheiro', 1, '73999990002', 0, 1),
      ('encarregado@exemplo.com', 'Encarregado (teste)', 'encarregado', 1, '73999990003', 0, 1);
  `);
  const d1 = {
    prepare: (sql: string) => new Preparado(db, sql),
    batch: async (preparados: Preparado[]) => {
      const saida = [];
      for (const p of preparados) saida.push(await p.run());
      return saida;
    },
  };
  const env = {
    DB: d1,
    ASSETS: { fetch: async () => new Response('asset') },
    ACCESS_TEAM_DOMAIN: 'teste.cloudflareaccess.com',
    ACCESS_AUD: 'teste',
    GOOGLE_CLIENT_ID: 'teste',
    GOOGLE_REDIRECT_URI: 'http://localhost/api/drive/callback',
    GOOGLE_CLIENT_SECRET: 'teste',
    ENC_KEY: btoa('01234567890123456789012345678901'),
    DEV_EMAIL: 'dev@exemplo.com',
    AMBIENTE_TESTE: '1',
    ARQUIVOS_SIMULADOS: '1',
  } as unknown as Env;
  return { env, db };
}

describe('E1 de ponta a ponta (Worker + migrações reais)', () => {
  const { env, db } = bancoDeTeste();
  let fichaId = '';
  let solicitacaoId = '';
  let tokenCliente = '';
  let sugestaoId = '';
  let planilhaId = '';
  let anteprojetoId = '';
  let varianteId = '';
  let variante2Id = '';
  let rev00Id = '';
  let rev01Id = '';

  const chamar = async (
    metodo: string,
    caminho: string,
    corpo?: unknown,
    atuarComo?: string,
    cabecalhos: Record<string, string> = {},
  ): Promise<{ status: number; corpo: any; texto: string }> => {
    const headers: Record<string, string> = { ...cabecalhos };
    if (atuarComo) headers['X-Atuar-Como'] = atuarComo;
    let body: BodyInit | undefined;
    if (corpo instanceof FormData) body = corpo;
    else if (corpo !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(corpo);
    }
    const r = await app.request(`http://localhost${caminho}`, { method: metodo, headers, body }, env);
    const texto = await r.text();
    let json: any = null;
    try { json = JSON.parse(texto); } catch { /* HTML */ }
    return { status: r.status, corpo: json, texto };
  };

  beforeAll(async () => {
    // Diretor preenche e envia a ficha: nasce a solicitação.
    const criada = await chamar('POST', '/api/fichas', {}, 'diretor');
    expect(criada.status).toBe(201);
    fichaId = criada.corpo.id;
    const gravada = await chamar('PUT', `/api/fichas/${fichaId}`, {
      versao: 1,
      dados: {
        cliente: { nome: 'Cliente Antigo', telefone: '(73) 90000-0000' },
        obra: { cidade: 'Eunápolis', prazoDesejadoData: '2026-12-23' },
        galpao: { largura: 20, comprimento: 40, peDireito: 6 },
        observacoes: '',
      },
    }, 'diretor');
    expect(gravada.status).toBe(200);
    const enviada = await chamar('POST', `/api/fichas/${fichaId}/enviar`, { versao: 2 }, 'diretor');
    expect(enviada.status).toBe(200);
    expect(enviada.corpo.solicitacao_status).toBe('aguardando_ciencia');
    solicitacaoId = enviada.corpo.solicitacao_id;
    // Engenheiro dá ciência confirmando o prazo.
    const ciencia = await chamar('POST', `/api/v1/solicitacoes/${solicitacaoId}/ciencia`, {}, 'engenheiro');
    expect(ciencia.corpo).toMatchObject({ status: 'em_elaboracao', prazo_combinado: '2026-12-23' });
  });

  it('link do cliente: página pública pré-preenchida e sugestão que não sobrescreve', async () => {
    const link = await chamar('POST', `/api/v1/obras/${fichaId}/links-cliente`, { validade_dias: 15 }, 'diretor');
    expect(link.status).toBe(201);
    tokenCliente = link.corpo.url.split('/cliente/')[1];
    // No banco, só o hash.
    const linha = db.prepare('SELECT token_hash FROM links_cliente').get() as { token_hash: string };
    expect(linha.token_hash).not.toContain(tokenCliente);
    expect(linha.token_hash).toBe(await sha256hex(tokenCliente));

    const pagina = await chamar('GET', `/cliente/${tokenCliente}`);
    expect(pagina.status).toBe(200);
    expect(pagina.texto).toContain('Cliente Antigo');
    expect(pagina.texto).toContain('20 x 40 m');

    const envio = await chamar('POST', `/cliente/${tokenCliente}/enviar`, {
      nome: 'Cliente Novo', contato: '(73) 91111-1111', email: 'cliente@exemplo.com',
      tamanho_terreno: '30 x 60 m', tamanho_galpao: '20 x 40 m', pe_direito: '7 m',
      observacoes: 'Quero mezanino.',
    });
    expect(envio.status).toBe(201);
    sugestaoId = envio.corpo.sugestao_id;

    // Nada sobrescreveu: a ficha continua com o dado oficial antigo.
    const ficha = await chamar('GET', `/api/fichas/${fichaId}`, undefined, 'engenheiro');
    expect(ficha.corpo.dados.cliente.nome).toBe('Cliente Antigo');
    expect(ficha.corpo.dados.galpao.peDireito).toBe(6);

    // Aviso de sugestão recebida chegou ao diretor.
    const avisos = await chamar('GET', '/api/v1/avisos', undefined, 'diretor');
    expect(JSON.stringify(avisos.corpo)).toContain('Sugestão do cliente recebida');
  });

  it('revisão campo a campo: aceitar aplica só o campo, recusar só registra', async () => {
    const lista = await chamar('GET', `/api/v1/obras/${fichaId}/sugestoes`, undefined, 'engenheiro');
    expect(lista.corpo.sugestoes[0].status).toBe('pendente');
    expect(lista.corpo.valores_atuais.nome).toBe('Cliente Antigo');

    const aceito = await chamar('POST', `/api/v1/sugestoes/${sugestaoId}/campos/nome`, { decisao: 'aceitar' }, 'engenheiro');
    expect(aceito.corpo).toMatchObject({ ok: true, status: 'parcial' });
    const recusado = await chamar('POST', `/api/v1/sugestoes/${sugestaoId}/campos/pe_direito`, { decisao: 'recusar' }, 'diretor');
    expect(recusado.status).toBe(200);
    const deNovo = await chamar('POST', `/api/v1/sugestoes/${sugestaoId}/campos/nome`, { decisao: 'aceitar' }, 'engenheiro');
    expect(deNovo.status).toBe(409);

    const ficha = await chamar('GET', `/api/fichas/${fichaId}`, undefined, 'engenheiro');
    expect(ficha.corpo.dados.cliente.nome).toBe('Cliente Novo');
    expect(ficha.corpo.cliente).toBe('Cliente Novo');
    expect(ficha.corpo.dados.galpao.peDireito).toBe(6); // recusado não entrou
  });

  it('aceitar tudo aplica os campos pendentes de uma vez e registra', async () => {
    const semPermissao = await chamar('POST', `/api/v1/sugestoes/${sugestaoId}/aceitar-tudo`, {}, 'encarregado');
    expect(semPermissao.status).toBe(403);

    const tudo = await chamar('POST', `/api/v1/sugestoes/${sugestaoId}/aceitar-tudo`, {}, 'engenheiro');
    expect(tudo.status).toBe(200);
    expect(tudo.corpo.status).toBe('revisada');
    expect(tudo.corpo.aceitos).toEqual(
      expect.arrayContaining(['contato', 'email', 'tamanho_terreno', 'tamanho_galpao', 'observacoes']),
    );
    expect(tudo.corpo.aceitos).not.toContain('nome'); // já revisado antes
    expect(tudo.corpo.aceitos).not.toContain('pe_direito'); // recusado antes, não volta

    const ficha = await chamar('GET', `/api/fichas/${fichaId}`, undefined, 'engenheiro');
    expect(ficha.corpo.dados.cliente.telefone).toBe('(73) 91111-1111');
    // Tamanho do terreno aceito vira largura/comprimento numéricos (JSON).
    expect(ficha.corpo.dados.obra.terrenoLargura).toBe(30);
    expect(ficha.corpo.dados.obra.terrenoComprimento).toBe(60);
    expect(ficha.corpo.dados.cliente.email).toBe('cliente@exemplo.com');
    expect(ficha.corpo.dados.galpao.peDireito).toBe(6); // recusado continua fora

    const lista = await chamar('GET', `/api/v1/obras/${fichaId}/sugestoes`, undefined, 'engenheiro');
    expect(lista.corpo.sugestoes[0].status).toBe('revisada');

    const deNovo = await chamar('POST', `/api/v1/sugestoes/${sugestaoId}/aceitar-tudo`, {}, 'engenheiro');
    expect(deNovo.status).toBe(409);
  });

  it('link é de uso único: depois do envio deixa de existir e some do painel', async () => {
    // Segundo envio pelo mesmo link e reabertura da página: 410.
    expect((await chamar('POST', `/cliente/${tokenCliente}/enviar`, { nome: 'De novo' })).status).toBe(410);
    expect((await chamar('GET', `/cliente/${tokenCliente}`)).status).toBe(410);
    // Painel não lista link usado.
    const links = await chamar('GET', `/api/v1/obras/${fichaId}/links-cliente`, undefined, 'diretor');
    expect(links.corpo.links).toEqual([]);
  });

  it('aceitar sugestão altera a solicitação na hora; resumo em PDF sai com planta e corte', async () => {
    const link = await chamar('POST', `/api/v1/obras/${fichaId}/links-cliente`, { validade_dias: 15 }, 'diretor');
    const token = link.corpo.url.split('/cliente/')[1];
    const envio = await chamar('POST', `/cliente/${token}/enviar`, { pe_direito: '7,5 m' });
    expect(envio.status).toBe(201);
    const aceito = await chamar('POST', `/api/v1/sugestoes/${envio.corpo.sugestao_id}/aceitar-tudo`, {}, 'engenheiro');
    expect(aceito.status).toBe(200);
    const ficha = await chamar('GET', `/api/fichas/${fichaId}`, undefined, 'engenheiro');
    expect(ficha.corpo.dados.galpao.peDireito).toBe(7.5);
    const lista = await chamar('GET', `/api/v1/obras/${fichaId}/sugestoes`, undefined, 'engenheiro');
    expect(lista.corpo.valores_atuais.pe_direito).toBe('7.5 m');

    const pdf = await chamar('GET', `/api/v1/obras/${fichaId}/resumo.pdf`, undefined, 'engenheiro');
    expect(pdf.status).toBe(200);
    expect(pdf.texto.startsWith('%PDF-')).toBe(true);
    expect(pdf.texto).toContain('Planta');
    expect(pdf.texto).toContain('Corte');
    expect((await chamar('GET', `/api/v1/obras/${fichaId}/resumo.pdf`, undefined, 'encarregado')).status).toBe(403);
  });

  it('link cancelado e expirado respondem 410 na página e no envio', async () => {
    const link = await chamar('POST', `/api/v1/obras/${fichaId}/links-cliente`, { validade_dias: 1 }, 'engenheiro');
    const token = link.corpo.url.split('/cliente/')[1];
    await chamar('POST', `/api/v1/links-cliente/${link.corpo.id}/cancelar`, {}, 'engenheiro');
    expect((await chamar('GET', `/cliente/${token}`)).status).toBe(410);
    expect((await chamar('POST', `/cliente/${token}/enviar`, { nome: 'X' })).status).toBe(410);

    const link2 = await chamar('POST', `/api/v1/obras/${fichaId}/links-cliente`, { validade_dias: 1 }, 'engenheiro');
    const token2 = link2.corpo.url.split('/cliente/')[1];
    db.prepare("UPDATE links_cliente SET expira_em = '2000-01-01T00:00:00.000Z' WHERE id = ?").run(link2.corpo.id);
    expect((await chamar('GET', `/cliente/${token2}`)).status).toBe(410);
    expect((await chamar('GET', '/cliente/token-inventado-1234567890')).status).toBe(404);
  });

  it('arquivos por pasta: planilha só do engenheiro, Comercial nunca do encarregado', async () => {
    const subir = async (nome: string, pasta: string, tipo: string, atuar: string) => {
      const form = new FormData();
      form.append('arquivo', new File([`conteúdo de ${nome}`], nome, { type: 'application/octet-stream' }));
      form.append('pasta', pasta);
      form.append('tipo_documento', tipo);
      return chamar('POST', `/api/v1/obras/${fichaId}/arquivos`, form, atuar);
    };
    const planilha = await subir('planilha.xlsx', 'Comercial', 'planilha_orcamento', 'engenheiro');
    expect(planilha.status).toBe(201);
    planilhaId = planilha.corpo.id;
    const ante = await subir('anteprojeto.pdf', 'Arquitetonico', 'anteprojeto', 'engenheiro');
    anteprojetoId = ante.corpo.id;

    // Diretor lista sem ver a planilha; baixar a planilha é 403 para ele.
    const listaDiretor = await chamar('GET', `/api/v1/obras/${fichaId}/arquivos`, undefined, 'diretor');
    const nomes = listaDiretor.corpo.arquivos.map((a: any) => a.nome);
    expect(nomes).toContain('anteprojeto.pdf');
    expect(nomes).not.toContain('planilha.xlsx');
    expect((await chamar('GET', `/api/v1/arquivos/${planilhaId}/baixar`, undefined, 'diretor')).status).toBe(403);
    const baixaEng = await chamar('GET', `/api/v1/arquivos/${planilhaId}/baixar`, undefined, 'engenheiro');
    expect(baixaEng.status).toBe(200);
    expect(baixaEng.texto).toContain('conteúdo de planilha.xlsx');

    // Encarregado: só Tecnico; Comercial é 403 e ele envia para Montagem.
    const listaEnc = await chamar('GET', `/api/v1/obras/${fichaId}/arquivos`, undefined, 'encarregado');
    expect(listaEnc.corpo.pastas_visiveis).toEqual(['Tecnico/Montagem', 'Tecnico/Fabricacao']);
    expect((await chamar('GET', `/api/v1/obras/${fichaId}/arquivos?pasta=Comercial`, undefined, 'encarregado')).status).toBe(403);
    expect((await subir('foto-montagem.jpg', 'Tecnico/Montagem', 'geral', 'encarregado')).status).toBe(201);
    expect((await subir('contrato.pdf', 'Comercial', 'geral', 'encarregado')).status).toBe(403);

    // Arquivo grande no teste: limite claro e mensagem amigável.
    const grande = await chamar('POST', `/api/v1/obras/${fichaId}/arquivos/resumivel`,
      { nome: 'modelo.rvt', tamanho: 300 * 1024 * 1024, pasta: 'Tecnico/Fabricacao', tipo_documento: 'geral' }, 'engenheiro');
    expect(grande.status).toBe(503);
    expect(grande.corpo.erro).toContain('ambiente de teste');
  });

  it('orçamento: Rev. 00 congelada, revisão pedida, Rev. 01, aprovação, desconto e aceite', async () => {
    const v1 = await chamar('POST', `/api/v1/obras/${fichaId}/orcamento/variantes`,
      { nome: 'Com baldrame', descricao: 'Fundação completa' }, 'engenheiro');
    varianteId = v1.corpo.id;
    const v2 = await chamar('POST', `/api/v1/obras/${fichaId}/orcamento/variantes`,
      { nome: 'Sem baldrame' }, 'engenheiro');
    variante2Id = v2.corpo.id;

    const rev00 = await chamar('POST', `/api/v1/orcamento/variantes/${varianteId}/revisoes`, {}, 'engenheiro');
    expect(rev00.corpo.rotulo).toBe('Rev. 00');
    rev00Id = rev00.corpo.id;
    const resumo = {
      valor: 500000, area_m2: 800, prazo_dias: 90,
      condicoes: 'Entrada + parcelas', resumo: 'Galpão 20x40 com baldrame.',
      planilha_arquivo_id: planilhaId, anteprojeto_arquivo_id: anteprojetoId,
    };
    expect((await chamar('PUT', `/api/v1/orcamento/revisoes/${rev00Id}`, resumo, 'engenheiro')).status).toBe(200);
    expect((await chamar('POST', `/api/v1/orcamento/revisoes/${rev00Id}/publicar`, {}, 'engenheiro')).corpo.status).toBe('publicada');

    // Congelada: editar depois de publicar é 409.
    expect((await chamar('PUT', `/api/v1/orcamento/revisoes/${rev00Id}`, resumo, 'engenheiro')).status).toBe(409);
    // Aceite antes da aprovação interna é 409 (são registros separados).
    expect((await chamar('POST', `/api/v1/orcamento/revisoes/${rev00Id}/aceite-cliente`, {}, 'diretor')).status).toBe(409);
    // Engenheiro não aprova o próprio orçamento.
    expect((await chamar('POST', `/api/v1/orcamento/revisoes/${rev00Id}/aprovar-interna`, {}, 'engenheiro')).status).toBe(403);

    // Diretor pede revisão com motivo; nasce a Rev. 01.
    const pedido = await chamar('POST', `/api/v1/orcamento/revisoes/${rev00Id}/pedir-revisao`,
      { motivo: 'Rever o frete' }, 'diretor');
    expect(pedido.corpo.status).toBe('revisao_pedida');
    const rev01 = await chamar('POST', `/api/v1/orcamento/variantes/${varianteId}/revisoes`, {}, 'engenheiro');
    expect(rev01.corpo.rotulo).toBe('Rev. 01');
    rev01Id = rev01.corpo.id;
    await chamar('PUT', `/api/v1/orcamento/revisoes/${rev01Id}`,
      { ...resumo, valor: 480000, resumo: 'Galpão 20x40 com baldrame, frete revisto.' }, 'engenheiro');
    await chamar('POST', `/api/v1/orcamento/revisoes/${rev01Id}/publicar`, {}, 'engenheiro');

    // Diretor aprova uma variante; a outra fica registrada como não escolhida.
    const aprovacao = await chamar('POST', `/api/v1/orcamento/revisoes/${rev01Id}/aprovar-interna`, {}, 'diretor');
    expect(aprovacao.corpo.status).toBe('aprovada_interna');
    const orc = await chamar('GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, 'diretor');
    const statusVariantes = Object.fromEntries(orc.corpo.variantes.map((v: any) => [v.id, v.status]));
    expect(statusVariantes[varianteId]).toBe('aprovada');
    expect(statusVariantes[variante2Id]).toBe('nao_escolhida');
    // Diretor não recebe a referência da planilha.
    const rev01Vista = orc.corpo.variantes[0].revisoes.find((r: any) => r.id === rev01Id);
    expect(rev01Vista.planilha_arquivo_id).toBeNull();
    expect(rev01Vista.tem_planilha).toBe(true);

    // Desconto é registro comercial: valor da revisão não muda, sem revisão nova.
    const desconto = await chamar('POST', `/api/v1/orcamento/revisoes/${rev01Id}/desconto`,
      { percentual: 10, motivo: 'Fechamento' }, 'diretor');
    expect(desconto.status).toBe(201);
    expect(desconto.corpo.final_centavos).toBe(43_200_000);
    const orc2 = await chamar('GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, 'engenheiro');
    const rev01Depois = orc2.corpo.variantes[0].revisoes.find((r: any) => r.id === rev01Id);
    expect(rev01Depois.valor_centavos).toBe(48_000_000);
    expect(rev01Depois.descontos).toHaveLength(1);
    expect(orc2.corpo.variantes[0].revisoes).toHaveLength(2);

    // Aceite do cliente à parte.
    const aceite = await chamar('POST', `/api/v1/orcamento/revisoes/${rev01Id}/aceite-cliente`,
      { observacao: 'Aceitou por WhatsApp' }, 'diretor');
    expect(aceite.corpo.status).toBe('aceita_cliente');

    // Mudança de item gera revisão nova e volta ao ciclo.
    const rev02 = await chamar('POST', `/api/v1/orcamento/revisoes/${rev01Id}/nova-revisao`,
      { mudanca_item: 'Acrescentar mezanino' }, 'engenheiro');
    expect(rev02.corpo.rotulo).toBe('Rev. 02');
    const obra = await chamar('GET', `/api/v1/obras/${fichaId}`, undefined, 'diretor');
    expect(obra.corpo.solicitacao.status).toBe('em_elaboracao');
    expect(obra.corpo.proxima_acao).toContain('publicar a revisão');
  });

  it('excluir variante: rascunho some, publicada bloqueia, diretor não exclui', async () => {
    const v3 = await chamar('POST', `/api/v1/obras/${fichaId}/orcamento/variantes`,
      { nome: 'Descartável' }, 'engenheiro');
    expect(v3.status).toBe(201);
    expect((await chamar('DELETE', `/api/v1/orcamento/variantes/${v3.corpo.id}`, undefined, 'diretor')).status).toBe(403);
    expect((await chamar('DELETE', `/api/v1/orcamento/variantes/${varianteId}`, undefined, 'engenheiro')).status).toBe(409);
    expect((await chamar('DELETE', `/api/v1/orcamento/variantes/${v3.corpo.id}`, undefined, 'engenheiro')).status).toBe(200);
    const orc = await chamar('GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, 'engenheiro');
    expect(orc.corpo.variantes.map((v: any) => v.id)).not.toContain(v3.corpo.id);
  });

  it('diretor não vê revisão em rascunho nem valor antigo; renomear variante é do engenheiro', async () => {
    // Rev. 02 está em rascunho (mudança de item): diretor vê só até a
    // Rev. 01 aceita, com tem_rascunho sem valor/resumo do rascunho.
    const orcDir = await chamar('GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, 'diretor');
    const vDir = orcDir.corpo.variantes.find((v: any) => v.id === varianteId);
    expect(vDir.revisoes.map((r: any) => r.status)).not.toContain('rascunho');
    expect(vDir.tem_rascunho).toBe(true);
    const orcEng = await chamar('GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, 'engenheiro');
    const vEng = orcEng.corpo.variantes.find((v: any) => v.id === varianteId);
    expect(vEng.revisoes.map((r: any) => r.status)).toContain('rascunho');

    expect((await chamar('PUT', `/api/v1/orcamento/variantes/${variante2Id}`,
      { nome: 'Sem baldrame (renomeada)' }, 'diretor')).status).toBe(403);
    const renomeada = await chamar('PUT', `/api/v1/orcamento/variantes/${variante2Id}`,
      { nome: 'Sem baldrame (renomeada)' }, 'engenheiro');
    expect(renomeada.status).toBe(200);
    expect(renomeada.corpo.nome).toBe('Sem baldrame (renomeada)');
    expect((await chamar('PUT', `/api/v1/orcamento/variantes/${variante2Id}`,
      { nome: '  ' }, 'engenheiro')).status).toBe(400);
  });

  it('excluir publicação: só engenheiro e só antes de o diretor visualizar', async () => {
    const v = await chamar('POST', `/api/v1/obras/${fichaId}/orcamento/variantes`,
      { nome: 'Publicação descartável' }, 'engenheiro');
    const resumoPub = {
      valor: 300000, area_m2: 800, prazo_dias: 90,
      condicoes: 'Entrada + parcelas', resumo: 'Galpão 20x40, publicação de teste.',
      planilha_arquivo_id: planilhaId,
    };
    const revA = await chamar('POST', `/api/v1/orcamento/variantes/${v.corpo.id}/revisoes`, {}, 'engenheiro');
    await chamar('PUT', `/api/v1/orcamento/revisoes/${revA.corpo.id}`, resumoPub, 'engenheiro');
    // Rascunho não tem publicação para excluir.
    expect((await chamar('DELETE', `/api/v1/orcamento/revisoes/${revA.corpo.id}/publicacao`, undefined, 'engenheiro')).status).toBe(409);
    await chamar('POST', `/api/v1/orcamento/revisoes/${revA.corpo.id}/publicar`, {}, 'engenheiro');
    // Diretor não exclui publicação.
    expect((await chamar('DELETE', `/api/v1/orcamento/revisoes/${revA.corpo.id}/publicacao`, undefined, 'diretor')).status).toBe(403);
    // Engenheiro vê o botão permitido antes da visualização do diretor.
    const orcEng = await chamar('GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, 'engenheiro');
    const revEng = orcEng.corpo.variantes.find((x: any) => x.id === v.corpo.id).revisoes[0];
    expect(revEng.pode_excluir_publicacao).toBe(true);
    expect(revEng.visualizada_diretor_em).toBeFalsy();
    const excluida = await chamar('DELETE', `/api/v1/orcamento/revisoes/${revA.corpo.id}/publicacao`, undefined, 'engenheiro');
    expect(excluida.status).toBe(200);
    const orcDepois = await chamar('GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, 'engenheiro');
    expect(orcDepois.corpo.variantes.find((x: any) => x.id === v.corpo.id).revisoes).toHaveLength(0);

    // Publica de novo; diretor abre o orçamento e a visualização trava.
    const revB = await chamar('POST', `/api/v1/orcamento/variantes/${v.corpo.id}/revisoes`, {}, 'engenheiro');
    await chamar('PUT', `/api/v1/orcamento/revisoes/${revB.corpo.id}`, resumoPub, 'engenheiro');
    await chamar('POST', `/api/v1/orcamento/revisoes/${revB.corpo.id}/publicar`, {}, 'engenheiro');
    const orcDir = await chamar('GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, 'diretor');
    const revDir = orcDir.corpo.variantes.find((x: any) => x.id === v.corpo.id).revisoes[0];
    expect(revDir.visualizada_diretor_em).toBeTruthy();
    const orcEng2 = await chamar('GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, 'engenheiro');
    const revEng2 = orcEng2.corpo.variantes.find((x: any) => x.id === v.corpo.id).revisoes[0];
    expect(revEng2.pode_excluir_publicacao).toBe(false);
    const bloqueada = await chamar('DELETE', `/api/v1/orcamento/revisoes/${revB.corpo.id}/publicacao`, undefined, 'engenheiro');
    expect(bloqueada.status).toBe(409);
    expect(bloqueada.corpo.erro).toContain('já visualizou');
    expect(bloqueada.corpo.erro).toContain('revisão nova');
    const orcFinal = await chamar('GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, 'engenheiro');
    expect(orcFinal.corpo.variantes.find((x: any) => x.id === v.corpo.id).revisoes).toHaveLength(1);
  });

  it('agente de IA não aprova nem exclui sem confirmação humana', async () => {
    const chave = 'chave-teste-agente-1234567890';
    db.prepare('INSERT INTO chaves_servico (id, nome, hash, permissoes, criado_em) VALUES (?, ?, ?, ?, ?)')
      .run('agente-teste', 'Agente (teste)', await sha256hex(chave),
        JSON.stringify(['ficha.ver', 'orcamento.aprovar_interno', 'arquivos.ver', 'arquivos.enviar']),
        new Date().toISOString());
    const auth = { Authorization: `Bearer ${chave}` };
    expect((await chamar('POST', `/api/v1/orcamento/revisoes/${rev01Id}/aprovar-interna`, {}, undefined, auth)).status).toBe(403);
    expect((await chamar('DELETE', `/api/v1/arquivos/${anteprojetoId}`, undefined, undefined, auth)).status).toBe(403);
    // Leitura do agente funciona.
    expect((await chamar('GET', `/api/v1/obras/${fichaId}/orcamento`, undefined, undefined, auth)).status).toBe(200);
  });

  it('telefone do cliente é opcional: ficha sem telefone envia e gera solicitação', async () => {
    const criada = await chamar('POST', '/api/fichas', {}, 'diretor');
    const id = criada.corpo.id;
    const gravada = await chamar('PUT', `/api/fichas/${id}`, {
      versao: 1,
      dados: {
        cliente: { nome: 'Sem Telefone', telefone: '' },
        obra: { cidade: 'Itabela', lat: -16.57, lng: -39.56, endereco: 'Itabela, BA' },
        adicionais: { piso: true, baldrame: true, marquise: false, anexo: false, mezanino: false },
        galpao: { largura: 15, comprimento: 30, peDireito: 6 },
      },
    }, 'diretor');
    expect(gravada.status).toBe(200);
    const enviada = await chamar('POST', `/api/fichas/${id}/enviar`, { versao: 2 }, 'diretor');
    expect(enviada.status).toBe(200);
    expect(enviada.corpo.solicitacao_status).toBe('aguardando_ciencia');
    const ficha = await chamar('GET', `/api/fichas/${id}`, undefined, 'engenheiro');
    expect(ficha.corpo.dados.obra.lat).toBe(-16.57);
    expect(ficha.corpo.dados.adicionais.baldrame).toBe(true);
  });

  it('avisos com botão de WhatsApp e número editável; histórico da obra', async () => {
    const avisos = await chamar('GET', '/api/v1/avisos', undefined, 'diretor');
    expect(avisos.corpo.avisos.length).toBeGreaterThan(0);
    const aviso = avisos.corpo.avisos[0];
    const whats = await chamar('GET', `/api/v1/avisos/${aviso.id}/whatsapp?telefone=73988887777`, undefined, 'diretor');
    expect(whats.corpo.url).toContain('https://wa.me/5573988887777');
    const historico = await chamar('GET', `/api/v1/obras/${fichaId}/historico`, undefined, 'engenheiro');
    const titulos = historico.corpo.historico.map((h: any) => h.titulo).join(' | ');
    expect(titulos).toContain('Sugestão do cliente recebida');
    expect(titulos).toContain('Cliente aceitou o orçamento');
  });

  it('enviar com Lado a lado pulado não trava e gera pendência visível', async () => {
    const criada = await chamar('POST', '/api/fichas', {}, 'diretor');
    const id = criada.corpo.id;
    const ladoVazio = { divisa: null, alvenaria: null, telha: null, portoes: [], beiral: 0, marquise: 0, platibanda: null, calha: null };
    const gravada = await chamar('PUT', `/api/fichas/${id}`, {
      versao: 1,
      dados: {
        cliente: { nome: 'Cliente Apressado', telefone: '' },
        obra: { cidade: 'Eunápolis', prazoDesejadoData: '2026-12-23' },
        galpao: { largura: 15, comprimento: 30, peDireito: 6, telhado: { aguas: 2 } },
        lados: { frente: ladoVazio, fundo: ladoVazio, esquerda: ladoVazio, direita: ladoVazio },
        ns: {},
        ladoALadoPulado: true,
        observacoes: '',
      },
    }, 'diretor');
    expect(gravada.status).toBe(200);
    const enviada = await chamar('POST', `/api/fichas/${id}/enviar`, { versao: 2 }, 'diretor');
    expect(enviada.status).toBe(200);
    expect(enviada.corpo.solicitacao_status).toBe('aguardando_ciencia');
    expect(enviada.corpo.lado_a_lado_pendente).toBe(true);

    const obra = await chamar('GET', `/api/v1/obras/${id}`, undefined, 'engenheiro');
    expect(obra.corpo.lado_a_lado_pendente).toEqual(['frente', 'fundo', 'esquerda', 'direita']);
    expect(obra.corpo.proxima_acao).toContain('Completar o Lado a lado');

    const avisos = await chamar('GET', '/api/v1/avisos', undefined, 'engenheiro');
    expect(JSON.stringify(avisos.corpo)).toContain('Lado a lado pendente');

    const historico = await chamar('GET', `/api/v1/obras/${id}/historico`, undefined, 'engenheiro');
    expect(JSON.stringify(historico.corpo)).toContain('Lado a lado pendente para completar depois');

    const pdf = await chamar('GET', `/api/v1/obras/${id}/resumo.pdf`, undefined, 'engenheiro');
    expect(pdf.status).toBe(200);
    expect(pdf.texto).toContain('completar o Lado a lado depois');
  });
});
