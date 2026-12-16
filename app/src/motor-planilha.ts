// Planilha com valor (diretor/cliente) gerada pelo motor interno.
// Mesmo estilo das planilhas dele: título, cabeçalho, medidas, seções com
// ITEM/DESCRIÇÃO/UN/QTD/PR. UNIT./PR. TOTAL, resumo, condições e assinatura.
// Só itens públicos entram aqui: tabela, faixas, composições, custos e
// memória do engenheiro NUNCA vão no arquivo gerado (fronteira física).
import { brl, ROTULO_UNIDADE, type ItemCalculado } from './motor-calculo';
import { LOGO_RENOVAR_SVG } from './resumo-pdf';

export interface CabecalhoPlanilha {
  cliente: string;
  cidade: string;
  codigoObra: string | null;
  variante: string;
  revisaoRotulo: string;
  dataEmissao: string; // ISO
  validadeDias: number;
  largura: number | null;
  comprimento: number | null;
  peDireito: number | null;
  areaM2: number | null;
  prazoDias: number | null;
  pagamento: string;
  condicoes: string;
}

const dataBR = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
};
const validadeBR = (iso: string, dias: number): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  d.setDate(d.getDate() + dias);
  return d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
};
const numBR = (n: number | null): string => (n == null ? '—' : String(n).replace('.', ','));

