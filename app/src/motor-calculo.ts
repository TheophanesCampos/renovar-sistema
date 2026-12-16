// Motor interno de orçamento do engenheiro — regras puras (sem banco).
//
// Método híbrido das planilhas dele, preservado: galpão padrão por índices
// R$/m² (fundação, estrutura, cobertura) e o que foge do padrão por peça/
// volume/área/comprimento/unidade/verba. Quantitativos vêm do anteprojeto
// (plugin Revit, contrato obra+variante+revisão) ou de preenchimento manual
// assistido. Conferência ficha x quantitativos só avisa; quem decide é ele.
// O multiplicador comercial específico das planilhas antigas fica fora,
// por decisão dele. Nada daqui (tabela, faixa, composição) vai para a
// planilha com valor do diretor/cliente.
//
// Contrato 2.0 (caps. 8/9, 16/12/2026): geminado é UMA obra e um
// orçamento; o pilar compartilhado entra uma vez só nos quantitativos
// e no peso de transporte. A conferência recalcula a geometria
// esperada (naves, tocos do baldrame, calhas da divisa) e avisa
// divergência — inclusive pilar geminado contado em dobro.
import { alturaBaldrame, baldrameFrenteFundo, normalizarNaves } from '../public/previa/desenho.js';

export type Unidade = 'm2' | 'm3' | 'm' | 'un' | 'vb';
export const UNIDADES: Unidade[] = ['m2', 'm3', 'm', 'un', 'vb'];
export const ROTULO_UNIDADE: Record<Unidade, string> = {
  m2: 'm²', m3: 'm³', m: 'm', un: 'un', vb: 'vb',
};

export interface PrecoTabela {
  codigo: string;
  descricao: string;
  secao: string;
  unidade: Unidade;
  preco_min_centavos: number;
  preco_max_centavos: number;
  preco_padrao_centavos: number;
  ordem: number;
}

/** Categorias da tabela interna, no desenho das planilhas dele. Preço nasce
 * zerado: quem preenche é o engenheiro, na tela do motor. */
export const MODELO_PRECOS: Omit<PrecoTabela, 'preco_min_centavos' | 'preco_max_centavos' | 'preco_padrao_centavos'>[] = [
  { codigo: 'fundacao_m2', descricao: 'Fundação do galpão (sapatas e cálices)', secao: 'ESTRUTURA GERAL', unidade: 'm2', ordem: 10 },
  { codigo: 'estrutura_m2', descricao: 'Estrutura pré-fabricada do galpão', secao: 'ESTRUTURA GERAL', unidade: 'm2', ordem: 20 },
  { codigo: 'cobertura_m2', descricao: 'Cobertura (telhas e terças)', secao: 'ESTRUTURA GERAL', unidade: 'm2', ordem: 30 },
  { codigo: 'calha_m', descricao: 'Calha pré-fabricada', secao: 'ESTRUTURA GERAL', unidade: 'm', ordem: 40 },
  { codigo: 'fechamento_m2', descricao: 'Fechamento (placas/alvenaria/telha)', secao: 'FECHAMENTOS', unidade: 'm2', ordem: 50 },
  { codigo: 'baldrame_m3', descricao: 'Vigas baldrames (peças)', secao: 'ADICIONAIS', unidade: 'm3', ordem: 60 },
  { codigo: 'peca_m3', descricao: 'Peças adicionais pré-moldadas (pilares, vigas)', secao: 'ADICIONAIS', unidade: 'm3', ordem: 70 },
  { codigo: 'marquise_m2', descricao: 'Marquise pré-fabricada', secao: 'ADICIONAIS', unidade: 'm2', ordem: 80 },
  { codigo: 'anexo_m2', descricao: 'Anexo pré-fabricado (estrutura e cobertura)', secao: 'ADICIONAIS', unidade: 'm2', ordem: 90 },
  { codigo: 'laje_m2', descricao: 'Laje pré-moldada do mezanino/pavimento', secao: 'MEZANINO', unidade: 'm2', ordem: 100 },
  { codigo: 'escada_un', descricao: 'Escada pré-moldada', secao: 'MEZANINO', unidade: 'un', ordem: 110 },
  { codigo: 'piso_m2', descricao: 'Piso de concreto', secao: 'ADICIONAIS', unidade: 'm2', ordem: 120 },
  { codigo: 'porta_un', descricao: 'Porta/portão', secao: 'ITENS COMPLEMENTARES', unidade: 'un', ordem: 130 },
  { codigo: 'banheiro_un', descricao: 'Banheiro (levante e instalações)', secao: 'ITENS COMPLEMENTARES', unidade: 'un', ordem: 140 },
  { codigo: 'captacao_vb', descricao: 'Captação de águas pluviais', secao: 'ITENS COMPLEMENTARES', unidade: 'vb', ordem: 150 },
  { codigo: 'obra_civil_vb', descricao: 'Obras civis especiais (composição manual)', secao: 'SERVIÇOS ADICIONAIS/OBRAS CIVIS', unidade: 'vb', ordem: 160 },
];

export interface PecaQuantitativo {
  tipo: string;
  descricao: string;
  secao?: string | null;
  comprimento_m?: number | null;
  quantidade: number;
  volume_m3?: number | null; // total das peças, quando o plugin já soma
}

export interface ItemQuantitativo {
  codigo: string; // código da tabela, ou 'manual'
  descricao: string;
  secao?: string;
  unidade: Unidade;
  quantidade: number;
  preco_centavos?: number | null; // verba/manual: preço fechado dele
}

