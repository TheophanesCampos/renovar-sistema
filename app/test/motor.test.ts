import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { beforeAll, describe, expect, it } from 'vitest';
import app from '../src/index';
import {
  calcularDistancia, calcularOrcamentoMotor, conferirQuantitativos, dadosFichaMotor,
  embutirAcrescimo, embutirAcrescimoSimplificado, gerarMemorialCalculo, geometriaEsperada, INSUMOS_PADRAO, itensPublicos, MODELO_PRECOS, naoIncluiDoEscopo, normalizarComposicao, pesoPecasToneladas, resumoPublico,
  validarEntradaDistancia, validarQuantitativos, type PrecoTabela,
} from '../src/motor-calculo';
import { documentoValido, rotuloDocumento } from '../src/cliente-dados';
import { montarBlocoFinal, TEXTOS_V1 } from '../src/motor-textos';
import { gerarPlanilhaImpressaHtml, gerarPlanilhaValorPdf, gerarPlanilhaValorXlsx, valorPorExtenso } from '../src/motor-planilha';
import { LOGO_RENOVAR_CLARA_SVG } from '../src/logo-renovar';
import { podeUsarMotor } from '../src/motor';
import { resolverPermissoes } from '../src/permissoes';
import type { Env, Usuario } from '../src/types';

// Motor interno de orçamento: ferramenta do engenheiro. Fronteira dura —
// diretor/cliente/encarregado/agente nunca veem tabela, faixas, composições
// ou memória; diretor só baixa a planilha com valor da revisão aplicada.

const usuario = (perfil: Usuario['perfil'], extra: Partial<Usuario> = {}): Usuario => ({
  email: `${perfil}@exemplo.com`, nome: perfil, perfil, perfil_real: perfil,
  telefone: null, administrador: perfil === 'diretor',
  permissoes: resolverPermissoes(perfil), atuando_como: null, ator_tipo: 'usuario', ...extra,
});

describe('fronteira do motor (regra pura)', () => {
  it('só engenheiro/desenvolvedor usa o motor; diretor nem se concedendo', () => {
    expect(podeUsarMotor(usuario('engenheiro'))).toBe(true);
    expect(podeUsarMotor(usuario('desenvolvedor'))).toBe(true);
    expect(podeUsarMotor(usuario('diretor'))).toBe(false);
    expect(podeUsarMotor(usuario('encarregado'))).toBe(false);
    expect(podeUsarMotor(usuario('vendedor'))).toBe(false);
    expect(podeUsarMotor(usuario('financeiro'))).toBe(false);
    // Diretor administrador com a permissão concedida à mão: continua fora.
    const diretorConcedido = usuario('diretor', {
      permissoes: [...resolverPermissoes('diretor'), 'orcamento.motor'],
    });
    expect(podeUsarMotor(diretorConcedido)).toBe(false);
    // Agente de IA, mesmo com a permissão na chave: fora.
    const agente = usuario('engenheiro', { ator_tipo: 'agente' });
    expect(podeUsarMotor(agente)).toBe(false);
    // Desenvolvedor atuando como diretor enxerga como diretor: fora.
    const atuando = usuario('diretor', { perfil_real: 'desenvolvedor', atuando_como: 'diretor' });
    expect(podeUsarMotor(atuando)).toBe(false);
  });

  it('pacote do diretor/encarregado não traz orcamento.motor', () => {
    expect(resolverPermissoes('diretor')).not.toContain('orcamento.motor');
    expect(resolverPermissoes('encarregado')).not.toContain('orcamento.motor');
    expect(resolverPermissoes('engenheiro')).toContain('orcamento.motor');
  });
});

const tabelaExemplo = (): PrecoTabela[] => MODELO_PRECOS.map((m) => ({
  ...m,
  preco_min_centavos: 10_000, preco_max_centavos: 90_000, preco_padrao_centavos: 50_000,
}));

