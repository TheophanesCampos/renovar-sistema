// Memorial de cálculo interno em PDF (Fatia C — exclusivo engenheiro/dev).
// Inclui logotipo oficial Renovar, desenhos vetoriais (planta baixa + corte
// do pórtico vindos de public/previa/desenho.js), indicadores R$/m², tabela
// interna completa (base + transporte + montagem + faixas + memória) e
// memória de transporte/equipe/fórmulas.
import { resumoDaFicha, svgPlanta, svgPortico } from '../public/previa/desenho.js';
import { brl, ROTULO_UNIDADE, type ItemCalculado, type ResultadoDistancia } from './motor-calculo';
import { corPdf, escPdf, montarPdf, opsSvgLogo } from './pdf-base';
import {
  CABECALHO_EMPRESA,
  dataBR,
  ESCURO,
  numBR,
  secoesDe,
  tituloSecao,
  VERMELHO,
  type CabecalhoPlanilha,
} from './planilha-comum';
import { desenharSvgNoPdf, LOGO_RENOVAR_SVG } from './resumo-pdf';

export interface DadosMemorialDoc {
  cab: CabecalhoPlanilha;
  dadosFicha: Record<string, unknown>;
  tabelaNome: string | null;
  tabelaVersao: number | null;
  quantitativoOrigem: string | null;
  itens: ItemCalculado[];
  totalCentavos: number;
  areaM2: number | null;
  distanciaEntrada?: {
    distanciaKm?: number | null;
    pesoPecasT?: number | null;
    pessoasEquipe?: number | null;
    diasMontagem?: number | null;
    noitesFora?: number | null;
    jaInclusoCentavos?: number | null;
  } | null;
  distancia: ResultadoDistancia | null;
  insumos?: {
    capacidadeCaminhaoT?: number;
    aproveitamentoCargaPct?: number;
    pesoTelhaKgM2?: number;
  } | null;
  coberturaM2?: number | null;
  avisos: string[];
}

const W = 595;
const H = 842;
const M = 36;
const LARG = W - 2 * M;

const largTexto = (s: string, tam: number, negrito = false): number =>
  s.length * tam * (negrito ? 0.54 : 0.49);

function quebrar(texto: string, tam: number, maxLarg: number, negrito = false): string[] {
  const palavras = String(texto ?? '').trim().split(/\s+/).filter(Boolean);
  if (!palavras.length) return [];
  const linhas: string[] = [];
  let atual = '';
  for (const p of palavras) {
    const teste = atual ? `${atual} ${p}` : p;
    if (largTexto(teste, tam, negrito) <= maxLarg || !atual) {
      atual = teste;
    } else {
      linhas.push(atual);
      atual = p;
    }
  }
  if (atual) linhas.push(atual);
  return linhas;
}

