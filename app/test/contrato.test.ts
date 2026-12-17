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
    }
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
          baldrame: { tem: true, onde: 'perimetro', nivel: 'mesmo_piso' },
          marquise: { tem: true, projecao: 2.5, alturaLivre: 4.5 },
          mezanino: { tipo: 'parcial', de: 0, ate: 10, escada: true },
          lados: { frente: { portoes: [{ qtd: 1, largura: 5, altura: 5 }], marquise: 2.5, platibanda: true } },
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

  it('sem adicionais marcados, blocos vêm tem:false e detalhes null', () => {
    const saida = montarExportacao(
      { id: 'f2', codigo: '2026-021', dados: { cliente: { nome: 'X' }, galpao: { largura: 10, comprimento: 35, peDireito: 6 } } },
      null, { variante: null, revisao: null },
    );
    expect(errosDe(saida)).toEqual([]);
    const adicionais = saida.adicionais as Record<string, Record<string, unknown>>;
    expect(adicionais.piso).toEqual({ tem: false, trafego: null });
    expect(adicionais.mezanino.tipo).toBe('nao');
    expect((saida.cliente as Record<string, unknown>).telefone).toBeNull();
  });

  it('exportação v1.1: caimento, afastamentos, seções e fundação; sem obsGerador', () => {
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
    expect(saida.versao).toBe('1.1');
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

  it('vãos derivados somam o comprimento em módulos de até 7,20 m', () => {
    for (const comprimento of [35, 40, 36, 30, 14.4, 12, 7.2]) {
      const vaos = vaosDerivados(comprimento);
      expect(Math.abs(vaos.reduce((a, b) => a + b, 0) - comprimento)).toBeLessThanOrEqual(0.02);
      expect(Math.max(...vaos)).toBeLessThanOrEqual(7.21);
    }
  });
});
