import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Fidelidade ao mockup aprovado (16/12/2026): aba Orçamento em uma
// tela só — Variantes, edição (quantitativos + faixa + planilha única),
// linha da revisão e linha do memorial. Sem passos numerados.
const html = readFileSync('public/index.html', 'utf8');

describe('página carrega (regressão tela em branco 16/12/2026)', () => {
  it('script inline da página tem sintaxe válida', () => {
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    expect(scripts.length).toBeGreaterThan(0);
    for (const s of scripts) expect(() => new Function(s)).not.toThrow();
  });
});

describe('aba Orçamento igual ao mockup aprovado', () => {
  it('JSON da ficha é o contrato do plugin, nunca o formato interno 0.4', () => {
    expect(html).toContain('Baixar JSON (plugin Revit)');
    expect(html).toContain('Copiar JSON (plugin Revit)');
    expect(html).toContain("fetch('/api/v1/obras/'+FICHA.id+'/exportar-json'");
    expect(html).not.toContain("nome='ficha-'");
    expect(html).not.toContain('copyText(JSON.stringify(buildJSON()');
    expect(html).not.toContain('id="jsonout"');
  });

  it('ordem da tela: Variantes, edição, revisão, memorial', () => {
    const ordem = [
      '<h2>Variantes</h2>',
      'Orçamento — ${esc(varianteSel?varianteSel.nome',
      'Quantitativos do Revit',
      'Tabela de preços',
      '<span>Total do orçamento${',
      'id="orc-detalhe-rev"',
      'Memorial de cálculo',
      'id="orc-detalhe-memorial"',
    ];
    // A partir da aba Orçamento: a planilha do diretor (função própria)
    // fica entre a aba e o cartão do motor no arquivo, sem mudar a ordem
    // visual Variantes -> edição -> revisão -> memorial.
    const tela = html.slice(html.indexOf('async function abaOrcamento()'));
    const pos = ordem.map((p) => tela.indexOf(p));
    expect(pos.every((p) => p >= 0)).toBe(true);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
  });

  it('sem passos numerados nem cartões de etapa', () => {
    for (const trecho of ['class="passo"', 'passo-num', 'Resultado e planilha',
      'Tabela de preços e insumos', 'Distância e equipe', 'Cálculo atual da variante',
      'Diretor vê:', 'Salvar edições', 'Adicionar item do cadastro']) {
      expect(html).not.toContain(trecho);
    }
  });

  it('variantes em linhas enxutas com selo, total, Abrir e Excluir', () => {
    for (const trecho of ['orc-linha${ativa?', 'orc-selo ativa">Ativa',
      'Aberta abaixo', 'data-act="abrir-variante"', 'data-act="excluir-variante"',
      'orc-excluir', '+ Criar variante', 'Nova variante, ex.: Sem baldrame',
      'data-act="renomear-variante"', "api('PUT','/api/v1/orcamento/variantes/'+a.dataset.id",
      'Publicar ${esc(rotuloPublicar)} para o diretor',
      'Aguardando o engenheiro publicar o orçamento',
      'data-act="motor-memorial-baixar"', 'Exportar memorial']) {
      expect(html).toContain(trecho);
    }
  });

  it('quantitativos só escolhendo arquivo JSON, importa ao escolher', () => {
    expect(html).toContain('id="motor-quant-arquivo"');
    expect(html).toContain('accept=".json,application/json"');
    expect(html).toContain('data-act="motor-escolher-json">Escolher arquivo JSON');
    expect(html).toContain('importarQuantitativosOrc');
    expect(html).not.toContain('colar o JSON');
    expect(html).not.toContain('motor-importar-arquivo');
    expect(html).not.toContain('Escolher arquivo JSON e importar');
  });

  it('faixa única: tabela, distância, peso, prazo, Excel e PDF', () => {
    for (const trecho of ['id="motor-tabela"', 'Distância (km)', 'id="dist-km"',
      'Peso transportável (t)', 'id="dist-peso"', 'Prazo de entrega (dias)', 'id="motor-prazo"',
      'data-tipo="xlsx">Excel', 'data-tipo="pdf">PDF', 'recalcularMotor']) {
      expect(html).toContain(trecho);
    }
  });

  it('planilha única tipo Excel com acréscimos unitários e total grafite', () => {
    for (const trecho of ['orc-planilha', 'orc-grade cab', 'Preço base R$',
      'Transporte un. R$', 'Montagem un. R$', 'Preço final un. R$', 'Total R$',
      'class="res-descricao nome-item"', 'class="res-qtd"', 'class="res-preco"',
      'class="res-transporte"', 'class="res-montagem"', 'orc-total-geral',
      'Total do orçamento', '/m²', 'orc-remover']) {
      expect(html).toContain(trecho);
    }
  });

  it('Adicionar abre lista de itens padrão da tabela; item novo no rodapé, salvar automático', () => {
    for (const trecho of ['orc-rodape',
      'data-act="motor-resultado-adicionar" aria-expanded="false">+ Adicionar',
      'data-act="motor-resultado-novo">+ Item novo',
      'orc-lista-padrao', 'orc-busca-padrao', 'Buscar item padrão (viga, sapata, fundação…)',
      'precosPadrao.map', "api('GET','/api/v1/motor/tabelas/'+tabelaSelId)",
      'data-act="motor-resultado-padrao"', 'data-codigo="padrao:${esc(i.codigo)}"',
      'data-preco="${esc(i.preco_padrao_centavos)}"',
      'adicionar ao cadastro', 'agendarSalvarOrc', '✓ Salvo',
      "api('PUT','/api/v1/motor/orcamentos/'+id+'/itens'"]) {
      expect(html).toContain(trecho);
    }
    // sem o select antigo do cadastro vazio que travava o Adicionar
    expect(html).not.toContain('class="res-catalogo"');
    expect(html).not.toContain('Cadastro vazio — use + Item novo');
  });

  it('selecionar item padrão insere no fim com unidade/preço da tabela e foco na quantidade', () => {
    const trecho = html.slice(html.indexOf("act==='motor-resultado-padrao'"),
      html.indexOf("act==='motor-resultado-novo'"));
    expect(trecho).toContain("codigoBase+':'+Date.now()");
    expect(trecho).toContain('descricao:a.dataset.descricao');
    expect(trecho).toContain('unidade:a.dataset.unidade');
    expect(trecho).toContain('precoCent:Number(a.dataset.preco||0)');
    expect(trecho).toContain("querySelector('.resultado-item:last-child .res-qtd')");
    expect(trecho).toContain('campo.focus();campo.select()');
    expect(trecho).toContain('unidade e preço vieram da tabela e podem ser editados');
    // recálculo preserva o item padrão adicionado
    expect(html).toContain("i.codigo.startsWith('padrao:')");
  });

  it('revisão e memorial em uma linha enxuta com Abrir', () => {
    for (const trecho of ['orc-selo ${seloClasse}', 'data-act="orc-alternar" data-alvo="orc-detalhe-rev">Abrir',
      'data-act="orc-alternar" data-alvo="orc-detalhe-memorial">Abrir',
      'só você vê', 'Prévia do diretor', 'para o diretor',
      'Transporte rateado nos itens transportados', 'Montagem rateada proporcionalmente']) {
      expect(html).toContain(trecho);
    }
  });

  it('prévia do diretor antes de publicar, Voltar à esquerda', () => {
    expect(html).toContain('id="orc-previa"');
    expect(html).toContain('data-act="motor-previa-fechar">Voltar');
    expect(html).toContain('data-act="motor-publicar-confirmar"');
    expect(html.indexOf('data-act="motor-previa-fechar"'))
      .toBeLessThan(html.indexOf('data-act="motor-publicar-confirmar"'));
    expect(html).not.toContain('Usar este cálculo na');
  });

  it('ajustes recolhidos, sem poluir a tela', () => {
    for (const trecho of ['orc-ajustes"><summary>Ajustes do cálculo',
      'id="dist-ja-incluso"', 'Entrega local já no preço padrão (R$)',
      'id="dist-exigente"', 'id="int-hospedagem"', 'id="int-materiais"',
      'id="int-canteiro"', 'id="int-placa"', 'id="motor-nao-inclui"',
      'Portões da ficha (vão)', 'Execução não entra automática',
      'Cálculos anteriores desta variante', 'Restaurar como atual',
      'Textos da planilha']) {
      expect(html).toContain(trecho);
    }
  });

  it('valor, área e prazo não são editáveis na revisão', () => {
    expect(html).not.toContain('id="rev-valor-');
    expect(html).not.toContain('id="rev-area-');
    expect(html).not.toContain('id="rev-prazo-');
    expect(html).toContain('nascem do cálculo');
  });

  it('cabeçalho enxuto na aba Orçamento, como no mockup', () => {
    expect(html).toContain("wrap-orc");
    expect(html).toContain('Galpão ');
    expect(html).toContain('pé-direito ');
  });
});

