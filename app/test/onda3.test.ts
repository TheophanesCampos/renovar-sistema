import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import app from '../src/index';
import type { Env } from '../src/types';
import { semMensagemFreteEmbutido } from '../src/orcamento';
import { gerarResumoPdf } from '../src/resumo-pdf';
import { resumoDaFicha } from '../public/previa/desenho.js';
// @ts-expect-error módulo JS sem .d.ts próprio
import { cenaGalpao, svg3d } from '../public/previa/desenho3d.js';
import { criarBancoDeTeste } from './helpers/d1-mock';

// Testes de regressão da Onda 3:
// - F-26: X-Content-Type-Options: nosniff no download de arquivos, _headers de segurança e privacidade.html
// - B-07: POST /api/v1/fichas/:id/enviar grava apenas 1 entrada de envio no histórico
// - F-21: /api/drive/status e /api/drive/callback (sem code / state inválido -> 400 limpo)
// - F-25: gerarResumoPdf quebra observações > 60 chars em 2 linhas sem cortar em 44 chars
// - R-03: semMensagemFreteEmbutido limpa "Frete embutido no preço." e "Valores com frete embutido na região."
// - F-08 + F-09: desenho 3D (baldrame condicional, calhas por lado, escape XSS em textos, geminado assimétrico)

interface Peca3D {
  eixo: 'x' | 'y';
  sec: Array<[number, number]>;
  de: number;
  ate: number;
  cls: string;
}

function criarChamador(envBase: Env) {
  return async (
    metodo: string,
    caminho: string,
    corpo?: unknown,
    opcoes: { atuarComo?: string; email?: string; cabecalhos?: Record<string, string> } = {},
  ): Promise<{ status: number; corpo: any; texto: string; headers: Headers }> => {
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
    return { status: r.status, corpo: json, texto, headers: r.headers };
  };
}

