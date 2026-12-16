// Planilha com valor (diretor/cliente) gerada pelo motor interno.
//
// FIEL às planilhas dele (ORC-*.xlsx): título PLANILHA ORÇAMENTÁRIA,
// cabeçalho CLIENTE/CONTRATADO/LOCAL DA OBRA/OBRA com data, quadro
// MEDIDAS DO GALPÃO, seções com ITEM/DESCRIÇÃO/UN/QTD/PR. UNIT./PR. TOTAL
// e VALOR TOTAL, RESUMO DOS VALORES numerado com PREÇO TOTAL, e o bloco
// final dele inteiro: Condições, Obrigações do contratante, Obrigações do
// contratado, Considerações importantes, encerramento, assinatura e data
// por extenso. Visual dele: Aptos, cinza claro nos títulos, bordas finas,
// sem faixa escura. Logo só pequena no PDF, sem descaracterizar.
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

// Cabeçalho de impressão das planilhas dele.
const CABECALHO_IMPRESSAO = [
  'Rua Padre João Galberto, 365, Centro, Eunápolis/BA',
  'Fone: (73)3281-6893  Celular: (73) 98897-7730',
  'CNPJ: 10.618.922/0002-00',
  'Email: renovarconstrutora@gmail.com',
];
const CONTRATADO = 'RENOVAR PREMOLDADOS E CONSTRUÇÕES LTDA';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Data da emissão no fuso da obra, sem depender de locale do runtime. */
function partesData(iso: string): { dia: number; mes: number; ano: number } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) { const h = new Date(); return { dia: h.getDate(), mes: h.getMonth() + 1, ano: h.getFullYear() }; }
  // America/Sao_Paulo = UTC-3 (sem horário de verão desde 2019).
  const local = new Date(d.getTime() - 3 * 60 * 60 * 1000);
  return { dia: local.getUTCDate(), mes: local.getUTCMonth() + 1, ano: local.getUTCFullYear() };
}
const dataBR = (iso: string): string => {
  const p = partesData(iso);
  return `${String(p.dia).padStart(2, '0')}/${String(p.mes).padStart(2, '0')}/${p.ano}`;
};
const dataExtenso = (iso: string): string => {
  const p = partesData(iso);
  return `Eunápolis/BA,  ${p.dia} de ${MESES[p.mes - 1]} de ${p.ano}`;
};
/** Serial de data do Excel (dias desde 1899-12-30). */
const serialExcel = (iso: string): number => {
  const p = partesData(iso);
  return Math.round((Date.UTC(p.ano, p.mes - 1, p.dia) - Date.UTC(1899, 11, 30)) / 86400000);
};
const numBR = (n: number | null, casas = 2): string =>
  (n == null ? '' : n.toFixed(casas).replace('.', ','));

/** Descrições públicas no texto dele (a tabela interna usa nomes curtos). */
const DESCRICAO_PUBLICA: Record<string, string> = {
  'Fundação do galpão (sapatas e cálices)':
    'Fundação em terreno com resistência igual ou superior a 2.0 kgf/cm², sem presença de água ou rocha. O preço pode sofrer alteração após a sondagem',
  'Estrutura pré-fabricada do galpão': 'Estrutura pré-fabricada para galpão: Pilares, braços e terças',
  'Cobertura (telhas e terças)':
    'Cobertura em telha metálica galvanizada TP40, cumeeira e acessórios de fixação',
  'Calha pré-fabricada': 'Estrutura pré-fabricada para calhas',
  'Fechamento (placas/alvenaria/telha)': 'Fechamento em placas de concreto/alvenaria/telha metálica',
  'Vigas baldrames (peças)': 'Vigas baldrames pré-fabricadas para sustentação da alvenaria',
  'Peças adicionais pré-moldadas (pilares, vigas)': 'Peças pré-moldadas adicionais (pilares e vigas)',
  'Marquise pré-fabricada': 'Estrutura pré-fabricada para marquise: Pilares, braços e terças',
  'Anexo pré-fabricado (estrutura e cobertura)': 'Estrutura pré-fabricada para anexo: Pilares, braços e terças',
  'Laje pré-moldada do mezanino/pavimento': 'Laje pré-fabricada tipo pi',
  'Escada pré-moldada': 'Estrutura de escada em concreto armado',
  'Piso de concreto': 'Execução de piso em concreto polido',
  'Porta/portão': 'Porta/portão',
  'Banheiro (levante e instalações)': 'Construção de banheiro (levante e instalações)',
  'Captação de águas pluviais': 'Instalação de tubulação de captação de águas pluviais',
  'Obras civis especiais (composição manual)': 'Obras civis especiais',
};
const descricaoPublica = (item: ItemCalculado): string =>
  DESCRICAO_PUBLICA[item.descricao] ?? item.descricao;

