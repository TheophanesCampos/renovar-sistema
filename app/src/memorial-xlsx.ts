// Memorial de cálculo interno em Excel (.xlsx com fórmulas reais, 3 abas).
// Exclusivo engenheiro/desenvolvedor (403 para diretor/encarregado).
import { ROTULO_UNIDADE } from './motor-calculo';
import { dataBR, secoesDe, tituloSecao } from './planilha-comum';
import { escXml, zipStored } from './planilha-xlsx';
import type { DadosMemorialDoc } from './memorial-pdf';

const colLetra = (idx: number): string => {
  let n = idx + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

type Celula =
  | { t: 's'; v: string; s?: number }
  | { t: 'n'; v: number; s?: number }
  | { t: 'f'; f: string; v?: number; s?: number };

function montarSheetXml(linhas: Celula[][], larguras: number[]): string {
  const cols = larguras
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');
  const rows = linhas
    .map((cells, rIdx) => {
      const rNum = rIdx + 1;
      const cs = cells
        .map((c, cIdx) => {
          const ref = `${colLetra(cIdx)}${rNum}`;
          const st = c.s != null ? ` s="${c.s}"` : '';
          if (c.t === 's') return `<c r="${ref}" t="inlineStr"${st}><is><t>${escXml(c.v)}</t></is></c>`;
          if (c.t === 'f') {
            return `<c r="${ref}"${st}><f>${escXml(c.f)}</f>${c.v != null ? `<v>${c.v}</v>` : ''}</c>`;
          }
          return `<c r="${ref}"${st}><v>${c.v}</v></c>`;
        })
        .join('');
      return `<row r="${rNum}">${cs}</row>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + `<cols>${cols}</cols><sheetData>${rows}</sheetData></worksheet>`;
}

// Estilos: 0 padrão, 1 título grafite branco, 2 cabeçalho escuro branco, 3 negrito, 4 moeda, 5 moeda negrito, 6 decimal 2 casas
const STYLES_MEMORIAL = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2">
  <numFmt numFmtId="164" formatCode="&quot;R$ &quot;#,##0.00"/>
  <numFmt numFmtId="165" formatCode="#,##0.00"/>
</numFmts>
<fonts count="3">
  <font><sz val="10"/><name val="Calibri"/><color rgb="FF171A20"/></font>
  <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FF171A20"/></font>
  <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
</fonts>
<fills count="4">
  <fill><patternFill patternType="none"/></fill>
  <fill><patternFill patternType="gray125"/></fill>
  <fill><patternFill patternType="solid"><fgColor rgb="FF20262F"/></patternFill></fill>
  <fill><patternFill patternType="solid"><fgColor rgb="FFF3F6FA"/></patternFill></fill>
</fills>
<borders count="2">
  <border/>
  <border><bottom style="thin"><color rgb="FFDDE1E8"/></bottom></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="7">
  <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"/>
  <xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0"/>
  <xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0"/>
  <xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0"/>
  <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0"/>
  <xf numFmtId="164" fontId="1" fillId="3" borderId="1" xfId="0"/>
  <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0"/>
</cellXfs>
</styleSheet>`;

export function gerarMemorialXlsx(d: DadosMemorialDoc): Uint8Array {
  const enc = new TextEncoder();
  const area = d.areaM2 ?? 0;
  const peso = d.distanciaEntrada?.pesoPecasT ?? d.distancia?.pesoPecasT ?? 0;
  const secoes = secoesDe(d.itens);

  // ---------- Aba 2: Itens e Preços (com fórmulas =F+G+H e =D*I e =SUM) ----------
  const linhasItens: Celula[][] = [
    [
      { t: 's', v: 'Seção', s: 2 },
      { t: 's', v: 'Código', s: 2 },
      { t: 's', v: 'Descrição', s: 2 },
      { t: 's', v: 'Qtd', s: 2 },
      { t: 's', v: 'Un', s: 2 },
      { t: 's', v: 'Preço Base (R$)', s: 2 },
      { t: 's', v: 'Transp. un. (R$)', s: 2 },
      { t: 's', v: 'Mont. un. (R$)', s: 2 },
      { t: 's', v: 'Preço Final un. (R$)', s: 2 },
      { t: 's', v: 'Total (R$)', s: 2 },
      { t: 's', v: 'Faixa Mín (R$)', s: 2 },
      { t: 's', v: 'Faixa Máx (R$)', s: 2 },
      { t: 's', v: 'Memória / Origem', s: 2 },
    ],
  ];
  d.itens.forEach((i, idx) => {
    const r = idx + 2;
    const baseReais = (i.preco_base_unit_centavos ?? i.preco_unit_centavos) / 100;
    const trReais = (i.acrescimo_transporte_unit_centavos ?? 0) / 100;
    const mtReais = (i.acrescimo_montagem_unit_centavos ?? 0) / 100;
    const finReais = i.preco_unit_centavos / 100;
    const totReais = i.total_centavos / 100;
    linhasItens.push([
      { t: 's', v: i.secao },
      { t: 's', v: i.codigo },
      { t: 's', v: i.descricao },
      { t: 'n', v: i.quantidade, s: 6 },
      { t: 's', v: ROTULO_UNIDADE[i.unidade] ?? i.unidade },
      { t: 'n', v: baseReais, s: 4 },
      { t: 'n', v: trReais, s: 4 },
      { t: 'n', v: mtReais, s: 4 },
      { t: 'f', f: `F${r}+G${r}+H${r}`, v: finReais, s: 4 },
      { t: 'f', f: `ROUND(D${r}*I${r},2)`, v: totReais, s: 4 },
      { t: 'n', v: (i.faixa_min_centavos ?? 0) / 100, s: 4 },
      { t: 'n', v: (i.faixa_max_centavos ?? 0) / 100, s: 4 },
      { t: 's', v: i.memoria ?? '' },
    ]);
  });
  const ultLinhaItem = d.itens.length + 1;
  linhasItens.push([
    { t: 's', v: 'TOTAL GERAL', s: 3 },
    { t: 's', v: '', s: 3 }, { t: 's', v: '', s: 3 }, { t: 's', v: '', s: 3 }, { t: 's', v: '', s: 3 },
    { t: 's', v: '', s: 3 }, { t: 's', v: '', s: 3 }, { t: 's', v: '', s: 3 }, { t: 's', v: '', s: 3 },
    { t: 'f', f: d.itens.length ? `SUM(J2:J${ultLinhaItem})` : '0', v: d.totalCentavos / 100, s: 5 },
    { t: 's', v: '', s: 3 }, { t: 's', v: '', s: 3 }, { t: 's', v: '', s: 3 },
  ]);

  // ---------- Aba 1: Resumo (com fórmulas =SUMIF e R$/m²) ----------
  const prazoTxt = d.cab.prazoACombinar ? 'A combinar' : (d.cab.prazoDias ? `${d.cab.prazoDias} dias` : '—');
  const linhasResumo: Celula[][] = [
    [{ t: 's', v: 'MEMORIAL DE CÁLCULO — RENOVAR (USO INTERNO ENGENHARIA)', s: 1 }, { t: 's', v: '', s: 1 }, { t: 's', v: '', s: 1 }],
    [{ t: 's', v: 'Obra / Cliente', s: 3 }, { t: 's', v: `${d.cab.codigoObra ?? ''} · ${d.cab.cliente} (${d.cab.cidade})`.trim() }, { t: 's', v: '' }],
    [{ t: 's', v: 'Variante / Revisão', s: 3 }, { t: 's', v: `${d.cab.variante} · ${d.cab.revisaoRotulo} · ${dataBR(d.cab.dataEmissao)}` }, { t: 's', v: '' }],
    [{ t: 's', v: 'Tabela / Origem', s: 3 }, { t: 's', v: `${d.tabelaNome ? `${d.tabelaNome} v${d.tabelaVersao ?? 1}` : '—'} · ${d.quantitativoOrigem ?? '—'}` }, { t: 's', v: '' }],
    [{ t: 's', v: 'Área do galpão (m²)', s: 3 }, { t: 'n', v: area, s: 6 }, { t: 's', v: 'Prazo: ' + prazoTxt }],
    [{ t: 's', v: 'Peso das peças (t)', s: 3 }, { t: 'n', v: peso, s: 6 }, { t: 's', v: '' }],
    [],
    [{ t: 's', v: 'Seção', s: 2 }, { t: 's', v: 'Subtotal (R$)', s: 2 }, { t: 's', v: 'R$/m² do galpão', s: 2 }],
  ];
  const iniSec = 9;
  secoes.forEach((s, idx) => {
    const r = iniSec + idx;
    const subReais = s.totalCentavos / 100;
    linhasResumo.push([
      { t: 's', v: s.nome },
      { t: 'f', f: `SUMIF('Itens e Precos'!A2:A${ultLinhaItem},A${r},'Itens e Precos'!J2:J${ultLinhaItem})`, v: subReais, s: 4 },
      { t: 'f', f: `IF($B$5>0,B${r}/$B$5,0)`, v: area > 0 ? subReais / area : 0, s: 4 },
    ]);
  });
  const fimSec = iniSec + secoes.length - 1;
  const rTot = fimSec + 1;
  linhasResumo.push([
    { t: 's', v: 'TOTAL DO ORÇAMENTO', s: 3 },
    { t: 'f', f: secoes.length ? `SUM(B${iniSec}:B${fimSec})` : '0', v: d.totalCentavos / 100, s: 5 },
    { t: 'f', f: `IF($B$5>0,B${rTot}/$B$5,0)`, v: area > 0 ? (d.totalCentavos / 100) / area : 0, s: 5 },
  ]);

  // ---------- Aba 3: Transporte e Equipe (fórmulas reais de viagens e acréscimo) ----------
  const cap = d.insumos?.capacidadeCaminhaoT ?? 8;
  const aprov = d.insumos?.aproveitamentoCargaPct ?? 85;
  const custoViag = (d.distancia?.custoPorViagemCentavos ?? 0) / 100;
  const equipe = (d.distancia?.equipeCentavos ?? 0) / 100;
  const seg = (d.distancia?.segurancaCentavos ?? 0) / 100;
  const jaInc = (d.distancia?.jaInclusoCentavos ?? 0) / 100;
  const transp = (d.distancia?.transporteCentavos ?? 0) / 100;
  const bruto = (d.distancia?.brutoCentavos ?? 0) / 100;
  const acresc = (d.distancia?.acrescimoCentavos ?? 0) / 100;
  const linhasTransp: Celula[][] = [
    [{ t: 's', v: 'MEMÓRIA DE TRANSPORTE E EQUIPE DE MONTAGEM', s: 1 }, { t: 's', v: '', s: 1 }],
    [{ t: 's', v: 'Distância da obra (km)', s: 3 }, { t: 'n', v: d.distanciaEntrada?.distanciaKm ?? 0, s: 6 }],
    [{ t: 's', v: 'Peso transportável das peças (t)', s: 3 }, { t: 'n', v: peso, s: 6 }],
    [{ t: 's', v: 'Capacidade do caminhão (t)', s: 3 }, { t: 'n', v: cap, s: 6 }],
    [{ t: 's', v: 'Aproveitamento de carga (%)', s: 3 }, { t: 'n', v: aprov, s: 6 }],
    [{ t: 's', v: 'Viagens de caminhão (fórmula)', s: 3 }, { t: 'f', f: 'IF(B3>0,ROUNDUP(B3/(B4*B5/100),0),0)', v: d.distancia?.viagensCaminhao ?? 0, s: 6 }],
    [{ t: 's', v: 'Custo por viagem (R$)', s: 3 }, { t: 'n', v: custoViag, s: 4 }],
    [{ t: 's', v: 'Transporte total (R$)', s: 3 }, { t: 'f', f: 'B6*B7', v: transp, s: 4 }],
    [{ t: 's', v: 'Equipe de montagem (R$)', s: 3 }, { t: 'n', v: equipe, s: 4 }],
    [{ t: 's', v: 'Segurança / exigências (R$)', s: 3 }, { t: 'n', v: seg, s: 4 }],
    [{ t: 's', v: 'Bruto (transporte + equipe + segurança)', s: 3 }, { t: 'f', f: 'B8+B9+B10', v: bruto, s: 5 }],
    [{ t: 's', v: 'Já incluso no preço-base (R$)', s: 3 }, { t: 'n', v: jaInc, s: 4 }],
    [{ t: 's', v: 'Acréscimo líquido de distância (R$)', s: 3 }, { t: 'f', f: 'MAX(0,B11-B12)', v: acresc, s: 5 }],
  ];

  const sheet1 = montarSheetXml(linhasResumo, [34, 24, 22]);
  const sheet2 = montarSheetXml(linhasItens, [24, 16, 40, 10, 8, 15, 15, 15, 16, 16, 14, 14, 42]);
  const sheet3 = montarSheetXml(linhasTransp, [40, 20]);

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const wbXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Resumo" sheetId="1" r:id="rId1"/>
    <sheet name="Itens e Precos" sheetId="2" r:id="rId2"/>
    <sheet name="Transporte e Equipe" sheetId="3" r:id="rId3"/>
  </sheets>
</workbook>`;

  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  return zipStored([
    { nome: '[Content_Types].xml', dados: enc.encode(contentTypes) },
    { nome: '_rels/.rels', dados: enc.encode(rootRels) },
    { nome: 'xl/workbook.xml', dados: enc.encode(wbXml) },
    { nome: 'xl/_rels/workbook.xml.rels', dados: enc.encode(wbRels) },
    { nome: 'xl/styles.xml', dados: enc.encode(STYLES_MEMORIAL) },
    { nome: 'xl/worksheets/sheet1.xml', dados: enc.encode(sheet1) },
    { nome: 'xl/worksheets/sheet2.xml', dados: enc.encode(sheet2) },
    { nome: 'xl/worksheets/sheet3.xml', dados: enc.encode(sheet3) },
  ]);
}
