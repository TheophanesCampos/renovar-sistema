import { describe, expect, it } from 'vitest';
import { LOGO_RENOVAR_CLARA_SVG } from '../src/logo-renovar';
import { montarPdf, opsSvgLogo, svgPathParaPdfOps } from '../src/pdf-base';
import { gerarPlanilhaValorPdf } from '../src/motor-planilha';

describe('Onda 4B — [R-01, F-27] motor PDF-1.4 unificado e curvas Q exatas', () => {
  it('svgPathParaPdfOps eleva curva quadrática Q para Bézier cúbica c exata', () => {
    const ops = svgPathParaPdfOps(
      'M0 0 Q30 60 60 0 Z',
      (x) => x,
      (y) => y,
      (n) => n.toFixed(1),
    );
    expect(ops).toEqual([
      '0.0 0.0 m',
      '20.0 40.0 40.0 40.0 60.0 0.0 c',
      'h',
    ]);
  });

  it('opsSvgLogo usa apenas curvas cúbicas c exatas (sem operador v aproximado)', () => {
    const ops = opsSvgLogo(LOGO_RENOVAR_CLARA_SVG, 40, 700, 150);
    expect(ops.length).toBeGreaterThan(20);
    expect(ops.some((op) => op.endsWith(' c'))).toBe(true);
    expect(ops.some((op) => op.endsWith(' v'))).toBe(false);
  });

  it('montarPdf gera PDF-1.4 íntegro com e sem ExtGState preservando acentos WinAnsi', () => {
    const semGs = Buffer.from(montarPdf([['BT /F1 12 Tf 40 700 Td (Orçamento) Tj ET']])).toString('latin1');
    expect(semGs.startsWith('%PDF-1.4\n')).toBe(true);
    expect(semGs.endsWith('%%EOF')).toBe(true);
    expect(semGs).toContain('Orçamento');
    expect(semGs).not.toContain('/ExtGState');

    const comGs = Buffer.from(
      montarPdf([['BT /F1 12 Tf 40 700 Td (Resumo) Tj ET']], { comExtGState: true }),
    ).toString('latin1');
    expect(comGs).toContain('/ExtGState << /GS0');
  });

  it('gerarPlanilhaValorPdf usa pdf-base.ts e emite logo com curvas c exatas', () => {
    const bytes = gerarPlanilhaValorPdf(
      {
        codigoObra: '2026-042',
        cliente: 'Cliente Onda 4B',
        cidade: 'Eunápolis',
        variante: 'Padrão',
        revisaoRotulo: 'Rev. 00',
        dataEmissao: '2026-12-17T12:00:00Z',
        validadeDias: 15,
        largura: 20,
        comprimento: 40,
        peDireito: 6,
        areaM2: 800,
        prazoDias: 60,
        pagamento: 'A combinar',
        condicoes: '',
      },
      [
        {
          secao: 'COBERTURA',
          codigo: 'cobertura_m2',
          descricao: 'Cobertura comum (telhas e terças)',
          unidade: 'm2',
          quantidade: 800,
          preco_unit_centavos: 12000,
          total_centavos: 9_600_000,
          origem: 'tabela',
        },
      ],
    );
    const pdf = Buffer.from(bytes).toString('latin1');
    expect(pdf.startsWith('%PDF-1.4\n')).toBe(true);
    expect(pdf.endsWith('%%EOF')).toBe(true);
    expect(pdf).toContain('Cliente Onda 4B');
    expect(pdf).not.toMatch(/\d+\.\d{2} \d+\.\d{2} \d+\.\d{2} \d+\.\d{2} v\n/);
  });
});