interface SecaoPlanilha { nome: string; itens: ItemCalculado[]; totalCentavos: number }
function secoesDe(itens: ItemCalculado[]): SecaoPlanilha[] {
  const mapa = new Map<string, ItemCalculado[]>();
  for (const i of itens) mapa.set(i.secao, [...(mapa.get(i.secao) ?? []), i]);
  return [...mapa.entries()].map(([nome, daSecao]) => ({
    nome, itens: daSecao,
    totalCentavos: daSecao.reduce((s, i) => s + i.total_centavos, 0),
  }));
}

/** Linhas do quadro MEDIDAS DO GALPÃO, como nas planilhas dele. */
function medidasDe(cab: CabecalhoPlanilha, itens: ItemCalculado[]):
  { rotulo: string; larg: number | null; comp: number | null; area: number | null }[] {
  const area = cab.areaM2
    ?? (cab.largura && cab.comprimento ? Math.round(cab.largura * cab.comprimento * 100) / 100 : null);
  const cobertura = itens.find((i) => i.descricao.startsWith('Cobertura'))?.quantidade ?? area;
  const h = cab.peDireito != null ? ` - h=${cab.peDireito.toFixed(2)}m` : '';
  return [
    { rotulo: `Galpão pré-moldado térreo${h}`, larg: cab.largura, comp: cab.comprimento, area },
    { rotulo: 'ÁREA DAS CONSTRUÇÕES', larg: null, comp: null, area },
    { rotulo: 'ÁREA DA COBERTURA', larg: null, comp: null, area: cobertura },
  ];
}

const localDaObra = (cab: CabecalhoPlanilha): string => {
  const cidade = (cab.cidade || 'EUNÁPOLIS').trim();
  return cidade.includes('/') ? cidade.toUpperCase() : `${cidade.toUpperCase()}/BA`;
};
const descricaoObra = (cab: CabecalhoPlanilha): string => {
  const base = 'Galpão pré-moldado com medidas e especificações conforme anteprojeto apresentado.';
  const ref = [cab.codigoObra ? `Obra ${cab.codigoObra}` : '', cab.revisaoRotulo,
    cab.variante && cab.variante !== 'Galpão' && cab.variante !== 'Padrão' ? cab.variante : '']
    .filter(Boolean).join(' · ');
  return ref ? `${base} (${ref})` : base;
};