describe('pacote orçamento: página Orçamentos', () => {
  it('menu Orçamentos só para quem pode usar o motor', () => {
    expect(html).toContain("podeMotor()?'<button type=\"button\" data-act=\"orcamentos-pagina\">Orçamentos</button>'");
    expect(html).toContain("location.hash==='#orcamentos'");
    expect(html).toContain('async function mostrarOrcamentos()');
    expect(html).toContain('ferramenta interna do engenheiro');
  });

  it('página Orçamentos: preços/histórico, transporte, catálogo e composições honestas', () => {
    for (const trecho of ['Preços padrão', 'Histórico das tabelas padrão', 'Transporte e distância',
      'Simular transporte', 'Itens especiais (cadastro)', 'Composições (base futura do OrçaObra)',
      'Hoje não há integração ligada', 'RENOVAR-2025', 'cubCentavosM2', 'portaoCentavosM2']) {
      expect(html).toContain(trecho);
    }
  });
});

describe('mockup aprovado 16/12/2026: limpeza e regras de interface', () => {
  it('Não sempre à esquerda, Sim à direita', () => {
    expect(html).toContain("const YN=[{v:false,l:'Não'},{v:true,l:'Sim'}]");
    const telha = html.indexOf('data-act="telha" data-val="0"');
    expect(telha).toBeGreaterThan(0);
    expect(telha).toBeLessThan(html.indexOf('data-act="telha" data-val="1"'));
  });

  it('sem comentários de entrega embutida na tela', () => {
    expect(html).not.toContain('descontada a entrega local já embutida');
    expect(html).not.toContain('já embute a entrega local');
    expect(html).not.toContain('Bruto − entrega local já embutida');
    expect(html).toContain('Entrega local já no preço padrão (R$)');
  });

  it('Adicionar não depende mais do cadastro de itens especiais', () => {
    expect(html).not.toContain('Cadastro vazio — use + Item novo');
    expect(html).not.toContain("toast('Escolha um item já cadastrado");
    expect(html).toContain('orc-padrao-itens');
  });

  it('largura da nave padrão da largura livre do terreno', () => {
    expect(html).toContain('function larguraLivreTerreno()');
    expect(html).toContain('function distribuirNaves()');
    expect(html).toContain('Largura livre do terreno:');
    expect(html).toContain('bate com a largura livre');
    expect(html).toContain('id="soma-naves"');
    expect(html).toContain('S.ui.navesManual=true');
  });

  it('ortografia versões', () => {
    expect(html).not.toContain('versãoões');
  });
});