describe('cálculo do motor (regra pura)', () => {
  const ficha = dadosFichaMotor({
    galpao: { largura: 20, comprimento: 40, peDireito: 6, telhado: { aguas: 2, inclinacaoPct: 20 } },
    adicionais: { piso: { tem: true }, baldrame: { tem: true }, mezanino: { tipo: 'parcial' } },
    lados: { frente: { calha: true }, fundo: { calha: false }, esquerda: { calha: true }, direita: { calha: false } },
  });

  it('galpão padrão por R$/m² + adicionais por peça/área/comprimento', () => {
    const q = validarQuantitativos({
      identificacao: { obraCodigo: '2026-010', variante: 'Com baldrame', revisao: 'Rev. 00' },
      areas: { projecao_m2: 800, cobertura_m2: 840, laje_m2: 200, piso_m2: 800 },
      comprimentos: { calha_m: 80 },
      volumes: { baldrame_m3: 12 },
      pecas: [{ tipo: 'pilar', descricao: 'Pilares intermediários', quantidade: 4, comprimento_m: 6, volume_m3: 2.16 }],
      itens: [{ codigo: 'obra_civil_vb', descricao: 'Obras civis do secador', unidade: 'vb', quantidade: 1, preco: 50000 }],
      tecnico: { caimento: 'duas águas', vaosPorticos: [6.67, 7.5] },
    })!;
    const r = calcularOrcamentoMotor(ficha, q, tabelaExemplo());
    const codigos = r.itens.map((i) => i.codigo);
    expect(codigos).toContain('fundacao_m2');
    expect(codigos).toContain('estrutura_m2');
    expect(codigos).toContain('cobertura_m2');
    expect(codigos).toContain('calha_m');
    expect(codigos).toContain('baldrame_m3');
    expect(codigos).toContain('laje_m2');
    expect(codigos).toContain('peca_m3');
    expect(r.total_centavos).toBe(r.itens.reduce((s, i) => s + i.total_centavos, 0));
    expect(r.completo).toBe(true);
    // Pórtico acima de 7,20 m avisa, não bloqueia.
    expect(r.avisos.some((a) => a.includes('7,20'))).toBe(true);
  });

  it('conferência avisa divergência ficha x quantitativos, sem bloquear', () => {
    const q = validarQuantitativos({ areas: { projecao_m2: 500 } })!;
    const avisos = conferirQuantitativos(ficha, q);
    expect(avisos.some((a) => a.includes('difere da ficha'))).toBe(true);
    expect(avisos.some((a) => a.includes('Mezanino marcado'))).toBe(true);
    expect(avisos.some((a) => a.includes('Baldrame marcado'))).toBe(true);
  });

  it('quantitativos aceitam campos do contrato 2.0 sem exigir', () => {
    const q = validarQuantitativos({
      areas: { projecao_m2: 800 },
      tecnico: {
        caimento: 'uma água', secoesPilares: [{ secao: '30x35' }],
        fundacao: { tipo: 'sapata' }, solo: { descricao: 'argiloso' },
        afastamentos: { frente: 3 }, vaosPorticos: [7.2],
      },
      campo_desconhecido: 'ignorado',
    })!;
    expect(q.tecnico.caimento).toBe('uma água');
    expect(q.tecnico.vaosPorticos).toEqual([7.2]);
    expect(validarQuantitativos({ areas: { projecao_m2: 800 } })!.tecnico.vaosPorticos).toEqual([]);
    expect(validarQuantitativos('lixo')).toBeNull();
  });

  it('geminado: uma obra, pilar compartilhado uma vez, tocos e calhas da divisa na conferência', () => {
    const fichaGeminado = dadosFichaMotor({
      galpao: { largura: 38, naves: { quantidade: 2, larguras: [20, 18] }, comprimento: 35, peDireito: 6, telhado: { aguas: 2 } },
      adicionais: { baldrame: true },
      baldrame: { onde: 'perimetro' },
      lados: {},
      tecnico: { pilaresIntermediarios: 1, inclinacaoPct: 20 },
    });
    const esperado = geometriaEsperada(fichaGeminado);
    // 6 pórticos (5 vãos de 7 m): laterais 12, geminados 6 (uma vez),
    // oitões 4, tocos 8 (4 por lado), cálices/sapatas 30, tesouras 12.
    expect(esperado).toMatchObject({
      nPorticos: 6, pilaresLaterais: 12, pilaresGeminados: 6,
      pilaresOitao: 4, tocos: 8, calices: 30, sapatas: 30, tesouras: 12,
      calhaDivisaM: 70,
    });
    expect(esperado.baldrameVolumeM3).toBeGreaterThan(0);
    // Quantitativo com geminado em dobro (12 = 2 naves x 6) avisa.
    const qDobro = validarQuantitativos({
      areas: { projecao_m2: 1330 },
      comprimentos: { calha_m: 50 },
      volumes: { baldrame_m3: esperado.baldrameVolumeM3 },
      pecas: [
        { tipo: 'pilar_geminado', descricao: 'Pilares geminados', quantidade: 12, volume_m3: 10 },
        { tipo: 'toco_baldrame', descricao: 'Tocos', quantidade: 8, volume_m3: 1 },
      ],
    })!;
    const avisos = conferirQuantitativos(fichaGeminado, qDobro);
    expect(avisos.some((a) => a.includes('uma vez só'))).toBe(true);
    expect(avisos.some((a) => a.includes('duas calhas'))).toBe(true);
    // Correto: sem aviso de duplicidade nem de volume de baldrame.
    const qCerto = validarQuantitativos({
      areas: { projecao_m2: 1330 },
      comprimentos: { calha_m: 140 },
      volumes: { baldrame_m3: esperado.baldrameVolumeM3 },
      pecas: [{ tipo: 'pilar_geminado', descricao: 'Pilares geminados', quantidade: 6, volume_m3: 5 }],
    })!;
    const avisosCerto = conferirQuantitativos(fichaGeminado, qCerto);
    expect(avisosCerto.some((a) => a.includes('uma vez só'))).toBe(false);
    expect(avisosCerto.some((a) => a.includes('H=vao/12'))).toBe(false);
  });

  it('preço fora da faixa e item sem preço avisam; completo=false', () => {
    const tabela = tabelaExemplo().map((p) =>
      p.codigo === 'estrutura_m2' ? { ...p, preco_padrao_centavos: 0 } : p);
    const q = validarQuantitativos({ areas: { projecao_m2: 800, cobertura_m2: 840 } })!;
    const r = calcularOrcamentoMotor(ficha, q, tabela, { fundacao_m2: 999_999 });
    expect(r.completo).toBe(false);
    expect(r.avisos.some((a) => a.includes('fora da faixa'))).toBe(true);
    expect(r.avisos.some((a) => a.includes('sem preço'))).toBe(true);
  });

  it('planilha com valor não carrega faixa, tabela nem memória interna', () => {
    const q = validarQuantitativos({ areas: { projecao_m2: 800, cobertura_m2: 840 } })!;
    const r = calcularOrcamentoMotor(ficha, q, tabelaExemplo());
    const cab = {
      cliente: 'Cliente Exemplo', cidade: 'Eunápolis', codigoObra: '2026-010',
      variante: 'Padrão', revisaoRotulo: 'Rev. 00', dataEmissao: '2026-12-16T12:00:00.000Z',
      validadeDias: 15, largura: 20, comprimento: 40, peDireito: 6, areaM2: 800,
      prazoDias: 90, pagamento: '30/60/90', condicoes: '', naoInclui: ['piso', 'fechamento lateral', 'portões'],
    };
    const xlsxBytes = gerarPlanilhaValorXlsx(cab, r.itens);
    const xlsx = Buffer.from(xlsxBytes).toString('utf8');
    // Mockup impresso aprovado: cabeçalho, specs, seções numeradas,
    // resumo/extenso, condições/não inclui/garantia e assinaturas.
    for (const trecho of [
      'Orçamento 2026-010', 'Revisão 00', 'CLIENTE', 'Cliente Exemplo',
      'Galpão pré-moldado', 'Local: Eunápolis/BA', 'Dimensões: 20 × 40 m',
      'Área: 800 m²', 'Pé-direito: 6 m', 'Prazo: 90 dias',
      'Planilha do orçamento', '1  ESTRUTURA GERAL', '1.1',
      'Fundação do galpão (sapatas e cálices)', 'Sapatas e cálices dos pilares já incluídos',
      'Resumo dos valores', 'TOTAL DO ORÇAMENTO', valorPorExtenso(r.total_centavos),
      'Condições', 'Prazo de entrega: 90 DIAS', 'Pagamentos: 30/60/90',
      'Validade do orçamento: 15 dias, até 31/12/2026', 'Não inclui:', 'Garantia de fabricação',
      'Obrigações do contratante', 'Obrigações do contratado:', 'Considerações importantes:',
      'Eunápolis/BA, 16 de dezembro de 2026.', 'Renovar Pré-moldados',
      'Aceite do cliente · assinatura e data',
      'Rua Padre João Galberto, 365', 'renovarconstrutora@gmail.com',
      'xl/media/logo-renovar.png', 'Logo Renovar',
    ]) expect(xlsx).toContain(trecho);
    expect(xlsx).not.toMatch(/faixa|margem|tabela de pre|frete embutido|R\$\/m²|indicador/i);
    expect(xlsx).not.toContain('CPF'); // sem documento, sem rótulo vazio
    const pdf = Buffer.from(gerarPlanilhaValorPdf(cab, r.itens)).toString('latin1');
    expect(pdf.startsWith('%PDF-')).toBe(true);
    for (const trecho of [
      'Orçamento 2026-010', 'Cliente Exemplo', 'Planilha do orçamento',
      'Resumo dos valores', 'TOTAL DO ORÇAMENTO', 'Condições',
      'Obrigações do contratante', 'Considerações importantes',
      'Eunápolis/BA, 16 de dezembro de 2026.', 'Página 1 de',
    ]) expect(pdf).toContain(trecho);
    expect(pdf).not.toMatch(/faixa|margem|frete embutido/i);
    // Prévia imprimível: logo oficial exata, mobile sem rolagem lateral.
    const html = gerarPlanilhaImpressaHtml(
      { ...cab, documentoRotulo: 'CNPJ: 11.222.333/0001-81', aguas: 2, inclinacaoPct: 20 }, r.itens);
    for (const trecho of [
      '/logo/renovar-logo-light.svg', 'CNPJ: 11.222.333/0001-81', 'Duas águas · 20%',
      'Planilha do orçamento', 'Resumo dos valores', valorPorExtenso(r.total_centavos),
      '@container (max-width:620px)', 'td.meta{display:block', '@media print',
      'window.print()', 'Aceite do cliente',
    ]) expect(html).toContain(trecho);
    expect(html).not.toMatch(/frete embutido|indicadores internos|Uso interno/i);
    // Logo embutida é cópia exata do arquivo oficial.
    const logoArquivo = readFileSync('public/logo/renovar-logo-light.svg', 'utf8');
    expect(LOGO_RENOVAR_CLARA_SVG).toBe(logoArquivo);
    expect(valorPorExtenso(96423733)).toBe(
      'Novecentos e sessenta e quatro mil, duzentos e trinta e sete reais e trinta e três centavos.');
  });
});