describe('Onda 3 — [F-26] cabeçalhos de segurança e privacidade', () => {
  it('GET /api/v1/arquivos/:id/baixar retorna X-Content-Type-Options: nosniff', async () => {
    const { env } = criarBancoDeTeste();
    const chamar = criarChamador(env);

    const criada = await chamar('POST', '/api/v1/fichas', {}, { atuarComo: 'diretor' });
    expect(criada.status).toBe(201);
    const fichaId: string = criada.corpo.id;

    const form = new FormData();
    form.append('pasta', 'Cliente');
    form.append('tipo_documento', 'geral');
    form.append('arquivo', new File(['conteudo teste'], 'doc.txt', { type: 'text/plain' }));
    const enviado = await chamar('POST', `/api/v1/obras/${fichaId}/arquivos`, form, { atuarComo: 'diretor' });
    expect(enviado.status).toBe(201);

    const baixado = await chamar('GET', `/api/v1/arquivos/${enviado.corpo.id}/baixar`, undefined, {
      atuarComo: 'diretor',
    });
    expect(baixado.status).toBe(200);
    expect(baixado.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(baixado.texto).toBe('conteudo teste');
  });

  it('app/public/_headers contém X-Content-Type-Options, X-Frame-Options e Referrer-Policy', () => {
    const headersFile = readFileSync('public/_headers', 'utf8');
    expect(headersFile).toContain('X-Content-Type-Options: nosniff');
    expect(headersFile).toContain('X-Frame-Options: DENY');
    expect(headersFile).toContain('Referrer-Policy');
  });

  it('app/public/privacidade.html menciona CPF/CNPJ e /cliente/:token', () => {
    const privacidade = readFileSync('public/privacidade.html', 'utf8');
    expect(privacidade).toContain('CPF/CNPJ');
    expect(privacidade).toContain('/cliente/:token');
  });
});

describe('Onda 3 — [B-07] histórico sem duplicata ao enviar ficha', () => {
  it('POST /api/v1/fichas/:id/enviar grava apenas 1 entrada de envio no histórico', async () => {
    const { env, db } = criarBancoDeTeste();
    const chamar = criarChamador(env);

    const criada = await chamar('POST', '/api/v1/fichas', {}, { atuarComo: 'diretor' });
    expect(criada.status).toBe(201);
    const fichaId: string = criada.corpo.id;

    const ladoCompleto = { divisa: false, alvenaria: 'nao', platibanda: false, calha: false };
    const gravada = await chamar('PUT', `/api/v1/fichas/${fichaId}`, {
      versao: 1,
      dados: {
        cliente: { nome: 'Cliente B07', telefone: '(73) 99999-0000' },
        obra: { cidade: 'Eunápolis', prazoDesejadoData: '2026-12-30' },
        galpao: { largura: 20, comprimento: 40, peDireito: 6 },
        lados: {
          frente: ladoCompleto,
          fundo: ladoCompleto,
          esquerda: ladoCompleto,
          direita: ladoCompleto,
        },
      },
    }, { atuarComo: 'diretor' });
    expect(gravada.status).toBe(200);

    const enviada = await chamar('POST', `/api/v1/fichas/${fichaId}/enviar`, { versao: 2 }, { atuarComo: 'diretor' });
    expect(enviada.status).toBe(200);

    const entradas = db
      .prepare('SELECT mudou FROM historico WHERE ficha_id = ?')
      .all(fichaId) as Array<{ mudou: string }>;
    const envios = entradas.filter((e) => e.mudou.startsWith('enviou a ficha'));
    expect(envios).toHaveLength(1);
    expect(envios[0].mudou).toContain('solicit');
  });
});

describe('Onda 3 — [F-21] rotas do Google Drive sem 500', () => {
  it('GET /api/drive/status responde 200 { conectado: false, conta: null }', async () => {
    const { env } = criarBancoDeTeste();
    const chamar = criarChamador(env);

    const r = await chamar('GET', '/api/drive/status', undefined, { atuarComo: 'engenheiro' });
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({ conectado: false, conta: null });
  });

  it('GET /api/drive/callback sem code retorna 400 limpo', async () => {
    const { env } = criarBancoDeTeste();
    const chamar = criarChamador(env);

    const r = await chamar('GET', '/api/drive/callback', undefined, { atuarComo: 'engenheiro' });
    expect(r.status).toBe(400);
    expect(r.texto.length).toBeGreaterThan(0);
  });

  it('GET /api/drive/callback com state inválido retorna 400 limpo', async () => {
    const { env } = criarBancoDeTeste();
    const chamar = criarChamador(env);

    const r = await chamar('GET', '/api/drive/callback?code=codigo_teste&state=estado_invalido', undefined, {
      atuarComo: 'engenheiro',
    });
    expect(r.status).toBe(400);
    expect(r.texto.length).toBeGreaterThan(0);
  });
});

describe('Onda 3 — [F-25] gerarResumoPdf com observações longas', () => {
  it('inclui as 2 linhas de observações > 60 chars sem cortar em 44 e mantém rótulos e páginas íntegros', () => {
    const obsLonga =
      'Terreno com aclive moderado nos fundos e necessidade de acesso livre para carreta bitrem';
    expect(obsLonga.length).toBeGreaterThan(60);

    const bytes = gerarResumoPdf({
      codigo: '2026-099',
      dados: {
        cliente: { nome: 'Empresa Teste F25', telefone: '(73) 99999-2525' },
        obra: { cidade: 'Eunápolis', prazoDesejadoData: '2026-12-30' },
        galpao: { largura: 20, comprimento: 40, peDireito: 6, telhado: { aguas: 2, inclinacaoPct: 20 } },
        observacoes: obsLonga,
      },
    });

    // PDF é montado em WinAnsi/Latin-1 byte a byte sem compressão de stream
    const pdf = Buffer.from(bytes).toString('latin1');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.endsWith('%%EOF')).toBe(true);
    expect(pdf).toContain('/Count 2');
    expect(pdf).toContain('CLIENTE');
    expect(pdf).toContain('GALP');
    expect(pdf).toContain('OBSERVA');
    expect(pdf).toContain('Empresa Teste F25');
    // Texto além do antigo corte de 44 chars precisa aparecer na segunda linha do PDF
    expect(pdf).toContain('Terreno com aclive moderado nos fundos');
    expect(pdf).toContain('carreta bitrem');
    expect(pdf).toContain('2026-099');
  });
});