describe('bugs 17/12/2026: distância, rateio unitário e incluir item', () => {
  it('recalcularMotor usa valCampo definido (não val inexistente)', () => {
    expect(html).toContain("const valCampo=id=>");
    const trecho = html.slice(html.indexOf('async function recalcularMotor()'),
      html.indexOf('async function importarQuantitativosOrc'));
    expect(trecho).toContain("valCampo('dist-km')");
    expect(trecho).not.toContain("val('");
    // mudar distância/peso/prazo/tabela recalcula; erro não apaga o digitado
    expect(html).toContain("['motor-tabela','dist-km','dist-peso','motor-prazo'].includes(t.id)");
    expect(html).toContain('recalcularMotor().catch(err=>toast(err.message))');
  });

  it('preço final exibido soma base + transporte + montagem unitários', () => {
    expect(html).toContain('num2((precoBase+unitT+unitM)/100)');
    expect(html).toContain("class=\"res-transporte\" value=\"${reais(unitT)}\"");
    expect(html).toContain("class=\"res-montagem\" value=\"${reais(unitM)}\"");
  });

  it('cálculo antigo com distância e sem rateio recalcula ao abrir', () => {
    expect(html).toContain("distRes.acrescimoCentavos>0");
    expect(html).toContain("'orc-rateio-'+o.id");
  });

  it('ajuste manual não apaga o acréscimo novo do rateio', () => {
    expect(html).toContain('acrescimo_editado');
    expect(html).toContain('a.acrescimo_editado?a.acrescimo_transporte_unit_centavos');
  });

  it('incluir item no fim: novo nasce preenchido e salva', () => {
    expect(html).toContain("descricao:'Item novo'");
    expect(html).toContain('Item novo incluído no fim da tabela');
    expect(html).not.toContain('Cadastro vazio: use + Item novo');
    // linha vazia não bloqueia o salvamento das outras
    expect(html).toContain('if(!descricao||!quantidade)continue;');
  });
});

