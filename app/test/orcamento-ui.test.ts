import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// UX da aba Orçamento (16/12/2026): elaborar em passos claros, importar
// quantitativos por arquivo, valor/área/prazo nascendo do cálculo e
// Nova variante discreta. Regressão do "não vi onde importar o JSON".
const html = readFileSync('public/index.html', 'utf8');

describe('página carrega (regressão tela em branco 16/12/2026)', () => {
  it('script inline da página tem sintaxe válida', () => {
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    expect(scripts.length).toBeGreaterThan(0);
    // new Function só compila (não executa): erro de sintaxe aqui =
    // página em branco no navegador, mesmo com HTTP 200.
    for (const s of scripts) expect(() => new Function(s)).not.toThrow();
  });
});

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
      'int-materiais', 'int-canteiro', 'int-placa', 'motor-itens-especiais', 'motor-nao-inclui']) {
      expect(html).toContain(`id="${id}"`);
    }
    expect(html).toContain("campoIns('capacidadeCaminhaoT'");
    expect(html).toContain('txt-contratante');
  });
});

describe('pacote orçamento: página, tabelinha e conversões', () => {
  it('menu Orçamentos só para quem pode usar o motor', () => {
    expect(html).toContain("podeMotor()?'<button type=\"button\" data-act=\"orcamentos-pagina\">Orçamentos</button>'");
    expect(html).toContain("location.hash==='#orcamentos'");
    expect(html).toContain('async function mostrarOrcamentos()');
    expect(html).toContain('ferramenta interna do engenheiro');
  });

  it('página Orçamentos: preços/histórico, transporte, catálogo e composições honestas', () => {
    for (const trecho of ['Preços padrão', 'Histórico das tabelas padrão', 'Transporte e distância',
      'Simular transporte', 'Itens especiais (cadastro)', 'Composições (base futura do OrçaObra)',
      'Hoje não há integração ligada', 'entrega local em Eunápolis']) {
      expect(html).toContain(trecho);
    }
  });

  it('itens especiais em tabelinha com cadastro, quantidade, unidade, preço e total', () => {
    for (const trecho of ['id="motor-itens-especiais"', 'class="ie-catalogo"', 'class="ie-descricao"',
      'class="ie-qtd"', 'class="ie-unidade"', 'class="ie-preco"', 'ie-total',
      'adicionar ao cadastro', 'data-act="motor-item-adicionar"']) {
      expect(html).toContain(trecho);
    }
    expect(html).not.toContain('id="motor-itens-manuais"');
  });

  it('entrega local já embutida, peso obrigatório e portão vão x execução', () => {
    expect(html).toContain('Entrega local já embutida no preço (R$)');
    expect(html).not.toContain('Já incluso no preço padrão (R$)');
    expect(html).toContain('obrigatório p/ transporte/fechar');
    expect(html).toContain('Portões da ficha (vão)');
    expect(html).toContain('não entra automática');
  });

  it('conversões e dúvidas da tabela oficial na tela', () => {
    for (const id of ['motor-escada-vol', 'motor-piso-vol', 'motor-piso-esp',
      'motor-banheiro-area', 'motor-portao-area', 'motor-peso']) {
      expect(html).toContain(`id="${id}"`);
    }
    expect(html).toContain('RENOVAR-2025');
    expect(html).toContain('2025 continua vigente em 2026');
    expect(html).toContain('cubCentavosM2');
    expect(html).toContain('portaoCentavosM2');
  });
});

describe('ajustes UX orçamento: transparência e navegação', () => {
  it('ortografia versões e peso puxado do JSON para o passo 3', () => {
    expect(html).not.toContain('versãoões');
    expect(html).toContain("${tabelas.length===1?'versão':'versões'}");
    expect(html).toContain('quants[0].itens.peso_total_t');
    expect(html).toContain('id="dist-peso" value="${numBR(pesoQuant');
    expect(html).toContain('Peso das peças puxado do JSON');
  });

  it('tabela na obra fechada expansível; edição completa na aba Orçamentos', () => {
    expect(html).toContain('Conferir ou ajustar preços e insumos nesta obra');
    expect(html).toContain('edição completa de preços, histórico, transporte e catálogo fica na aba');
    expect(html).toContain('data-act="orcamentos-pagina">Abrir aba Orçamentos');
  });

  it('resultado é planilha editável com base, acréscimo, catálogo e salvar', () => {
    for (const trecho of ['Planilha pronta para conferir', 'Preço padrão/base R$',
      'Acréscimo entrega/montagem R$', 'class="res-descricao"', 'class="res-qtd"',
      'class="res-preco"', 'class="res-acrescimo"', 'class="res-catalogo"',
      'Adicionar item já cadastrado', 'data-act="motor-resultado-adicionar"',
      'data-act="motor-resultado-salvar"', 'Salvar edições',
      "api('PUT','/api/v1/motor/orcamentos/'+a.dataset.id+'/itens'"]) {
      expect(html).toContain(trecho);
    }
  });

  it('voltar à visão da obra e linguagem clara da revisão', () => {
    expect(html).toContain('data-act="voltar-obra">← Voltar à visão da obra');
    expect(html).toContain("'Usar este cálculo na '+esc(rascunho.rotulo)");
    expect(html).toContain('ainda <b>não publica para o diretor</b>');
    expect(html).not.toContain('Aplicar na Rev. 00');
  });
});