export interface Quantitativos {
  versao: string;
  identificacao: { obraCodigo?: string | null; fichaId?: string | null; variante?: string | null; revisao?: string | null };
  areas: { projecao_m2?: number | null; cobertura_m2?: number | null; fechamento_m2?: number | null; laje_m2?: number | null; piso_m2?: number | null; marquise_m2?: number | null; anexo_m2?: number | null };
  comprimentos: { calha_m?: number | null; baldrame_m?: number | null };
  volumes: { baldrame_m3?: number | null };
  pecas: PecaQuantitativo[];
  itens: ItemQuantitativo[];
  peso_total_t?: number | null; // peso das peças p/ transporte (Revit ou manual)
  avisos: string[];
  // Contrato 2.0 (decisões de 16/12/2026): campos aceitos quando vierem,
  // nunca exigidos. esquerda = de quem olha da rua; pé-direito = início do
  // console; pórtico/baldrame/terça até 7,20 m; naves do geminado e
  // baldrame com tocos alimentam a conferência por peça.
  tecnico: {
    caimento?: string | null;
    secoesPilares?: unknown;
    fundacao?: unknown;
    solo?: unknown;
    afastamentos?: unknown;
    vaosPorticos?: number[];
    naves?: unknown;
    baldrame?: unknown;
  };
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const numPos = (v: unknown, max = 1_000_000): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : (v as number);
  return typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= max ? n : null;
};
const texto = (v: unknown, max = 300): string => String(v ?? '').trim().slice(0, max);

/** Valida/normaliza o JSON de quantitativos (Revit ou manual). Devolve null
 * se não dá para entender; campo desconhecido é ignorado, nunca quebra. */
export function validarQuantitativos(corpo: unknown): Quantitativos | null {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) return null;
  const b = corpo as Obj;
  const areasBrutas = obj(b.areas);
  const compBrutos = obj(b.comprimentos);
  const volBrutos = obj(b.volumes);
  const areas: Quantitativos['areas'] = {};
  for (const k of ['projecao_m2', 'cobertura_m2', 'fechamento_m2', 'laje_m2', 'piso_m2', 'marquise_m2', 'anexo_m2'] as const) {
    areas[k] = numPos(areasBrutas[k]);
  }
  const pecas: PecaQuantitativo[] = [];
  if (Array.isArray(b.pecas)) {
    for (const p of b.pecas.slice(0, 500)) {
      const po = obj(p);
      const qtd = numPos(po.quantidade, 100_000);
      if (!qtd) continue;
      pecas.push({
        tipo: texto(po.tipo, 60) || 'peca',
        descricao: texto(po.descricao) || texto(po.tipo, 60) || 'Peça pré-moldada',
        secao: texto(po.secao, 60) || null,
        comprimento_m: numPos(po.comprimento_m, 200),
        quantidade: qtd,
        volume_m3: numPos(po.volume_m3, 100_000),
      });
    }
  }
  const itens: ItemQuantitativo[] = [];
  if (Array.isArray(b.itens)) {
    for (const i of b.itens.slice(0, 300)) {
      const io = obj(i);
      const qtd = numPos(io.quantidade, 1_000_000);
      const unidade = UNIDADES.includes(io.unidade as Unidade) ? (io.unidade as Unidade) : null;
      if (!qtd || !unidade || !texto(io.descricao)) continue;
      const preco = io.preco_centavos != null ? Number(io.preco_centavos)
        : io.preco != null ? Math.round(Number(io.preco) * 100) : null;
      itens.push({
        codigo: texto(io.codigo, 60) || 'manual',
        descricao: texto(io.descricao),
        secao: texto(io.secao, 80) || undefined,
        unidade,
        quantidade: qtd,
        preco_centavos: preco != null && Number.isInteger(preco) && preco >= 0 ? preco : null,
      });
    }
  }
  const id = obj(b.identificacao);
  return {
    versao: texto(b.versao, 20) || '1.0',
    identificacao: {
      obraCodigo: texto(id.obraCodigo, 40) || null,
      fichaId: texto(id.fichaId, 80) || null,
      variante: texto(id.variante, 120) || null,
      revisao: texto(id.revisao, 40) || null,
    },
    areas,
    comprimentos: { calha_m: numPos(compBrutos.calha_m, 100_000), baldrame_m: numPos(compBrutos.baldrame_m, 100_000) },
    volumes: { baldrame_m3: numPos(volBrutos.baldrame_m3, 100_000) },
    pecas,
    itens,
    peso_total_t: numPos(b.peso_total_t ?? b.pesoTotalT, 100_000),
    avisos: Array.isArray(b.avisos) ? b.avisos.map((a) => texto(a, 500)).filter(Boolean).slice(0, 50) : [],
    tecnico: (() => {
      const t = obj(b.tecnico);
      return {
        caimento: texto(t.caimento, 80) || null,
        secoesPilares: t.secoesPilares ?? t.secoes_pilares ?? null,
        fundacao: t.fundacao ?? null,
        solo: t.solo ?? null,
        afastamentos: t.afastamentos ?? null,
        vaosPorticos: Array.isArray(t.vaosPorticos)
          ? t.vaosPorticos.map((v) => numPos(v, 100)).filter((v): v is number => v != null).slice(0, 200)
          : [],
        naves: t.naves ?? null,
        baldrame: t.baldrame ?? null,
      };
    })(),
  };
}