describe('pacote ficha→planilha + distância (regra pura)', () => {
  it('CPF/CNPJ valida, formata e some sem documento', () => {
    expect(documentoValido('529.982.247-25', 'fisica')).toBe(true);
    expect(documentoValido('529.982.247-24', 'fisica')).toBe(false);
    expect(documentoValido('11.222.333/0001-81', 'juridica')).toBe(true);
    expect(documentoValido('11.222.333/0001-82', 'juridica')).toBe(false);
    expect(rotuloDocumento('fisica', '52998224725')).toBe('CPF: 529.982.247-25');
    expect(rotuloDocumento('fisica', '')).toBeNull();
    expect(rotuloDocumento(null, null)).toBeNull();
  });

  it('distância incremental: Porto Seguro 62 km, 80 t, já incluso desconta', () => {
    const q = validarQuantitativos({ areas: { projecao_m2: 1000 }, peso_total_t: 80 })!;
    const entrada = validarEntradaDistancia({
      distanciaKm: 62, jaInclusoCentavos: 200_000, pessoasEquipe: 6, diasMontagem: 10,
      noitesFora: 0, viagensCarro: 10, empresaExigente: false,
    })!;
    const d = calcularDistancia(entrada, { ...INSUMOS_PADRAO, hospedagemCentavosPessoaNoite: 12_000 }, pesoPecasToneladas(q));
    expect(d.viagensCaminhao).toBe(10);
    // viagem: 250 + 62/3,5*8 + 62/4,5*8 = 501,94 → transporte 5.019,40
    expect(d.custoPorViagemCentavos).toBe(50_194);
    expect(d.transporteCentavos).toBe(501_940);
    // equipe voltar todo dia: marmita 6*10*25=1.500 + carro 10*124/10*6,5=806
    expect(d.equipeCentavos).toBe(230_600);
    expect(d.segurancaCentavos).toBe(0);
    expect(d.brutoCentavos).toBe(732_540);
    expect(d.acrescimoCentavos).toBe(732_540 - 200_000);
    expect(d.avisos.some((a) => a.includes('voltando todo dia'))).toBe(true);
  });

  it('aproveitamento menor gera viagem extra; hospedagem e segurança somam', () => {
    const q = validarQuantitativos({ areas: { projecao_m2: 1000 }, peso_total_t: 80 })!;
    const entrada = validarEntradaDistancia({
      distanciaKm: 62, pessoasEquipe: 6, diasMontagem: 10, noitesFora: 9,
      viagensCarro: 2, empresaExigente: true, diasTecnicoSeguranca: 10,
    })!;
    const insumos = { ...INSUMOS_PADRAO, aproveitamentoCargaPct: 90, hospedagemCentavosPessoaNoite: 12_000,
      tecnicoSegurancaCentavosDia: 40_000, certificadosCentavos: 150_000, epiCentavosPessoa: 30_000, examesCentavosPessoa: 20_000 };
    const d = calcularDistancia(entrada, insumos, pesoPecasToneladas(q));
    expect(d.viagensCaminhao).toBe(12); // teto(80 / (8*0,9))
    expect(d.segurancaCentavos).toBe((10 * 400 + 1500 + 6 * 500) * 100);
    expect(d.equipeCentavos).toBeGreaterThan(6 * 9 * 120 * 100);
    // já incluso maior que o bruto: acréscimo zero, com aviso
    const d2 = calcularDistancia({ ...entrada, jaInclusoCentavos: 99_000_000 }, insumos, pesoPecasToneladas(q));
    expect(d2.acrescimoCentavos).toBe(0);
    expect(d2.avisos.some((a) => a.includes('Valor já incluso maior'))).toBe(true);
  });

  it('acréscimo embutido soma no total sem memória', () => {
    const itens = [
      { codigo: 'estrutura_m2', secao: 'S', descricao: 'A', unidade: 'm2' as const, quantidade: 100, preco_unit_centavos: 10_000, origem: 'tabela' as const, total_centavos: 1_000_000 },
      { codigo: 'fundacao_m2', secao: 'S', descricao: 'B', unidade: 'm2' as const, quantidade: 100, preco_unit_centavos: 10_000, origem: 'tabela' as const, total_centavos: 1_000_000 },
    ];
    const novos = embutirAcrescimo(itens, 100_001);
    expect(novos.reduce((s, i) => s + i.total_centavos, 0)).toBe(2_100_001);
    // Transparência interna: base e acréscimo separados por item.
    // Rateio simplificado: só estrutura/montagem recebe, unitário.
    expect(novos[0]).toMatchObject({ preco_base_unit_centavos: 10_000, acrescimo_entrega_montagem_centavos: 100_001, acrescimo_montagem_unit_centavos: 1000 });
    expect(novos[1]).toMatchObject({ preco_base_unit_centavos: 10_000, acrescimo_entrega_montagem_centavos: 0, acrescimo_montagem_unit_centavos: 0 });
  });

  it('memorial didático e peso da telha padrão editável', () => {
    expect(INSUMOS_PADRAO.pesoTelhaKgM2).toBe(8);
    const memorial = gerarMemorialCalculo({
      obra: 'TESTE-001 Cliente', variante: 'Com baldrame', criadoEm: '2026-12-16',
      tabelaNome: 'Padrão Eunápolis', tabelaVersao: 2, quantitativoOrigem: 'JSON do plugin Revit',
      itens: [{ codigo: 'estrutura_m2', secao: 'S', descricao: 'Estrutura', unidade: 'm2',
        quantidade: 100, preco_unit_centavos: 11_000, preco_base_unit_centavos: 10_000,
        acrescimo_transporte_unit_centavos: 600, acrescimo_montagem_unit_centavos: 400,
        total_centavos: 1_100_000, origem: 'tabela' }],
      totalCentavos: 1_100_000, areaM2: 100, distancia: null, avisos: [],
      pesoTelhaKgM2: 8, coberturaM2: 100,
    });
    expect(memorial).toContain('MEMORIAL DE CÁLCULO');
    expect(memorial).toContain('Peso da telha estimado');
    expect(memorial).toContain('transporte R$ 6,00 + montagem R$ 4,00');
  });

  it('não inclui automático; item especial manual sai da lista', () => {
    const fichaSem = dadosFichaMotor({ adicionais: {}, lados: {} });
    const lista = naoIncluiDoEscopo(fichaSem, [], false);
    expect(lista).toContain('piso');
    expect(lista).toContain('fechamento lateral');
    expect(lista).toContain('muro de arrimo/contenção');
    expect(lista).toContain('fundação especial (estacas)');
    const comEspecial = naoIncluiDoEscopo(fichaSem, [
      { codigo: 'manual', secao: 'S', descricao: 'Muro de arrimo', unidade: 'vb', quantidade: 1, preco_unit_centavos: 1, total_centavos: 1, origem: 'manual' as const },
      { codigo: 'manual2', secao: 'S', descricao: 'Fundação especial em estacas', unidade: 'vb', quantidade: 1, preco_unit_centavos: 1, total_centavos: 1, origem: 'manual' as const },
    ], false);
    expect(comEspecial.some((x) => x.includes('arrimo'))).toBe(false);
    expect(comEspecial.some((x) => x.includes('estacas'))).toBe(false);
  });

  it('interruptores e bloco final com garantia e CNO/INSS', () => {
    const linhas = montarBlocoFinal(TEXTOS_V1, {
      prazoDias: 90, pagamento: 'a combinar', validadeDias: 15,
      validadeData: '31/12/2026', contratado: 'RENOVAR', naoInclui: ['piso'],
      interruptores: { hospedagem: false, materiaisFundacao: true, canteiro: false, placa: false },
    });
    const texto = linhas.map((l) => l.texto).join('\n');
    expect(texto).toContain('Não inclui: piso.');
    expect(texto).toContain('mais tarde entre a assinatura do contrato e o pagamento inicial');
    expect(texto).toContain('Pagamentos: a combinar');
    expect(texto).toContain('15 dias, até 31/12/2026');
    expect(texto).toContain('CNO');
    expect(texto).toContain('Garantia de fabricação');
    expect(texto).not.toContain('Fornecer hospedagem');
    expect(texto).not.toContain('Canteiro de obras');
    expect(texto).not.toContain('placa de publicidade');
    expect(texto).toContain('Fornecer materiais');
  });
});