// ---------------- XLSX (OOXML mínimo, sem dependência) ----------------
// ZIP "stored" (sem compressão) + CRC32: válido para Excel/LibreOffice.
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
function zipStored(arquivos: { nome: string; dados: Uint8Array }[]): Uint8Array {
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
    local.setUint16(8, 0, true); // stored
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

const escXml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Estilos: 0 normal, 1 título, 2 cabeçalho seção, 3 negrito, 4 moeda,
// 5 moeda negrito, 6 vermelho negrito (marca), 7 cinza pequeno, 8 número.
const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="5">
<font><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="16"/><color rgb="FF23272E"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="14"/><color rgb="FFB8121B"/><name val="Calibri"/></font>
</fonts>
<fills count="4">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF23272E"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF4F6F8"/></patternFill></fill>
</fills>
<borders count="2"><border/><border><bottom style="thin"><color rgb="FFD8DEE5"/></bottom></border></borders>
<numFmts count="2">
<numFmt numFmtId="164" formatCode="R$ #,##0.00"/>
<numFmt numFmtId="165" formatCode="#,##0.00"/>
</numFmts>
<cellXfs count="9">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="2" borderId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" applyFont="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" applyNumberFormat="1"/>
<xf numFmtId="164" fontId="3" fillId="3" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" applyFont="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0"><alignment wrapText="1" vertical="top"/></xf>
<xf numFmtId="165" fontId="0" fillId="0" borderId="1" applyNumberFormat="1"/>
</cellXfs>
</styleSheet>`;

type Celula = { v: string | number; s?: number; f?: string };
const colLetra = (i: number): string => String.fromCharCode(65 + i);

export function gerarPlanilhaValorXlsx(cab: CabecalhoPlanilha, itens: ItemCalculado[]): Uint8Array {
  const linhas: Celula[][] = [];
  const mesclar: string[] = [];
  const linha = (celulas: Celula[], mescla = false): number => {
    linhas.push(celulas);
    if (mescla) mesclar.push(`A${linhas.length}:F${linhas.length}`);
    return linhas.length;
  };
  linha([{ v: 'RENOVAR CONSTRUTORA E PRÉ-MOLDADOS', s: 6 }], true);
  linha([{ v: 'PLANILHA ORÇAMENTÁRIA', s: 1 }], true);
  linha([{ v: `Cliente: ${cab.cliente}    Obra: ${cab.codigoObra ?? '—'}    Revisão: ${cab.revisaoRotulo}` }], true);
  linha([{ v: `Local: ${cab.cidade || '—'}    Variante: ${cab.variante}    Data: ${dataBR(cab.dataEmissao)}` }], true);
  linha([{ v: `Validade: ${cab.validadeDias} dias (até ${validadeBR(cab.dataEmissao, cab.validadeDias)})` }], true);
  linha([]);
  linha([{ v: 'MEDIDAS DO GALPÃO', s: 2 }], true);
  linha([{ v: `Largura: ${numBR(cab.largura)} m    Comprimento: ${numBR(cab.comprimento)} m    Pé-direito: ${numBR(cab.peDireito)} m    Área: ${numBR(cab.areaM2)} m²` }], true);
  linha([]);

  const secoes = [...new Set(itens.map((i) => i.secao))];
  const linhasSecaoTotal: number[] = [];
  let numeroItem = 0;
  for (const secao of secoes) {
    linha([{ v: secao, s: 2 }], true);
    linha(['ITEM', 'DESCRIÇÃO', 'UN', 'QTD', 'PR. UNIT.', 'PR. TOTAL'].map((v) => ({ v, s: 3 })));
    const daSecao = itens.filter((i) => i.secao === secao);
    const primeira = linhas.length + 1;
    for (const item of daSecao) {
      numeroItem++;
      const r = linhas.length + 1;
      linha([
        { v: numeroItem },
        { v: item.descricao },
        { v: ROTULO_UNIDADE[item.unidade] },
        { v: item.quantidade, s: 8 },
        { v: item.preco_unit_centavos / 100, s: 4 },
        { v: item.total_centavos / 100, s: 4, f: `D${r}*E${r}` },
      ]);
    }
    const ultima = linhas.length;
    const rTotal = linha([
      { v: '' }, { v: `VALOR TOTAL — ${secao}`, s: 3 }, { v: '' }, { v: '' }, { v: '' },
      { v: daSecao.reduce((s, i) => s + i.total_centavos, 0) / 100, s: 5, f: `SUM(F${primeira}:F${ultima})` },
    ]);
    linhasSecaoTotal.push(rTotal);
    linha([]);
  }

  linha([{ v: 'RESUMO DOS VALORES', s: 2 }], true);
  const totalCentavos = itens.reduce((s, i) => s + i.total_centavos, 0);
  linha([
    { v: '' }, { v: 'PREÇO TOTAL', s: 3 }, { v: '' }, { v: '' }, { v: '' },
    { v: totalCentavos / 100, s: 5, f: linhasSecaoTotal.map((r) => `F${r}`).join('+') || '0' },
  ]);
  linha([]);
  linha([{ v: 'CONDIÇÕES', s: 2 }], true);
  linha([{ v: `Prazo de entrega: ${cab.prazoDias ? `${cab.prazoDias} dias corridos após assinatura do contrato e pagamento` : 'a combinar'}.`, s: 7 }], true);
  linha([{ v: `Pagamento: ${cab.pagamento || 'a combinar'}. Frete embutido no preço.`, s: 7 }], true);
  if (cab.condicoes) linha([{ v: cab.condicoes, s: 7 }], true);
  linha([{ v: 'Obrigações e considerações conforme contrato. Proposta válida pelo prazo acima.', s: 7 }], true);
  linha([]);
  linha([{ v: 'RENOVAR CONSTRUTORA E PRÉ-MOLDADOS', s: 3 }], true);
  linha([{ v: `${cab.cidade || 'Eunápolis'}-BA, ${dataBR(cab.dataEmissao)}` }], true);

  const sheetRows = linhas.map((celulas, ri) => {
    const cells = celulas.map((c, ci) => {
      const ref = `${colLetra(ci)}${ri + 1}`;
      const s = c.s != null ? ` s="${c.s}"` : '';
      if (c.f) return `<c r="${ref}"${s}><f>${escXml(c.f)}</f><v>${c.v}</v></c>`;
      if (typeof c.v === 'number') return `<c r="${ref}"${s}><v>${c.v}</v></c>`;
      return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escXml(String(c.v))}</t></is></c>`;
    }).join('');
    return `<row r="${ri + 1}" ht="17" customHeight="1">${cells}</row>`;
  }).join('\n');
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>
<printOptions horizontalCentered="1"/>
<cols><col min="1" max="1" width="8"/><col min="2" max="2" width="52"/><col min="3" max="3" width="8"/><col min="4" max="4" width="12"/><col min="5" max="5" width="16"/><col min="6" max="6" width="18"/></cols>
<sheetData>${sheetRows}</sheetData>
<mergeCells count="${mesclar.length}">${mesclar.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>
</worksheet>`;
  const enc = new TextEncoder();
  return zipStored([
    { nome: '[Content_Types].xml', dados: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`) },
    { nome: '_rels/.rels', dados: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { nome: 'xl/workbook.xml', dados: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="ORÇAMENTO" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
    { nome: 'xl/_rels/workbook.xml.rels', dados: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
    { nome: 'xl/styles.xml', dados: enc.encode(STYLES_XML) },
    { nome: 'xl/worksheets/sheet1.xml', dados: enc.encode(sheet) },
  ]);
}

// ---------------- PDF da planilha com valor (logo oficial) ----------------
const winAnsi = (s: string): string =>
  s.replace(/[–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x00-\xFF]/g, '?');
