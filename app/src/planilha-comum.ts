// Helpers e tipos compartilhados da planilha impressa do cliente
// (XLSX, PDF e prévia HTML). Sem indicadores internos, sem transporte/
// montagem separados e sem a mensagem "frete embutido no preço".
import type { ItemCalculado } from './motor-calculo';
import {
  montarBlocoFinal,
  TEXTOS_V1,
  validarInterruptores,
  type InterruptoresTextos,
  type TextosBiblioteca,
} from './motor-textos';

export interface ClausulaCustomItem {
  on: boolean;
  txt: string;
}

export interface ClausulasCustom {
  condicoes?: ClausulaCustomItem[];
  contratante?: ClausulaCustomItem[];
  contratado?: ClausulaCustomItem[];
  consideracoes?: ClausulaCustomItem[];
}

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
  clausulasCustom?: ClausulasCustom | null;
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
  prazoACombinar?: boolean;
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

export const CABECALHO_EMPRESA = [
  'Rua Padre João Galberto, 365, Centro, Eunápolis/BA',
  'Fone: (73) 3281-6893 · Celular: (73) 98897-7730',
  'CNPJ: 10.618.922/0002-00',
  'renovarconstrutora@gmail.com',
];
export const CONTRATADO = 'RENOVAR PREMOLDADOS E CONSTRUÇÕES LTDA';
export const ESCURO = '20262F';
export const VERMELHO = 'C8102E';

/** Remove a mensagem do frete de qualquer texto visível, inclusive antigo. */
export const semMensagemFrete = (texto: string): string =>
  String(texto ?? '')
    .replace(/\s*\bFrete embutido no preço(?:\s+por\s+m²)?\s*\.?/gi, '')
    .replace(/\s*\bValores com frete embutido[^.]*\.?/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Data da emissão no fuso da obra (America/Sao_Paulo = UTC-3). */
function partesData(iso: string): { dia: number; mes: number; ano: number } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    const h = new Date();
    return { dia: h.getDate(), mes: h.getMonth() + 1, ano: h.getFullYear() };
  }
  const local = new Date(d.getTime() - 3 * 60 * 60 * 1000);
  return { dia: local.getUTCDate(), mes: local.getUTCMonth() + 1, ano: local.getUTCFullYear() };
}

export const dataBR = (iso: string): string => {
  const p = partesData(iso);
  return `${String(p.dia).padStart(2, '0')}/${String(p.mes).padStart(2, '0')}/${p.ano}`;
};

export const dataExtenso = (iso: string): string => {
  const p = partesData(iso);
  return `Eunápolis/BA, ${p.dia} de ${MESES[p.mes - 1]} de ${p.ano}.`;
};

export const numBR = (n: number | null | undefined, casas = 2): string =>
  (n == null || !Number.isFinite(n) ? '' : n.toFixed(casas).replace('.', ','));

export const numEnxuto = (n: number): string =>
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
    const c = Math.floor(n / 100);
    const resto = n % 100;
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

export const descricaoItem = (item: ItemCalculado): { titulo: string; detalhe: string } => {
  const base = codigoBaseDetalhe(item.codigo);
  const padrao = (base && DETALHE_PUBLICO_POR_CODIGO[base]) || DETALHE_PUBLICO[item.descricao] || '';
  const detalhe = item.nota !== undefined ? semMensagemFrete(item.nota) : padrao;
  return {
    titulo: semMensagemFrete(item.descricao),
    detalhe,
  };
};

export interface SecaoPlanilha {
  nome: string;
  itens: ItemCalculado[];
  totalCentavos: number;
}

export function secoesDe(itens: ItemCalculado[]): SecaoPlanilha[] {
  const ordem: string[] = [];
  const mapa = new Map<string, ItemCalculado[]>();
  for (const i of itens) {
    if (!mapa.has(i.secao)) { mapa.set(i.secao, []); ordem.push(i.secao); }
    mapa.get(i.secao)!.push(i);
  }
  return ordem.map((nome) => ({
    nome,
    itens: mapa.get(nome)!,
    totalCentavos: mapa.get(nome)!.reduce((s, i) => s + i.total_centavos, 0),
  }));
}

export const tituloSecao = (nome: string): string => {
  const baixo = nome.toLowerCase();
  return baixo.charAt(0).toUpperCase() + baixo.slice(1);
};

const areaDe = (cab: CabecalhoPlanilha): number | null =>
  cab.areaM2 ?? (cab.largura && cab.comprimento
    ? Math.round(cab.largura * cab.comprimento * 100) / 100 : null);