export interface DadosFichaMotor {
  largura: number | null;
  comprimento: number | null;
  peDireito: number | null;
  aguas: number | null;
  inclinacaoPct: number | null;
  adicionais: Record<string, boolean>;
  calhaLados: number;
  naves: { quantidade: number; larguras: number[] };
  vaosPorticos: number[];
  pilaresOitao: number;
  baldrameOnde: string | null;
  apoioFrente: string;
  apoioFundo: string;
}

/** Extrai da ficha (dados JSON da solicitação) o que o motor confere. */
export function dadosFichaMotor(dados: Obj): DadosFichaMotor {
  const galpao = obj(dados.galpao);
  const telhado = obj(galpao.telhado);
  const ad = obj(dados.adicionais);
  const mez = obj(ad.mezanino ?? dados.mezanino);
  const lados = obj(dados.lados);
  const tecnico = obj(dados.tecnico);
  const tem = (v: unknown): boolean => v === true || obj(v).tem === true;
  const naves = normalizarNaves(galpao as Record<string, unknown>);
  const comprimento = numPos(galpao.comprimento, 1000);
  const vaosFicha = Array.isArray(tecnico.vaosPorticos)
    ? tecnico.vaosPorticos.map((v) => numPos(v, 100)).filter((v): v is number => v != null)
    : [];
  const vaosPorticos = vaosFicha.length ? vaosFicha
    : comprimento ? Array.from({ length: Math.max(1, Math.ceil(comprimento / 7.2)) },
        () => comprimento / Math.max(1, Math.ceil(comprimento / 7.2))) : [];
  return {
    largura: numPos(galpao.largura, 500),
    comprimento,
    peDireito: numPos(galpao.peDireito, 50),
    aguas: numPos(telhado.aguas, 4),
    // Inclinação que vale é a técnica.
    inclinacaoPct: numPos(tecnico.inclinacaoPct, 100) ?? numPos(telhado.inclinacaoPct, 100),
    adicionais: {
      piso: tem(ad.piso ?? dados.piso),
      baldrame: tem(ad.baldrame),
      marquise: tem(ad.marquise),
      anexo: tem(ad.anexo),
      mezanino: mez.tipo === 'total' || mez.tipo === 'parcial',
    },
    calhaLados: ['frente', 'fundo', 'esquerda', 'direita'].filter((l) => obj(lados[l]).calha === true).length,
    naves: { quantidade: naves.quantidade, larguras: naves.larguras },
    vaosPorticos,
    pilaresOitao: Math.max(0, Math.round(Number(tecnico.pilaresIntermediarios ?? 1)) || 0),
    baldrameOnde: texto(obj(dados.baldrame).onde ?? obj(ad.baldrame).onde, 30) || null,
    apoioFrente: tecnico.apoioFrente === 'viga' ? 'viga' : 'tesoura',
    apoioFundo: tecnico.apoioFundo === 'viga' ? 'viga' : 'tesoura',
  };
}

export interface GeometriaEsperada {
  nPorticos: number;
  pilaresLaterais: number;
  pilaresGeminados: number; // compartilhados: uma vez só
  pilaresOitao: number;
  tocos: number;
  calices: number;
  sapatas: number;
  tesouras: number;
  vigasOitao: number;
  baldrameVolumeM3: number;
  calhaDivisaM: number;
}

/**
 * Geometria esperada a partir da ficha (regra caps. 8/9): contagem de
 * peças para conferir os quantitativos do anteprojeto. Pilar geminado
 * compartilhado conta uma vez; toco só existe com baldrame
 * frente/fundo e tem fundação igual à do oitão (cálice + sapata).
 */
export function geometriaEsperada(ficha: DadosFichaMotor): GeometriaEsperada {
  const nNaves = ficha.naves.quantidade;
  const nPorticos = ficha.vaosPorticos.length + 1;
  const baldrameTransversal = ficha.adicionais.baldrame
    && ['perimetro', 'frente_fundo'].includes(ficha.baldrameOnde ?? 'perimetro');
  const baldrameLongitudinal = ficha.adicionais.baldrame
    && ['perimetro', 'laterais'].includes(ficha.baldrameOnde ?? 'perimetro');
  const bf = baldrameFrenteFundo(ficha.naves.larguras, ficha.pilaresOitao);
  const tocos = baldrameTransversal ? bf.tocos.length : 0;
  const pilaresLaterais = 2 * nPorticos;
  const pilaresGeminados = (nNaves - 1) * nPorticos;
  const pilaresOitao = 2 * nNaves * ficha.pilaresOitao;
  let baldrameVolumeM3 = 0;
  if (baldrameTransversal) {
    for (const nave of bf.naves) baldrameVolumeM3 += 2 * nave.k * nave.vao * nave.altura * 0.15;
  }
  if (baldrameLongitudinal) {
    // Laterais externas + divisa(s), entre pórticos, sem toco.
    const volumeEixo = ficha.vaosPorticos.reduce((soma, vao) => soma + vao * alturaBaldrame(vao) * 0.15, 0);
    baldrameVolumeM3 += (nNaves + 1) * volumeEixo;
  }
  const extremidadesViga = (ficha.apoioFrente === 'viga' ? 1 : 0) + (ficha.apoioFundo === 'viga' ? 1 : 0);
  return {
    nPorticos,
    pilaresLaterais,
    pilaresGeminados,
    pilaresOitao,
    tocos,
    calices: pilaresLaterais + pilaresGeminados + pilaresOitao + tocos,
    sapatas: pilaresLaterais + pilaresGeminados + pilaresOitao + tocos,
    tesouras: Math.max(0, nPorticos - extremidadesViga) * nNaves,
    vigasOitao: extremidadesViga * nNaves * (ficha.pilaresOitao + 1),
    baldrameVolumeM3: Math.round(baldrameVolumeM3 * 1000) / 1000,
    calhaDivisaM: 2 * (nNaves - 1) * (ficha.comprimento ?? 0),
  };
}