/** Bloco final dele, inteiro: condições, obrigações e considerações. */
function blocoFinal(cab: CabecalhoPlanilha): { numero: string; texto: string; titulo?: boolean }[] {
  return [
    { numero: '1', texto: 'Condições', titulo: true },
    { numero: '1.1', texto: `Prazo de entrega: ${cab.prazoDias ? `${cab.prazoDias} DIAS` : 'Á combinar'}` },
    { numero: '1.2', texto: `Pagamentos: ${cab.pagamento || 'Á combinar'}` },
    { numero: '1.3', texto: `Validade do orçamento: ${cab.validadeDias} dias` },
    { numero: '2', texto: 'Obrigações do contratante', titulo: true },
    { numero: '2.1', texto: 'Terraplanagem da área e quaisquer movimentações de terra.' },
    { numero: '2.2', texto: 'Sondagem e fundações especiais se necessário.' },
    { numero: '2.3', texto: 'Projetos e taxas para regularização da obra junto aos órgãos competentes (municipais, estaduais e/ou federais), bem como, abertura e fechamento de CNO e comunicação ao TEM sobre o início das obras.' },
    { numero: '2.4', texto: 'Encaminhar ao CONTRATADO, no prazo de 15 dias após a assinatura do contrato, a matrícula CNO (cadastro nacional da obra), para que seja feita a vinculação junto ao INSS dos funcionários que trabalharão na obra. Caso o CNO não seja encaminhado no prazo acima, os funcionários permanecerão vinculados junto ao CNPJ da CONTRATADA.' },
    { numero: '2.5', texto: 'Canteiro de obras dotado de: água, energia, banheiro, almoxarifado e vigilância.' },
    { numero: '2.6', texto: 'Limpeza de excedentes de terra e entulhos (bota-fora)' },
    { numero: '2.7', texto: 'Liberar o local para montagem, com acessos livres ao pessoal e equipamento e terreno adequado para movimentação de carretas e guindastes. O local deve estar livre também de redes públicas ou privadas que possam dificultar a montagem.' },
    { numero: '2.8', texto: 'Fornecer hospedagem e alimentação para os montadores.' },
    { numero: '2.9', texto: 'Fornecer materiais (areia, cimento e brita) para fundação.' },
    { numero: '3', texto: 'Obrigações do contratado:', titulo: true },
    { numero: '3.1', texto: 'Projeto executivo.' },
    { numero: '3.2', texto: 'Industrialização, transporte, descarga e montagem da estrutura e cobertura.' },
    { numero: '3.3', texto: 'ART (Anotação de Responsabilidade Técnica) referente a fabricação e montagem.' },
    { numero: '3.4', texto: 'Fornecer mão de obra qualificada para execução dos serviços.' },
    { numero: '3.5', texto: 'Manter na obra o número suficiente de funcionários ao bom andamento dos serviços e de acordo com as solicitações da CONTRATANTE.' },
    { numero: '3.6', texto: "Certificar-se de que todos os seus funcionários e os de suas possíveis subcontratadas façam o uso dos Equipamentos de Proteção Individual (EPI's)." },
    { numero: '3.7', texto: 'Atender e respeitar normas de segurança e de conduta interna imposta pelo contratante.' },
    { numero: '3.8', texto: 'Responsabilidade trabalhista de acordo com a legislação vigente.' },
    { numero: '4', texto: 'Considerações importantes:', titulo: true },
    { numero: '4.1', texto: 'As fundações diretas são calculadas considerando a resistência do terreno igual ou superior a 2 kgf/cm², com terreno coeso, cota de apoio das fundações acima do nível da água e sem obstáculos que possam dificultar a escavação (redes de água/esgoto, pisos de concreto, sapatas existentes, calçadas, terrenos rochosos ou com incidência de pedras e entulhos, etc.). Em caso da necessidade de fundações especiais (estaqueadas, sapatas/bloco excêntricos, tubulões, etc.), o preço deverá ser reavaliado.' },
    { numero: '4.2', texto: 'A produção e montagem das peças, bem como a contagem do prazo de entrega, se iniciarão somente após a aprovação do projeto de montagem.' },
    { numero: '4.3', texto: 'Na elaboração desta proposta foram consideradas as condições normais de montagem dentro de uma sequência lógica, sem interrupções e com acesso de guindastes e carretas em todo o interior e contorno da obra. Para condições especiais o preço e prazo deverão ser reavaliados.' },
    { numero: '4.4', texto: 'Serviços extras, condutas ou prazos estendidos, por influência direta ou indireta de normas específicas de empresas, serão inseridos num orçamento complementar, não inclusos no presente.' },
    { numero: '4.5', texto: `A ${CONTRATADO} reserva-se o direito de instalar na obra placa de publicidade durante a execução de seus serviços.` },
  ];
}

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

