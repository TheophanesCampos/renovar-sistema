// Gerador PDF-1.4 da planilha com valor do cliente, compartilhando a
// base PDF de pdf-base.ts (curvas Q exatas, WinAnsi e xref) [R-01, F-27].
import { brl, ROTULO_UNIDADE, type ItemCalculado } from './motor-calculo';
import { LOGO_RENOVAR_CLARA_SVG } from './logo-renovar';
import { corPdf, escPdf, montarPdf, opsSvgLogo, winAnsi } from './pdf-base';
import {
  blocoFinal,
  CABECALHO_EMPRESA,
  dataBR,
  dataExtenso,
  descricaoItem,
  ESCURO,
  localDaObra,
  numBR,
  responsavelRotulo,
  secoesDe,
  specsDe,
  tituloSecao,
  validadeDataBR,
  valorPorExtenso,
  VERMELHO,
  type CabecalhoPlanilha,
} from './planilha-comum';

export function gerarPlanilhaValorPdf(cab: CabecalhoPlanilha, itens: ItemCalculado[]): Uint8Array {
  const X0 = 40;
  const LARG = 515;
  const XF = X0 + LARG;
  const COLS = [38, 212, 52, 34, 82, 97]; // item · descrição · qtd · un · preço · total
  const xs: number[] = [X0];
  for (const w of COLS) xs.push(xs[xs.length - 1] + w);
  const paginas: string[][] = [[]];
  let y = 800;
  const ops = (): string[] => paginas[paginas.length - 1];
  const largTexto = (s: string, tamanho: number, negrito = false): number => {
    let em = 0;
    for (const ch of winAnsi(s)) {
      if (/[0-9]/.test(ch)) em += 0.556;
      else if ('.,:;| '.includes(ch)) em += 0.278;
      else if (ch === 'R' || ch === '$') em += 0.667;
      else if (/[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/.test(ch)) em += 0.72;
      else em += 0.5;
    }
    return em * tamanho * (negrito ? 1.03 : 1);
  };
  const texto = (x: number, yy: number, tamanho: number, negrito: boolean, s: string, cor = '1C2128'): void => {
    ops().push(`${corPdf(cor)} rg BT /${negrito ? 'F2' : 'F1'} ${tamanho} Tf ${x.toFixed(1)} ${yy.toFixed(1)} Td (${escPdf(s)}) Tj ET`);
  };
  const textoDir = (xFim: number, yy: number, tamanho: number, negrito: boolean, s: string, cor = '1C2128'): void =>
    texto(xFim - largTexto(s, tamanho, negrito), yy, tamanho, negrito, s, cor);
  const retangulo = (x: number, yTopo: number, w: number, h: number, fill?: string, borda?: string): void => {
    if (fill) ops().push(`${corPdf(fill)} rg ${x.toFixed(1)} ${(yTopo - h).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
    if (borda) ops().push(`${corPdf(borda)} RG 0.6 w ${x.toFixed(1)} ${(yTopo - h).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re S`);
  };
  const linhaH = (x: number, yy: number, w: number, cor = 'E8ECF1', espessura = 0.6): void => {
    ops().push(`${corPdf(cor)} RG ${espessura} w ${x.toFixed(1)} ${yy.toFixed(1)} m ${(x + w).toFixed(1)} ${yy.toFixed(1)} l S`);
  };
  const quebrarTexto = (s: string, largura: number, tamanho: number, negrito = false): string[] => {
    const max = Math.max(8, Math.floor(largura / (tamanho * (negrito ? 0.58 : 0.53))));
    const linhas: string[] = [];
    let atual = '';
    for (const palavra of s.split(/\s+/)) {
      if (atual && (atual + ' ' + palavra).length > max) { linhas.push(atual); atual = palavra; }
      else atual = atual ? `${atual} ${palavra}` : palavra;
      while (atual.length > max) { linhas.push(atual.slice(0, max)); atual = atual.slice(max); }
    }
    if (atual) linhas.push(atual);
    return linhas.length ? linhas : [''];
  };
  const novaPagina = (): void => { paginas.push([]); y = 800; };
  const garantir = (altura: number): void => { if (y - altura < 52) novaPagina(); };

  // Cabeçalho: logo oficial + documento.
  ops().push(...opsSvgLogo(LOGO_RENOVAR_CLARA_SVG, X0, y - 62, 150));
  texto(X0 + 28, y - 76, 7.5, true, 'P R É - M O L D A D O S', '78828F');
  textoDir(XF, y - 16, 15, true, `Orçamento ${cab.codigoObra ?? ''}`.trim());
  textoDir(XF, y - 32, 9.5, false, `${cab.revisaoRotulo.replace('Rev.', 'Revisão')} · ${dataBR(cab.dataEmissao)}`, '454E5A');
  textoDir(XF, y - 46, 9.5, false, `Válido até ${validadeDataBR(cab)}`, '454E5A');
  CABECALHO_EMPRESA.forEach((linhaCab, i) =>
    textoDir(XF, y - 60 - i * 10, 7.5, false, linhaCab, '78828F'));
  y -= 92;
  retangulo(X0, y, LARG, 2.4, ESCURO);
  retangulo(X0, y, 92, 2.4, VERMELHO);
  y -= 16;

  // Cliente e obra.
  const meia = LARG / 2;
  retangulo(X0, y, LARG, 76, undefined, 'D7DDE5');
  ops().push(`${corPdf('E8ECF1')} RG 0.6 w ${X0 + meia} ${y} m ${X0 + meia} ${y - 76} l S`);
  texto(X0 + 12, y - 15, 8, true, 'CLIENTE', '78828F');
  texto(X0 + meia + 12, y - 15, 8, true, 'OBRA', '78828F');
  const clienteLinhas = quebrarTexto(cab.cliente, meia - 24, 12, true).slice(0, 2);
  clienteLinhas.forEach((l, i) => texto(X0 + 12, y - 31 - i * 13, 12, true, l));
  texto(X0 + meia + 12, y - 31, 12, true, 'Galpão pré-moldado');
  const contato = [cab.documentoRotulo, cab.telefone, cab.email]
    .map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');
  quebrarTexto(contato, meia - 24, 8.5).slice(0, 2)
    .forEach((l, i) => texto(X0 + 12, y - 47 - i * 10, 8.5, false, l, '454E5A'));
  quebrarTexto(`Local: ${localDaObra(cab)}`, meia - 24, 8.5).slice(0, 2)
    .forEach((l, i) => texto(X0 + meia + 12, y - 45 - i * 10, 8.5, false, l, '454E5A'));
  texto(X0 + meia + 12, y - 68, 8.5, false, `Variante: ${cab.variante}`, '454E5A');
  y -= 88;

  // Dados do galpão.
  const specs = specsDe(cab).slice(0, 5);
  if (specs.length) {
    const wSpec = LARG / specs.length;
    retangulo(X0, y, LARG, 40, 'F5F7FA', 'E8ECF1');
    specs.forEach((spec, i) => {
      if (i) ops().push(`${corPdf('E8ECF1')} RG 0.6 w ${X0 + i * wSpec} ${y} m ${X0 + i * wSpec} ${y - 40} l S`);
      texto(X0 + i * wSpec + 10, y - 15, 7.5, true, spec.rotulo.toUpperCase(), '78828F');
      texto(X0 + i * wSpec + 10, y - 31, spec.valor.length > 14 ? 9.5 : 11.5, true, spec.valor);
    });
    y -= 52;
  }

  texto(X0, y - 13, 14, true, 'Planilha do orçamento');
  y -= 24;
  const cabecalhoTabela = (): void => {
    ['ITEM', 'DESCRIÇÃO', 'QTD', 'UN', 'PREÇO UN. R$', 'TOTAL R$'].forEach((rotulo, i) => {
      if (i >= 2) textoDir(xs[i + 1] - 6, y - 10, 7.5, true, rotulo, '78828F');
      else texto(xs[i] + (i ? 6 : 0), y - 10, 7.5, true, rotulo, '78828F');
    });
    linhaH(X0, y - 15, LARG, ESCURO, 1.4);
    y -= 15;
  };
  cabecalhoTabela();

  const secoes = secoesDe(itens);
  secoes.forEach((secao, si) => {
    garantir(24 + 30);
    retangulo(X0, y, LARG, 24, ESCURO);
    texto(X0 + 10, y - 16, 10, true, `${si + 1}   ${tituloSecao(secao.nome).toUpperCase()}`, 'FFFFFF');
    textoDir(XF - 10, y - 16, 10, true, brl(secao.totalCentavos).replace('R$ ', ''), 'FFFFFF');
    y -= 24;
    secao.itens.forEach((item, ii) => {
      const d = descricaoItem(item);
      const titulo = quebrarTexto(d.titulo, COLS[1] - 12, 9.5, true);
      const detalhe = d.detalhe ? quebrarTexto(d.detalhe, COLS[1] - 12, 8) : [];
      const altura = Math.max(26, 10 + titulo.length * 11.5 + detalhe.length * 10);
      if (y - altura < 52) { novaPagina(); cabecalhoTabela(); }
      texto(xs[0], y - 16, 8.5, false, `${si + 1}.${ii + 1}`, '78828F');
      titulo.forEach((l, i) => texto(xs[1] + 6, y - 16 - i * 11.5, 9.5, true, l));
      detalhe.forEach((l, i) =>
        texto(xs[1] + 6, y - 16 - titulo.length * 11.5 - i * 10, 8, false, l, '78828F'));
      textoDir(xs[3] - 6, y - 16, 9, false, numBR(item.quantidade), '454E5A');
      texto(xs[3] + 4, y - 16, 9, false, ROTULO_UNIDADE[item.unidade], '454E5A');
      textoDir(xs[5] - 6, y - 16, 9, false, brl(item.preco_unit_centavos).replace('R$ ', ''), '454E5A');
      textoDir(XF - 6, y - 16, 9.5, true, brl(item.total_centavos).replace('R$ ', ''));
      y -= altura;
      linhaH(X0, y, LARG);
    });
    y -= 6;
  });

  // Resumo + total.
  const totalCentavos = itens.reduce((s, i) => s + i.total_centavos, 0);
  const alturaResumo = Math.max(30 + secoes.length * 17, 86);
  garantir(alturaResumo + 16);
  y -= 8;
  texto(X0, y - 12, 11.5, true, 'Resumo dos valores');
  let yResumo = y - 24;
  secoes.forEach((secao, i) => {
    texto(X0, yResumo - 10, 9.5, false, `${i + 1} · ${tituloSecao(secao.nome)}`, '454E5A');
    textoDir(X0 + 300, yResumo - 10, 9.5, true, brl(secao.totalCentavos));
    linhaH(X0, yResumo - 15, 300);
    yResumo -= 17;
  });
  const xTotal = X0 + 322;
  const wTotal = LARG - 322;
  retangulo(xTotal, y, wTotal, 86, ESCURO);
  texto(xTotal + 14, y - 20, 8, true, 'TOTAL DO ORÇAMENTO', 'AEB8C4');
  texto(xTotal + 14, y - 44, 19, true, brl(totalCentavos), 'FFFFFF');
  quebrarTexto(valorPorExtenso(totalCentavos), wTotal - 28, 8).slice(0, 3)
    .forEach((l, i) => texto(xTotal + 14, y - 58 - i * 10, 8, false, l, 'C3CAD4'));
  y -= alturaResumo + 14;

  // Condições, não inclui, garantia e demais textos.
  for (const linhaBloco of blocoFinal(cab)) {
    if (linhaBloco.titulo) {
      garantir(30);
      y -= 8;
      texto(X0, y - 12, 11.5, true, linhaBloco.texto.replace(/:$/, ''));
      y -= 20;
      continue;
    }
    const linhasTexto = quebrarTexto(linhaBloco.texto, LARG - 42, 9.5);
    garantir(linhasTexto.length * 12.5 + 3);
    texto(X0, y - 10, 9.5, false, linhaBloco.numero, '78828F');
    linhasTexto.forEach((l, i) => texto(X0 + 42, y - 10 - i * 12.5, 9.5, false, l, '454E5A'));
    y -= linhasTexto.length * 12.5 + 3;
  }
  garantir(120);
  y -= 18;
  texto(X0, y - 10, 9.5, false, dataExtenso(cab.dataEmissao), '454E5A');
  y -= 58;
  linhaH(X0, y, meia - 22, '1C2128', 1);
  linhaH(X0 + meia + 22, y, meia - 22, '1C2128', 1);
  texto(X0, y - 14, 9.5, true, 'Renovar Pré-moldados');
  quebrarTexto(responsavelRotulo(cab), meia - 30, 8.5).slice(0, 2)
    .forEach((l, i) => texto(X0, y - 27 - i * 10, 8.5, false, l, '78828F'));
  texto(X0 + meia + 22, y - 14, 9.5, true, cab.cliente);
  texto(X0 + meia + 22, y - 27, 8.5, false, 'Aceite do cliente · assinatura e data', '78828F');

  // Rodapé com página em todas as folhas.
  paginas.forEach((pagina, i) => {
    const rodape = (x: number, s: string, direita = false): void => {
      const xx = direita ? x - largTexto(s, 7.5) : x;
      pagina.push(`${corPdf('78828F')} rg BT /F1 7.5 Tf ${xx.toFixed(1)} 34 Td (${escPdf(s)}) Tj ET`);
    };
    pagina.push(`${corPdf('E8ECF1')} RG 0.6 w ${X0} 44 m ${XF} 44 l S`);
    rodape(X0, 'Renovar Pré-moldados · Eunápolis/BA');
    rodape(XF, `Orçamento ${cab.codigoObra ?? ''} · ${cab.revisaoRotulo} · Página ${i + 1} de ${paginas.length}`, true);
  });

  return montarPdf(paginas);
}