export const areaProjecaoFicha = (f: DadosFichaMotor): number | null =>
  f.largura && f.comprimento ? Math.round(f.largura * f.comprimento * 100) / 100 : null;

/** Conferência ficha x quantitativos: avisa divergência, nunca bloqueia. */
export function conferirQuantitativos(ficha: DadosFichaMotor, q: Quantitativos): string[] {
  const avisos: string[] = [...q.avisos];
  const projFicha = areaProjecaoFicha(ficha);
  const proj = q.areas.projecao_m2 ?? null;
  if (projFicha && proj && Math.abs(proj - projFicha) / projFicha > 0.02) {
    avisos.push(`Área de projeção do anteprojeto (${proj} m²) difere da ficha (${projFicha} m²). Conferir antes de publicar.`);
  }
  if (!proj && !projFicha) avisos.push('Sem largura/comprimento na ficha nem área de projeção nos quantitativos: fundação/estrutura por m² ficam sem base.');
  if (q.areas.cobertura_m2 && proj && q.areas.cobertura_m2 < proj) {
    avisos.push('Área de cobertura menor que a projeção: conferir beiral/inclinação.');
  }
  if (ficha.adicionais.mezanino && !q.areas.laje_m2) avisos.push('Mezanino marcado na ficha, mas sem área de laje nos quantitativos.');
  if (!ficha.adicionais.mezanino && q.areas.laje_m2) avisos.push('Área de laje nos quantitativos sem mezanino marcado na ficha.');
  if (ficha.adicionais.piso && !q.areas.piso_m2) avisos.push('Piso marcado na ficha: sem área própria, o motor usa a projeção. Conferir.');
  if (ficha.adicionais.baldrame && !q.volumes.baldrame_m3 && !q.comprimentos.baldrame_m) {
    avisos.push('Baldrame marcado na ficha, mas sem volume/comprimento nos quantitativos.');
  }
  if (ficha.adicionais.marquise && !q.areas.marquise_m2) avisos.push('Marquise marcada na ficha, mas sem área nos quantitativos.');
  if (ficha.adicionais.anexo && !q.areas.anexo_m2) avisos.push('Anexo marcado na ficha, mas sem área nos quantitativos.');
  if (ficha.calhaLados > 0 && !q.comprimentos.calha_m) avisos.push('Calha marcada em lado(s) da ficha, mas sem comprimento nos quantitativos.');
  for (const p of q.pecas) {
    if (!p.volume_m3) avisos.push(`Peça "${p.descricao}" sem volume: entra na conferência, mas não precifica por m³.`);
  }
  // Pórtico até 7,20 m (decisão dele): acima disso, avisa para conferir.
  for (const vao of q.tecnico.vaosPorticos ?? []) {
    if (vao > 7.2) avisos.push(`Vão de pórtico de ${String(vao).replace('.', ',')} m acima de 7,20 m: conferir modulação.`);
  }
  // Geometria esperada (caps. 8/9): naves, geminado uma vez, tocos.
  const somaNaves = ficha.naves.larguras.reduce((a, v) => a + v, 0);
  if (ficha.naves.quantidade > 1 && ficha.largura && Math.abs(somaNaves - ficha.largura) > 0.02) {
    avisos.push(`Larguras das naves somam ${String(Math.round(somaNaves * 100) / 100).replace('.', ',')} m e a largura total da ficha é ${String(ficha.largura).replace('.', ',')} m. Conferir.`);
  }
  ficha.naves.larguras.forEach((w, i) => {
    if (w > 23) avisos.push(`Nave ${i + 1} com ${String(w).replace('.', ',')} m, acima de 23 m: fora do padrão da tesoura Delta.`);
  });
  const esperado = geometriaEsperada(ficha);
  const normalizarTipo = (t: string): string => t.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_');
  const esperadoPorTipo: Record<string, [number, string]> = {
    pilar_lateral: [esperado.pilaresLaterais, 'pilares laterais'],
    pilar_geminado: [esperado.pilaresGeminados, 'pilares geminados compartilhados'],
    pilar_oitao: [esperado.pilaresOitao, 'pilares de oitão'],
    toco: [esperado.tocos, 'tocos do baldrame'],
    toco_baldrame: [esperado.tocos, 'tocos do baldrame'],
    calice: [esperado.calices, 'cálices'],
    sapata: [esperado.sapatas, 'sapatas'],
    tesoura: [esperado.tesouras, 'tesouras'],
    viga_oitao: [esperado.vigasOitao, 'vigas de oitão'],
    viga_inclinada: [esperado.vigasOitao, 'vigas de oitão'],
  };
  for (const peca of q.pecas) {
    const alvo = esperadoPorTipo[normalizarTipo(peca.tipo)];
    if (alvo && peca.quantidade !== alvo[0]) {
      avisos.push(normalizarTipo(peca.tipo) === 'pilar_geminado' && peca.quantidade > alvo[0]
        ? `Quantitativos trazem ${peca.quantidade} pilares geminados e o esperado é ${alvo[0]}: o pilar compartilhado entra uma vez só no orçamento e no transporte. Conferir duplicidade.`
        : `Quantitativos trazem ${peca.quantidade} ${alvo[1]} e o esperado pela ficha é ${alvo[0]}. Conferir.`);
    }
  }
  if (ficha.adicionais.baldrame && q.volumes.baldrame_m3 && esperado.baldrameVolumeM3 > 0
    && Math.abs(q.volumes.baldrame_m3 - esperado.baldrameVolumeM3) / esperado.baldrameVolumeM3 > 0.1) {
    avisos.push(`Volume de baldrame dos quantitativos (${String(q.volumes.baldrame_m3).replace('.', ',')} m³) difere do esperado pela regra H=vao/12 (${String(esperado.baldrameVolumeM3).replace('.', ',')} m³). Conferir.`);
  }
  if (esperado.calhaDivisaM > 0 && q.comprimentos.calha_m && q.comprimentos.calha_m < esperado.calhaDivisaM) {
    avisos.push(`Comprimento de calha (${String(q.comprimentos.calha_m).replace('.', ',')} m) menor que só as duas calhas de cada divisa do geminado (${String(esperado.calhaDivisaM).replace('.', ',')} m). Conferir.`);
  }
  return [...new Set(avisos)];
}