describe('custos de montagem: acesso enxuto na tela do orçamento', () => {
  it('botão na faixa abre painel, sem voltar passos/cartões', () => {
    expect(html).toContain('Custos de montagem');
    expect(html).toContain('data-alvo="orc-painel-montagem"');
    expect(html).toContain('id="orc-painel-montagem" hidden');
    expect(html).not.toContain('class="passo"');
  });
  it('painel tem equipe, dias, deslocamento e segurança (entrada da obra)', () => {
    for (const trecho of ['id="dist-pessoas"', 'id="dist-dias"', 'Dias de montagem na obra',
      'id="dist-noites"', 'id="dist-carro"', 'id="dist-tecnico"', 'id="dist-exigente"',
      'id="dist-ja-incluso"']) expect(html).toContain(trecho);
    // ids únicos: campos saíram dos ajustes recolhidos
    expect(html.split('id="dist-pessoas"').length).toBe(2);
    expect(html.split('id="dist-dias"').length).toBe(2);
  });
  it('painel edita insumos existentes e recalcula montagem/memorial', () => {
    for (const trecho of ['id="pm-marmitaCentavos"', 'id="pm-refeicoesPorDia"',
      'id="pm-hospedagemCentavosPessoaNoite"', 'id="pm-carroCombustivelCentavosLitro"',
      'id="pm-carroConsumoKmL"', 'id="pm-carroAluguelCentavosDia"',
      'id="pm-tecnicoSegurancaCentavosDia"', 'id="pm-certificadosCentavos"',
      'id="pm-epiCentavosPessoa"', 'id="pm-examesCentavosPessoa"',
      'motor-painel-montagem-salvar', 'Salvar e recalcular',
      "api('PUT','/api/v1/motor/insumos',{insumos:novos})",
      'rateado como montagem unitária']) expect(html).toContain(trecho);
  });
});

describe('posição: tabela no começo, custos logo abaixo dela', () => {
  it('painel de montagem depois da planilha e antes da revisão/memorial', () => {
    const pos = (t: string) => html.indexOf(t);
    expect(pos('class="orc-planilha"')).toBeGreaterThan(0);
    expect(pos('Total do orçamento')).toBeLessThan(pos('id="orc-painel-montagem"'));
    expect(pos('id="orc-painel-montagem"')).toBeLessThan(pos('id="orc-detalhe-rev"'));
    expect(pos('id="orc-painel-montagem"')).toBeLessThan(pos('Memorial de cálculo'));
    // botão de acesso continua na faixa, acima da tabela
    expect(pos('Custos de montagem')).toBeLessThan(pos('class="orc-planilha"'));
  });
});

