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
    expect(html).toContain('motorCardHTML(r,varianteSel)');
    expect(html.indexOf('<h2>Variantes</h2>')).toBeLessThan(html.indexOf('motorCardHTML(r,varianteSel)'));
  });

  it('cinco passos na ordem do trabalho', () => {
    const passos = [
      'Quantitativos do Revit',
      'Tabela de preços e insumos',
      'Distância e equipe',
      'Calcular',
      'Resultado e planilha',
    ];
    const posicoes = passos.map((p) => html.indexOf(p));
    expect(posicoes.every((p) => p >= 0)).toBe(true);
    expect([...posicoes].sort((a, b) => a - b)).toEqual(posicoes);
  });

  it('importar quantitativos só por arquivo JSON (mockup aprovado)', () => {
    expect(html).toContain('id="motor-quant-arquivo"');
    expect(html).toContain('accept=".json,application/json"');
    expect(html).toContain("data-act=\"motor-importar-arquivo\"");
    expect(html).toContain('Escolher arquivo JSON e importar');
    expect(html).not.toContain('colar o JSON');
    expect(html).not.toContain('motor-importar-quant');
    expect(html).not.toContain('motor-quant-manual');
  });

  it('valor, área e prazo não são editáveis na revisão', () => {
    expect(html).not.toContain('id="rev-valor-');
    expect(html).not.toContain('id="rev-area-');
    expect(html).not.toContain('id="rev-prazo-');
    expect(html).toContain('nascem do cálculo do motor');
  });

  it('variantes explícitas no início, tabela fictícia avisada', () => {
    expect(html).toContain('<h2>Variantes</h2>');
    expect(html).toContain('data-act="excluir-variante"');
    expect(html).toContain('linha-enxuta');
    expect(html).toContain('data-act="abrir-variante"');
    expect(html).toContain('data-act="nova-variante"');
    expect(html).toContain('Valor de teste');
    expect(html).toContain('não é preço real');
  });

  it('distância, interruptores e insumos têm campo na tela', () => {
    for (const id of ['dist-km', 'dist-ja-incluso', 'dist-exigente', 'int-hospedagem',
      'int-materiais', 'int-canteiro', 'int-placa', 'motor-nao-inclui']) {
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
      'Hoje não há integração ligada', 'Transporte e distância']) {
      expect(html).toContain(trecho);
    }
  });

  it('itens especiais no fim da planilha única, cadastro ou novo', () => {
    for (const trecho of ['+ Item do cadastro (item especial)', 'class="res-catalogo"',
      'data-act="motor-resultado-adicionar"', 'data-act="motor-resultado-novo"',
      'adicionar ao cadastro']) {
      expect(html).toContain(trecho);
    }
    expect(html).not.toContain('id="motor-itens-manuais"');
  });

  it('entrega local já embutida, peso obrigatório e portão vão x execução', () => {
    expect(html).toContain('Entrega local já embutida no preço (R$)');
    expect(html).not.toContain('Já incluso no preço padrão (R$)');
    expect(html).toContain('Obrigatório com distância');
    expect(html).toContain('Portões da ficha (vão)');
    expect(html).toContain('Execução não entra automática');
  });

  it('conversões e dúvidas da tabela oficial na tela', () => {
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
    expect(html).toContain('Quantitativo ');
  });

  it('tabela na obra fechada expansível; edição completa na aba Orçamentos', () => {
    expect(html).toContain('Conferir ou ajustar preços e insumos nesta obra');
    expect(html).toContain('Conferir ou ajustar preços e insumos nesta obra');
    expect(html).toContain('data-act="orcamentos-pagina">Abrir aba Orçamentos');
  });

  it('resultado é planilha editável com base, acréscimo, catálogo e salvar', () => {
    for (const trecho of ['Acréscimos unitários, só nos itens de estrutura/montagem.', 'Preço base unit. R$',
      '+ Transporte unit. R$', '+ Montagem unit. R$', 'Preço final unit.',
      'class="res-descricao"', 'class="res-qtd"',
      'class="res-preco"', 'class="res-transporte"', 'class="res-montagem"', 'class="res-catalogo"',
      'Adicionar item do cadastro', 'data-act="motor-resultado-adicionar"',
      'data-act="motor-resultado-salvar"', 'Salvar edições',
      'Cálculo atual da variante', 'Cálculos anteriores desta variante',
      'Restaurar como atual', 'Memorial de cálculo · Abrir',
      'Diretor vê:', 'Publicar como ',
      "api('PUT','/api/v1/motor/orcamentos/'+a.dataset.id+'/itens'"]) {
      expect(html).toContain(trecho);
    }
  });

  it('voltar à visão da obra e linguagem clara da revisão', () => {
    expect(html).toContain('data-act="voltar-obra">← Voltar à visão da obra');
    expect(html).toContain("data-act=\"motor-publicar\"");
    expect(html).not.toContain('Usar este cálculo na');
    expect(html).not.toContain('Aplicar na Rev. 00');
  });
});

describe('mockup aprovado 16/12/2026: limpeza e regras de interface', () => {
  it('Não sempre à esquerda, Sim à direita', () => {
    expect(html).toContain("const YN=[{v:false,l:'Não'},{v:true,l:'Sim'}]");
    const telha = html.indexOf('data-act="telha" data-val="0"');
    expect(telha).toBeGreaterThan(0);
    expect(telha).toBeLessThan(html.indexOf('data-act="telha" data-val="1"'));
  });

  it('resultado/revisões em uma linha enxuta com Abrir', () => {
    expect(html).toContain('linha-revisoes');
    expect(html).toContain("· Abrir</summary>");
    expect(html).not.toContain('Resultado: variantes e revisões');
  });

  it('sem comentários de entrega embutida na tela', () => {
    expect(html).not.toContain('descontada a entrega local já embutida');
    expect(html).not.toContain('já embute a entrega local');
    expect(html).not.toContain('Bruto − entrega local já embutida');
    // o campo continua existindo (função), só o comentário saiu
    expect(html).toContain('Entrega local já embutida no preço (R$)');
  });

  it('item do cadastro com cadastro vazio não dá erro', () => {
    expect(html).toContain('Cadastro vazio — use + Item novo');
    expect(html).not.toContain("toast('Escolha um item já cadastrado");
  });

  it('largura da nave padrão da largura livre do terreno', () => {
    expect(html).toContain('function larguraLivreTerreno()');
    expect(html).toContain('function distribuirNaves()');
    expect(html).toContain('Largura livre do terreno:');
    expect(html).toContain('bate com a largura livre');
    expect(html).toContain('id="soma-naves"');
    expect(html).toContain('S.ui.navesManual=true');
  });
});