// ---------- Integração: Worker inteiro + migrações reais ----------
class Preparado {
  constructor(private db: DatabaseSync, private sql: string, private params: unknown[] = []) {}
  bind(...params: unknown[]): Preparado { return new Preparado(this.db, this.sql, params); }
  async first<T>(): Promise<T | null> {
    return (this.db.prepare(this.sql).get(...(this.params as never[])) as T) ?? null;
  }
  async all<T>(): Promise<{ results: T[] }> {
    return { results: this.db.prepare(this.sql).all(...(this.params as never[])) as T[] };
  }
  async run(): Promise<{ meta: { changes: number; last_row_id: number } }> {
    const r = this.db.prepare(this.sql).run(...(this.params as never[]));
    return { meta: { changes: Number(r.changes), last_row_id: 0 } };
  }
}

function bancoDeTeste(): { env: Env; db: DatabaseSync } {
  const db = new DatabaseSync(':memory:');
  for (const arquivo of readdirSync('migrations').sort()) {
    db.exec(readFileSync(`migrations/${arquivo}`, 'utf8'));
  }
  db.exec(`
    INSERT INTO usuarios (email, nome, perfil, ativo, telefone, administrador, eh_teste) VALUES
      ('dev@exemplo.com', 'Dev (teste)', 'desenvolvedor', 1, NULL, 1, 1),
      ('diretor@exemplo.com', 'Diretor (teste)', 'diretor', 1, NULL, 1, 1),
      ('engenheiro@exemplo.com', 'Engenheiro (teste)', 'engenheiro', 1, NULL, 0, 1),
      ('encarregado@exemplo.com', 'Encarregado (teste)', 'encarregado', 1, NULL, 0, 1);
    INSERT INTO fichas (id, codigo, status, cliente, cidade, dados, versao, criado_por, criado_em, atualizado_em, origem)
    VALUES ('obra-motor', 'TESTE-MOTOR', 'enviada', 'Cliente Exemplo', 'Eunápolis',
      '{"cliente":{"nome":"Cliente Exemplo"},"obra":{"cidade":"Eunápolis"},"galpao":{"largura":20,"comprimento":40,"peDireito":6,"telhado":{"aguas":2,"inclinacaoPct":20}},"adicionais":{"piso":{"tem":true},"baldrame":{"tem":true}},"lados":{"frente":{"calha":true}}}',
      2, 'diretor@exemplo.com', '2026-12-16T12:00:00.000Z', '2026-12-16T12:00:00.000Z', 'solicitacao');
    INSERT INTO solicitacoes_orcamento (id, ficha_id, cliente, cidade, descricao, status, origem, solicitado_por, criado_em, atualizado_em)
    VALUES ('sol-motor', 'obra-motor', 'Cliente Exemplo', 'Eunápolis', 'Galpão 20x40', 'em_elaboracao', 'solicitacao', 'diretor@exemplo.com', '2026-12-16T12:00:00.000Z', '2026-12-16T12:00:00.000Z');
  `);
  const env = {
    DB: { prepare: (sql: string) => new Preparado(db, sql) },
    ASSETS: { fetch: async () => new Response('asset') },
    ACCESS_TEAM_DOMAIN: 'teste.cloudflareaccess.com', ACCESS_AUD: 'teste',
    GOOGLE_CLIENT_ID: 'teste', GOOGLE_REDIRECT_URI: 'http://localhost/api/drive/callback',
    GOOGLE_CLIENT_SECRET: 'teste', ENC_KEY: btoa('01234567890123456789012345678901'),
    DEV_EMAIL: 'dev@exemplo.com', AMBIENTE_TESTE: '1', ARQUIVOS_SIMULADOS: '1',
  } as unknown as Env;
  return { env, db };
}

