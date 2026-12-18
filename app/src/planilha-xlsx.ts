// Gerador XLSX (OOXML mínimo + ZIP stored, sem dependência) da planilha
// com valor do cliente.
import { ROTULO_UNIDADE, type ItemCalculado } from './motor-calculo';
import { LOGO_RENOVAR_CLARA_PNG_B64 } from './logo-renovar';
import {
  blocoFinal,
  CABECALHO_EMPRESA,
  CONTRATADO,
  dataBR,
  dataExtenso,
  descricaoItem,
  ESCURO,
  localDaObra,
  responsavelRotulo,
  secoesDe,
  specsDe,
  tituloSecao,
  validadeDataBR,
  valorPorExtenso,
  VERMELHO,
  type CabecalhoPlanilha,
} from './planilha-comum';

const CRC_TABELA = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(dados: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of dados) c = CRC_TABELA[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zipStored(arquivos: { nome: string; dados: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const partes: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const a of arquivos) {
    const nome = enc.encode(a.nome);
    const crc = crc32(a.dados);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, a.dados.length, true);
    local.setUint32(22, a.dados.length, true);
    local.setUint16(26, nome.length, true);
    partes.push(new Uint8Array(local.buffer), nome, a.dados);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, a.dados.length, true);
    cen.setUint32(24, a.dados.length, true);
    cen.setUint16(28, nome.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), nome);
    offset += 30 + nome.length + a.dados.length;
  }
  const centralTam = central.reduce((s, p) => s + p.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, arquivos.length, true);
  fim.setUint16(10, arquivos.length, true);
  fim.setUint32(12, centralTam, true);
  fim.setUint32(16, offset, true);
  const tudo = [...partes, ...central, new Uint8Array(fim.buffer)];
  const saida = new Uint8Array(tudo.reduce((s, p) => s + p.length, 0));
  let pos = 0;
  for (const p of tudo) { saida.set(p, pos); pos += p.length; }
  return saida;
}

export const escXml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const bytesDeB64 = (b64: string): Uint8Array =>
  Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// Estilos do mockup: grafite/vermelho da Renovar, fundo claro nos specs.