export const localDaObra = (cab: CabecalhoPlanilha): string => {
  const cidade = (cab.cidade || 'Eunápolis').trim();
  const cidadeUf = cidade.includes('/') ? cidade : `${cidade}/${(cab.uf || 'BA').trim().toUpperCase()}`;
  return [cab.ruaBairro, cab.quadraLote, cab.referencia, cidadeUf]
    .map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');
};

export const validadeDataBR = (cab: CabecalhoPlanilha): string => {
  const emissao = new Date(cab.dataEmissao);
  const baseMs = Number.isNaN(emissao.getTime()) ? Date.now() : emissao.getTime();
  return dataBR(new Date(baseMs + cab.validadeDias * 86_400_000).toISOString());
};

const coberturaRotulo = (cab: CabecalhoPlanilha): string | null => {
  if (!cab.aguas) return null;
  const base = cab.aguas === 1 ? 'Uma água' : cab.aguas === 2 ? 'Duas águas' : `${cab.aguas} águas`;
  return cab.inclinacaoPct ? `${base} · ${numEnxuto(cab.inclinacaoPct)}%` : base;
};

export function specsDe(cab: CabecalhoPlanilha): { rotulo: string; valor: string }[] {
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
  if (cab.prazoACombinar) specs.push({ rotulo: 'Prazo', valor: 'A combinar' });
  else if (cab.prazoDias) specs.push({ rotulo: 'Prazo', valor: `${cab.prazoDias} dias` });
  return specs;
}

/** Bloco final da biblioteca de textos versionada + interruptores ou cláusulas customizadas. */
export function blocoFinal(cab: CabecalhoPlanilha): { numero: string; texto: string; titulo?: boolean }[] {
  if (cab.clausulasCustom && typeof cab.clausulasCustom === 'object') {
    const prazoTxt = cab.prazoACombinar ? 'a combinar' : (cab.prazoDias ? `${cab.prazoDias} DIAS` : 'a combinar');
    const pagTxt = (cab.pagamento || '').trim() || 'a combinar';
    const valData = validadeDataBR(cab);
    const interpolar = (s: string): string => semMensagemFrete(
      s.replace(/\{prazo\}/g, prazoTxt)
        .replace(/\{pagamento\}/g, pagTxt)
        .replace(/\{validadeDias\}/g, String(cab.validadeDias || 15))
        .replace(/\{validadeData\}/g, valData)
        .replace(/\{contratado\}/g, CONTRATADO),
    );
    const grupos: Array<[string, keyof ClausulasCustom, string]> = [
      ['1', 'condicoes', 'CONDIÇÕES COMERCIAIS'],
      ['2', 'contratante', 'OBRIGAÇÕES DO CONTRATANTE'],
      ['3', 'contratado', 'OBRIGAÇÕES DO CONTRATADO'],
      ['4', 'consideracoes', 'CONSIDERAÇÕES GERAIS'],
    ];
    const saida: { numero: string; texto: string; titulo?: boolean }[] = [];
    for (const [num, chave, tit] of grupos) {
      const ativos = (cab.clausulasCustom[chave] ?? [])
        .filter((c) => c && c.on && String(c.txt ?? '').trim())
        .map((c) => interpolar(String(c.txt).trim()));
      if (!ativos.length) continue;
      saida.push({ numero: num, texto: tit, titulo: true });
      ativos.forEach((txt, idx) => saida.push({ numero: `${num}.${idx + 1}`, texto: txt }));
    }
    if (saida.length) return saida;
  }
  const linhas = montarBlocoFinal(cab.textos ?? TEXTOS_V1, {
    prazoDias: cab.prazoACombinar ? null : cab.prazoDias,
    pagamento: cab.pagamento,
    validadeDias: cab.validadeDias,
    validadeData: validadeDataBR(cab),
    contratado: CONTRATADO,
    interruptores: validarInterruptores(cab.interruptores),
    naoInclui: cab.naoInclui ?? [],
  }).map((l) => {
    let texto = semMensagemFrete(l.texto);
    if (cab.prazoACombinar && /^Prazo\b/i.test(texto)) {
      texto = 'Prazo de entrega: a combinar.';
    }
    return { ...l, texto };
  });
  const obs = semMensagemFrete(cab.condicoes);
  if (obs) linhas.splice(1, 0, { numero: '1.0', texto: `Observações: ${obs}` });
  return linhas;
}

export const responsavelRotulo = (cab: CabecalhoPlanilha): string => {
  const resp = [cab.responsavelTecnico, cab.creaResponsavel ? `CREA ${cab.creaResponsavel}` : '']
    .map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');
  return resp ? `Responsável técnico · ${resp}` : 'Responsável técnico · Engenheiro Civil';
};
