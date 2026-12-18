// Contrato solicitação ↔ plugin Revit: fixtures e exportação validadas
// contra schema/solicitacao.schema.json (validador mínimo do subconjunto
// usado no schema: type/required/properties/items/enum/minimum/maximum/minItems).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { montarExportacao, vaosDerivados } from '../src/contrato';

const raiz = join(__dirname, '..', '..');
const schema = JSON.parse(readFileSync(join(raiz, 'schema/solicitacao.schema.json'), 'utf8'));

function validar(valor: unknown, regra: Record<string, unknown>, caminho: string, erros: string[]): void {
  const tipos = Array.isArray(regra.type) ? (regra.type as string[]) : regra.type ? [regra.type as string] : null;
  if (tipos) {
    const ok = tipos.some((t) =>
      t === 'null' ? valor === null
      : t === 'array' ? Array.isArray(valor)
      : t === 'integer' ? typeof valor === 'number' && Number.isInteger(valor)
      : typeof valor === t && valor !== null && !Array.isArray(valor));
    if (!ok) { erros.push(`${caminho}: tipo esperado ${tipos.join('|')}`); return; }
  }
  if (Array.isArray(regra.enum) && !regra.enum.includes(valor as never)) {
    erros.push(`${caminho}: valor fora do enum (${JSON.stringify(valor)})`);
  }
  if (typeof valor === 'number') {
    if (typeof regra.minimum === 'number' && valor < regra.minimum) erros.push(`${caminho}: abaixo do mínimo`);
    if (typeof regra.maximum === 'number' && valor > regra.maximum) erros.push(`${caminho}: acima do máximo`);
  }
  if (Array.isArray(valor)) {
    if (typeof regra.minItems === 'number' && valor.length < regra.minItems) erros.push(`${caminho}: itens de menos`);
    if (regra.items) valor.forEach((item, i) => validar(item, regra.items as Record<string, unknown>, `${caminho}[${i}]`, erros));
  }
  if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
    const obj = valor as Record<string, unknown>;
    for (const req of (regra.required as string[] | undefined) ?? []) {
      if (!(req in obj)) erros.push(`${caminho}.${req}: obrigatório ausente`);
    }
    const props = (regra.properties ?? {}) as Record<string, Record<string, unknown>>;
    for (const [chave, sub] of Object.entries(props)) {
      if (chave in obj) validar(obj[chave], sub, `${caminho}.${chave}`, erros);
    }
    if (regra.additionalProperties === false) {
      for (const chave of Object.keys(obj)) {
        if (!(chave in props)) erros.push(`${caminho}.${chave}: campo fora do contrato 2.0`);
      }
    }
  }
}

const errosDe = (valor: unknown): string[] => {
  const erros: string[] = [];
  validar(valor, schema, '$', erros);
  return erros;
};