const escPdf = (s: string): string => winAnsi(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

/** Desenha a logotipo oficial (polígonos/caminhos do SVG) numa caixa do PDF. */
function opsLogo(x: number, y: number, w: number): string[] {
  const ops: string[] = [];
  const k = w / 1200;
  const h = 640 * k;
  const X = (v: number) => (x + v * k).toFixed(2);
  const Y = (v: number) => (y + h - v * k).toFixed(2);
  const cor = (hex: string): string => {
    const v = hex.replace('#', '');
    return `${(parseInt(v.slice(0, 2), 16) / 255).toFixed(3)} ${(parseInt(v.slice(2, 4), 16) / 255).toFixed(3)} ${(parseInt(v.slice(4, 6), 16) / 255).toFixed(3)} rg`;
  };
  for (const m of LOGO_RENOVAR_SVG.matchAll(/<polygon points="([^"]+)" fill="([^"]+)"\/>/g)) {
    const pts = m[1].trim().split(/\s+/).map((p) => p.split(',').map(Number));
    if (!pts.length) continue;
    ops.push(cor(m[2]), `${X(pts[0][0])} ${Y(pts[0][1])} m`,
      ...pts.slice(1).map((p) => `${X(p[0])} ${Y(p[1])} l`), 'h f');
  }
  for (const m of LOGO_RENOVAR_SVG.matchAll(/<path d="([^"]+)" fill="([^"]+)"\/>/g)) {
    ops.push(cor(m[2]));
    const tokens = m[1].match(/[MLHVQCZ]|-?\d+\.?\d*/g) ?? [];
    let i = 0; let cmd = ''; let cx = 0; let cy = 0;
    const n = (): number => Number(tokens[i++]);
    while (i < tokens.length) {
      if (/[MLHVQCZ]/.test(tokens[i])) cmd = tokens[i++];
      if (cmd === 'M' || cmd === 'L') { cx = n(); cy = n(); ops.push(`${X(cx)} ${Y(cy)} ${cmd === 'M' ? 'm' : 'l'}`); cmd = 'L'; }
      else if (cmd === 'H') { cx = n(); ops.push(`${X(cx)} ${Y(cy)} l`); }
      else if (cmd === 'V') { cy = n(); ops.push(`${X(cx)} ${Y(cy)} l`); }
      else if (cmd === 'Q') { const x1 = n(); const y1 = n(); cx = n(); cy = n(); ops.push(`${X(x1)} ${Y(y1)} ${X(cx)} ${Y(cy)} v`); }
      else if (cmd === 'C') { const a = [n(), n(), n(), n()]; cx = n(); cy = n(); ops.push(`${X(a[0])} ${Y(a[1])} ${X(a[2])} ${Y(a[3])} ${X(cx)} ${Y(cy)} c`); }
      else if (cmd === 'Z') { ops.push('h'); cmd = ''; }
      else break;
    }
    ops.push('f');
  }
  return ops;
}

export function gerarPlanilhaValorPdf(cab: CabecalhoPlanilha, itens: ItemCalculado[]): Uint8Array {
  const paginas: string[][] = [[]];
  let y = 742;
  const ops = (): string[] => paginas[paginas.length - 1];
  const texto = (x: number, tamanho: number, fonte: 'F1' | 'F2', s: string, cor = '0.1 0.1 0.12'): void => {
    ops().push(`${cor} rg BT /${fonte} ${tamanho} Tf ${x} ${y.toFixed(1)} Td (${escPdf(s)}) Tj ET`);
  };
  const quebra = (altura: number): void => {
    y -= altura;
    if (y < 56) { paginas.push([]); y = 790; }
  };
  // Cabeçalho grafite com a logotipo oficial.
  ops().push('0.137 0.153 0.18 rg 0 762 595 80 re f', ...opsLogo(36, 766, 132));
  y = 800; texto(400, 9, 'F1', `Obra ${cab.codigoObra ?? '—'} · ${cab.revisaoRotulo}`, '1 1 1');
  y = 786; texto(400, 9, 'F1', dataBR(cab.dataEmissao), '1 1 1');
  y = 736; texto(36, 16, 'F2', 'PLANILHA ORÇAMENTÁRIA');
  quebra(20); texto(36, 10, 'F1', `Cliente: ${cab.cliente}    Local: ${cab.cidade || '—'}    Variante: ${cab.variante}`);
  quebra(15); texto(36, 10, 'F1', `Medidas: ${numBR(cab.largura)} x ${numBR(cab.comprimento)} m · pé-direito ${numBR(cab.peDireito)} m · área ${numBR(cab.areaM2)} m² · validade ${cab.validadeDias} dias (até ${validadeBR(cab.dataEmissao, cab.validadeDias)})`);
  quebra(10);
  const secoes = [...new Set(itens.map((i) => i.secao))];
  let numero = 0;
  for (const secao of secoes) {
    quebra(22);
    ops().push(`0.137 0.153 0.18 rg 36 ${(y - 4).toFixed(1)} 523 18 re f`);
    texto(42, 10, 'F2', secao, '1 1 1');
    quebra(17); texto(42, 8, 'F2', 'ITEM   DESCRIÇÃO');
    texto(392, 8, 'F2', 'UN'); texto(420, 8, 'F2', 'QTD'); texto(462, 8, 'F2', 'PR. UNIT.'); texto(512, 8, 'F2', 'PR. TOTAL');
    for (const item of itens.filter((i) => i.secao === secao)) {
      numero++;
      quebra(15);
      texto(42, 9, 'F1', `${numero}`);
      texto(72, 9, 'F1', item.descricao.slice(0, 58));
      texto(392, 9, 'F1', ROTULO_UNIDADE[item.unidade]);
      texto(420, 9, 'F1', numBR(item.quantidade));
      texto(462, 9, 'F1', brl(item.preco_unit_centavos).replace('R$ ', ''));
      texto(512, 9, 'F1', brl(item.total_centavos).replace('R$ ', ''));
    }
    const totalSecao = itens.filter((i) => i.secao === secao).reduce((s, i) => s + i.total_centavos, 0);
    quebra(17); texto(72, 9, 'F2', `VALOR TOTAL — ${secao}`);
    texto(512, 9, 'F2', brl(totalSecao).replace('R$ ', ''));
  }
  const total = itens.reduce((s, i) => s + i.total_centavos, 0);
  quebra(28);
  ops().push(`0.722 0.071 0.106 rg 36 ${(y - 5).toFixed(1)} 523 22 re f`);
  texto(42, 11, 'F2', 'PREÇO TOTAL', '1 1 1');
  texto(470, 11, 'F2', brl(total), '1 1 1');
  quebra(30); texto(36, 10, 'F2', 'CONDIÇÕES');
  quebra(15); texto(36, 9, 'F1', `Prazo de entrega: ${cab.prazoDias ? `${cab.prazoDias} dias corridos após assinatura do contrato e pagamento` : 'a combinar'}.`);
  quebra(14); texto(36, 9, 'F1', `Pagamento: ${cab.pagamento || 'a combinar'}. Frete embutido no preço.`);
  if (cab.condicoes) { quebra(14); texto(36, 9, 'F1', cab.condicoes.slice(0, 110)); }
  quebra(14); texto(36, 9, 'F1', 'Obrigações e considerações conforme contrato.');
  quebra(34); texto(36, 10, 'F2', 'RENOVAR CONSTRUTORA E PRÉ-MOLDADOS');
  quebra(15); texto(36, 9, 'F1', `${cab.cidade || 'Eunápolis'}-BA, ${dataBR(cab.dataEmissao)}`);

  // Monta o PDF (objetos simples, fontes padrão).
  const objetos: string[] = [];
  const add = (s: string): number => { objetos.push(s); return objetos.length; };
  const fonte1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fonte2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const paginasIds: number[] = [];
  for (const pagina of paginas) {
    const conteudo = pagina.join('\n');
    const streamId = add(`<< /Length ${winAnsi(conteudo).length} >>\nstream\n${conteudo}\nendstream`);
    paginasIds.push(add(`<< /Type /Page /Parent PAGINAS /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fonte1} 0 R /F2 ${fonte2} 0 R >> >> /Contents ${streamId} 0 R >>`));
  }
  const paginasId = add(`<< /Type /Pages /Kids [${paginasIds.map((i) => `${i} 0 R`).join(' ')}] /Count ${paginasIds.length} >>`);
  const catalogoId = add(`<< /Type /Catalog /Pages ${paginasId} 0 R >>`);
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  objetos.forEach((corpo, i) => {
    offsets.push(winAnsi(pdf).length);
    pdf += `${i + 1} 0 obj\n${corpo.replace('PAGINAS', `${paginasId} 0 R`)}\nendobj\n`;
  });
  const xref = winAnsi(pdf).length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objetos.length; i++) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root ${catalogoId} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  // Bytes WinAnsi (1 byte por caractere), não UTF-8: acento não pode virar 2 bytes.
  const textoFinal = winAnsi(pdf);
  const bytes = new Uint8Array(textoFinal.length);
  for (let i = 0; i < textoFinal.length; i++) bytes[i] = textoFinal.charCodeAt(i) & 0xff;
  return bytes;
}