describe('motor de ponta a ponta + fronteira no servidor', () => {
  const { env } = bancoDeTeste();
  let tabelaId = '';
  let quantId = '';
  let calculoId = '';
  let revisaoId = '';

  const chamar = async (metodo: string, caminho: string, corpo?: unknown, atuarComo?: string) => {
    const headers: Record<string, string> = {};
    if (atuarComo) headers['X-Atuar-Como'] = atuarComo;
    let body: string | undefined;
    if (corpo !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(corpo); }
    const r = await app.request(`http://localhost${caminho}`, { method: metodo, headers, body }, env);
    const texto = await r.text();
    let json: any = null;
    try { json = JSON.parse(texto); } catch { /* binário */ }
    return { status: r.status, corpo: json, texto, tipo: r.headers.get('content-type') ?? '' };
  };

  beforeAll(async () => {
    const criada = await chamar('POST', '/api/v1/motor/tabelas',
      { nome: 'Padrão Eunápolis', regiao: 'Eunápolis', ano: 2026 }, 'engenheiro');
    expect(criada.status).toBe(201);
    tabelaId = criada.corpo.id;
    const precos = (criada.corpo.precos as any[]).map((p) => ({
      codigo: p.codigo, preco_min_centavos: 10_000,
      preco_max_centavos: 90_000, preco_padrao_centavos: 50_000,
    }));
    const salva = await chamar('PUT', `/api/v1/motor/tabelas/${tabelaId}/precos`, { precos }, 'engenheiro');
    expect(salva.status).toBe(201);
    expect(salva.corpo.versao).toBe(2);
    tabelaId = salva.corpo.id;

    const quant = await chamar('POST', '/api/v1/obras/obra-motor/motor/quantitativos', {
      origem: 'revit',
      quantitativos: {
        identificacao: { obraCodigo: 'TESTE-MOTOR', variante: 'Padrão', revisao: 'Rev. 00' },
        areas: { projecao_m2: 800, cobertura_m2: 840, piso_m2: 800 },
        comprimentos: { calha_m: 40 },
        volumes: { baldrame_m3: 12 },
        peso_total_t: 80,
        pecas: [{ tipo: 'pilar', descricao: 'Pilares', quantidade: 14, volume_m3: 8.4 }],
        tecnico: { vaosPorticos: [6.67, 6.67] },
      },
    }, 'engenheiro');
    expect(quant.status).toBe(201);
    quantId = quant.corpo.id;

    const variante = await chamar('POST', '/api/v1/obras/obra-motor/orcamento/variantes',
      { nome: 'Padrão' }, 'engenheiro');
    const revisao = await chamar('POST', `/api/v1/orcamento/variantes/${variante.corpo.id}/revisoes`,
      {}, 'engenheiro');
    revisaoId = revisao.corpo.id;

    const calculo = await chamar('POST', '/api/v1/obras/obra-motor/motor/calcular', {
      tabela_id: tabelaId, quantitativo_id: quantId, revisao_id: revisaoId,
      prazo_dias: 90, pagamento: '30/60/90', validade_dias: 15,
      itens_manuais: [{ descricao: 'Obras civis especiais', unidade: 'vb', quantidade: 1, preco: 50000 }],
    }, 'engenheiro');
    expect(calculo.status).toBe(201);
    expect(calculo.corpo.total_centavos).toBeGreaterThan(0);
    calculoId = calculo.corpo.id;
  });

  it('diretor e encarregado recebem 403 em toda rota do motor', async () => {
    for (const funcao of ['diretor', 'encarregado', 'vendedor', 'financeiro']) {
      expect((await chamar('GET', '/api/v1/motor/tabelas', undefined, funcao)).status).toBe(403);
      expect((await chamar('POST', '/api/v1/motor/tabelas', { nome: 'X' }, funcao)).status).toBe(403);
      expect((await chamar('GET', `/api/v1/motor/tabelas/${tabelaId}`, undefined, funcao)).status).toBe(403);
      expect((await chamar('GET', '/api/v1/obras/obra-motor/motor/quantitativos', undefined, funcao)).status).toBe(403);
      expect((await chamar('GET', '/api/v1/obras/obra-motor/motor/orcamentos', undefined, funcao)).status).toBe(403);
      expect((await chamar('POST', '/api/v1/obras/obra-motor/motor/calcular', {}, funcao)).status).toBe(403);
      expect((await chamar('GET', `/api/v1/motor/orcamentos/${calculoId}/planilha.xlsx`, undefined, funcao)).status).toBe(403);
      expect((await chamar('GET', `/api/v1/motor/orcamentos/${calculoId}/planilha.pdf`, undefined, funcao)).status).toBe(403);
      expect((await chamar('GET', '/api/v1/motor/insumos', undefined, funcao)).status).toBe(403);
      expect((await chamar('PUT', '/api/v1/motor/insumos', { insumos: {} }, funcao)).status).toBe(403);
      expect((await chamar('GET', '/api/v1/motor/textos', undefined, funcao)).status).toBe(403);
      expect((await chamar('PUT', '/api/v1/motor/textos', { textos: {} }, funcao)).status).toBe(403);
      expect((await chamar('POST', `/api/v1/motor/tabelas/${tabelaId}/restaurar`, {}, funcao)).status).toBe(403);
      expect((await chamar('GET', '/api/v1/motor/insumos/historico', undefined, funcao)).status).toBe(403);
      expect((await chamar('GET', '/api/v1/motor/textos/historico', undefined, funcao)).status).toBe(403);
      expect((await chamar('POST', '/api/v1/motor/insumos/qualquer/restaurar', {}, funcao)).status).toBe(403);
      expect((await chamar('POST', '/api/v1/motor/textos/qualquer/restaurar', {}, funcao)).status).toBe(403);
    }
  });


  it('insumos/textos versionados e cálculo com distância embutida', async () => {
    const ins = await chamar('GET', '/api/v1/motor/insumos', undefined, 'engenheiro');
    expect(ins.status).toBe(200);
    expect(ins.corpo.insumos.capacidadeCaminhaoT).toBe(8);
    const salvo = await chamar('PUT', '/api/v1/motor/insumos',
      { insumos: { ...ins.corpo.insumos, responsavelTecnico: 'Engenheiro Exemplo (teste)', creaResponsavel: '000000/D-BA (teste)' } }, 'engenheiro');
    expect(salvo.status).toBe(201);
    expect(salvo.corpo.versao).toBe(ins.corpo.versao + 1);
    const txt = await chamar('GET', '/api/v1/motor/textos', undefined, 'engenheiro');
    expect(txt.status).toBe(200);
    const calc = await chamar('POST', '/api/v1/obras/obra-motor/motor/calcular', {
      tabela_id: tabelaId, quantitativo_id: quantId, prazo_dias: 90, pagamento: 'a combinar',
      validade_dias: 15,
      itens_manuais: [{ descricao: 'Muro de arrimo', unidade: 'vb', quantidade: 1, preco: 30000 }],
      distancia: { distanciaKm: 62, pesoPecasT: 80, jaInclusoCentavos: 200_000,
        pessoasEquipe: 6, diasMontagem: 10, noitesFora: 0, viagensCarro: 10, empresaExigente: false },
      interruptores: { hospedagem: false, materiaisFundacao: true, canteiro: true, placa: true },
    }, 'engenheiro');
    expect(calc.status).toBe(201);
    expect(calc.corpo.distancia.viagensCaminhao).toBe(11); // 80 t peças + telha estimada 800 m²×8 kg/m²
    expect(calc.corpo.distancia.acrescimoCentavos).toBeGreaterThan(0);
    expect(calc.corpo.nao_inclui.some((x: string) => x.includes('arrimo'))).toBe(false);
    const xlsx = await chamar('GET', `/api/v1/motor/orcamentos/${calc.corpo.id}/planilha.xlsx`, undefined, 'engenheiro');
    expect(xlsx.status).toBe(200);
    expect(xlsx.texto).toContain('Muro de arrimo');
    expect(xlsx.texto).toContain('Não inclui:');
    expect(xlsx.texto).not.toMatch(/acréscimo|viagens|motorista|marmita/i);
    expect(xlsx.texto).toContain('Responsável técnico · Engenheiro Exemplo (teste)');
  });

  it('histórico das tabelas padrão: consulta, restaura criando versão nova e orçamento mostra a versão usada', async () => {
    const lista = await chamar('GET', '/api/v1/motor/tabelas', undefined, 'engenheiro');
    expect(lista.status).toBe(200);
    const versoes = lista.corpo.tabelas.filter((t: any) => t.nome === 'Padrão Eunápolis');
    expect(versoes.length).toBeGreaterThanOrEqual(2);
    const antiga = versoes.find((t: any) => t.versao === 1);
    const atual = versoes.find((t: any) => t.status === 'ativa');
    expect(antiga).toBeTruthy();
    expect(atual.versao).toBe(2);
    // Consulta da versão antiga não altera nada.
    const consulta = await chamar('GET', `/api/v1/motor/tabelas/${antiga.id}`, undefined, 'engenheiro');
    expect(consulta.status).toBe(200);
    expect(consulta.corpo.tabela.versao).toBe(1);
    // Restaurar a atual é recusado; restaurar a antiga cria versão nova.
    expect((await chamar('POST', `/api/v1/motor/tabelas/${atual.id}/restaurar`, {}, 'engenheiro')).status).toBe(409);
    const restaurada = await chamar('POST', `/api/v1/motor/tabelas/${antiga.id}/restaurar`, {}, 'engenheiro');
    expect(restaurada.status).toBe(201);
    expect(restaurada.corpo.versao).toBe(3);
    expect(restaurada.corpo.versao_origem).toBe(1);
    const depois = await chamar('GET', '/api/v1/motor/tabelas', undefined, 'engenheiro');
    const todas = depois.corpo.tabelas.filter((t: any) => t.nome === 'Padrão Eunápolis');
    expect(todas).toHaveLength(3); // nada apagado
    expect(todas.find((t: any) => t.status === 'ativa').versao).toBe(3);
    // Orçamentos da obra mostram nome/região/ano/versão da tabela usada.
    const orcs = await chamar('GET', '/api/v1/obras/obra-motor/motor/orcamentos', undefined, 'engenheiro');
    expect(orcs.status).toBe(200);
    expect(orcs.corpo.orcamentos[0].tabela_nome).toBe('Padrão Eunápolis');
    expect(orcs.corpo.orcamentos[0].tabela_regiao).toBe('Eunápolis');
    expect(orcs.corpo.orcamentos[0].tabela_ano).toBe(2026);
    expect(orcs.corpo.orcamentos[0].tabela_versao).toBe(2);
  });

  it('histórico de insumos e textos: lista versões e restaura criando versão nova', async () => {
    const histIns = await chamar('GET', '/api/v1/motor/insumos/historico', undefined, 'engenheiro');
    expect(histIns.status).toBe(200);
    expect(histIns.corpo.versoes.length).toBeGreaterThanOrEqual(1);
    const insAtual = histIns.corpo.versoes.find((v: any) => v.status === 'ativa');
    expect(insAtual).toBeTruthy();
    // Gera versão nova e depois volta para a anterior.
    const salvo = await chamar('PUT', '/api/v1/motor/insumos',
      { insumos: { ...insAtual.insumos, dieselCentavosLitro: 999 } }, 'engenheiro');
    expect(salvo.status).toBe(201);
    const restaurado = await chamar('POST', `/api/v1/motor/insumos/${insAtual.id}/restaurar`, {}, 'engenheiro');
    expect(restaurado.status).toBe(201);
    expect(restaurado.corpo.versao).toBe(salvo.corpo.versao + 1);
    expect(restaurado.corpo.insumos.dieselCentavosLitro).toBe(insAtual.insumos.dieselCentavosLitro);
    const histDepois = await chamar('GET', '/api/v1/motor/insumos/historico', undefined, 'engenheiro');
    expect(histDepois.corpo.versoes.length).toBe(histIns.corpo.versoes.length + 2);

    const histTxt = await chamar('GET', '/api/v1/motor/textos/historico', undefined, 'engenheiro');
    expect(histTxt.status).toBe(200);
    const txtAtual = await chamar('GET', '/api/v1/motor/textos', undefined, 'engenheiro');
    const txtSalvo = await chamar('PUT', '/api/v1/motor/textos',
      { textos: { ...txtAtual.corpo.textos, garantia: 'Garantia de teste do histórico.' } }, 'engenheiro');
    expect(txtSalvo.status).toBe(201);
    const histTxt2 = await chamar('GET', '/api/v1/motor/textos/historico', undefined, 'engenheiro');
    const anterior = histTxt2.corpo.versoes.find((v: any) => v.versao === txtSalvo.corpo.versao - 1)
      ?? histTxt2.corpo.versoes.find((v: any) => v.status !== 'ativa');
    if (anterior) {
      const txtRestaurado = await chamar('POST', `/api/v1/motor/textos/${anterior.id}/restaurar`, {}, 'engenheiro');
      expect(txtRestaurado.status).toBe(201);
      expect(txtRestaurado.corpo.versao).toBe(txtSalvo.corpo.versao + 1);
    }
  });

  it('exportação geral do diretor não traz tabelas do motor', async () => {
    const r = await chamar('GET', '/api/v1/exportacao', undefined, 'diretor');
    expect(r.status).toBe(200);
    const tabelas = Object.keys(r.corpo.tabelas);
    expect(tabelas.some((t) => t.startsWith('motor_'))).toBe(false);
    expect(r.texto).not.toContain('preco_padrao_centavos');
  });

  it('aplicar na revisão atravessa só o resumo público; diretor baixa planilha com valor', async () => {
    const aplicada = await chamar('POST', `/api/v1/motor/orcamentos/${calculoId}/aplicar-revisao`,
      { revisao_id: revisaoId }, 'engenheiro');
    expect(aplicada.status).toBe(200);
    expect(aplicada.corpo.resumo).toContain('ESTRUTURA GERAL');
    expect(aplicada.corpo.resumo).not.toMatch(/faixa|composi|margem/i);

    // Rascunho aplicado ainda não aparece para o diretor (nem planilha).
    const antesPublicar = await chamar('GET', '/api/v1/obras/obra-motor/orcamento', undefined, 'diretor');
    expect(antesPublicar.corpo.variantes[0].revisoes).toHaveLength(0);
    expect(antesPublicar.corpo.variantes[0].tem_rascunho).toBe(true);
    expect((await chamar('GET', `/api/v1/orcamento/revisoes/${revisaoId}/planilha-valor.xlsx`,
      undefined, 'diretor')).status).toBe(403);
    expect((await chamar('POST', `/api/v1/orcamento/revisoes/${revisaoId}/publicar`,
      {}, 'engenheiro')).status).toBe(200);

    const orcamento = await chamar('GET', '/api/v1/obras/obra-motor/orcamento', undefined, 'diretor');
    const rev = orcamento.corpo.variantes[0].revisoes[0];
    expect(rev.valor_centavos).toBe(aplicada.corpo.total_centavos);
    expect(JSON.stringify(rev)).not.toMatch(/faixa|preco_padrao|motor_/i);
    expect(rev.condicoes).not.toContain('Frete embutido');
    expect(rev.resumo).not.toContain('Frete embutido');

    const xlsx = await chamar('GET', `/api/v1/orcamento/revisoes/${revisaoId}/planilha-valor.xlsx`, undefined, 'diretor');
    expect(xlsx.status).toBe(200);
    expect(xlsx.tipo).toContain('spreadsheetml');
    expect(xlsx.texto).toContain('Planilha do orçamento');
    expect(xlsx.texto).not.toMatch(/faixa|composi|margem/i);
    const pdf = await chamar('GET', `/api/v1/orcamento/revisoes/${revisaoId}/planilha-valor.pdf`, undefined, 'diretor');
    expect(pdf.status).toBe(200);
    expect(pdf.texto.startsWith('%PDF-')).toBe(true);
    // Planilha do diretor: diretor e engenheiro veem a publicada,
    // somente leitura, com seções numeradas e indicadores internos.
    for (const perfil of ['diretor', 'engenheiro']) {
      const pd = await chamar('GET', `/api/v1/orcamento/revisoes/${revisaoId}/planilha-diretor`, undefined, perfil);
      expect(pd.status).toBe(200);
      expect(pd.corpo.uso_interno).toBe(true);
      expect(pd.corpo.total_centavos).toBe(aplicada.corpo.total_centavos);
      expect(pd.corpo.cabecalho.cliente).toBeTruthy();
      expect(pd.corpo.cabecalho.revisao_rotulo).toBe('Rev. 00');
      expect(pd.corpo.secoes.length).toBeGreaterThan(0);
      expect(pd.corpo.secoes[0].numero).toBe(1);
      expect(pd.corpo.secoes[0].rs_m2_galpao_centavos).toBeGreaterThan(0);
      expect(pd.corpo.rs_m2_total_centavos).toBeGreaterThan(0);
      expect(pd.corpo.cabecalho.condicoes).not.toContain('Frete embutido');
      // Fronteira: nada de motor/memorial atravessa.
      expect(JSON.stringify(pd.corpo)).not.toMatch(
        /preco_base|acrescimo_transporte|acrescimo_montagem|faixa_|memoria|insumos|tabela_id|distancia/i);
    }
    expect((await chamar('GET', `/api/v1/orcamento/revisoes/${revisaoId}/planilha-diretor`,
      undefined, 'encarregado')).status).toBe(403);
    // Prévia impressa do cliente: diretor e engenheiro, sem interno.
    for (const perfil of ['diretor', 'engenheiro']) {
      const imp = await chamar('GET', `/api/v1/orcamento/revisoes/${revisaoId}/planilha-impressa`,
        undefined, perfil);
      expect(imp.status).toBe(200);
      expect(imp.tipo).toContain('text/html');
      expect(imp.texto).toContain('Planilha do orçamento');
      expect(imp.texto).toContain('/logo/renovar-logo-light.svg');
      expect(imp.texto).not.toMatch(/frete embutido|indicadores internos|memorial/i);
    }
    expect((await chamar('GET', `/api/v1/orcamento/revisoes/${revisaoId}/planilha-impressa`,
      undefined, 'encarregado')).status).toBe(403);
    // Motor/memorial continuam só do engenheiro.
    expect((await chamar('GET', `/api/v1/motor/orcamentos/${calculoId}/memorial`,
      undefined, 'diretor')).status).toBe(403);
    // Encarregado nem a planilha com valor baixa.
    expect((await chamar('GET', `/api/v1/orcamento/revisoes/${revisaoId}/planilha-valor.xlsx`, undefined, 'encarregado')).status).toBe(403);
  });
});


