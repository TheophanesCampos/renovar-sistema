import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// UX da aba Orçamento (16/12/2026): elaborar em passos claros, importar
// quantitativos por arquivo, valor/área/prazo nascendo do cálculo e
// Nova variante discreta. Regressão do "não vi onde importar o JSON".
const html = readFileSync('public/index.html', 'utf8');

describe('aba Orçamento em passos', () => {
  it('motor é chamado na aba e vem antes do resultado', () => {
    expect(html).toContain('if(podeMotor())html+=await motorCardHTML(r)');
    expect(html.indexOf('motorCardHTML(r)')).toBeLessThan(html.indexOf('Resultado: variantes e revisões'));
  });

  it('cinco passos na ordem do trabalho', () => {
    const passos = [
      'Quantitativos do Revit',
      'Tabela de preços e insumos',
      'Distância, equipe e itens especiais',
      'Calcular',
      'Resultado e planilha',
    ];
    const posicoes = passos.map((p) => html.indexOf(p));
    expect(posicoes.every((p) => p >= 0)).toBe(true);
    expect([...posicoes].sort((a, b) => a - b)).toEqual(posicoes);
  });

  it('importar quantitativos por arquivo, colar ou manual', () => {
    expect(html).toContain('id="motor-quant-arquivo"');
    expect(html).toContain('accept=".json,application/json"');
    expect(html).toContain("data-act=\"motor-importar-arquivo\"");
    expect(html).toContain("data-act=\"motor-importar-quant\"");
    expect(html).toContain("data-act=\"motor-quant-manual\"");
  });

  it('valor, área e prazo não são editáveis na revisão', () => {
    expect(html).not.toContain('id="rev-valor-');
    expect(html).not.toContain('id="rev-area-');
    expect(html).not.toContain('id="rev-prazo-');
    expect(html).toContain('nascem do cálculo do motor');
  });

  it('nova variante pequena e discreta, tabela fictícia avisada', () => {
    expect(html).toContain('Nova variante (opcional)');
    expect(html).toContain('class="btn xs" data-act="nova-variante"');
    expect(html).toContain('Valor de teste');
    expect(html).toContain('não é preço real');
  });

  it('distância, interruptores e insumos têm campo na tela', () => {
    for (const id of ['dist-km', 'dist-ja-incluso', 'dist-exigente', 'int-hospedagem',
      'int-materiais', 'int-canteiro', 'int-placa', 'motor-itens-manuais', 'motor-nao-inclui']) {
      expect(html).toContain(`id="${id}"`);
    }
    expect(html).toContain("campoIns('capacidadeCaminhaoT'");
    expect(html).toContain('txt-contratante');
  });
});