export interface ItemCalculado {
  secao: string;
  codigo: string;
  descricao: string;
  unidade: Unidade;
  quantidade: number;
  preco_unit_centavos: number;
  total_centavos: number;
  origem: 'tabela' | 'manual' | 'verba';
  // Memória interna (nunca vai para a planilha com valor):
  faixa_min_centavos?: number;
  faixa_max_centavos?: number;
}

export interface ResultadoMotor {
  itens: ItemCalculado[];
  secoes: { secao: string; total_centavos: number }[];
  total_centavos: number;
  area_m2: number | null;
  avisos: string[];
  completo: boolean; // false se algum item ficou sem preço
}

/**
 * Calcula o orçamento: quantitativos + ficha + tabela dele.
 * precosEscolhidos: {codigo: centavos} quando ele escolhe o ponto da faixa;
 * sem escolha, vale o preço padrão da tabela. Item manual/verba (secador,
 * obras civis) entra com preço fechado dele, composição fica na memória.
 */
export function calcularOrcamentoMotor(
  ficha: DadosFichaMotor,
  q: Quantitativos,
  tabela: PrecoTabela[],
  precosEscolhidos: Record<string, number> = {},
  itensManuais: ItemQuantitativo[] = [],
): ResultadoMotor {
  const avisos = conferirQuantitativos(ficha, q);
  const porCodigo = new Map(tabela.map((p) => [p.codigo, p]));
  const itens: ItemCalculado[] = [];
  const projecao = q.areas.projecao_m2 ?? areaProjecaoFicha(ficha);
  const cobertura = q.areas.cobertura_m2 ?? projecao;

  const adicionar = (
    codigo: string,
    quantidade: number | null | undefined,
    descricaoExtra?: string,
  ): void => {
    if (!quantidade || quantidade <= 0) return;
    const preco = porCodigo.get(codigo);
    if (!preco) {
      avisos.push(`Código "${codigo}" não está na tabela de preços: item não precificado.`);
      return;
    }
    const escolhido = precosEscolhidos[codigo];
    const unit = Number.isInteger(escolhido) && escolhido >= 0 ? escolhido : preco.preco_padrao_centavos;
    if (unit <= 0) avisos.push(`"${preco.descricao}" sem preço na tabela/escolha: preencher antes de publicar.`);
    if (preco.preco_min_centavos > 0 && preco.preco_max_centavos > 0
      && (unit < preco.preco_min_centavos || unit > preco.preco_max_centavos)) {
      avisos.push(`Preço de "${preco.descricao}" fora da faixa da tabela. Conferir.`);
    }
    itens.push({
      secao: preco.secao,
      codigo,
      descricao: descricaoExtra ?? preco.descricao,
      unidade: preco.unidade,
      quantidade: Math.round(quantidade * 100) / 100,
      preco_unit_centavos: unit,
      total_centavos: Math.round(quantidade * unit),
      origem: 'tabela',
      faixa_min_centavos: preco.preco_min_centavos,
      faixa_max_centavos: preco.preco_max_centavos,
    });
  };

  // Galpão padrão por índices R$/m², como nas planilhas dele.
  adicionar('fundacao_m2', projecao);
  adicionar('estrutura_m2', projecao);
  adicionar('cobertura_m2', cobertura);
  adicionar('calha_m', q.comprimentos.calha_m);
  adicionar('fechamento_m2', q.areas.fechamento_m2);
  adicionar('baldrame_m3', q.volumes.baldrame_m3);
  adicionar('marquise_m2', q.areas.marquise_m2);
  adicionar('anexo_m2', q.areas.anexo_m2);
  adicionar('laje_m2', q.areas.laje_m2);
  adicionar('piso_m2', q.areas.piso_m2 ?? (ficha.adicionais.piso ? projecao : null));

  // Peças do anteprojeto por volume (o que foge do padrão).
  for (const p of q.pecas) {
    if (!p.volume_m3) continue;
    adicionar('peca_m3', p.volume_m3,
      `${p.descricao} (${p.quantidade} un${p.comprimento_m ? ` x ${String(p.comprimento_m).replace('.', ',')} m` : ''})`);
  }

  // Itens avulsos dos quantitativos + manuais/verba (secador, obras civis).
  for (const item of [...q.itens, ...itensManuais]) {
    if (item.codigo !== 'manual' && porCodigo.has(item.codigo) && item.preco_centavos == null) {
      adicionar(item.codigo, item.quantidade, item.descricao);
      continue;
    }
    const unit = item.preco_centavos ?? 0;
    if (unit <= 0) avisos.push(`Item manual "${item.descricao}" sem preço fechado.`);
    itens.push({
      secao: item.secao || 'SERVIÇOS ADICIONAIS/OBRAS CIVIS',
      codigo: item.codigo,
      descricao: item.descricao,
      unidade: item.unidade,
      quantidade: item.quantidade,
      preco_unit_centavos: unit,
      total_centavos: Math.round(item.quantidade * unit),
      origem: item.unidade === 'vb' ? 'verba' : 'manual',
    });
  }

  const secoesMap = new Map<string, number>();
  for (const i of itens) secoesMap.set(i.secao, (secoesMap.get(i.secao) ?? 0) + i.total_centavos);
  const secoes = [...secoesMap.entries()].map(([secao, total_centavos]) => ({ secao, total_centavos }));
  return {
    itens,
    secoes,
    total_centavos: itens.reduce((s, i) => s + i.total_centavos, 0),
    area_m2: projecao,
    avisos: [...new Set(avisos)],
    completo: itens.length > 0 && itens.every((i) => i.preco_unit_centavos > 0),
  };
}