describe('item padrão adicionado pelo botão Adicionar (padrao:<codigo>:<ts>)', () => {
  it('entra no rateio de transporte/montagem como o item padrão vinculado', () => {
    const itens = embutirAcrescimoSimplificado([
      { secao: 'ADICIONAIS', codigo: 'padrao:baldrame_m3:123', descricao: 'Vigas baldrames (peças)',
        unidade: 'm3', quantidade: 2, preco_unit_centavos: 570000, total_centavos: 1140000, origem: 'manual' },
      { secao: 'ADICIONAIS', codigo: 'piso_m2', descricao: 'Piso', unidade: 'm2',
        quantidade: 100, preco_unit_centavos: 25000, total_centavos: 2500000, origem: 'tabela' },
    ] as any, 10000, 20000);
    expect(itens[0].acrescimo_transporte_unit_centavos).toBe(5000);
    expect(itens[0].acrescimo_montagem_unit_centavos).toBe(10000);
    expect(itens[0].total_centavos).toBe(1140000 + 30000);
    expect(itens[1].acrescimo_transporte_unit_centavos).toBe(0);
  });
});


describe('composição antiga normalizada na apresentação (17/12/2026)', () => {
  const itensAntigos = [
    { secao: 'ESTRUTURA GERAL', codigo: 'estrutura_m2', descricao: 'Esqueleto/estrutura pré-fabricada do galpão',
      unidade: 'm2', quantidade: 800, preco_unit_centavos: 31794, total_centavos: 25435200, origem: 'tabela' },
    { secao: 'FECHAMENTOS', codigo: 'fechamento_m2', descricao: 'Fechamento em alvenaria ou telha',
      unidade: 'm2', quantidade: 760, preco_unit_centavos: 26000, total_centavos: 19760000, origem: 'tabela' },
    { secao: 'ADICIONAIS', codigo: 'baldrame_m3', descricao: 'Vigas baldrames (peças)',
      unidade: 'm3', quantidade: 9.6, preco_unit_centavos: 604088, total_centavos: 5799245, origem: 'tabela' },
    { secao: 'ADICIONAIS', codigo: 'piso_m2', descricao: 'Piso estrutural 12 cm (30 ton, FCK 30)',
      unidade: 'm2', quantidade: 800, preco_unit_centavos: 25000, total_centavos: 20000000, origem: 'tabela' },
    { secao: 'ADICIONAIS', codigo: 'peca_m3', descricao: 'Tocos do baldrame T1 a T4 (4 un x 1,65 m)',
      unidade: 'm3', quantidade: 0.59, preco_unit_centavos: 604088, total_centavos: 356412, origem: 'tabela' },
    { secao: 'ADICIONAIS', codigo: 'peca_m3', descricao: 'Cálices dos tocos (4 un)',
      unidade: 'm3', quantidade: 1, preco_unit_centavos: 604088, total_centavos: 604088, origem: 'tabela' },
  ] as any[];

  it('baldrame/tocos/cálices sobem para FECHAMENTOS e nome corrige, sem mudar valores', () => {
    const norm = normalizarComposicao(itensAntigos);
    expect(norm.map((i) => [i.secao, i.descricao])).toEqual([
      ['ESTRUTURA GERAL', 'Esqueleto/estrutura pré-fabricada do galpão'],
      ['FECHAMENTOS', 'Fechamento em alvenaria de blocos de concreto ou placas de concreto'],
      ['FECHAMENTOS', 'Vigas baldrames (peças)'],
      ['FECHAMENTOS', 'Tocos do baldrame T1 a T4 (4 un x 1,65 m)'],
      ['FECHAMENTOS', 'Cálices dos tocos (4 un)'],
      ['ADICIONAIS', 'Piso estrutural 12 cm (30 ton, FCK 30)'],
    ]);
    expect(norm.reduce((soma, i) => soma + i.total_centavos, 0))
      .toBe(itensAntigos.reduce((soma, i) => soma + i.total_centavos, 0));
    // Itens públicos (diretor/impressa/Excel/PDF) já saem normalizados.
    const pub = itensPublicos(itensAntigos);
    expect(pub.find((i) => i.descricao.startsWith('Vigas baldrames'))?.secao).toBe('FECHAMENTOS');
    expect(pub.some((i) => i.descricao.includes('ou telha'))).toBe(false);
    // Resumo bate com a planilha normalizada.
    const resumo = resumoPublico(
      { itens: itensAntigos, secoes: [], total_centavos: 96423733, area_m2: 800, avisos: [], completo: true },
      'Com baldrame');
    expect(resumo).toContain('FECHAMENTOS: R$ 265.197,45');
    expect(resumo).toContain('ADICIONAIS: R$ 200.000,00');
  });

  it('sem fechamento, baldrame continua em adicionais', () => {
    const sem = itensAntigos.filter((i) => i.codigo !== 'fechamento_m2');
    const norm = normalizarComposicao(sem);
    expect(norm.find((i) => i.codigo === 'baldrame_m3')?.secao).toBe('ADICIONAIS');
  });

  it('Excel embute a logo oficial em tamanho visível', () => {
    const cab = {
      cliente: 'Cliente Exemplo', cidade: 'Porto Seguro', codigoObra: 'TESTE-001',
      variante: 'Com baldrame', revisaoRotulo: 'Rev. 00', dataEmissao: '2026-12-17T12:00:00.000Z',
      validadeDias: 15, largura: 20, comprimento: 40, peDireito: 6, areaM2: 800,
      prazoDias: 90, pagamento: 'a combinar', condicoes: '',
    };
    const xlsx = Buffer.from(gerarPlanilhaValorXlsx(cab, normalizarComposicao(itensAntigos))).toString('utf8');
    expect(xlsx).toContain('xl/media/logo-renovar.png');
    expect(xlsx).toContain('cx="1809750" cy="962025"');
    expect(xlsx).toContain('Fechamento em alvenaria de blocos de concreto ou placas de concreto');
    expect(xlsx).not.toContain('Fechamento em alvenaria ou telha');
    // Baldrame dentro da seção 2 (fechamentos), antes da seção 3.
    expect(xlsx.indexOf('2  FECHAMENTOS')).toBeLessThan(xlsx.indexOf('Vigas baldrames'));
    expect(xlsx.indexOf('Vigas baldrames')).toBeLessThan(xlsx.indexOf('3  ADICIONAIS'));
  });
});