const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="9">
<font><sz val="11"/><name val="Calibri"/><color rgb="FF1C2128"/></font>
<font><b/><sz val="16"/><name val="Calibri"/><color rgb="FF1C2128"/></font>
<font><b/><sz val="11"/><name val="Calibri"/><color rgb="FF1C2128"/></font>
<font><b/><sz val="9"/><name val="Calibri"/><color rgb="FF78828F"/></font>
<font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
<font><b/><sz val="14"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
<font><sz val="10"/><name val="Calibri"/><color rgb="FF454E5A"/></font>
<font><b/><sz val="13"/><name val="Calibri"/><color rgb="FF1C2128"/></font>
<font><sz val="9"/><name val="Calibri"/><color rgb="FF78828F"/></font>
</fonts>
<fills count="5">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF${ESCURO}"/><bgColor rgb="FF${ESCURO}"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF${VERMELHO}"/><bgColor rgb="FF${VERMELHO}"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF5F7FA"/><bgColor rgb="FFF5F7FA"/></patternFill></fill>
</fills>
<borders count="4"><border/>
<border><left style="thin"><color rgb="FFD7DDE5"/></left><right style="thin"><color rgb="FFD7DDE5"/></right><top style="thin"><color rgb="FFD7DDE5"/></top><bottom style="thin"><color rgb="FFD7DDE5"/></bottom></border>
<border><bottom style="thin"><color rgb="FFE8ECF1"/></bottom></border>
<border><top style="medium"><color rgb="FF1C2128"/></top></border>
</borders>
<numFmts count="2">
<numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00"/>
<numFmt numFmtId="165" formatCode="0.00"/>
</numFmts>
<cellXfs count="22">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" applyFont="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" applyFont="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" applyFont="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="4" fillId="2" borderId="0" applyFont="1" applyFill="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="2" applyFont="1" applyBorder="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="2" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="6" fillId="0" borderId="2" applyNumberFormat="1" applyFont="1" applyBorder="1"><alignment vertical="center"/></xf>
<xf numFmtId="164" fontId="2" fillId="0" borderId="2" applyNumberFormat="1" applyFont="1" applyBorder="1"><alignment vertical="center"/></xf>
<xf numFmtId="165" fontId="6" fillId="0" borderId="2" applyNumberFormat="1" applyFont="1" applyBorder="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="6" fillId="0" borderId="0" applyFont="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="6" fillId="0" borderId="2" applyFont="1" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="4" fillId="2" borderId="0" applyFont="1" applyFill="1"><alignment vertical="center"/></xf>
<xf numFmtId="164" fontId="5" fillId="2" borderId="0" applyNumberFormat="1" applyFont="1" applyFill="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="4" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="7" fillId="4" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="0" applyFill="1"/>
<xf numFmtId="0" fontId="0" fillId="2" borderId="0" applyFill="1"/>
<xf numFmtId="164" fontId="4" fillId="2" borderId="0" applyNumberFormat="1" applyFont="1" applyFill="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="3" applyFont="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="7" fillId="0" borderId="0" applyFont="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="8" fillId="0" borderId="0" applyFont="1"><alignment vertical="center"/></xf>
</cellXfs>
</styleSheet>`;

type Celula = { v?: string | number; s?: number; f?: string };
interface LinhaXlsx { celulas: Celula[]; mesclas?: string[]; altura?: number }
const alturaTexto = (texto: string, charsPorLinha: number, base = 15): number =>
  Math.max(base, Math.ceil(texto.length / charsPorLinha) * 14);

export function gerarPlanilhaValorXlsx(cab: CabecalhoPlanilha, itens: ItemCalculado[]): Uint8Array {
  const linhas: LinhaXlsx[] = [];
  const add = (celulas: Celula[], mesclas: string[] = [], altura?: number): number => {
    linhas.push({ celulas, mesclas, altura });
    return linhas.length;
  };
  const mescla = (de: string, ate: string): string[] =>
    [`${de}${linhas.length + 1}:${ate}${linhas.length + 1}`];
  const vazia = (altura = 8): void => { add([], [], altura); };

  // Cabeçalho: logo oficial (imagem ancorada em A1) + dados do documento.
  add([{ v: '', s: 0 }, { v: '', s: 0 }, { v: '', s: 0 },
    { v: `Orçamento ${cab.codigoObra ?? ''}`.trim(), s: 1 }], mescla('D', 'F'), 34);
  add([{ v: '', s: 0 }, { v: '', s: 0 }, { v: '', s: 0 },
    { v: `${cab.revisaoRotulo.replace('Rev.', 'Revisão')} · ${dataBR(cab.dataEmissao)}`, s: 10 }], mescla('D', 'F'), 20);
  add([{ v: '', s: 0 }, { v: '', s: 0 }, { v: '', s: 0 },
    { v: `Válido até ${validadeDataBR(cab)}`, s: 2 }], mescla('D', 'F'), 20);
  add([{ v: 'P R É - M O L D A D O S', s: 21 }], mescla('A', 'C'), 14);
  add([{ v: `${CABECALHO_EMPRESA[0]} · ${CABECALHO_EMPRESA[1]}`, s: 21 }], mescla('A', 'F'), 14);
  add([{ v: `${CABECALHO_EMPRESA[2]} · ${CABECALHO_EMPRESA[3]}`, s: 21 }], mescla('A', 'F'), 14);
  add([{ v: '', s: 16 }, { v: '', s: 17 }, { v: '', s: 17 },
    { v: '', s: 17 }, { v: '', s: 17 }, { v: '', s: 17 }], [], 5);
  vazia(10);

  // Cliente e obra lado a lado.
  add([{ v: 'CLIENTE', s: 3 }, { v: '', s: 3 }, { v: '', s: 3 },
    { v: 'OBRA', s: 3 }, { v: '', s: 3 }, { v: '', s: 3 }],
  [...mescla('A', 'C'), ...mescla('D', 'F')], 16);
  add([{ v: cab.cliente, s: 20 }, { v: '', s: 0 }, { v: '', s: 0 },
    { v: 'Galpão pré-moldado', s: 20 }, { v: '', s: 0 }, { v: '', s: 0 }],
  [...mescla('A', 'C'), ...mescla('D', 'F')], 20);
  const contato = [cab.telefone, cab.email].map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');
  add([{ v: [cab.documentoRotulo, contato].filter(Boolean).join(' · '), s: 10 }, { v: '', s: 0 }, { v: '', s: 0 },
    { v: `Local: ${localDaObra(cab)}`, s: 10 }, { v: '', s: 0 }, { v: '', s: 0 }],
  [...mescla('A', 'C'), ...mescla('D', 'F')],
  Math.max(16, alturaTexto(`Local: ${localDaObra(cab)}`, 48, 16)));
  add([{ v: `Contratado: ${CONTRATADO}`, s: 10 }, { v: '', s: 0 }, { v: '', s: 0 },
    { v: `Variante: ${cab.variante}`, s: 10 }, { v: '', s: 0 }, { v: '', s: 0 }],
  [...mescla('A', 'C'), ...mescla('D', 'F')], 16);
  vazia(8);

  // Dados do galpão.
  const specs = specsDe(cab).slice(0, 6);
  if (specs.length) {
    const faixa = specs.map((s) => `${s.rotulo}: ${s.valor}`).join('   ·   ');
    add([{ v: faixa, s: 15 }, { v: '', s: 15 }, { v: '', s: 15 },
      { v: '', s: 15 }, { v: '', s: 15 }, { v: '', s: 15 }],
    mescla('A', 'F'), alturaTexto(faixa, 92, 24));
    vazia(8);
  }

  add([{ v: 'Planilha do orçamento', s: 1 }], mescla('A', 'F'), 24);
  add([
    { v: 'ITEM', s: 5 }, { v: 'DESCRIÇÃO', s: 5 }, { v: 'QTD', s: 5 },
    { v: 'UN', s: 5 }, { v: 'PREÇO UN.', s: 5 }, { v: 'TOTAL', s: 5 },
  ], [], 18);

  const secoes = secoesDe(itens);
  const linhasSecao: number[] = [];
  secoes.forEach((secao, si) => {
    const rSecao = add([
      { v: `${si + 1}  ${tituloSecao(secao.nome).toUpperCase()}`, s: 4 },
      { v: '', s: 4 }, { v: '', s: 4 }, { v: '', s: 4 }, { v: '', s: 4 },
      { v: secao.totalCentavos / 100, s: 18 },
    ], mescla('A', 'E'), 22);
    linhasSecao.push(rSecao);
    const primeira = linhas.length + 1;
    secao.itens.forEach((item, ii) => {
      const r = linhas.length + 1;
      const d = descricaoItem(item);
      const descricao = d.detalhe ? `${d.titulo}\n${d.detalhe}` : d.titulo;
      const totalExato = Math.round(item.quantidade * item.preco_unit_centavos) === item.total_centavos;
      add([
        { v: `${si + 1}.${ii + 1}`, s: 11 },
        { v: descricao, s: 6 },
        { v: item.quantidade, s: 9 },
        { v: ROTULO_UNIDADE[item.unidade], s: 11 },
        { v: item.preco_unit_centavos / 100, s: 7 },
        totalExato
          ? { v: item.total_centavos / 100, s: 8, f: `C${r}*E${r}` }
          : { v: item.total_centavos / 100, s: 8 },
      ], [], alturaTexto(descricao, 52, 22));
    });
    const ultima = linhas.length;
    if (ultima >= primeira) {
      linhas[rSecao - 1].celulas[5].f = `SUM(F${primeira}:F${ultima})`;
    }
  });
  vazia(10);

  // Resumo dos valores + total por extenso.
  add([{ v: 'Resumo dos valores', s: 20 }], mescla('A', 'F'), 20);
  const primeiraResumo = linhas.length + 1;
  secoes.forEach((secao, i) => {
    add([
      { v: `${i + 1} · ${tituloSecao(secao.nome)}`, s: 6 },
      { v: '', s: 6 }, { v: '', s: 6 }, { v: '', s: 6 }, { v: '', s: 6 },
      { v: secao.totalCentavos / 100, s: 8, f: `F${linhasSecao[i]}` },
    ], mescla('A', 'E'), 18);
  });
  const ultimaResumo = linhas.length;
  const totalCentavos = itens.reduce((s, i) => s + i.total_centavos, 0);
  add([
    { v: 'TOTAL DO ORÇAMENTO', s: 12 }, { v: '', s: 12 }, { v: '', s: 12 },
    { v: '', s: 12 }, { v: '', s: 12 },
    secoes.length > 0
      ? { v: totalCentavos / 100, s: 13, f: `SUM(F${primeiraResumo}:F${ultimaResumo})` }
      : { v: totalCentavos / 100, s: 13 },
  ], mescla('A', 'E'), 28);
  add([{ v: valorPorExtenso(totalCentavos), s: 10 }], mescla('A', 'F'),
    alturaTexto(valorPorExtenso(totalCentavos), 95, 16));
  vazia(10);

  // Condições, não inclui, garantia e demais textos da biblioteca.
  for (const linhaBloco of blocoFinal(cab)) {
    if (linhaBloco.titulo) vazia(6);
    add([
      { v: linhaBloco.numero, s: linhaBloco.titulo ? 2 : 10 },
      { v: linhaBloco.texto, s: linhaBloco.titulo ? 20 : 10 },
    ], mescla('B', 'F'), linhaBloco.titulo ? 20 : alturaTexto(linhaBloco.texto, 88));
  }
  vazia(14);
  add([{ v: dataExtenso(cab.dataEmissao), s: 10 }], mescla('A', 'F'), 16);
  vazia(26);
  add([
    { v: 'Renovar Pré-moldados', s: 19 }, { v: '', s: 19 }, { v: '', s: 19 },
    { v: cab.cliente, s: 19 }, { v: '', s: 19 }, { v: '', s: 19 },
  ], [...mescla('A', 'C'), ...mescla('D', 'F')], 18);
  add([
    { v: responsavelRotulo(cab), s: 10 }, { v: '', s: 0 }, { v: '', s: 0 },
    { v: 'Aceite do cliente · assinatura e data', s: 10 }, { v: '', s: 0 }, { v: '', s: 0 },
  ], [...mescla('A', 'C'), ...mescla('D', 'F')], 16);
  vazia(10);
  add([{ v: `Renovar Pré-moldados · Eunápolis/BA · Orçamento ${cab.codigoObra ?? ''} · ${cab.revisaoRotulo}`, s: 21 }],
    mescla('A', 'F'), 14);

  const mesclar = linhas.flatMap((l) => l.mesclas ?? []);
  const sheetRows = linhas.map((linha, ri) => {
    const cells = linha.celulas.map((c, ci) => {
      if ((c.v === '' || c.v == null) && c.s == null) return '';
      const ref = `${String.fromCharCode(65 + ci)}${ri + 1}`;
      const s = c.s != null ? ` s="${c.s}"` : '';
      if (c.f) return `<c r="${ref}"${s}><f>${escXml(c.f)}</f><v>${c.v}</v></c>`;
      if (typeof c.v === 'number') return `<c r="${ref}"${s}><v>${c.v}</v></c>`;
      return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escXml(String(c.v))}</t></is></c>`;
    }).join('');
    const altura = linha.altura ? ` ht="${linha.altura}" customHeight="1"` : '';
    return `<row r="${ri + 1}"${altura}>${cells}</row>`;
  }).join('\n');
  const larguras = [10, 54, 13, 8, 17, 19];
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>
<pageMargins left="0.45" right="0.45" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<printOptions horizontalCentered="1"/>
<cols>${larguras.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}"/>`).join('')}</cols>
<sheetData>${sheetRows}</sheetData>
<mergeCells count="${mesclar.length}">${mesclar.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>
<drawing r:id="rId1"/>
<printArea ref="A1:F${linhas.length}"/>
</worksheet>`;
  const desenho = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
<xdr:ext cx="1809750" cy="962025"/>
<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Logo Renovar"/><xdr:cNvPicPr/></xdr:nvPicPr>
<xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>
<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1809750" cy="962025"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>
<xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`;
  const enc = new TextEncoder();
  return zipStored([
    { nome: '[Content_Types].xml', dados: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`) },
    { nome: '_rels/.rels', dados: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { nome: 'xl/workbook.xml', dados: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="ORÇAMENTO" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
    { nome: 'xl/_rels/workbook.xml.rels', dados: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
    { nome: 'xl/styles.xml', dados: enc.encode(STYLES_XML) },
    { nome: 'xl/worksheets/sheet1.xml', dados: enc.encode(sheet) },
    { nome: 'xl/worksheets/_rels/sheet1.xml.rels', dados: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>`) },
    { nome: 'xl/drawings/drawing1.xml', dados: enc.encode(desenho) },
    { nome: 'xl/drawings/_rels/drawing1.xml.rels', dados: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo-renovar.png"/></Relationships>`) },
    { nome: 'xl/media/logo-renovar.png', dados: bytesDeB64(LOGO_RENOVAR_CLARA_PNG_B64) },
  ]);
}