// Estilos no desenho dele: Aptos, títulos em cinza claro (D9D9D9), bordas
// finas em tudo que é quadro, moeda no formato contábil das planilhas dele.
// 0 normal · 1 título 14 · 2 negrito · 3 título de quadro/seção (cinza,
// centrado) · 4 cabeçalho de coluna (cinza) · 5 descrição (quebra, meio)
// · 6 moeda · 7 moeda negrito · 8 número 0,00 · 9 data · 10 texto final
// (quebra) · 11 centrado · 12 preço total (12 negrito, cinza) · 13 moeda 12
const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="5">
<font><sz val="11"/><name val="Aptos"/></font>
<font><b/><sz val="14"/><name val="Aptos"/></font>
<font><b/><sz val="11"/><name val="Aptos"/></font>
<font><b/><sz val="12"/><name val="Aptos"/></font>
<font><b/><sz val="14"/><name val="Aptos"/></font>
</fonts>
<fills count="3">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFD9D9D9"/><bgColor rgb="FFD9D9D9"/></patternFill></fill>
</fills>
<borders count="2"><border/>
<border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom></border>
</borders>
<numFmts count="3">
<numFmt numFmtId="164" formatCode="_-&quot;R$&quot;\\ * #,##0.00_-;\\-&quot;R$&quot;\\ * #,##0.00_-;_-&quot;R$&quot;\\ * &quot;-&quot;??_-;_-@_-"/>
<numFmt numFmtId="165" formatCode="0.00"/>
<numFmt numFmtId="166" formatCode="dd/mm/yyyy"/>
</numFmts>
<cellXfs count="15">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" applyFont="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="2" borderId="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="164" fontId="2" fillId="0" borderId="1" applyNumberFormat="1" applyFont="1" applyBorder="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="166" fontId="2" fillId="0" borderId="0" applyNumberFormat="1" applyFont="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="right" vertical="center"/></xf>
<xf numFmtId="164" fontId="3" fillId="2" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" applyFont="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
</cellXfs>
</styleSheet>`;

// Colunas A–I nas larguras das planilhas dele:
// A item · B–E descrição · F un · G qtd · H pr. unit. · I pr. total.
const LARGURAS = [5.57, 8.86, 13, 13, 11.14, 7.86, 8.86, 15.71, 18];
const colLetra = (i: number): string => String.fromCharCode(65 + i);

type Celula = { v?: string | number; s?: number; f?: string };
interface LinhaXlsx { celulas: Celula[]; mesclas?: string[]; altura?: number }

/** Altura para texto quebrado: ~46 caracteres por linha na descrição B–E. */
const alturaTexto = (texto: string, charsPorLinha: number, base = 15): number =>
  Math.max(base, Math.ceil(texto.length / charsPorLinha) * 15);

export function gerarPlanilhaValorXlsx(cab: CabecalhoPlanilha, itens: ItemCalculado[]): Uint8Array {
  const linhas: LinhaXlsx[] = [];
  const add = (celulas: Celula[], mesclas: string[] = [], altura?: number): number => {
    linhas.push({ celulas, mesclas, altura });
    return linhas.length; // número da linha (1-based)
  };
  const vazia = (n = 1): void => { for (let i = 0; i < n; i++) add([]); };
  const mesclaLinha = (de: string, ate: string): string[] => {
    const r = linhas.length + 1;
    return [`${de}${r}:${ate}${r}`];
  };

  // Título e cabeçalho dele, linha a linha.
  add([{ v: 'PLANILHA ORÇAMENTÁRIA', s: 1 }], mesclaLinha('A', 'I'), 21);
  vazia();
  add([
    { v: `CLIENTE: ${cab.cliente.toUpperCase()}      CPF/CNPJ: `, s: 2 },
    {}, {}, {}, {}, {}, {}, {},
    { v: serialExcel(cab.dataEmissao), s: 9 },
  ], mesclaLinha('A', 'H'));
  add([{ v: `CONTRATADO: ${CONTRATADO}`, s: 2 }], mesclaLinha('A', 'I'));
  add([{ v: `LOCAL DA OBRA: ${localDaObra(cab)}`, s: 2 }], mesclaLinha('A', 'I'));
  const obra = `OBRA: ${descricaoObra(cab)}`;
  add([{ v: obra, s: 14 }], mesclaLinha('A', 'I'), alturaTexto(obra, 88, 30));

  // Quadro de medidas.
  add([
    { v: 'MEDIDAS DO GALPÃO', s: 3 }, {}, {}, {}, {}, {},
    { v: 'Larg (m)', s: 4 }, { v: 'Comp (m)', s: 4 }, { v: 'Área (m²)', s: 4 },
  ], mesclaLinha('A', 'F'), 19.15);
  for (const m of medidasDe(cab, itens)) {
    const r = linhas.length + 1;
    const ehTotal = m.rotulo.startsWith('ÁREA');
    add([
      { v: m.rotulo, s: ehTotal ? 2 : 0 }, {}, {}, {}, {}, {},
      { v: m.larg ?? '', s: 8 }, { v: m.comp ?? '', s: 8 },
      m.larg && m.comp
        ? { v: m.area ?? '', s: 8, f: `G${r}*H${r}` }
        : { v: m.area ?? '', s: 8 },
    ], mesclaLinha('A', 'F'), 19.15);
    // Bordas do quadro também nas células mescladas do rótulo.
    const linhaAtual = linhas[linhas.length - 1];
    for (let c = 1; c <= 5; c++) linhaAtual.celulas[c] = { v: '', s: 11 };
    linhaAtual.celulas[0].s = ehTotal ? 2 : 5;
  }
  if (cab.condicoes) {
    vazia();
    const obs = `OBS.: ${cab.condicoes}`;
    add([{ v: obs, s: 14 }], mesclaLinha('A', 'I'), alturaTexto(obs, 88, 30));
  }
  vazia();

  // Seções com itens e VALOR TOTAL, numerando os itens em sequência.
  const secoes = secoesDe(itens);
  const linhasTotalSecao: number[] = [];
  let numeroItem = 0;
  for (const secao of secoes) {
    add([{ v: secao.nome, s: 3 }], mesclaLinha('A', 'I'), 21);
    add([
      { v: 'ITEM', s: 4 }, { v: 'DESCRIÇÃO', s: 4 }, { v: '', s: 4 }, { v: '', s: 4 },
      { v: '', s: 4 }, { v: 'UN', s: 4 }, { v: 'QTD', s: 4 },
      { v: 'PR. UNIT.', s: 4 }, { v: 'PR. TOTAL', s: 4 },
    ], mesclaLinha('B', 'E'), 16.9);
    const primeira = linhas.length + 1;
    for (const item of secao.itens) {
      numeroItem++;
      const r = linhas.length + 1;
      const descricao = descricaoPublica(item);
      add([
        { v: numeroItem, s: 11 },
        { v: descricao, s: 5 }, { v: '', s: 11 }, { v: '', s: 11 }, { v: '', s: 11 },
        { v: ROTULO_UNIDADE[item.unidade], s: 11 },
        { v: item.quantidade, s: 8 },
        { v: item.preco_unit_centavos / 100, s: 6 },
        { v: item.total_centavos / 100, s: 6, f: `H${r}*G${r}` },
      ], mesclaLinha('B', 'E'), alturaTexto(descricao, 46, 30));
    }
    const ultima = linhas.length;
    const rTotal = add([
      {}, {}, {}, {}, {},
      { v: 'VALOR TOTAL', s: 3 }, { v: '', s: 3 }, { v: '', s: 3 },
      { v: secao.totalCentavos / 100, s: 7, f: `SUM(I${primeira}:I${ultima})` },
    ], [`F${linhas.length + 1}:H${linhas.length + 1}`], 19.15);
    linhasTotalSecao.push(rTotal);
    vazia(2);
  }

  // Resumozinho de valores no final, como o dele (A–G).
  add([{ v: 'RESUMO DOS VALORES', s: 3 }], mesclaLinha('A', 'G'), 19.15);
  const primeiraResumo = linhas.length + 1;
  secoes.forEach((secao, i) => {
    add([
      { v: i + 1, s: 11 },
      { v: secao.nome, s: 5 }, { v: '', s: 11 }, { v: '', s: 11 }, { v: '', s: 11 },
      { v: secao.totalCentavos / 100, s: 6, f: `I${linhasTotalSecao[i]}` }, { v: '', s: 11 },
    ], [...mesclaLinha('B', 'E'), ...mesclaLinha('F', 'G')], 19.15);
  });
  const ultimaResumo = linhas.length;
  const totalCentavos = itens.reduce((s, i) => s + i.total_centavos, 0);
  add([
    { v: 'PREÇO TOTAL', s: 12 }, { v: '', s: 12 }, { v: '', s: 12 }, { v: '', s: 12 },
    { v: '', s: 12 },
    { v: totalCentavos / 100, s: 13, f: `SUM(F${primeiraResumo}:F${ultimaResumo})` },
    { v: '', s: 13 },
  ], [...mesclaLinha('A', 'E'), ...mesclaLinha('F', 'G')], 19.9);
  vazia();

  // Bloco final dele: condições, obrigações, considerações.
  for (const linhaBloco of blocoFinal(cab)) {
    if (linhaBloco.titulo) vazia();
    add([
      { v: Number(linhaBloco.numero), s: linhaBloco.titulo ? 2 : 0 },
      { v: linhaBloco.texto, s: linhaBloco.titulo ? 2 : 10 },
    ], mesclaLinha('B', 'I'),
    linhaBloco.titulo ? 15 : alturaTexto(linhaBloco.texto, 76));
  }
  vazia(2);
  add([{}, { v: 'No aguardo de um parecer favorável da parte de V.Sª, subscrevemo-nos.', s: 10 }],
    mesclaLinha('B', 'I'));
  add([{}, { v: 'Cordialmente,', s: 10 }], mesclaLinha('B', 'I'));
  vazia(2);
  add([{}, { v: `${CONTRATADO}.`, s: 2 }], mesclaLinha('B', 'I'));
  add([{}, {}, { v: dataExtenso(cab.dataEmissao), s: 10 }], mesclaLinha('C', 'I'));

  const mesclar = linhas.flatMap((l) => l.mesclas ?? []);
  const sheetRows = linhas.map((linha, ri) => {
    const cells = linha.celulas.map((c, ci) => {
      if ((c.v === '' || c.v == null) && c.s == null) return '';
      const ref = `${colLetra(ci)}${ri + 1}`;
      const s = c.s != null ? ` s="${c.s}"` : '';
      if (c.f) return `<c r="${ref}"${s}><f>${escXml(c.f)}</f><v>${c.v}</v></c>`;
      if (typeof c.v === 'number') return `<c r="${ref}"${s}><v>${c.v}</v></c>`;
      return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escXml(String(c.v))}</t></is></c>`;
    }).join('');
    const altura = linha.altura ? ` ht="${linha.altura}" customHeight="1"` : '';
    return `<row r="${ri + 1}"${altura}>${cells}</row>`;
  }).join('\n');
  const cabecalhoPrint = CABECALHO_IMPRESSAO.join('\n');
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>
<pageMargins left="0.43" right="0.43" top="1.65" bottom="0.75" header="0.31" footer="0.31"/>
<headerFooter><oddHeader>&amp;R&amp;&quot;Aptos,Regular&quot;&amp;10${escXml(cabecalhoPrint)}</oddHeader></headerFooter>
<printOptions horizontalCentered="1"/>
<cols>${LARGURAS.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}"/>`).join('')}</cols>
<sheetData>${sheetRows}</sheetData>
<mergeCells count="${mesclar.length}">${mesclar.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>
<printArea ref="A1:I${linhas.length}"/>
</worksheet>`;
  const enc = new TextEncoder();
  return zipStored([
    { nome: '[Content_Types].xml', dados: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`) },
    { nome: '_rels/.rels', dados: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { nome: 'xl/workbook.xml', dados: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="ORÇAMENTO 01" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
    { nome: 'xl/_rels/workbook.xml.rels', dados: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
    { nome: 'xl/styles.xml', dados: enc.encode(STYLES_XML) },
    { nome: 'xl/worksheets/sheet1.xml', dados: enc.encode(sheet) },
  ]);
}

