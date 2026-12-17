// Planilha impressa do orçamento (cliente), no mockup aprovado por
// Theophanes em 17/12/2026 (mockup-planilha-impressa-renovar): logo
// oficial exata, cabeçalho cliente/CNPJ/dados do galpão, seções
// numeradas, resumo com total por extenso, condições/não inclui/
// garantia (biblioteca de textos versionada) e assinaturas.
// Só itens públicos entram: indicadores internos R$/m², transporte/
// montagem separados, tabela, faixas e memorial NUNCA vão para o
// cliente (fronteira física). A mensagem "frete embutido no preço"
// não aparece (decisão 17/12/2026), mesmo em texto gravado antigo.
import { brl, ROTULO_UNIDADE, type ItemCalculado } from './motor-calculo';
import { LOGO_RENOVAR_CLARA_PNG_B64, LOGO_RENOVAR_CLARA_SVG } from './logo-renovar';
import { montarBlocoFinal, TEXTOS_V1, validarInterruptores, type InterruptoresTextos, type TextosBiblioteca } from './motor-textos';

export interface CabecalhoPlanilha {
  cliente: string;
  documentoRotulo?: string | null; // 'CPF: ...' só quando informado
  telefone?: string | null;
  email?: string | null;
  cidade: string;
  uf?: string | null;
  ruaBairro?: string | null;
  quadraLote?: string | null;
  referencia?: string | null;
  naoInclui?: string[];
  interruptores?: InterruptoresTextos;
  textos?: TextosBiblioteca;
  textosVersao?: number;
  responsavelTecnico?: string;
  creaResponsavel?: string;
  codigoObra: string | null;
  variante: string;
  revisaoRotulo: string;
  dataEmissao: string; // ISO
  validadeDias: number;
  largura: number | null;
  comprimento: number | null;
  peDireito: number | null;
  aguas?: number | null;
  inclinacaoPct?: number | null;
  navesQuantidade?: number | null;
  areaM2: number | null;
  prazoDias: number | null;
  pagamento: string;
  condicoes: string;
}

/** Sanitiza um trecho do nome do arquivo: sem acento, sem espaço, seguro. */
export function sanitizarNomeArquivo(texto: string | null | undefined, max = 48): string {
  const limpo = String(texto ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max).replace(/-+$/g, '');
  return limpo || 'sem-nome';
}

/**
 * Nome do Excel/PDF da planilha com valor:
 * cliente-projeto-revisão-obra-cidade (projeto = variante, obra =
 * código da obra), sanitizado para baixar em qualquer sistema.
 */
export function nomeArquivoPlanilha(cab: CabecalhoPlanilha, extensao: 'xlsx' | 'pdf'): string {
  const partes = [
    sanitizarNomeArquivo(cab.cliente),
    sanitizarNomeArquivo(cab.variante),
    sanitizarNomeArquivo(cab.revisaoRotulo, 16),
    sanitizarNomeArquivo(cab.codigoObra ?? 'obra', 24),
    sanitizarNomeArquivo(cab.cidade, 32),
  ];
  return `${partes.join('-')}.${extensao}`;
}

const CABECALHO_EMPRESA = [
  'Rua Padre João Galberto, 365, Centro, Eunápolis/BA',
  'Fone: (73) 3281-6893 · Celular: (73) 98897-7730',
  'CNPJ: 10.618.922/0002-00',
  'renovarconstrutora@gmail.com',
];
const CONTRATADO = 'RENOVAR PREMOLDADOS E CONSTRUÇÕES LTDA';
const ESCURO = '20262F';
const VERMELHO = 'C8102E';

/** Remove a mensagem do frete de qualquer texto visível, inclusive antigo. */
export const semMensagemFrete = (texto: string): string =>
  String(texto ?? '')
    .replace(/\s*\bFrete embutido no preço(?:\s+por\s+m²)?\s*\.?/gi, '')
    .replace(/\s*\bValores com frete embutido[^.]*\.?/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Data da emissão no fuso da obra, sem depender de locale do runtime. */
function partesData(iso: string): { dia: number; mes: number; ano: number } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) { const h = new Date(); return { dia: h.getDate(), mes: h.getMonth() + 1, ano: h.getFullYear() }; }
  const local = new Date(d.getTime() - 3 * 60 * 60 * 1000); // America/Sao_Paulo = UTC-3
  return { dia: local.getUTCDate(), mes: local.getUTCMonth() + 1, ano: local.getUTCFullYear() };
}
const dataBR = (iso: string): string => {
  const p = partesData(iso);
  return `${String(p.dia).padStart(2, '0')}/${String(p.mes).padStart(2, '0')}/${p.ano}`;
};
const dataExtenso = (iso: string): string => {
  const p = partesData(iso);
  return `Eunápolis/BA, ${p.dia} de ${MESES[p.mes - 1]} de ${p.ano}.`;
};
const numBR = (n: number | null | undefined, casas = 2): string =>
  (n == null || !Number.isFinite(n) ? '' : n.toFixed(casas).replace('.', ','));