describe('Onda 3 — [R-03] semMensagemFreteEmbutido', () => {
  it('limpa tanto "Frete embutido no preço." quanto "Valores com frete embutido na região."', () => {
    expect(semMensagemFreteEmbutido('Frete embutido no preço.')).toBe('');
    expect(semMensagemFreteEmbutido('Valores com frete embutido na região.')).toBe('');
    expect(
      semMensagemFreteEmbutido('Pagamento em 3x. Frete embutido no preço. Validade 15 dias.'),
    ).toBe('Pagamento em 3x. Validade 15 dias.');
    expect(
      semMensagemFreteEmbutido('Resumo geral. Valores com frete embutido na região. Prazo 60 dias.'),
    ).toBe('Resumo geral. Prazo 60 dias.');
  });
});

describe('Onda 3 — [F-08 + F-09] desenho 3D (cenaGalpao e svg3d)', () => {
  const fichaPadrao = (over: Record<string, unknown> = {}) => ({
    galpao: { largura: 20, comprimento: 30, peDireito: 6, telhado: { aguas: 2, inclinacaoPct: 20 } },
    adicionais: { baldrame: false },
    lados: {
      frente: { divisa: false, alvenaria: 'nao', calha: false },
      fundo: { divisa: false, alvenaria: 'nao', calha: false },
      esquerda: { divisa: false, alvenaria: 'nao', calha: false },
      direita: { divisa: false, alvenaria: 'nao', calha: false },
    },
    ...over,
  });

  it('respeita baldrame marcado vs não marcado em cenaGalpao', () => {
    const rSem = resumoDaFicha(fichaPadrao({ adicionais: { baldrame: false } }));
    const pecasSem = cenaGalpao(rSem) as Peca3D[];
    expect(pecasSem.some((p) => p.cls === 'baldrame')).toBe(false);

    const rCom = resumoDaFicha(fichaPadrao({ adicionais: { baldrame: true } }));
    const pecasCom = cenaGalpao(rCom) as Peca3D[];
    expect(pecasCom.some((p) => p.cls === 'baldrame')).toBe(true);
  });

  it('calhas por lado desenha menos calhas do que calhas: true', () => {
    const r = resumoDaFicha(fichaPadrao());
    const pecasTodas = cenaGalpao(r, { calhas: true }) as Peca3D[];
    const pecasUma = cenaGalpao(r, {
      calhas: { frente: false, fundo: false, esquerda: true, direita: false },
    }) as Peca3D[];

    const calhasTodas = pecasTodas.filter((p) => p.cls === 'calha').length;
    const calhasUma = pecasUma.filter((p) => p.cls === 'calha').length;
    expect(calhasUma).toBeGreaterThan(0);
    expect(calhasUma).toBeLessThan(calhasTodas);
  });

  it('svg3d escapa <script> em textos (proteção XSS)', () => {
    const r = resumoDaFicha(fichaPadrao());
    const pecas = cenaGalpao(r) as Peca3D[];
    const svg = svg3d(pecas, {
      textos: [{ em: [10, 15, 7], txt: '<script>alert(1)</script>', cor: '#14202B' }],
    }) as string;

    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('galpão geminado assimétrico gera peças e SVG sem erro ou NaN', () => {
    const r = resumoDaFicha(
      fichaPadrao({
        galpao: {
          largura: 26,
          comprimento: 30,
          peDireito: 6,
          telhado: { aguas: 2, inclinacaoPct: 20 },
          naves: { quantidade: 2, larguras: [10, 16] },
        },
      }),
    );
    const pecas = cenaGalpao(r, { calhas: true }) as Peca3D[];
    expect(pecas.length).toBeGreaterThan(0);

    for (const p of pecas) {
      expect(Number.isFinite(p.de)).toBe(true);
      expect(Number.isFinite(p.ate)).toBe(true);
      for (const [u, z] of p.sec) {
        expect(Number.isFinite(u)).toBe(true);
        expect(Number.isFinite(z)).toBe(true);
      }
    }

    const svg = svg3d(pecas) as string;
    expect(svg).toContain('<svg');
    expect(svg).not.toContain('NaN');
  });
});