// ---------------- PDF da planilha com valor, no mesmo desenho ----------------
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
  // A4 retrato, colunas A–I nas proporções da planilha dele.
  const X0 = 36; const LARG = 523;
  const COLS = [28, 235, 40, 45, 85, 90]; // A · B–E · F · G · H · I
  const xs: number[] = [X0];
  for (const w of COLS) xs.push(xs[xs.length - 1] + w);
  const CINZA = '0.851 0.851 0.851';
  const paginas: string[][] = [];
  let y = 0;
  const ops = (): string[] => paginas[paginas.length - 1];
  const largTexto = (s: string, tamanho: number, negrito = false): number => {
    // Larguras aproximadas da Helvetica: dígito 0,556em, pontuação 0,278em.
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
  const texto = (x: number, yy: number, tamanho: number, negrito: boolean, s: string): void => {
    ops().push(`0 0 0 rg BT /${negrito ? 'F2' : 'F1'} ${tamanho} Tf ${x.toFixed(1)} ${yy.toFixed(1)} Td (${escPdf(s)}) Tj ET`);
  };
  const textoDir = (xFim: number, yy: number, tamanho: number, negrito: boolean, s: string): void =>
    texto(xFim - largTexto(s, tamanho, negrito), yy, tamanho, negrito, s);
  const textoCentro = (x: number, w: number, yy: number, tamanho: number, negrito: boolean, s: string): void =>
    texto(x + Math.max(0, (w - largTexto(s, tamanho, negrito)) / 2), yy, tamanho, negrito, s);
  const retangulo = (x: number, yTopo: number, w: number, h: number, fill?: string): void => {
    if (fill) ops().push(`${fill} rg ${x.toFixed(1)} ${(yTopo - h).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
    ops().push(`0 0 0 RG 0.6 w ${x.toFixed(1)} ${(yTopo - h).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re S`);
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
  const novaPagina = (): void => {
    paginas.push([]);
    // Cabeçalho de impressão dele, à direita; logo pequena à esquerda.
    ops().push(...opsLogo(X0, 786, 86));
    CABECALHO_IMPRESSAO.forEach((linhaCab, i) => textoDir(X0 + LARG, 826 - i * 11, 8.5, false, linhaCab));
    y = 764;
  };
  const garantir = (altura: number): void => { if (y - altura < 44) novaPagina(); };
  novaPagina();

  // Título e cabeçalho dele.
  textoCentro(X0, LARG, y - 14, 14, true, 'PLANILHA ORÇAMENTÁRIA');
  y -= 42;
  const linhaCab = (s: string, direita = ''): void => {
    const linhasTexto = quebrarTexto(s, direita ? LARG - 90 : LARG, 10, true);
    garantir(linhasTexto.length * 13);
    linhasTexto.forEach((l, i) => texto(X0, y - 10 - i * 13, 10, true, l));
    if (direita) textoDir(X0 + LARG, y - 10, 10, true, direita);
    y -= linhasTexto.length * 13 + 2;
  };
  linhaCab(`CLIENTE: ${cab.cliente.toUpperCase()}      CPF/CNPJ:`, dataBR(cab.dataEmissao));
  linhaCab(`CONTRATADO: ${CONTRATADO}`);
  linhaCab(`LOCAL DA OBRA: ${localDaObra(cab)}`);
  linhaCab(`OBRA: ${descricaoObra(cab)}`);
  y -= 6;

  // Quadro de medidas.
  const linhaQuadro = (altura: number, desenhar: (yTopo: number) => void): void => {
    garantir(altura);
    desenhar(y);
    y -= altura;
  };
  linhaQuadro(18, (yTopo) => {
    retangulo(xs[0], yTopo, xs[3] - xs[0], 18, CINZA);
    textoCentro(xs[0], xs[3] - xs[0], yTopo - 13, 11, true, 'MEDIDAS DO GALPÃO');
    ['Larg (m)', 'Comp (m)', 'Área (m²)'].forEach((rotulo, i) => {
      retangulo(xs[3 + i], yTopo, COLS[3 + i], 18, CINZA);
      textoCentro(xs[3 + i], COLS[3 + i], yTopo - 13, 10, false, rotulo);
    });
  });
  for (const m of medidasDe(cab, itens)) {
    linhaQuadro(18, (yTopo) => {
      retangulo(xs[0], yTopo, xs[3] - xs[0], 18);
      texto(xs[0] + 4, yTopo - 13, 10, m.rotulo.startsWith('ÁREA'), m.rotulo);
      [m.larg, m.comp, m.area].forEach((v, i) => {
        retangulo(xs[3 + i], yTopo, COLS[3 + i], 18);
        if (v != null) textoDir(xs[4 + i] - 4, yTopo - 13, 10, false, numBR(v));
      });
    });
  }
  if (cab.condicoes) {
    y -= 10;
    const obs = quebrarTexto(`OBS.: ${cab.condicoes}`, LARG, 10, true);
    garantir(obs.length * 13);
    obs.forEach((l, i) => texto(X0, y - 10 - i * 13, 10, true, l));
    y -= obs.length * 13;
  }
  y -= 14;

  // Seções e itens.
  const secoes = secoesDe(itens);
  let numero = 0;
  for (const secao of secoes) {
    garantir(18 + 16 + 30);
    linhaQuadro(20, (yTopo) => {
      retangulo(X0, yTopo, LARG, 20, CINZA);
      textoCentro(X0, LARG, yTopo - 14.5, 13, true, secao.nome);
    });
    linhaQuadro(16, (yTopo) => {
      ['ITEM', 'DESCRIÇÃO', 'UN', 'QTD', 'PR. UNIT.', 'PR. TOTAL'].forEach((rotulo, i) => {
        retangulo(xs[i], yTopo, COLS[i], 16, CINZA);
        textoCentro(xs[i], COLS[i], yTopo - 12, 9.5, false, rotulo);
      });
    });
    for (const item of secao.itens) {
      numero++;
      const descricao = quebrarTexto(descricaoPublica(item), COLS[1] - 8, 9.5);
      const altura = Math.max(26, descricao.length * 12 + 8);
      garantir(altura);
      const yTopo = y;
      COLS.forEach((w, i) => retangulo(xs[i], yTopo, w, altura));
      const meio = yTopo - altura / 2 - 3.5;
      textoCentro(xs[0], COLS[0], meio, 10, false, String(numero));
      descricao.forEach((l, i) => texto(xs[1] + 4, yTopo - 14 - i * 12, 9.5, false, l));
      textoCentro(xs[2], COLS[2], meio, 10, false, ROTULO_UNIDADE[item.unidade]);
      textoDir(xs[4] - 4, meio, 10, false, numBR(item.quantidade));
      texto(xs[4] + 4, meio, 10, false, 'R$');
      textoDir(xs[5] - 4, meio, 10, false, brl(item.preco_unit_centavos).replace('R$ ', ''));
      texto(xs[5] + 4, meio, 10, false, 'R$');
      textoDir(X0 + LARG - 4, meio, 10, false, brl(item.total_centavos).replace('R$ ', ''));
      y -= altura;
    }
    linhaQuadro(18, (yTopo) => {
      retangulo(xs[0], yTopo, xs[2] - xs[0], 18);
      retangulo(xs[2], yTopo, xs[5] - xs[2], 18, CINZA);
      textoCentro(xs[2], xs[5] - xs[2], yTopo - 13, 10, true, 'VALOR TOTAL');
      retangulo(xs[5], yTopo, COLS[5], 18);
      texto(xs[5] + 4, yTopo - 13, 10, true, 'R$');
      textoDir(X0 + LARG - 4, yTopo - 13, 10, true, brl(secao.totalCentavos).replace('R$ ', ''));
    });
    y -= 18;
  }

  // Resumozinho de valores (A–G, como o dele).
  const largResumo = xs[4] - X0; // A até G
  garantir(18 + secoes.length * 18 + 20);
  linhaQuadro(18, (yTopo) => {
    retangulo(X0, yTopo, largResumo, 18, CINZA);
    textoCentro(X0, largResumo, yTopo - 13, 10.5, true, 'RESUMO DOS VALORES');
  });
  secoes.forEach((secao, i) => {
    linhaQuadro(18, (yTopo) => {
      retangulo(xs[0], yTopo, COLS[0], 18);
      textoCentro(xs[0], COLS[0], yTopo - 13, 10, false, String(i + 1));
      retangulo(xs[1], yTopo, COLS[1], 18);
      texto(xs[1] + 3, yTopo - 13, 9.5, false, secao.nome);
      retangulo(xs[2], yTopo, xs[4] - xs[2], 18);
      texto(xs[2] + 4, yTopo - 13, 9.5, false, 'R$');
      textoDir(xs[4] - 4, yTopo - 13, 9.5, false, brl(secao.totalCentavos).replace('R$ ', ''));
    });
  });
  const total = itens.reduce((s, i) => s + i.total_centavos, 0);
  linhaQuadro(20, (yTopo) => {
    retangulo(X0, yTopo, xs[2] - X0, 20, CINZA);
    textoDir(xs[2] - 20, yTopo - 14, 11.5, true, 'PREÇO TOTAL');
    retangulo(xs[2], yTopo, xs[4] - xs[2], 20, CINZA);
    texto(xs[2] + 6, yTopo - 14, 9.5, true, 'R$');
    textoDir(xs[4] - 6, yTopo - 14, 9.5, true, brl(total).replace('R$ ', ''));
  });
  y -= 16;

  // Bloco final dele, inteiro.
  for (const linhaBloco of blocoFinal(cab)) {
    if (linhaBloco.titulo) y -= 8;
    const linhasTexto = quebrarTexto(linhaBloco.texto, LARG - COLS[0] - 6, 10, linhaBloco.titulo);
    garantir(linhasTexto.length * 13 + 2);
    texto(X0, y - 10, 10, !!linhaBloco.titulo, linhaBloco.numero);
    linhasTexto.forEach((l, i) => texto(xs[1], y - 10 - i * 13, 10, !!linhaBloco.titulo, l));
    y -= linhasTexto.length * 13 + 2;
  }
  y -= 16;
  for (const s of ['No aguardo de um parecer favorável da parte de V.Sª, subscrevemo-nos.', 'Cordialmente,']) {
    garantir(15);
    texto(xs[1], y - 10, 10, false, s);
    y -= 15;
  }
  y -= 22;
  garantir(32);
  texto(xs[1], y - 10, 10, true, `${CONTRATADO}.`);
  texto(xs[1] + 40, y - 26, 10, false, dataExtenso(cab.dataEmissao));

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