const numEnxuto = (n: number): string =>
  Number.isInteger(n) ? String(n) : String(n).replace('.', ',');

/** Valor por extenso em pt-BR (reais e centavos). */
export function valorPorExtenso(centavos: number): string {
  const unidades = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove',
    'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const dezenas = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const centenas = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos',
    'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  const ate999 = (n: number): string => {
    if (n === 0) return '';
    if (n === 100) return 'cem';
    const partes: string[] = [];
    const c = Math.floor(n / 100); const resto = n % 100;
    if (c) partes.push(centenas[c]);
    if (resto >= 20) {
      partes.push(dezenas[Math.floor(resto / 10)]);
      if (resto % 10) partes.push(unidades[resto % 10]);
    } else if (resto) partes.push(unidades[resto]);
    return partes.join(' e ');
  };
  const inteiro = (n: number): string => {
    if (n === 0) return 'zero';
    const grupos: [number, string, string][] = [
      [1_000_000_000, 'bilhão', 'bilhões'], [1_000_000, 'milhão', 'milhões'], [1_000, 'mil', 'mil'],
    ];
    const partes: string[] = [];
    let resto = n;
    for (const [valor, singular, plural] of grupos) {
      const q = Math.floor(resto / valor);
      if (!q) continue;
      resto %= valor;
      if (valor === 1000 && q === 1) partes.push('mil');
      else partes.push(`${ate999(q)} ${q === 1 ? singular : plural}`);
    }
    if (resto) partes.push(ate999(resto));
    if (partes.length <= 1) return partes[0] ?? '';
    const usaE = resto > 0 && (resto < 100 || resto % 100 === 0);
    return usaE
      ? `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}`
      : partes.join(', ');
  };
  const total = Math.round(Math.abs(centavos));
  const reais = Math.floor(total / 100);
  const cents = total % 100;
  const partes: string[] = [];
  if (reais || !cents) {
    const moeda = reais === 1
      ? 'real'
      : (reais >= 1_000_000 && reais % 1_000_000 === 0 ? 'de reais' : 'reais');
    partes.push(`${inteiro(reais)} ${moeda}`);
  }
  if (cents) partes.push(`${inteiro(cents)} ${cents === 1 ? 'centavo' : 'centavos'}`);
  const texto = partes.join(' e ');
  return texto.charAt(0).toUpperCase() + texto.slice(1) + '.';
}

/** Detalhe público do item (sublinha do mockup), sem memória interna [E-02]. */
const DETALHE_PUBLICO_POR_CODIGO: Record<string, string> = {
  fundacao_m2:
    'Sapatas e cálices dos pilares já incluídos. Fundação em terreno com resistência igual ou superior a 2,0 kgf/cm², sem água ou rocha; o preço pode sofrer alteração após a sondagem.',
  estrutura_m2:
    'Pilares laterais das extremidades, tesouras e vigas tesoura já incluídos.',
  cobertura_m2: 'Telhas e terças já incluídas.',
  baldrame_m3: 'Sustentam a alvenaria/placas do fechamento.',
  banheiro_un: 'Execução conforme a solicitação.',
};
const DETALHE_PUBLICO: Record<string, string> = {
  'Fundação do galpão (sapatas e cálices)': DETALHE_PUBLICO_POR_CODIGO.fundacao_m2,
  'Esqueleto/estrutura pré-fabricada do galpão': DETALHE_PUBLICO_POR_CODIGO.estrutura_m2,
  'Cobertura comum (telhas e terças)': DETALHE_PUBLICO_POR_CODIGO.cobertura_m2,
  'Vigas baldrames (peças)': DETALHE_PUBLICO_POR_CODIGO.baldrame_m3,
  'Banheiro padrão (levante e instalações)': DETALHE_PUBLICO_POR_CODIGO.banheiro_un,
};
const codigoBaseDetalhe = (codigo?: string): string => {
  if (!codigo) return '';
  if (codigo.startsWith('padrao:')) return codigo.split(':')[1] ?? '';
  return codigo;
};
const descricaoItem = (item: ItemCalculado): { titulo: string; detalhe: string } => {
  const base = codigoBaseDetalhe(item.codigo);
  return {
    titulo: semMensagemFrete(item.descricao),
    detalhe: (base && DETALHE_PUBLICO_POR_CODIGO[base]) || DETALHE_PUBLICO[item.descricao] || '',
  };
};