describe('planilha do diretor/engenheiro (mockup aprovado 17/12/2026)', () => {
  it('diretor e engenheiro veem a publicada, somente leitura', () => {
    for (const trecho of ['async function planilhaDiretorHTML(revisaoId)',
      "'/api/v1/orcamento/revisoes/'+revisaoId+'/planilha-diretor'",
      'Planilha orçamentária —', 'Somente leitura · valores publicados congelados',
      'await planilhaDiretorHTML(ultima.id)',
      'const planilhaPublicadaHTML=revPublicada?await planilhaDiretorHTML(revPublicada.id)',
      '${planilhaPublicadaHTML}']) expect(html).toContain(trecho);
    const componente = html.slice(html.indexOf('async function planilhaDiretorHTML'),
      html.indexOf('// Cartões de revisão'));
    expect(componente).not.toContain('<input type="text" class="res-');
    expect(componente).not.toContain('preco_base');
    expect(componente).not.toContain('Transporte un.');
  });

  it('cabeçalho cliente/documento/galpão e seções numeradas', () => {
    for (const trecho of ['cab.documento_rotulo', 'Local da obra', 'Obra / variante',
      'pé-direito', 'Cobertura', 'duas águas', 'details class="pd-secao" open',
      'class="pd-numero">${esc(s.numero)}', 'Indicadores internos por m²',
      '/m² de parede', '/m² de laje',
      'Não vai para o cliente, PDF nem Excel']) expect(html).toContain(trecho);
  });

  it('simulação desconto/acréscimo %/R$ é local e não grava', () => {
    for (const trecho of ['Simular desconto ou acréscimo', 'data-modo="desconto"',
      'data-modo="acrescimo"', 'class="pd-pct"', 'class="pd-valor"',
      'class="pd-range"', 'data-act="pd-atalho"', 'data-act="pd-limpar"',
      'function atualizarSimulacaoDiretor(raiz,origem)',
      'Simulação só nesta tela: não altera o valor publicado']) expect(html).toContain(trecho);
    const simulacao = html.slice(html.indexOf('function atualizarSimulacaoDiretor'),
      html.indexOf('// Cartões de revisão'));
    expect(simulacao).not.toContain('api(');
  });

  it('prévia impressa do cliente acessível ao diretor e ao engenheiro', () => {
    expect(html).toContain('data-act="planilha-impressa"');
    expect(html).toContain('data-act="motor-impressa"');
    expect(html).toContain('Prévia impressa');
    expect(html).toContain("/planilha-impressa','_blank'");
  });

  it('mobile sem rolagem lateral, seções recolhíveis e resumo acessível', () => {
    const css = readFileSync('public/css/app.css', 'utf8');
    for (const trecho of ['.pd{box-sizing:border-box;max-width:100%;overflow:hidden',
      '@media (max-width:700px)', '.pd-tab-cab{display:none}',
      '.pd-item{grid-template-columns:minmax(0,1fr) auto',
      '.pd-item .meta-mob{display:block}', '.pd-ind-grid{grid-template-columns:1fr 1fr}',
      '.pd-resumo{position:sticky;bottom:8px']) expect(css).toContain(trecho);
    const cssPd = css.slice(css.indexOf('.pd{box-sizing'), css.indexOf('/* Ficha: mapa'));
    expect(cssPd).not.toContain('min-width:980px');
    expect(cssPd).not.toContain('overflow-x:auto');
  });
});


describe('grade da planilha do diretor sem sobreposição (17/12/2026)', () => {
  it('unidade usa classe própria, sem colidir com a .un absoluta da ficha', () => {
    const componente = html.slice(html.indexOf('async function planilhaDiretorHTML'),
      html.indexOf('// Cartões de revisão'));
    expect(componente).toContain('class="pd-num pd-qtd"');
    expect(componente).toContain('class="pd-num pd-unidade"');
    expect(componente).toContain('class="pd-num pd-unitario"');
    expect(componente).toContain('class="pd-num pd-total"');
    expect(componente).not.toContain('class="num un"');
    expect(componente).not.toContain('class="num qtd"');
    const css = readFileSync('public/css/app.css', 'utf8');
    expect(css).toContain(
      '.pd-tab-cab,.pd-item{display:grid;grid-template-columns:minmax(0,1fr) 78px 46px 118px 128px');
    expect(css).toContain('.pd-item .pd-qtd,.pd-item .pd-unidade,.pd-item .pd-unitario{display:none}');
  });
});

describe('publicar sem campo faltante escondido (Ivan 17/12/2026)', () => {
  it('pendências nomeiam o campo, onde fica e têm botão direto', () => {
    for (const trecho of ['Falta completar para publicar', 'prazo de entrega (dias)',
      'campo Prazo (dias) na faixa acima da tabela', 'data-act="motor-completar"',
      'Completar agora', 'orc-pendencias', 'falta para publicar',
      'Ainda não dá para publicar']) {
      expect(html).toContain(trecho);
    }
    expect(html).not.toContain('complete preços, área e prazo');
  });
});