export function gerarMemorialPdf(d: DadosMemorialDoc): Uint8Array {
  const paginas: string[][] = [];
  let ops: string[] = [];
  let y = H - M;

  const txt = (x: number, yy: number, tam: number, fonte: 'F1' | 'F2', s: string, cor = ESCURO) => {
    ops.push(`${corPdf(cor)} rg BT /${fonte} ${tam} Tf ${x.toFixed(1)} ${yy.toFixed(1)} Td (${escPdf(s)}) Tj ET`);
  };
  const txtDir = (xDir: number, yy: number, tam: number, fonte: 'F1' | 'F2', s: string, cor = ESCURO) => {
    const w = largTexto(s, tam, fonte === 'F2');
    txt(xDir - w, yy, tam, fonte, s, cor);
  };
  const rect = (x: number, yy: number, w: number, h: number, fill?: string, stroke?: string) => {
    if (fill) ops.push(`${corPdf(fill)} rg ${x.toFixed(1)} ${yy.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
    if (stroke) ops.push(`${corPdf(stroke)} RG 0.6 w ${x.toFixed(1)} ${yy.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re S`);
  };
  const linhaH = (x1: number, x2: number, yy: number, cor = 'DDE1E8', esp = 0.6) => {
    ops.push(`${corPdf(cor)} RG ${esp} w ${x1.toFixed(1)} ${yy.toFixed(1)} m ${x2.toFixed(1)} ${yy.toFixed(1)} l S`);
  };

  const novaPagina = (primeira = false) => {
    if (ops.length) paginas.push(ops);
    ops = [];
    if (primeira) {
      // Cabeçalho grafite oficial + logotipo Renovar
      rect(0, H - 82, W, 82, ESCURO);
      rect(0, H - 86, W, 4, VERMELHO);
      ops.push(...opsSvgLogo(LOGO_RENOVAR_SVG, M, H - 72, 108));
      txt(M + 122, H - 30, 14, 'F2', 'MEMORIAL DE CALCULO — ENGENHARIA', 'FFFFFF');
      txt(M + 122, H - 46, 8.5, 'F1', 'Documento interno de conferencia (nao enviar ao cliente)', 'CBD2DA');
      txt(M + 122, H - 60, 8, 'F1', CABECALHO_EMPRESA[0] + ' · ' + CABECALHO_EMPRESA[2], '9AA3B2');
      txtDir(W - M, H - 30, 9.5, 'F2', d.cab.revisaoRotulo, 'FFFFFF');
      txtDir(W - M, H - 44, 8, 'F1', dataBR(d.cab.dataEmissao), 'CBD2DA');
      y = H - 102;
    } else {
      rect(0, H - 34, W, 34, ESCURO);
      txt(M, H - 22, 9.5, 'F2', `MEMORIAL DE CALCULO · ${d.cab.codigoObra ?? ''} ${d.cab.cliente} · ${d.cab.variante}`, 'FFFFFF');
      txtDir(W - M, H - 22, 8.5, 'F1', d.cab.revisaoRotulo, 'CBD2DA');
      y = H - 52;
    }
  };

  const garantir = (altura: number) => {
    if (y - altura < 44) novaPagina(false);
  };

  novaPagina(true);

  // 1. Dados da obra e resumo de indicadores
  const prazoTxt = d.cab.prazoACombinar ? 'A combinar' : (d.cab.prazoDias ? `${d.cab.prazoDias} dias` : '—');
  rect(M, y - 54, LARG, 54, 'F7F9FB', 'DDE1E8');
  txt(M + 10, y - 16, 10, 'F2', `${d.cab.codigoObra ?? 'Sem código'} · ${d.cab.cliente} (${d.cab.cidade})`, ESCURO);
  txt(M + 10, y - 31, 8.5, 'F1', `Variante: ${d.cab.variante} · Tabela: ${d.tabelaNome ? `${d.tabelaNome} v${d.tabelaVersao ?? 1}` : '—'} · Origem: ${d.quantitativoOrigem ?? '—'}`, '4F5866');
  const pesoT = d.distanciaEntrada?.pesoPecasT ?? d.distancia?.pesoPecasT ?? null;
  txt(M + 10, y - 45, 8.5, 'F1', `Área: ${d.areaM2 ? `${numBR(d.areaM2)} m²` : '—'} · Peso peças: ${pesoT ? `${numBR(pesoT, 1)} t` : '—'} · Prazo: ${prazoTxt} · Total: ${brl(d.totalCentavos)} (${d.areaM2 ? `${brl(Math.round(d.totalCentavos / d.areaM2))}/m²` : '—'})`, ESCURO);
  y -= 68;

  // 2. Desenhos técnicos (Planta baixa + Corte do pórtico) da fonte única desenho.js
  try {
    const resumoGeo = resumoDaFicha(d.dadosFicha);
    if (resumoGeo && resumoGeo.largura && resumoGeo.comprimento) {
      const boxH = 152;
      garantir(boxH + 22);
      txt(M, y, 10, 'F2', '1. GEOMETRIA DO GALPAO (PLANTA BAIXA E CORTE DO PORTICO)', ESCURO);
      y -= 10;
      const gap = 10;
      const boxW = (LARG - gap) / 2;
      const svgP = svgPlanta(d.dadosFicha);
      const svgC = svgPortico(d.dadosFicha);
      if (svgP) desenharSvgNoPdf(ops, svgP, { x: M, y: y - boxH, w: boxW, h: boxH }, (xx, yy, tt, ff, ss) => txt(xx, yy, tt, ff, ss), largTexto);
      if (svgC) desenharSvgNoPdf(ops, svgC, { x: M + boxW + gap, y: y - boxH, w: boxW, h: boxH }, (xx, yy, tt, ff, ss) => txt(xx, yy, tt, ff, ss), largTexto);
      y -= boxH + 18;
    }
  } catch { /* se ficha não tiver geometria completa, segue sem desenho */ }

  // 3. Resumo por seção (R$/m²)
  const secoes = secoesDe(d.itens);
  garantir(28 + secoes.length * 16 + 22);
  txt(M, y, 10, 'F2', '2. RESUMO POR SECAO (INDICADORES INTERNOS R$/m2)', ESCURO);
  y -= 14;
  rect(M, y - 16, LARG, 16, ESCURO);
  txt(M + 6, y - 11.5, 8, 'F2', 'SECAO', 'FFFFFF');
  txtDir(M + LARG - 110, y - 11.5, 8, 'F2', 'R$/m2 GALPAO', 'FFFFFF');
  txtDir(M + LARG - 6, y - 11.5, 8, 'F2', 'SUBTOTAL', 'FFFFFF');
  y -= 16;
  secoes.forEach((s, idx) => {
    rect(M, y - 15, LARG, 15, idx % 2 === 0 ? 'FFFFFF' : 'F7F9FB', 'EEF1F5');
    txt(M + 6, y - 11, 8.5, 'F2', `${idx + 1}. ${tituloSecao(s.nome)}`, ESCURO);
    txtDir(M + LARG - 110, y - 11, 8.5, 'F1', d.areaM2 ? `${brl(Math.round(s.totalCentavos / d.areaM2))}/m²` : '—', '4F5866');
    txtDir(M + LARG - 6, y - 11, 8.5, 'F2', brl(s.totalCentavos), ESCURO);
    y -= 15;
  });
  rect(M, y - 18, LARG, 18, 'EEF1F5', 'DDE1E8');
  txt(M + 6, y - 13, 9, 'F2', 'TOTAL GERAL DO ORCAMENTO', ESCURO);
  txtDir(M + LARG - 110, y - 13, 9, 'F2', d.areaM2 ? `${brl(Math.round(d.totalCentavos / d.areaM2))}/m²` : '—', VERMELHO);
  txtDir(M + LARG - 6, y - 13, 9.5, 'F2', brl(d.totalCentavos), ESCURO);
  y -= 30;

  // 4. Itens detalhados (composição interna: base + transp + mont + faixas + memória)
  garantir(40);
  txt(M, y, 10, 'F2', '3. MEMORIA DETALHADA DOS ITENS (BASE + TRANSPORTE + MONTAGEM)', ESCURO);
  y -= 14;

  const colX = {
    desc: M + 4,
    qtd: M + 240,
    un: M + 266,
    base: M + 324,
    acresc: M + 382,
    fin: M + 444,
    tot: M + LARG - 4,
  };

  secoes.forEach((sec, sIdx) => {
    garantir(36);
    rect(M, y - 16, LARG, 16, ESCURO);
    txt(M + 6, y - 11.5, 8.5, 'F2', `${sIdx + 1}. ${sec.nome.toUpperCase()}`, 'FFFFFF');
    txtDir(colX.tot, y - 11.5, 8.5, 'F2', brl(sec.totalCentavos), 'FFFFFF');
    y -= 16;

    rect(M, y - 14, LARG, 14, 'F3F6FA', 'DDE1E8');
    txt(colX.desc, y - 10, 7.2, 'F2', 'ITEM / MEMORIA', '4F5866');
    txtDir(colX.qtd, y - 10, 7.2, 'F2', 'QTD', '4F5866');
    txt(colX.un - 14, y - 10, 7.2, 'F2', 'UN', '4F5866');
    txtDir(colX.base, y - 10, 7.2, 'F2', 'BASE UN.', '4F5866');
    txtDir(colX.acresc, y - 10, 7.2, 'F2', 'TR+MT UN.', '4F5866');
    txtDir(colX.fin, y - 10, 7.2, 'F2', 'FINAL UN.', '4F5866');
    txtDir(colX.tot, y - 10, 7.2, 'F2', 'TOTAL', '4F5866');
    y -= 14;

    for (const item of sec.itens) {
      const descLinhas = quebrar(item.descricao, 8, 195, true);
      const extraPartes: string[] = [];
      if (item.faixa_min_centavos != null && item.faixa_max_centavos != null) {
        extraPartes.push(`Faixa tabela: ${brl(item.faixa_min_centavos)} a ${brl(item.faixa_max_centavos)}`);
      }
      if (item.memoria) extraPartes.push(item.memoria);
      const extraLinhas = extraPartes.length ? quebrar(extraPartes.join(' · '), 6.8, 300) : [];
      const rowH = Math.max(16, descLinhas.length * 10 + extraLinhas.length * 8.5 + 6);
      garantir(rowH + 4);
      linhaH(M, M + LARG, y - rowH, 'EEF1F5');

      let ty = y - 10;
      for (const dl of descLinhas) {
        txt(colX.desc, ty, 8, 'F2', dl, ESCURO);
        ty -= 10;
      }
      for (const el of extraLinhas) {
        txt(colX.desc, ty, 6.8, 'F1', el, '5B6470');
        ty -= 8.5;
      }
      const baseUn = item.preco_base_unit_centavos ?? item.preco_unit_centavos;
      const acrescUn = (item.acrescimo_transporte_unit_centavos ?? 0) + (item.acrescimo_montagem_unit_centavos ?? 0);
      txtDir(colX.qtd, y - 10, 8, 'F1', numBR(item.quantidade), ESCURO);
      txt(colX.un - 14, y - 10, 7.5, 'F1', ROTULO_UNIDADE[item.unidade] ?? item.unidade, '4F5866');
      txtDir(colX.base, y - 10, 8, 'F1', numBR(baseUn / 100), ESCURO);
      txtDir(colX.acresc, y - 10, 8, 'F1', acrescUn ? numBR(acrescUn / 100) : '—', '4F5866');
      txtDir(colX.fin, y - 10, 8, 'F2', numBR(item.preco_unit_centavos / 100), ESCURO);
      txtDir(colX.tot, y - 10, 8, 'F2', numBR(item.total_centavos / 100), ESCURO);
      y -= rowH;
    }
    y -= 8;
  });

  // 5. Transporte, viagens e equipe
  if (d.distancia) {
    const linhasDist = [
      `Distancia: ${numBR(d.distanciaEntrada?.distanciaKm ?? 0, 1)} km · Peso pecas: ${numBR(d.distancia.pesoPecasT, 1)} t · Viagens de caminhao: ${d.distancia.viagensCaminhao} (formula: ceil(peso / capacidade util))`,
      `Custo por viagem: ${brl(d.distancia.custoPorViagemCentavos)} · Transporte total: ${brl(d.distancia.transporteCentavos)} · Equipe de montagem: ${brl(d.distancia.equipeCentavos)}${d.distancia.segurancaCentavos ? ` · Seguranca: ${brl(d.distancia.segurancaCentavos)}` : ''}`,
      `Bruto (${brl(d.distancia.brutoCentavos)}) - Ja incluso (${brl(d.distancia.jaInclusoCentavos)}) = Acrescimo liquido de distancia: ${brl(d.distancia.acrescimoCentavos)}`,
    ];
    if (d.coberturaM2 && d.insumos?.pesoTelhaKgM2) {
      linhasDist.push(`Peso estimado das telhas: ${numBR(d.coberturaM2)} m² x ${numBR(d.insumos.pesoTelhaKgM2, 1)} kg/m² = ${numBR((d.coberturaM2 * d.insumos.pesoTelhaKgM2) / 1000, 2)} t`);
    }
    const blocoH = 22 + linhasDist.length * 13;
    garantir(blocoH + 10);
    txt(M, y, 10, 'F2', '4. TRANSPORTE, VIAGENS E EQUIPE DE MONTAGEM', ESCURO);
    y -= 10;
    rect(M, y - (linhasDist.length * 13 + 10), LARG, linhasDist.length * 13 + 10, 'F7F9FB', 'DDE1E8');
    let ly = y - 14;
    for (const ld of linhasDist) {
      txt(M + 8, ly, 8, 'F1', ld, ESCURO);
      ly -= 13;
    }
    y -= linhasDist.length * 13 + 22;
  }

  // 6. Avisos e conferências
  if (d.avisos.length) {
    garantir(30);
    txt(M, y, 10, 'F2', '5. AVISOS E CONFERENCIAS', ESCURO);
    y -= 12;
    for (const av of d.avisos) {
      const ls = quebrar(`- ${av}`, 8, LARG - 12);
      garantir(ls.length * 11 + 4);
      for (const l of ls) {
        txt(M + 6, y, 8, 'F1', l, '4F5866');
        y -= 11;
      }
    }
  }

  if (ops.length) paginas.push(ops);
  return montarPdf(paginas);
}