interface SecaoPlanilha { nome: string; itens: ItemCalculado[]; totalCentavos: number }
function secoesDe(itens: ItemCalculado[]): SecaoPlanilha[] {
  const ordem: string[] = [];
  const mapa = new Map<string, ItemCalculado[]>();
  for (const i of itens) {
    if (!mapa.has(i.secao)) { mapa.set(i.secao, []); ordem.push(i.secao); }
    mapa.get(i.secao)!.push(i);
  }
  return ordem.map((nome) => ({
    nome, itens: mapa.get(nome)!,
    totalCentavos: mapa.get(nome)!.reduce((s, i) => s + i.total_centavos, 0),
  }));
}
const tituloSecao = (nome: string): string => {
  const baixo = nome.toLowerCase();
  return baixo.charAt(0).toUpperCase() + baixo.slice(1);
};
const areaDe = (cab: CabecalhoPlanilha): number | null =>
  cab.areaM2 ?? (cab.largura && cab.comprimento
    ? Math.round(cab.largura * cab.comprimento * 100) / 100 : null);
const localDaObra = (cab: CabecalhoPlanilha): string => {
  const cidade = (cab.cidade || 'Eunápolis').trim();
  const cidadeUf = cidade.includes('/') ? cidade : `${cidade}/${(cab.uf || 'BA').trim().toUpperCase()}`;
  return [cab.ruaBairro, cab.quadraLote, cab.referencia, cidadeUf]
    .map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');
};
const validadeDataBR = (cab: CabecalhoPlanilha): string => {
  const emissao = new Date(cab.dataEmissao);
  const baseMs = Number.isNaN(emissao.getTime()) ? Date.now() : emissao.getTime();
  return dataBR(new Date(baseMs + cab.validadeDias * 86_400_000).toISOString());
};
const coberturaRotulo = (cab: CabecalhoPlanilha): string | null => {
  if (!cab.aguas) return null;
  const base = cab.aguas === 1 ? 'Uma água' : cab.aguas === 2 ? 'Duas águas' : `${cab.aguas} águas`;
  return cab.inclinacaoPct ? `${base} · ${numEnxuto(cab.inclinacaoPct)}%` : base;
};
function specsDe(cab: CabecalhoPlanilha): { rotulo: string; valor: string }[] {
  const specs: { rotulo: string; valor: string }[] = [];
  if (cab.largura && cab.comprimento) {
    specs.push({ rotulo: 'Dimensões', valor: `${numEnxuto(cab.largura)} × ${numEnxuto(cab.comprimento)} m` });
  }
  const area = areaDe(cab);
  if (area) specs.push({ rotulo: 'Área', valor: `${numEnxuto(area)} m²` });
  if (cab.peDireito) specs.push({ rotulo: 'Pé-direito', valor: `${numEnxuto(cab.peDireito)} m` });
  const cobertura = coberturaRotulo(cab);
  if (cobertura) specs.push({ rotulo: 'Cobertura', valor: cobertura });
  if (cab.navesQuantidade && cab.navesQuantidade > 1) {
    specs.push({ rotulo: 'Naves', valor: String(cab.navesQuantidade) });
  }
  if (cab.prazoDias) specs.push({ rotulo: 'Prazo', valor: `${cab.prazoDias} dias` });
  return specs;
}