describe('orçamento não recarrega durante a edição (Ivan 17/12/2026)', () => {
  it('atualiza só a aba preservando campos, foco e rolagem', () => {
    for (const trecho of ['atualizarAbaObraPreservando', 'capturarEdicaoObra',
      'restaurarEdicaoObra', 'agendarRecalculoMotor', 'ORC_RECALCULANDO',
      'await Promise.all([']) {
      expect(html).toContain(trecho);
    }
    expect(html).not.toContain('setInterval');
  });
});

describe('Onda 1 — regressões de UI (F-01, F-09, F-10, F-24)', () => {
  it('[F-01] atualizarAbaObraPreservando usa preservarInputs=false por padrão', () => {
    const fn = html.slice(
      html.indexOf('async function atualizarAbaObraPreservando'),
      html.indexOf('const ABAS_OBRA='),
    );
    expect(fn).toContain('const {preservarInputs=false}=opcoes||{}');
    expect(fn).toContain('capturarEdicaoObra({preservarInputs})');
  });

  it('[F-09] motor-publicar-confirmar aguarda salvamento pendente antes de publicar', () => {
    const trecho = html.slice(
      html.indexOf("else if(act==='motor-publicar-confirmar')"),
      html.indexOf("else if(act==='motor-publicar-confirmar')") + 1600,
    );
    expect(trecho).toContain('await aguardarSalvarOrc();');
    expect(trecho.indexOf('await aguardarSalvarOrc();'))
      .toBeLessThan(trecho.indexOf("'/api/v1/motor/orcamentos/'+a.dataset.id+'/aplicar-revisao'"));
  });

  it('[F-10] revisão de sugestões: Recusar à esquerda, Aceitar à direita', () => {
    const idxRecusar = html.indexOf('data-decisao="recusar">Recusar</button>');
    const idxAceitar = html.indexOf('data-decisao="aceitar">Aceitar</button>');
    expect(idxRecusar).toBeGreaterThan(0);
    expect(idxAceitar).toBeGreaterThan(0);
    expect(idxRecusar).toBeLessThan(idxAceitar);
  });

  it('[F-24] motorCardHTML não passa diretor=true hardcoded em revisaoAcoesHTML', () => {
    expect(html).not.toContain('revisaoAcoesHTML(varianteSel,true,true)');
    expect(html).toContain("revisaoAcoesHTML(varianteSel,true,USER.perfil==='diretor'||USER.perfil==='desenvolvedor')");
  });

  it('[F-24] abaOrcamento não contém o bloco legado Nova variante (opcional)', () => {
    const aba = html.slice(html.indexOf('async function abaOrcamento()'));
    expect(aba).not.toContain('Nova variante (opcional)');
  });
});

describe('Onda 3 — regressões de UI', () => {
  it('não contém mais o texto de protótipo sobre arquivos não enviados', () => {
    expect(html).not.toContain('Neste protótipo os arquivos não são enviados');
  });

  it('handler de upload da ficha (s4) usa subirArquivo(', () => {
    const trecho = html.slice(
      html.indexOf('else if(t.dataset.file){'),
      html.indexOf('else if(t.dataset.file){') + 600,
    );
    expect(trecho).toContain('subirArquivo(');
  });

  it('atualizarNavAtiva presente e pagehide protegido com !GRAVANDO', () => {
    expect(html).toContain('function atualizarNavAtiva()');
    const trechoPagehide = html.slice(
      html.indexOf("window.addEventListener('pagehide'"),
      html.indexOf("window.addEventListener('pagehide'") + 300,
    );
    expect(trechoPagehide).toContain('!GRAVANDO');
  });

  it('mostrarOrcamentos carrega dados em paralelo com Promise.all', () => {
    const trecho = html.slice(
      html.indexOf('async function mostrarOrcamentos()'),
      html.indexOf('async function mostrarOrcamentos()') + 1200,
    );
    expect(trecho).toContain('Promise.all(');
  });

  it('não contém mais o handler morto motor-textos-restaurar nem .ie-catalogo', () => {
    expect(html).not.toContain('motor-textos-restaurar');
    expect(html).not.toContain('.ie-catalogo');
  });
});