describe('contrato solicitação ↔ plugin Revit', () => {
  it('todas as fixtures validam contra o schema', () => {
    const arquivos = readdirSync(join(raiz, 'schema/fixtures')).filter((f) => f.endsWith('.json'));
    expect(arquivos.length).toBeGreaterThanOrEqual(3);
    for (const arquivo of arquivos) {
      const fixture = JSON.parse(readFileSync(join(raiz, 'schema/fixtures', arquivo), 'utf8'));
      expect(errosDe(fixture), arquivo).toEqual([]);
      const soma = fixture.tecnico.vaosPorticos.reduce((a: number, b: number) => a + b, 0);
      expect(Math.abs(soma - fixture.galpao.comprimento), arquivo).toBeLessThanOrEqual(0.02);
      expect(fixture.versao, arquivo).toBe('2.0');
      const somaNaves = fixture.galpao.naves.larguras.reduce((a: number, b: number) => a + b, 0);
      expect(Math.abs(somaNaves - fixture.galpao.largura), arquivo).toBeLessThanOrEqual(0.02);
      expect(fixture.galpao.naves.larguras.length, arquivo).toBe(fixture.galpao.naves.quantidade);
      // Platibanda só nas laterais: frente/fundo não têm o campo.
      expect('platibanda' in fixture.lados.frente, arquivo).toBe(false);
      expect('platibanda' in fixture.lados.fundo, arquivo).toBe(false);
      expect('nivel' in fixture.adicionais.baldrame, arquivo).toBe(false);
    }
  });

  it('carimbo: documento do cliente, responsável técnico (cadastro) e ART da ficha', () => {
    const saida = montarExportacao(
      {
        id: 'ficha-2', codigo: '2026-021',
        dados: {
          cliente: { nome: 'Cliente Teste', telefone: null, documento: '123.456.789-00' },
          obra: { cidade: 'Eunápolis', lat: -16.373, lng: -39.582, terrenoLargura: 30, terrenoComprimento: 60 },
          galpao: { uso: 'deposito', largura: 20, comprimento: 40, peDireito: 6, telhado: { aguas: 2, telha: 'galvanizada' } },
          adicionais: {}, lados: {}, tecnico: { art: '1420260000001' },
        },
      },
      { id: 'sol-2', status: 'em_elaboracao' },
      { variante: null, revisao: null },
      new Date('2026-12-17T12:00:00Z'),
      { nome: 'Eng. Fulano', titulo: 'Engenheiro Civil', crea: 'CREA-BA 000000' },
    );
    expect(errosDe(saida)).toEqual([]);
    expect((saida.cliente as Record<string, unknown>).documento).toBe('123.456.789-00');
    expect(saida.responsavelTecnico).toEqual({ nome: 'Eng. Fulano', titulo: 'Engenheiro Civil', crea: 'CREA-BA 000000', art: '1420260000001' });
  });

  it('exportação de ficha completa valida e preserva adicionais', () => {
    const saida = montarExportacao(
      {
        id: 'ficha-1', codigo: '2026-020',
        dados: {
          cliente: { nome: 'Cliente Teste', telefone: null },
          obra: { cidade: 'Eunápolis', lat: -16.373, lng: -39.582, terrenoLargura: 30, terrenoComprimento: 60 },
          galpao: { uso: 'deposito', largura: 20, comprimento: 40, peDireito: 6, telhado: { aguas: 2, telha: 'galvanizada' } },
          adicionais: { piso: true, baldrame: true, marquise: true, anexo: false, mezanino: true },
          piso: { tem: true, trafego: 'pesado' },
          baldrame: { onde: 'perimetro' },
          marquise: { tem: true, projecao: 2.5, alturaLivre: 4.5 },
          mezanino: { tipo: 'parcial', de: 0, ate: 10, escada: true },
          lados: { frente: { portoes: [{ qtd: 1, largura: 5, altura: 5 }], marquise: 2.5 }, esquerda: { platibanda: true } },
          captacaoAgua: true, observacoes: '',
        },
      },
      { id: 'sol-1', status: 'em_elaboracao' },
      { variante: null, revisao: null },
      new Date('2026-12-16T12:00:00Z'),
    );
    expect(errosDe(saida)).toEqual([]);
    const adicionais = saida.adicionais as Record<string, Record<string, unknown>>;
    expect(adicionais.mezanino).toMatchObject({ tipo: 'parcial', de: 0, ate: 10, escada: true });
    expect(adicionais.marquise.lados).toEqual(['frente']);
    expect((saida.tecnico as Record<string, unknown>).platibanda).toBe(true);
  });

  it('ficha interna 0.4 do Ivan exporta contrato 2.0 com vaosPorticos derivados', () => {
    const saida = montarExportacao(
      { id: 'ficha-ivan', codigo: '2026-001', dados: {
        versao: '0.4', status: 'enviada', unidades: 'm',
        cliente: { nome: 'Ivan Moura' }, obra: { codigo: '2026-001', cidade: 'Eunápolis', uf: 'BA' },
        galpao: { largura: 33, naves: { quantidade: 3, larguras: [11, 11, 11] }, comprimento: 30, peDireito: 7.5, telhado: { aguas: 2 } },
        adicionais: { baldrame: true, mezanino: true }, baldrame: { onde: 'perimetro' },
        mezanino: { tipo: 'total', de: null, ate: null },
        tecnico: { vaosPorticos: null, inclinacaoPct: 20, pilaresIntermediarios: 1 },
      } },
      { id: 'sol-ivan', status: 'em_elaboracao' }, { variante: null, revisao: null },
    );
    expect(errosDe(saida)).toEqual([]);
    expect(saida.versao).toBe('2.0');
    expect((saida.tecnico as Record<string, any>).vaosPorticos).toEqual([6, 6, 6, 6, 6]);
    expect((saida.tecnico as Record<string, any>).origemValores).toBe('derivado');
  });

  it('sem adicionais marcados, blocos vêm tem:false e detalhes null', () => {
    const saida = montarExportacao(
      { id: 'f2', codigo: '2026-021', dados: { cliente: { nome: 'X' }, galpao: { largura: 10, comprimento: 35, peDireito: 6 } } },
      null, { variante: null, revisao: null },
    );
    expect(errosDe(saida)).toEqual([]);
    const adicionais = saida.adicionais as Record<string, Record<string, unknown>>;
    expect(adicionais.piso).toEqual({ tem: false, trafego: null, espessura: null });
    expect(adicionais.mezanino.tipo).toBe('nao');
    expect((saida.cliente as Record<string, unknown>).telefone).toBeNull();
  });

  it('exportação 2.0: caimento, afastamentos, seções e fundação; sem obsGerador', () => {
    const saida = montarExportacao(
      {
        id: 'f3', codigo: '2026-022',
        dados: {
          cliente: { nome: 'Assimétrico' },
          obra: { cidade: 'Eunápolis', afastamentos: { frente: 5, fundo: 3, esquerda: 2, direita: null } },
          galpao: { largura: 12, comprimento: 36, peDireito: 6, telhado: { aguas: 1, caimentoUmaAgua: 'direita_para_esquerda', telha: 'galvanizada' } },
          lados: {
            esquerda: { platibanda: true, divisa: true },
            direita: { platibanda: false, divisa: false, portoes: [{ qtd: 1, largura: 5, altura: 5, posicao: 18 }] },
          },
          tecnico: {
            vaosPorticos: [7.2, 7.2, 7.2, 7.2, 7.2],
            secoesPilares: { lateral: { largura: 0.3, profundidade: 0.35 } },
            fundacao: { tipo: 'sapata', solo: { tipo: 'argiloso', resistenciaAdmissivelKpa: 150 }, sapata: { largura: 1.5, comprimento: 1.6, altura: 0.45 }, caliceAltura: 1.1 },
          },
        },
      },
      null, { variante: null, revisao: null },
    );
    expect(errosDe(saida)).toEqual([]);
    expect(saida.versao).toBe('2.0');
    const galpao = saida.galpao as Record<string, Record<string, unknown>>;
    expect(galpao.telhado.caimentoUmaAgua).toBe('direita_para_esquerda');
    const obra = saida.obra as Record<string, Record<string, unknown>>;
    expect(obra.afastamentos).toEqual({ frente: 5, fundo: 3, esquerda: 2, direita: null });
    const tecnico = saida.tecnico as Record<string, any>;
    expect(tecnico.cobertura.caimentoUmaAgua).toBe('direita_para_esquerda');
    expect(tecnico.secoesPilares.lateral).toEqual({ largura: 0.3, profundidade: 0.35 });
    expect(tecnico.fundacao.solo.tipo).toBe('argiloso');
    expect('obsGerador' in tecnico).toBe(false);
  });

  it('baldrame 20 m/1 oitão: k=4, vãos de 5 m, tocos identificados, topo abaixo do piso', () => {
    const saida = montarExportacao(
      {
        id: 'f4', codigo: '2026-023',
        dados: {
          cliente: { nome: 'Baldrame' },
          galpao: { largura: 20, comprimento: 35, peDireito: 6, telhado: { aguas: 2, inclinacaoPct: 15 } },
          adicionais: { piso: true, baldrame: true },
          piso: { tem: true, trafego: 'medio' },
          baldrame: { onde: 'perimetro' },
          lados: { esquerda: { alvenaria: 'blocos', platibanda: true, telha: { tipo: 'galvanizada' } } },
          tecnico: {
            apoioFrente: 'viga', pilaresIntermediarios: 1, inclinacaoPct: 20,
            fechamentoLados: { esquerda: { alvenariaAltura: 3, telhaDe: 3, telhaAte: 6 } },
          },
        },
      },
      null, { variante: null, revisao: null },
    );
    expect(errosDe(saida)).toEqual([]);
    const tecnico = saida.tecnico as Record<string, any>;
    // Inclinação técnica manda; pedido original fica no telhado.
    expect(tecnico.cobertura.inclinacaoPct).toBe(20);
    expect((saida.galpao as Record<string, any>).telhado.inclinacaoPct).toBe(15);
    expect(tecnico.frente.apoio).toBe('viga');
    expect(tecnico.baldrame.naves[0]).toMatchObject({ k: 4, vao: 5, altura: 0.4 });
    expect(tecnico.baldrame.naves[0].apoios.map((a: any) => a.tipo))
      .toEqual(['canto', 'toco', 'oitao', 'toco', 'canto']);
    expect(tecnico.baldrame.tocos.filter((t: any) => t.lado === 'frente'))
      .toEqual([
        { rotulo: 'T1', lado: 'frente', nave: 1, x: 5 },
        { rotulo: 'T2', lado: 'frente', nave: 1, x: 15 },
      ]);
    // Rótulos únicos na obra: fundo continua T3, T4 (não reinicia).
    expect(tecnico.baldrame.tocos.map((t: any) => t.rotulo)).toEqual(['T1', 'T2', 'T3', 'T4']);
    expect(tecnico.baldrame.tocos.filter((t: any) => t.lado === 'fundo').map((t: any) => t.x)).toEqual([5, 15]);
    // Topo = térreo − espessura do piso médio (12 cm), sem desnível.
    // Fonte única: cotaTopo/desnivel só em tecnico.baldrame.
    expect(tecnico.baldrame.cotaTopo).toBe(-0.12);
    const adBaldrame = (saida.adicionais as Record<string, any>).baldrame;
    expect('cotaTopo' in adBaldrame).toBe(false);
    expect('desnivel' in adBaldrame).toBe(false);
    expect(tecnico.baldrame.fundacaoToco).toBe('igual_oitao');
    const lados = saida.lados as Record<string, any>;
    expect(lados.esquerda.alvenaria).toEqual({ tipo: 'blocos', altura: 3 });
    expect(lados.esquerda.telha).toEqual({ tipo: 'galvanizada', de: 3, ate: 6 });
    expect('platibanda' in lados.frente).toBe(false);
    expect(tecnico.platibanda).toBe(true);
  });

  it('geminado 20+18: naves, pilar compartilhado como apoio, duas calhas na divisa', () => {
    const saida = montarExportacao(
      {
        id: 'f5', codigo: '2026-024',
        dados: {
          cliente: { nome: 'Geminado' },
          galpao: { largura: 38, naves: { quantidade: 2, larguras: [20, 18] }, comprimento: 35, peDireito: 6 },
          adicionais: { piso: true, baldrame: true },
          piso: { tem: true, trafego: 'leve' },
          baldrame: { onde: 'perimetro' },
          tecnico: { apoioFrente: 'portico' },
        },
      },
      null, { variante: null, revisao: null },
    );
    expect(errosDe(saida)).toEqual([]);
    const galpao = saida.galpao as Record<string, any>;
    expect(galpao.largura).toBe(38);
    expect(galpao.naves).toEqual({ quantidade: 2, larguras: [20, 18] });
    const tecnico = saida.tecnico as Record<string, any>;
    // Apoio fora do enum 2.0 cai no padrão tesoura (sem portico).
    expect(tecnico.frente.apoio).toBe('tesoura');
    expect(tecnico.calhasDivisa).toEqual({ quantidadePorDivisa: 2, divisas: [20] });
    expect(tecnico.baldrame.naves).toHaveLength(2);
    const apoios = tecnico.baldrame.naves.flatMap((n: any) => n.apoios);
    expect(apoios.filter((a: any) => a.tipo === 'geminado')).toEqual([{ x: 20, tipo: 'geminado' }, { x: 20, tipo: 'geminado' }]);
    expect(tecnico.baldrame.cotaTopo).toBe(-0.1);
  });

  it('vãos derivados somam o comprimento em módulos de até 7,20 m', () => {
    for (const comprimento of [35, 40, 36, 30, 14.4, 12, 7.2]) {
      const vaos = vaosDerivados(comprimento);
      expect(Math.abs(vaos.reduce((a, b) => a + b, 0) - comprimento)).toBeLessThanOrEqual(0.02);
      expect(Math.max(...vaos)).toBeLessThanOrEqual(7.21);
    }
  });

  it('exporta tipoPessoa, documento e email do cliente (e null quando ausentes ou inválidos)', () => {
    const comDados = montarExportacao(
      {
        id: 'f6', codigo: '2026-025',
        dados: {
          cliente: {
            nome: 'Construtora Exemplo LTDA',
            tipoPessoa: 'juridica',
            documento: '12.345.678/0001-95',
            telefone: '(73) 99999-0000',
            email: 'engenharia@exemplo.com.br',
            contato: 'Maria',
          },
          galpao: { largura: 15, comprimento: 30, peDireito: 6 },
        },
      },
      null, { variante: null, revisao: null },
    );
    expect(errosDe(comDados)).toEqual([]);
    expect(comDados.cliente).toEqual({
      nome: 'Construtora Exemplo LTDA',
      tipoPessoa: 'juridica',
      documento: '12.345.678/0001-95',
      telefone: '(73) 99999-0000',
      email: 'engenharia@exemplo.com.br',
      contato: 'Maria',
    });

    const semDados = montarExportacao(
      {
        id: 'f7', codigo: '2026-026',
        dados: {
          cliente: { nome: 'Sem Dados', tipoPessoa: 'invalido', documento: '   ', email: '' },
          galpao: { largura: 15, comprimento: 30, peDireito: 6 },
        },
      },
      null, { variante: null, revisao: null },
    );
    expect(errosDe(semDados)).toEqual([]);
    expect(semDados.cliente).toEqual({
      nome: 'Sem Dados',
      tipoPessoa: null,
      documento: null,
      telefone: null,
      email: null,
      contato: null,
    });
  });
});