/** Itens públicos da planilha com valor: sem faixa, sem origem, sem memória. */
export function itensPublicos(itens: ItemCalculado[]): Omit<ItemCalculado, 'faixa_min_centavos' | 'faixa_max_centavos' | 'origem' | 'codigo'>[] {
  return itens.map(({ faixa_min_centavos: _a, faixa_max_centavos: _b, origem: _c, codigo: _d, ...resto }) => resto);
}

export const brl = (centavos: number): string =>
  `R$ ${(centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Resumo público que alimenta a Rev.00 (o que o diretor vê). */
export function resumoPublico(r: ResultadoMotor, varianteNome: string): string {
  const linhas = r.secoes.map((s) => `${s.secao}: ${brl(s.total_centavos)}`);
  return `Variante "${varianteNome}". ${linhas.join(' · ')}. Total ${brl(r.total_centavos)}${r.area_m2 ? ` para ${String(r.area_m2).replace('.', ',')} m²` : ''}. Planilha com valor em anexo; anteprojeto conforme solicitação.`;
}

// ---------- Insumos e custo de distância (só engenheiro) ----------
// Preço padrão Eunápolis já inclui fabricação, entrega e montagem LOCAL.
// Outra cidade entra só como ACRÉSCIMO incremental, descontando o campo
// "já incluso no preço padrão" para não cobrar duas vezes. O acréscimo é
// embutido no preço final (distribuído nos itens); a memória (viagens,
// diesel, equipe, segurança) nunca vai para a planilha com valor.

export interface InsumosMotor {
  capacidadeCaminhaoT: number;
  aproveitamentoCargaPct: number; // peça longa/volume pode gerar viagem extra
  motoristaPorViagemCentavos: number;
  dieselCentavosLitro: number;
  consumoIdaCarregadoKmL: number;
  consumoVoltaVazioKmL: number;
  desgasteCentavosKm: number;
  pedagioPorViagemCentavos: number;
  marmitaCentavos: number;
  refeicoesPorDia: number;
  hospedagemCentavosPessoaNoite: number;
  carroConsumoKmL: number;
  carroCombustivelCentavosLitro: number;
  carroAluguelCentavosDia: number;
  tecnicoSegurancaCentavosDia: number;
  certificadosCentavos: number;
  epiCentavosPessoa: number;
  examesCentavosPessoa: number;
  responsavelTecnico: string;
  creaResponsavel: string;
}

export const INSUMOS_PADRAO: InsumosMotor = {
  capacidadeCaminhaoT: 8,
  aproveitamentoCargaPct: 100,
  motoristaPorViagemCentavos: 25_000, // R$ 250/viagem (número dele)
  dieselCentavosLitro: 800,           // R$ 8/l (número dele)
  consumoIdaCarregadoKmL: 3.5,        // toco carregado 3,5–5,0; ANTT 3,95
  consumoVoltaVazioKmL: 4.5,
  desgasteCentavosKm: 0,
  pedagioPorViagemCentavos: 0,
  marmitaCentavos: 2_500,
  refeicoesPorDia: 1,
  hospedagemCentavosPessoaNoite: 0,   // 0 = equipe volta todo dia
  carroConsumoKmL: 10,
  carroCombustivelCentavosLitro: 650,
  carroAluguelCentavosDia: 0,
  tecnicoSegurancaCentavosDia: 0,
  certificadosCentavos: 0,
  epiCentavosPessoa: 0,
  examesCentavosPessoa: 0,
  responsavelTecnico: '',
  creaResponsavel: '',
};

export function validarInsumos(v: unknown, base: InsumosMotor = INSUMOS_PADRAO): InsumosMotor {
  const o = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const n = (k: keyof InsumosMotor, min: number, max: number): number => {
    const valor = Number(o[k]);
    return Number.isFinite(valor) && valor >= min && valor <= max ? valor : (base[k] as number);
  };
  const cent = (k: keyof InsumosMotor): number => Math.round(n(k, 0, 100_000_000));
  return {
    capacidadeCaminhaoT: n('capacidadeCaminhaoT', 0.1, 100),
    aproveitamentoCargaPct: n('aproveitamentoCargaPct', 1, 100),
    motoristaPorViagemCentavos: cent('motoristaPorViagemCentavos'),
    dieselCentavosLitro: cent('dieselCentavosLitro'),
    consumoIdaCarregadoKmL: n('consumoIdaCarregadoKmL', 0.1, 30),
    consumoVoltaVazioKmL: n('consumoVoltaVazioKmL', 0.1, 30),
    desgasteCentavosKm: cent('desgasteCentavosKm'),
    pedagioPorViagemCentavos: cent('pedagioPorViagemCentavos'),
    marmitaCentavos: cent('marmitaCentavos'),
    refeicoesPorDia: n('refeicoesPorDia', 0, 4),
    hospedagemCentavosPessoaNoite: cent('hospedagemCentavosPessoaNoite'),
    carroConsumoKmL: n('carroConsumoKmL', 0.1, 40),
    carroCombustivelCentavosLitro: cent('carroCombustivelCentavosLitro'),
    carroAluguelCentavosDia: cent('carroAluguelCentavosDia'),
    tecnicoSegurancaCentavosDia: cent('tecnicoSegurancaCentavosDia'),
    certificadosCentavos: cent('certificadosCentavos'),
    epiCentavosPessoa: cent('epiCentavosPessoa'),
    examesCentavosPessoa: cent('examesCentavosPessoa'),
    responsavelTecnico: String(o.responsavelTecnico ?? base.responsavelTecnico).trim().slice(0, 160),
    creaResponsavel: String(o.creaResponsavel ?? base.creaResponsavel).trim().slice(0, 80),
  };
}

export interface EntradaDistancia {
  distanciaKm: number | null;      // só ida, fábrica -> obra; editável
  pesoPecasT: number | null;       // dos quantitativos ou manual
  jaInclusoCentavos: number;       // já cobrado no preço padrão Eunápolis
  pessoasEquipe: number;
  diasMontagem: number;
  noitesFora: number;              // 0 = volta todo dia
  viagensCarro: number | null;     // null = 1 por dia de montagem
  empresaExigente: boolean;
  diasTecnicoSeguranca: number | null; // null = dias de montagem
}

export interface ResultadoDistancia {
  distanciaKm: number;
  pesoPecasT: number;
  viagensCaminhao: number;
  custoPorViagemCentavos: number;
  transporteCentavos: number;
  equipeCentavos: number;
  segurancaCentavos: number;
  brutoCentavos: number;
  jaInclusoCentavos: number;
  acrescimoCentavos: number; // o que embute no preço, sem aparecer
  avisos: string[];
}

const numOu = (v: unknown, padrao: number, min = 0, max = 1_000_000): number => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : padrao;
};

export function validarEntradaDistancia(v: unknown): EntradaDistancia {
  const o = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const opcional = (k: string, max: number): number | null => {
    if (o[k] == null || o[k] === '') return null;
    const n = Number(o[k]);
    return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
  };
  return {
    distanciaKm: opcional('distanciaKm', 5000),
    pesoPecasT: opcional('pesoPecasT', 100_000),
    jaInclusoCentavos: Math.round(numOu(o.jaInclusoCentavos, 0, 0, 1_000_000_000)),
    pessoasEquipe: Math.round(numOu(o.pessoasEquipe, 0, 0, 200)),
    diasMontagem: Math.round(numOu(o.diasMontagem, 0, 0, 730)),
    noitesFora: Math.round(numOu(o.noitesFora, 0, 0, 730)),
    viagensCarro: opcional('viagensCarro', 1000),
    empresaExigente: o.empresaExigente === true,
    diasTecnicoSeguranca: opcional('diasTecnicoSeguranca', 730),
  };
}

/** Peso das peças: quantitativo explícito ou volume de concreto x 2,5 t/m³. */
export function pesoPecasToneladas(q: Quantitativos): number | null {
  const explicito = (q as unknown as { peso_total_t?: number | null }).peso_total_t;
  if (explicito && explicito > 0) return explicito;
  const volume = q.pecas.reduce((s, p) => s + (p.volume_m3 ?? 0), 0)
    + (q.volumes.baldrame_m3 ?? 0);
  return volume > 0 ? Math.round(volume * 2.5 * 100) / 100 : null;
}

/**
 * Custo de distância INCREMENTAL sobre o preço padrão Eunápolis.
 * Sem distância ou sem peso, acréscimo zero com aviso (nunca inventa).
 */
export function calcularDistancia(
  entrada: EntradaDistancia,
  insumos: InsumosMotor,
  pesoDosQuantitativos: number | null,
): ResultadoDistancia {
  const avisos: string[] = [];
  const distanciaKm = entrada.distanciaKm ?? 0;
  const pesoPecasT = entrada.pesoPecasT ?? pesoDosQuantitativos ?? 0;
  if (!entrada.distanciaKm) avisos.push('Distância não informada: custo de distância fora do preço. Informe os km de ida para embutir.');
  if (entrada.distanciaKm && !pesoPecasT) avisos.push('Sem peso das peças (quantitativos sem volume/peso): transporte não calculado.');
  if (entrada.pesoPecasT && pesoDosQuantitativos
    && Math.abs(entrada.pesoPecasT - pesoDosQuantitativos) / pesoDosQuantitativos > 0.1) {
    avisos.push(`Peso manual (${entrada.pesoPecasT} t) difere do anteprojeto (${pesoDosQuantitativos} t). Conferir.`);
  }
  const capacidadeUtil = insumos.capacidadeCaminhaoT * (insumos.aproveitamentoCargaPct / 100);
  const viagensCaminhao = distanciaKm > 0 && pesoPecasT > 0 && capacidadeUtil > 0
    ? Math.ceil(pesoPecasT / capacidadeUtil) : 0;
  if (viagensCaminhao && insumos.aproveitamentoCargaPct < 100) {
    avisos.push(`Aproveitamento de ${insumos.aproveitamentoCargaPct}% da carga: ${viagensCaminhao} viagens (peça longa/volume pode gerar viagem extra).`);
  }
  const custoPorViagemCentavos = Math.round(
    insumos.motoristaPorViagemCentavos
    + (distanciaKm / insumos.consumoIdaCarregadoKmL) * insumos.dieselCentavosLitro
    + (distanciaKm / insumos.consumoVoltaVazioKmL) * insumos.dieselCentavosLitro
    + 2 * distanciaKm * insumos.desgasteCentavosKm
    + insumos.pedagioPorViagemCentavos,
  );
  const transporteCentavos = viagensCaminhao * custoPorViagemCentavos;

  const viagensCarro = entrada.viagensCarro ?? entrada.diasMontagem;
  const equipeCentavos = distanciaKm > 0 ? Math.round(
    entrada.pessoasEquipe * entrada.diasMontagem * insumos.refeicoesPorDia * insumos.marmitaCentavos
    + entrada.pessoasEquipe * entrada.noitesFora * insumos.hospedagemCentavosPessoaNoite
    + viagensCarro * 2 * distanciaKm / insumos.carroConsumoKmL * insumos.carroCombustivelCentavosLitro
    + entrada.diasMontagem * insumos.carroAluguelCentavosDia,
  ) : 0;
  if (distanciaKm > 0 && entrada.diasMontagem > 0 && entrada.noitesFora === 0
    && insumos.hospedagemCentavosPessoaNoite > 0) {
    avisos.push('Equipe voltando todo dia (sem hospedagem). Se dormir fora, informe as noites.');
  }

  const diasTecnico = entrada.diasTecnicoSeguranca ?? entrada.diasMontagem;
  const segurancaCentavos = entrada.empresaExigente ? Math.round(
    diasTecnico * insumos.tecnicoSegurancaCentavosDia
    + insumos.certificadosCentavos
    + entrada.pessoasEquipe * (insumos.epiCentavosPessoa + insumos.examesCentavosPessoa),
  ) : 0;

  const brutoCentavos = transporteCentavos + equipeCentavos + segurancaCentavos;
  const acrescimoCentavos = Math.max(brutoCentavos - entrada.jaInclusoCentavos, 0);
  if (entrada.jaInclusoCentavos > brutoCentavos && brutoCentavos > 0) {
    avisos.push('Já incluso no preço padrão maior que o custo de distância: acréscimo zero, sem desconto automático.');
  }
  return {
    distanciaKm, pesoPecasT, viagensCaminhao, custoPorViagemCentavos,
    transporteCentavos, equipeCentavos, segurancaCentavos, brutoCentavos,
    jaInclusoCentavos: entrada.jaInclusoCentavos, acrescimoCentavos, avisos,
  };
}

/**
 * Embute o acréscimo de distância nos itens públicos, proporcional ao
 * valor de cada um (frete embutido no preço, como é regra da Renovar).
 * A planilha soma o total final sem mostrar a memória.
 */
export function embutirAcrescimo(itens: ItemCalculado[], acrescimoCentavos: number): ItemCalculado[] {
  if (!acrescimoCentavos || !itens.length) return itens;
  const total = itens.reduce((s, i) => s + i.total_centavos, 0);
  if (total <= 0) return itens;
  let distribuido = 0;
  return itens.map((item, idx) => {
    const parte = idx === itens.length - 1
      ? acrescimoCentavos - distribuido
      : Math.round(acrescimoCentavos * item.total_centavos / total);
    distribuido += parte;
    const novoTotal = item.total_centavos + parte;
    return {
      ...item,
      total_centavos: novoTotal,
      preco_unit_centavos: item.quantidade > 0 ? Math.round(novoTotal / item.quantidade) : item.preco_unit_centavos,
    };
  });
}

/** Bloco "Não inclui" gerado do escopo marcado na ficha + itens vendidos. */
export function naoIncluiDoEscopo(ficha: DadosFichaMotor, itens: ItemCalculado[], captacaoAgua: boolean | null): string[] {
  const codigos = new Set(itens.map((i) => i.codigo));
  const fora: string[] = [];
  if (!ficha.adicionais.piso && !codigos.has('piso_m2')) fora.push('piso');
  if (!codigos.has('fechamento_m2')) fora.push('fechamento lateral');
  if (!ficha.adicionais.baldrame && !codigos.has('baldrame_m3')) fora.push('vigas baldrames');
  if (!ficha.adicionais.marquise && !codigos.has('marquise_m2')) fora.push('marquise');
  if (!ficha.adicionais.anexo && !codigos.has('anexo_m2')) fora.push('anexo');
  if (!ficha.adicionais.mezanino && !codigos.has('laje_m2')) fora.push('mezanino/laje');
  if (captacaoAgua !== true && !codigos.has('captacao_vb')) fora.push('captação de águas pluviais');
  fora.push('terraplanagem/aterro');
  // Itens especiais (muro de arrimo, fundação em estaca) entram na elaboração
  // como item manual/verba: se já estão no orçamento, saem do "não inclui".
  const textosItens = itens.map((i) => `${i.codigo} ${i.descricao}`.toLowerCase()).join(' ');
  if (!/muro|arrimo|conten/.test(textosItens)) fora.push('muro de arrimo/contenção');
  if (!/estaca|fundação especial|fundacao especial/.test(textosItens)) fora.push('fundação especial (estacas)');
  fora.push('portões e instalações não listados nos itens');
  return fora;
}