/** Bloco final da biblioteca de textos versionada + interruptores. */
function blocoFinal(cab: CabecalhoPlanilha): { numero: string; texto: string; titulo?: boolean }[] {
  const linhas = montarBlocoFinal(cab.textos ?? TEXTOS_V1, {
    prazoDias: cab.prazoDias,
    pagamento: cab.pagamento,
    validadeDias: cab.validadeDias,
    validadeData: validadeDataBR(cab),
    contratado: CONTRATADO,
    interruptores: validarInterruptores(cab.interruptores),
    naoInclui: cab.naoInclui ?? [],
  }).map((l) => ({ ...l, texto: semMensagemFrete(l.texto) }));
  const obs = semMensagemFrete(cab.condicoes);
  if (obs) linhas.splice(1, 0, { numero: '1.0', texto: `Observações: ${obs}` });
  return linhas;
}
const responsavelRotulo = (cab: CabecalhoPlanilha): string => {
  const resp = [cab.responsavelTecnico, cab.creaResponsavel ? `CREA ${cab.creaResponsavel}` : '']
    .map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');
  return resp ? `Responsável técnico · ${resp}` : 'Responsável técnico · Engenheiro Civil';
};

// ---------------- XLSX (OOXML mínimo, sem dependência) ----------------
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
const bytesDeB64 = (b64: string): Uint8Array =>
  Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// Estilos do mockup: grafite/vermelho da Renovar, fundo claro nos specs.
// 0 normal · 1 título · 2 negrito · 3 rótulo pequeno · 4 seção (grafite)
// · 5 cabeçalho tabela · 6 descrição · 7 moeda · 8 moeda negrito
// · 9 número · 10 texto quebrado · 11 centrado · 12 total grafite
// · 13 total valor grafite · 14 spec rótulo · 15 spec valor · 16 regra
// vermelha · 17 regra grafite · 18 branco negrito direita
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

// ---------------- PDF da planilha impressa, mesmo desenho ----------------
const winAnsi = (s: string): string =>
  s.replace(/[–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x00-\xFF]/g, '?');
const escPdf = (s: string): string => winAnsi(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
const corPdf = (hex: string): string => {
  const v = hex.replace('#', '');
  return [0, 2, 4].map((i) => (parseInt(v.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
};

/** Desenha a logo oficial exata (polígonos/caminho do SVG claro) no PDF. */
function opsLogo(x: number, y: number, w: number): string[] {
  const ops: string[] = [];
  const k = w / 1200;
  const h = 640 * k;
  const X = (v: number) => (x + v * k).toFixed(2);
  const Y = (v: number) => (y + h - v * k).toFixed(2);
  for (const m of LOGO_RENOVAR_CLARA_SVG.matchAll(/<polygon points="([^"]+)" fill="([^"]+)"\/>/g)) {
    const pts = m[1].trim().split(/\s+/).map((p) => p.split(',').map(Number));
    if (!pts.length) continue;
    ops.push(`${corPdf(m[2])} rg`, `${X(pts[0][0])} ${Y(pts[0][1])} m`,
      ...pts.slice(1).map((p) => `${X(p[0])} ${Y(p[1])} l`), 'h f');
  }
  for (const m of LOGO_RENOVAR_CLARA_SVG.matchAll(/<polyline points="([^"]+)" fill="none" stroke="([^"]+)" stroke-width="([\d.]+)"/g)) {
    const pts = m[1].trim().split(/\s+/).map((p) => p.split(',').map(Number));
    if (!pts.length) continue;
    ops.push(`${corPdf(m[2])} RG ${(Number(m[3]) * k).toFixed(2)} w`,
      `${X(pts[0][0])} ${Y(pts[0][1])} m`,
      ...pts.slice(1).map((p) => `${X(p[0])} ${Y(p[1])} l`), 'S');
  }
  for (const m of LOGO_RENOVAR_CLARA_SVG.matchAll(/<path d="([^"]+)" fill="([^"]+)"\/>/g)) {
    ops.push(`${corPdf(m[2])} rg`);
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
  const X0 = 40; const LARG = 515; const XF = X0 + LARG;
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
  const retangulo = (x: number, yTopo: number, w: number, h: number,
    fill?: string, borda?: string): void => {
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
  ops().push(...opsLogo(X0, y - 62, 150));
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
  const xTotal = X0 + 322; const wTotal = LARG - 322;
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
  const textoFinal = winAnsi(pdf);
  const bytes = new Uint8Array(textoFinal.length);
  for (let i = 0; i < textoFinal.length; i++) bytes[i] = textoFinal.charCodeAt(i) & 0xff;
  return bytes;
}

// ---------------- Prévia imprimível (print do cliente) ----------------
const escHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Mesma planilha impressa em HTML: prévia responsiva no celular (sem
 * rolagem lateral) e impressão A4 pelo navegador. Logo oficial exata
 * servida de /logo/renovar-logo-light.svg. Sem indicadores internos,
 * sem transporte/montagem separados e sem a mensagem do frete.
 */
export function gerarPlanilhaImpressaHtml(cab: CabecalhoPlanilha, itens: ItemCalculado[]): string {
  const secoes = secoesDe(itens);
  const totalCentavos = itens.reduce((s, i) => s + i.total_centavos, 0);
  const contato = [cab.documentoRotulo, cab.telefone, cab.email]
    .map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');
  const specs = specsDe(cab);
  const grupos: { titulo: string; linhas: { numero: string; texto: string }[] }[] = [];
  for (const l of blocoFinal(cab)) {
    if (l.titulo) grupos.push({ titulo: l.texto.replace(/:$/, ''), linhas: [] });
    else if (grupos.length) grupos[grupos.length - 1].linhas.push(l);
  }
  const linhasTabela = secoes.map((secao, si) => `
    <tr class="section-row"><td colspan="5"><span class="sec-n">${si + 1}</span><span class="sec-t">${escHtml(tituloSecao(secao.nome))}</span></td>
      <td class="r num">${escHtml(brl(secao.totalCentavos).replace('R$ ', ''))}</td></tr>
    ${secao.itens.map((item, ii) => {
      const d = descricaoItem(item);
      return `<tr class="item"><td class="idx">${si + 1}.${ii + 1}</td>
        <td class="desc">${escHtml(d.titulo)}${d.detalhe ? `<small>${escHtml(d.detalhe)}</small>` : ''}</td>
        <td class="qtd r num">${numBR(item.quantidade)}</td><td class="un c">${escHtml(ROTULO_UNIDADE[item.unidade])}</td>
        <td class="unit r num">${escHtml(brl(item.preco_unit_centavos).replace('R$ ', ''))}</td>
        <td class="meta num">${numBR(item.quantidade)} ${escHtml(ROTULO_UNIDADE[item.unidade])} × ${escHtml(brl(item.preco_unit_centavos))}</td>
        <td class="total r num">${escHtml(brl(item.total_centavos).replace('R$ ', ''))}</td></tr>`;
    }).join('')}`).join('');
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light">
<title>Orçamento ${escHtml(cab.codigoObra ?? '')} · ${escHtml(cab.revisaoRotulo)} · Renovar</title>
<style>
:root{--ink:#1c2128;--ink2:#454e5a;--muted:#78828f;--bg:#dfe3e9;--line:#d7dde5;--soft:#e8ecf1;--dark:#20262f;--red:#c8102e}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:14.5px;line-height:1.45}
.num{font-variant-numeric:tabular-nums;white-space:nowrap}
.bar{position:sticky;top:0;z-index:5;background:var(--dark);color:#e8ecf1}
.bar .in{max-width:900px;margin:0 auto;padding:10px 16px;display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.bar b{font-size:14px}.bar small{display:block;color:#aeb8c4;font-weight:400}
.bar button{margin-left:auto;border:0;background:#fff;color:var(--dark);font:inherit;font-weight:700;border-radius:8px;padding:9px 18px;min-height:40px;cursor:pointer}
.stage{padding:26px 14px 44px}.wrap{container-type:inline-size;max-width:820px;margin:0 auto}
.sheet{background:#fff;border-radius:4px;box-shadow:0 10px 34px rgba(28,33,40,.22);padding:44px 48px 36px}
.company{display:flex;align-items:flex-start;gap:18px;flex-wrap:wrap}
.logo{display:flex;flex-direction:column;align-items:center;gap:3px}
.logo img{display:block;width:205px;height:auto}
.logo .tag{color:var(--muted);font-size:11.5px;letter-spacing:.34em;text-transform:uppercase;font-weight:600;text-indent:.34em}
.meta{margin-left:auto;text-align:right;font-size:13px;color:var(--ink2)}
.meta .doc{font-weight:800;font-size:19px;color:var(--ink)}
.meta .empresa{color:var(--muted);font-size:11.5px;margin-top:6px}
.rule{height:3px;background:var(--dark);margin:20px 0 0;position:relative}
.rule::after{content:"";position:absolute;left:0;top:0;height:3px;width:120px;background:var(--red)}
.parties{display:grid;grid-template-columns:1fr 1fr;margin-top:22px;border:1px solid var(--line);border-radius:8px;overflow:hidden}
.party{padding:16px 18px}.party:first-child{border-right:1px solid var(--soft)}
.party h3{margin:0 0 8px;font-size:11.5px;letter-spacing:.09em;text-transform:uppercase;color:var(--muted)}
.party .who{font-weight:700;font-size:17px}.party .ln{color:var(--ink2);font-size:13.5px;margin-top:2px}
.specs{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));margin-top:14px;background:#f5f7fa;border:1px solid var(--soft);border-radius:8px;overflow:hidden}
.spec{padding:12px 14px;border-right:1px solid var(--soft)}.spec:last-child{border-right:0}
.spec .k{font-size:11px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--muted)}
.spec .v{font-weight:700;font-size:16.5px;margin-top:2px}
h2.titulo{font-size:19px;margin:26px 0 12px}
table{width:100%;border-collapse:collapse}
thead th{font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:var(--muted);text-align:left;padding:8px 10px;border-bottom:2px solid var(--dark)}
th.r,td.r{text-align:right}th.c,td.c{text-align:center}
tbody td{padding:9px 10px;border-bottom:1px solid var(--soft);vertical-align:top}
tr.section-row td{background:var(--dark);color:#fff;padding:9px 10px;border-bottom:0}
.sec-n{display:inline-block;background:rgba(255,255,255,.16);border-radius:5px;padding:1px 7px;font-size:12.5px;font-weight:600;margin-right:9px}
.sec-t{font-weight:700;letter-spacing:.04em;text-transform:uppercase;font-size:13.5px}
td.idx{color:var(--muted);font-size:12.5px;width:44px}
td.desc{font-weight:600}td.desc small{display:block;font-weight:400;color:var(--muted);font-size:12.5px;margin-top:1px}
td.qtd,td.un,td.unit{font-size:13px;color:var(--ink2)}
td.total{font-weight:600}td.meta{display:none}
.summary{display:grid;grid-template-columns:1fr 320px;gap:22px;margin-top:22px;align-items:start}
.summary h3,.terms h3{margin:0 0 10px;font-size:15px}
.sum-line{display:flex;justify-content:space-between;gap:14px;padding:6px 0;border-bottom:1px solid var(--soft);color:var(--ink2)}
.sum-line .num{color:var(--ink);font-weight:600}
.grand{background:var(--dark);color:#fff;border-radius:10px;padding:18px 20px}
.grand .k{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#aeb8c4}
.grand .v{font-weight:800;font-size:30px;margin-top:4px;white-space:nowrap}
.grand .words{color:#c3cad4;font-size:12.5px;margin-top:6px}
.terms{display:grid;grid-template-columns:1fr 1fr;gap:26px;margin-top:28px}
.terms ul{margin:0;padding-left:18px;color:var(--ink2)}.terms li{margin:4px 0}
.place-date{margin-top:34px;color:var(--ink2)}
.signs{display:grid;grid-template-columns:1fr 1fr;gap:44px;margin-top:44px}
.sign .line{border-top:1.5px solid var(--ink);padding-top:8px}
.sign .who{font-weight:700}.sign .role{color:var(--muted);font-size:13px}
.foot{margin-top:26px;padding-top:14px;border-top:1px solid var(--soft);display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap;color:var(--muted);font-size:12px}
@container (max-width:620px){
.sheet{padding:26px 18px 24px;border-radius:10px}.logo img{width:180px}
.meta{margin-left:0;text-align:left;width:100%}
.parties{grid-template-columns:1fr}.party:first-child{border-right:0;border-bottom:1px solid var(--soft)}
.specs{grid-template-columns:repeat(2,1fr)}.spec{border-bottom:1px solid var(--soft)}
thead{display:none}table,tbody,tr,td{display:block;width:100%}
tr.item{display:grid;grid-template-columns:36px 1fr auto;grid-template-areas:"idx desc total" "idx meta meta";padding:10px 2px;border-bottom:1px solid var(--soft);column-gap:6px}
tr.item td{border-bottom:0;padding:0}td.idx{grid-area:idx;padding-top:2px;width:auto}
td.desc{grid-area:desc}td.total{grid-area:total;text-align:right}
td.meta{display:block;grid-area:meta;color:var(--muted);font-size:12.5px;margin-top:3px}
td.qtd,td.un,td.unit{display:none}
tr.section-row{display:flex;align-items:center;justify-content:space-between;border-radius:7px;margin-top:14px;background:var(--dark)}
tr.section-row td{border-bottom:0;width:auto}
.summary{grid-template-columns:1fr}.grand .v{font-size:26px}
.terms{grid-template-columns:1fr;gap:20px}.signs{grid-template-columns:1fr;gap:36px}
}
@page{size:A4;margin:14mm 12mm}
@media print{body{background:#fff}.bar{display:none}.stage{padding:0}.wrap{max-width:none}
.sheet{box-shadow:none;border-radius:0;padding:0}
tr.section-row,tr.item,.grand{break-inside:avoid}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
</style></head><body>
<div class="bar"><div class="in"><div><b>Planilha do orçamento — como vai impressa</b>
<small>Orçamento ${escHtml(cab.codigoObra ?? '')} · ${escHtml(cab.revisaoRotulo)}</small></div>
<button type="button" onclick="window.print()">Imprimir</button></div></div>
<div class="stage"><div class="wrap"><article class="sheet" aria-label="Orçamento impresso">
<header class="company">
<div class="logo"><img src="/logo/renovar-logo-light.svg" alt="Renovar Pré-moldados"><div class="tag">Pré-moldados</div></div>
<div class="meta"><div class="doc">Orçamento ${escHtml(cab.codigoObra ?? '')}</div>
<div>${escHtml(cab.revisaoRotulo.replace('Rev.', 'Revisão'))} · ${dataBR(cab.dataEmissao)}</div>
<div>Válido até <b>${validadeDataBR(cab)}</b></div>
<div class="empresa">${CABECALHO_EMPRESA.map(escHtml).join('<br>')}</div></div>
</header><div class="rule"></div>
<section class="parties">
<div class="party"><h3>Cliente</h3><div class="who">${escHtml(cab.cliente)}</div>
${contato ? `<div class="ln">${escHtml(contato)}</div>` : ''}
<div class="ln">Contratado: ${escHtml(CONTRATADO)}</div></div>
<div class="party"><h3>Obra</h3><div class="who">Galpão pré-moldado</div>
<div class="ln">Local: ${escHtml(localDaObra(cab))}</div>
<div class="ln">Variante: ${escHtml(cab.variante)}</div></div>
</section>
${specs.length ? `<section class="specs" aria-label="Dados do galpão">${specs.map((s) =>
  `<div class="spec"><div class="k">${escHtml(s.rotulo)}</div><div class="v">${escHtml(s.valor)}</div></div>`).join('')}</section>` : ''}
<h2 class="titulo">Planilha do orçamento</h2>
<table><thead><tr><th>Item</th><th>Descrição</th><th class="r">Qtd</th><th class="c">Un</th>
<th class="r">Preço un. R$</th><th class="r">Total R$</th></tr></thead>
<tbody>${linhasTabela}</tbody></table>
<section class="summary"><div><h3>Resumo dos valores</h3>
${secoes.map((secao, i) => `<div class="sum-line"><span>${i + 1} · ${escHtml(tituloSecao(secao.nome))}</span><span class="num">${escHtml(brl(secao.totalCentavos))}</span></div>`).join('')}
</div><div class="grand"><div class="k">Total do orçamento</div>
<div class="v">${escHtml(brl(totalCentavos))}</div>
<div class="words">${escHtml(valorPorExtenso(totalCentavos))}</div></div></section>
<section class="terms">${grupos.map((g) => `<div><h3>${escHtml(g.titulo)}</h3><ul>${
  g.linhas.map((l) => `<li>${escHtml(l.texto)}</li>`).join('')}</ul></div>`).join('')}</section>
<p class="place-date">${escHtml(dataExtenso(cab.dataEmissao))}</p>
<section class="signs">
<div class="sign"><div class="line"><div class="who">Renovar Pré-moldados</div>
<div class="role">${escHtml(responsavelRotulo(cab))}</div></div></div>
<div class="sign"><div class="line"><div class="who">${escHtml(cab.cliente)}</div>
<div class="role">Aceite do cliente · assinatura e data</div></div></div>
</section>
<footer class="foot"><span>Renovar Pré-moldados · Eunápolis/BA</span>
<span>Orçamento ${escHtml(cab.codigoObra ?? '')} · ${escHtml(cab.revisaoRotulo)}</span></footer>
</article></div></div></body></html>`;
}
