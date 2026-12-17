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
  { codigo: 'fundacao_m3', descricao: 'Fundação (volume de concreto)', secao: 'ESTRUTURA GERAL', unidade: 'm3', ordem: 15 },
  { codigo: 'estrutura_m2', descricao: 'Esqueleto/estrutura pré-fabricada do galpão', secao: 'ESTRUTURA GERAL', unidade: 'm2', ordem: 20 },
  { codigo: 'cobertura_m2', descricao: 'Cobertura comum (telhas e terças)', secao: 'ESTRUTURA GERAL', unidade: 'm2', ordem: 30 },
  { codigo: 'calha_m', descricao: 'Calha pré-fabricada', secao: 'ESTRUTURA GERAL', unidade: 'm', ordem: 40 },
  { codigo: 'fechamento_m2', descricao: 'Fechamento em alvenaria de blocos de concreto ou placas de concreto', secao: 'FECHAMENTOS', unidade: 'm2', ordem: 50 },
  { codigo: 'baldrame_m3', descricao: 'Vigas baldrames (peças)', secao: 'ADICIONAIS', unidade: 'm3', ordem: 60 },
  { codigo: 'peca_m3', descricao: 'Peças adicionais pré-moldadas (pilares, vigas)', secao: 'ADICIONAIS', unidade: 'm3', ordem: 70 },
  { codigo: 'marquise_m2', descricao: 'Marquise pré-fabricada', secao: 'ADICIONAIS', unidade: 'm2', ordem: 80 },
  { codigo: 'anexo_m2', descricao: 'Anexo pré-fabricado (estrutura e cobertura)', secao: 'ADICIONAIS', unidade: 'm2', ordem: 90 },
  { codigo: 'lanternim_m2', descricao: 'Lanternim (largura 2 m)', secao: 'ADICIONAIS', unidade: 'm2', ordem: 95 },
  { codigo: 'laje_m2', descricao: 'Laje PI pré-moldada do mezanino/pavimento', secao: 'MEZANINO', unidade: 'm2', ordem: 100 },
  { codigo: 'escada_un', descricao: 'Escada pré-moldada', secao: 'MEZANINO', unidade: 'un', ordem: 110 },
  { codigo: 'piso_m2', descricao: 'Piso estrutural 12 cm (30 ton, FCK 30)', secao: 'ADICIONAIS', unidade: 'm2', ordem: 120 },
  { codigo: 'porta_un', descricao: 'Porta automática 5x6 / portão (execução)', secao: 'ITENS COMPLEMENTARES', unidade: 'un', ordem: 130 },
  { codigo: 'banheiro_un', descricao: 'Banheiro padrão (levante e instalações)', secao: 'ITENS COMPLEMENTARES', unidade: 'un', ordem: 140 },
  { codigo: 'captacao_vb', descricao: 'Captação de águas pluviais', secao: 'ITENS COMPLEMENTARES', unidade: 'vb', ordem: 150 },
  { codigo: 'obra_civil_vb', descricao: 'Obras civis especiais (composição manual)', secao: 'SERVIÇOS ADICIONAIS/OBRAS CIVIS', unidade: 'vb', ordem: 160 },
];

/**
 * Tabela oficial inicial: Eunápolis, bloco RENOVAR-2025 da aba
 * PREÇOS PADRÃO de MODELO_DE_ORCAMENTO-RENOVAR-REV04.xlsx.
 * DÚVIDAS registradas (confirmar com Theophanes): (1) a tabela 2025
 * continua vigente em 2026? (2) padrão = máximo da planilha e faixas
 * mínimo/máximo da planilha mantidas; o +25%/-15% pedido só foi
 * aplicado onde a planilha traz um valor único sem faixa (porta
 * automática e banheiro padrão) — se o +25%/-15% vale para todas as
 * linhas substituindo as faixas da planilha, é trocar aqui e gerar
 * versão nova. Anexo/marquise/lanternim só têm valor na coluna
 * INCOLAJES (230/180/150), sem Eunápolis: nascem ZERADOS, sem inventar.
 * Fechamento em alvenaria de blocos de concreto ou placas de concreto
 * tem um preço só em 2025 (240/260), por isso um código só. Baldrame por m³ usa o preço de peças
 * adicionais; fundação por m³ é linha própria da planilha.
 */
export const TABELA_OFICIAL_NOME = 'Padrão Eunápolis 2025 (oficial inicial)';
const faixa = (min: number, max: number) => ({
  preco_min_centavos: Math.round(min * 100),
  preco_max_centavos: Math.round(max * 100),
  preco_padrao_centavos: Math.round(max * 100), // padrão = máximo (provisório)
});
const unico = (valor: number) => ({
  preco_min_centavos: Math.round(valor * 0.85 * 100),
  preco_max_centavos: Math.round(valor * 1.25 * 100),
  preco_padrao_centavos: Math.round(valor * 100),
});
const zerado = { preco_min_centavos: 0, preco_max_centavos: 0, preco_padrao_centavos: 0 };
export const PRECOS_OFICIAIS_EUNAPOLIS_2025: Record<string, {
  preco_min_centavos: number; preco_max_centavos: number; preco_padrao_centavos: number;
}> = {
  fundacao_m2: faixa(55, 70),
  fundacao_m3: faixa(1250, 1350),
  estrutura_m2: faixa(270, 300),
  cobertura_m2: faixa(110, 120),
  calha_m: faixa(350, 440),
  fechamento_m2: faixa(240, 260),
  baldrame_m3: faixa(5550, 5700),
  peca_m3: faixa(5550, 5700),
  marquise_m2: zerado, // só INCOLAJES 180; sem Eunápolis
  anexo_m2: zerado, // só INCOLAJES 230; sem Eunápolis
  lanternim_m2: zerado, // só INCOLAJES 150; sem Eunápolis
  laje_m2: faixa(350, 380),
  escada_un: faixa(25000, 29000),
  piso_m2: faixa(230, 250),
  porta_un: unico(15000),
  banheiro_un: unico(20000),
  captacao_vb: zerado,
  obra_civil_vb: zerado,
};
export const tabelaOficialEunapolis2025 = (): PrecoTabela[] => MODELO_PRECOS.map((m) => ({
  ...m, ...(PRECOS_OFICIAIS_EUNAPOLIS_2025[m.codigo] ?? zerado),
}));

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
  catalogo_id?: string | null; // item especial do cadastro (só engenheiro)
  adicionar_ao_catalogo?: boolean; // salvar este item novo no cadastro
}

export interface ModeloQuantitativos {
  largura_m?: number | null;
  comprimento_m?: number | null;
  pe_direito_m?: number | null;
  area_projecao_m2?: number | null;
  aguas?: number | null;
  inclinacao_pct?: number | null;
  naves: { quantidade?: number | null; larguras_m: number[] };
  mezanino: {
    tem?: boolean | null;
    tipo?: 'total' | 'parcial' | 'nao' | null;
    de_m?: number | null;
    ate_m?: number | null;
    altura_m?: number | null;
    escada?: boolean | null;
  };
  adicionais: Record<'piso' | 'baldrame' | 'marquise' | 'anexo' | 'mezanino', boolean | null>;
  adicionais_explicitos: Partial<Record<'piso' | 'baldrame' | 'marquise' | 'anexo' | 'mezanino', boolean>>;
  baldrame_onde?: string | null;
  fechamento: { area_m2?: number | null; tipo?: string | null; lados: string[] };
  calha_lados: string[];
}

export interface Quantitativos {
  versao: string;
  identificacao: { obraCodigo?: string | null; fichaId?: string | null; variante?: string | null; revisao?: string | null };
  areas: { projecao_m2?: number | null; cobertura_m2?: number | null; fechamento_m2?: number | null; laje_m2?: number | null; piso_m2?: number | null; marquise_m2?: number | null; anexo_m2?: number | null; lanternim_m2?: number | null; banheiro_m2?: number | null };
  comprimentos: { calha_m?: number | null; baldrame_m?: number | null };
  volumes: { baldrame_m3?: number | null; fundacao_m3?: number | null; escada_m3?: number | null; piso_m3?: number | null };
  // Conversões interno -> cliente: o motor calcula na unidade interna
  // (m³ da escada/piso, m² CUB do banheiro, m² do portão) e a planilha
  // mostra a unidade do cliente (un/m²/valor unitário). A memória
  // interna guarda a origem; nada disso vai para o diretor/cliente.
  escada: { quantidade?: number | null; volume_m3?: number | null };
  piso: { area_m2?: number | null; volume_m3?: number | null; espessura_m?: number | null };
  banheiro: { quantidade?: number | null; area_m2?: number | null };
  portoes: { descricao: string; quantidade: number; largura_m?: number | null; altura_m?: number | null; area_m2?: number | null }[];
  pecas: PecaQuantitativo[];
  itens: ItemQuantitativo[];
  // Peso: peso_total_t é o total explícito devolvido pelo modelo;
  // peso_transportavel_t é só o que viaja (pré-moldadas). Sapatas e
  // cálices moldados no local entram em peso_fundacao_local_t e nunca
  // no transporte. Sem os campos novos, peso_total_t mantém a leitura
  // legada: peso transportável das peças, sem fundação local.
  peso_total_t?: number | null;
  peso_transportavel_t?: number | null;
  peso_fundacao_local_t?: number | null;
  peso_telha_incluido?: boolean | null;
  modelo: ModeloQuantitativos;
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
  for (const k of ['projecao_m2', 'cobertura_m2', 'fechamento_m2', 'laje_m2', 'piso_m2', 'marquise_m2', 'anexo_m2', 'lanternim_m2', 'banheiro_m2'] as const) {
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
        catalogo_id: texto(io.catalogo_id, 80) || null,
        adicionar_ao_catalogo: io.adicionar_ao_catalogo === true,
      });
    }
  }
  const escadaBruta = obj(b.escada);
  const pisoBruto = obj(b.piso);
  const banheiroBruto = obj(b.banheiro);
  const portoes: Quantitativos['portoes'] = [];
  if (Array.isArray(b.portoes)) {
    for (const bruto of b.portoes.slice(0, 100)) {
      const po = obj(bruto);
      const qtd = numPos(po.quantidade, 10_000) ?? 1;
      const largura = numPos(po.largura_m, 100);
      const altura = numPos(po.altura_m, 100);
      portoes.push({
        descricao: texto(po.descricao) || 'Portão (execução)',
        quantidade: qtd,
        largura_m: largura,
        altura_m: altura,
        area_m2: numPos(po.area_m2, 100_000) ?? (largura && altura ? Math.round(largura * altura * qtd * 100) / 100 : null),
      });
    }
  }
  const id = obj(b.identificacao);
  const boolOuNull = (v: unknown): boolean | null =>
    v === true ? true : v === false ? false : null;
  const temOuNull = (v: unknown): boolean | null => {
    if (typeof v === 'boolean') return v;
    const o = obj(v);
    if (typeof o.tem === 'boolean') return o.tem;
    if (o.tipo === 'total' || o.tipo === 'parcial') return true;
    if (o.tipo === 'nao') return false;
    return null;
  };
  const ladosValidos = (v: unknown): string[] => {
    const lista = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[ ,;]+/) : [];
    return [...new Set(lista.map((x) => texto(x, 30).toLowerCase())
      .filter((x) => ['frente', 'fundo', 'esquerda', 'direita'].includes(x)))];
  };
  const modeloBruto = obj(b.modelo ?? b.galpao ?? b.modelo_galpao ?? obj(b.tecnico).modelo ?? obj(b.tecnico).galpao);
  const telhadoModelo = obj(modeloBruto.telhado ?? modeloBruto.cobertura);
  const adicionaisModelo = obj(modeloBruto.adicionais ?? b.adicionais);
  const mezBruto = obj(modeloBruto.mezanino ?? adicionaisModelo.mezanino ?? b.mezanino);
  const navesBrutas = obj(modeloBruto.naves ?? obj(b.tecnico).naves);
  const largurasNaves = (Array.isArray(navesBrutas.larguras_m) ? navesBrutas.larguras_m
    : Array.isArray(navesBrutas.larguras) ? navesBrutas.larguras : [])
    .map((v) => numPos(v, 500)).filter((v): v is number => v != null).slice(0, 20);
  const tipoMezBruto = texto(mezBruto.tipo, 20).toLowerCase();
  const tipoMez = tipoMezBruto === 'total' || tipoMezBruto === 'parcial' || tipoMezBruto === 'nao'
    ? tipoMezBruto : null;
  const tipoPeca = (p: PecaQuantitativo): string => p.tipo.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_');
  const temPeca = (...tipos: string[]): boolean => pecas.some((p) => tipos.includes(tipoPeca(p)));
  const inferidos: Record<'piso' | 'baldrame' | 'marquise' | 'anexo' | 'mezanino', boolean> = {
    piso: !!(areas.piso_m2 || pisoBruto.area_m2 || pisoBruto.volume_m3 || volBrutos.piso_m3),
    baldrame: !!(volBrutos.baldrame_m3 || compBrutos.baldrame_m
      || temPeca('baldrame', 'viga_baldrame', 'toco', 'toco_baldrame', 'calice_toco')),
    marquise: !!areas.marquise_m2,
    anexo: !!areas.anexo_m2,
    mezanino: !!(areas.laje_m2 || escadaBruta.quantidade || escadaBruta.volume_m3
      || temPeca('viga_mezanino', 'vigas_mezanino', 'viga_laje', 'pilar_mezanino',
        'pilar_laje', 'apoio_laje', 'apoio_mezanino', 'escada', 'laje', 'laje_pi')),
  };
  const adicionaisExplicitos: ModeloQuantitativos['adicionais_explicitos'] = {};
  const adicionaisModeloFinal = {} as ModeloQuantitativos['adicionais'];
  for (const chave of ['piso', 'baldrame', 'marquise', 'anexo', 'mezanino'] as const) {
    const explicito = chave === 'mezanino'
      ? (boolOuNull(mezBruto.tem) ?? (tipoMez ? tipoMez !== 'nao' : null)
        ?? temOuNull(adicionaisModelo.mezanino))
      : temOuNull(adicionaisModelo[chave]);
    if (explicito != null) adicionaisExplicitos[chave] = explicito;
    adicionaisModeloFinal[chave] = explicito === true || inferidos[chave] ? true : explicito;
  }
  const fechamentoBruto = obj(modeloBruto.fechamento ?? b.fechamento);
  const modelo: ModeloQuantitativos = {
    largura_m: numPos(modeloBruto.largura_m ?? modeloBruto.largura ?? b.largura_m ?? b.largura, 500)
      ?? (largurasNaves.length ? Math.round(largurasNaves.reduce((a, v) => a + v, 0) * 100) / 100 : null),
    comprimento_m: numPos(modeloBruto.comprimento_m ?? modeloBruto.comprimento ?? b.comprimento_m ?? b.comprimento, 1000),
    pe_direito_m: numPos(modeloBruto.pe_direito_m ?? modeloBruto.peDireito ?? modeloBruto.pe_direito
      ?? b.pe_direito_m ?? b.peDireito ?? b.pe_direito, 50),
    area_projecao_m2: numPos(modeloBruto.area_projecao_m2 ?? modeloBruto.areaProjecaoM2, 1_000_000)
      ?? areas.projecao_m2 ?? null,
    aguas: (() => {
      const n = numPos(modeloBruto.aguas ?? telhadoModelo.aguas ?? b.aguas, 4);
      return n === 1 || n === 2 ? n : null;
    })(),
    inclinacao_pct: numPos(modeloBruto.inclinacao_pct ?? modeloBruto.inclinacaoPct
      ?? telhadoModelo.inclinacao_pct ?? telhadoModelo.inclinacaoPct, 100),
    naves: {
      quantidade: numPos(navesBrutas.quantidade, 20) ?? (largurasNaves.length || null),
      larguras_m: largurasNaves,
    },
    mezanino: {
      tem: adicionaisModeloFinal.mezanino,
      tipo: tipoMez,
      de_m: numPos(mezBruto.de_m ?? mezBruto.de, 1000),
      ate_m: numPos(mezBruto.ate_m ?? mezBruto.ate, 1000),
      altura_m: numPos(mezBruto.altura_m ?? mezBruto.altura ?? mezBruto.cota_m ?? mezBruto.cota, 50),
      escada: boolOuNull(mezBruto.escada) ?? (escadaBruta.quantidade || escadaBruta.volume_m3 ? true : null),
    },
    adicionais: adicionaisModeloFinal,
    adicionais_explicitos: adicionaisExplicitos,
    baldrame_onde: texto(modeloBruto.baldrame_onde ?? obj(adicionaisModelo.baldrame).onde
      ?? obj(modeloBruto.baldrame).onde, 30) || null,
    fechamento: {
      area_m2: numPos(fechamentoBruto.area_m2 ?? fechamentoBruto.area, 1_000_000) ?? areas.fechamento_m2 ?? null,
      tipo: texto(fechamentoBruto.tipo, 40).toLowerCase() || null,
      lados: ladosValidos(fechamentoBruto.lados),
    },
    calha_lados: ladosValidos(modeloBruto.calha_lados ?? modeloBruto.calhaLados
      ?? obj(modeloBruto.calha).lados),
  };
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
    volumes: {
      baldrame_m3: numPos(volBrutos.baldrame_m3, 100_000),
      fundacao_m3: numPos(volBrutos.fundacao_m3, 100_000),
      escada_m3: numPos(volBrutos.escada_m3, 100_000),
      piso_m3: numPos(volBrutos.piso_m3, 100_000),
    },
    escada: {
      quantidade: numPos(escadaBruta.quantidade, 10_000),
      volume_m3: numPos(escadaBruta.volume_m3, 100_000) ?? numPos(volBrutos.escada_m3, 100_000),
    },
    piso: {
      area_m2: numPos(pisoBruto.area_m2, 1_000_000) ?? areas.piso_m2 ?? null,
      volume_m3: numPos(pisoBruto.volume_m3, 100_000) ?? numPos(volBrutos.piso_m3, 100_000),
      espessura_m: numPos(pisoBruto.espessura_m, 2),
    },
    banheiro: {
      quantidade: numPos(banheiroBruto.quantidade, 10_000),
      area_m2: numPos(banheiroBruto.area_m2, 100_000) ?? areas.banheiro_m2 ?? null,
    },
    portoes,
    pecas,
    itens,
    peso_total_t: numPos(b.peso_total_t ?? b.pesoTotalT, 100_000),
    peso_transportavel_t: numPos(b.peso_transportavel_t ?? b.pesoTransportavelT, 100_000),
    peso_fundacao_local_t: numPos(b.peso_fundacao_local_t ?? b.pesoFundacaoLocalT, 100_000),
    peso_telha_incluido: boolOuNull(b.peso_telha_incluido ?? b.pesoTelhaIncluido),
    modelo,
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
  mezaninoTipo: 'total' | 'parcial' | 'nao';
  mezaninoAltura: number | null;
  mezaninoDe: number | null;
  mezaninoAte: number | null;
  mezaninoEscada: boolean | null;
  mezaninoContradicao: boolean;
  calhaLados: number;
  calhaLadosLista: string[];
  fechamentoLados: string[];
  naves: { quantidade: number; larguras: number[] };
  vaosPorticos: number[];
  pilaresOitao: number;
  baldrameOnde: string | null;
  apoioFrente: string;
  apoioFundo: string;
  // Portões do Lado a lado são o VÃO (abertura), não a execução: a
  // execução é decisão do orçamento (item), nunca entra automática.
  portoesFicha: { lado: string; quantidade: number; largura: number | null; altura: number | null }[];
}

/** Extrai da ficha (dados JSON da solicitação) o que o motor confere. */
export function dadosFichaMotor(dados: Obj): DadosFichaMotor {
  const galpao = obj(dados.galpao);
  const telhado = obj(galpao.telhado);
  const ad = obj(dados.adicionais);
  const mezAdicional = ad.mezanino;
  const mezDetalhe = obj(dados.mezanino);
  const mezObjeto = obj(mezAdicional);
  const lados = obj(dados.lados);
  const tecnico = obj(dados.tecnico);
  const tem = (v: unknown): boolean => v === true || obj(v).tem === true
    || obj(v).tipo === 'total' || obj(v).tipo === 'parcial';
  const tiposMezanino = [mezObjeto.tipo, mezDetalhe.tipo]
    .filter((t): t is string => t === 'total' || t === 'parcial' || t === 'nao');
  const mezaninoMarcado = mezAdicional === true || tem(mezAdicional) || tem(dados.mezanino)
    || tiposMezanino.some((t) => t !== 'nao');
  const mezaninoTipo: DadosFichaMotor['mezaninoTipo'] = tiposMezanino.includes('total')
    ? 'total' : mezaninoMarcado ? 'parcial' : 'nao';
  const mezaninoContradicao = (mezaninoMarcado && tiposMezanino.includes('nao'))
    || (mezAdicional === false && tiposMezanino.some((t) => t !== 'nao'));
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
      mezanino: mezaninoMarcado,
    },
    mezaninoTipo,
    mezaninoAltura: numPos(mezDetalhe.altura ?? mezObjeto.altura ?? tecnico.mezaninoAltura, 50),
    mezaninoDe: numPos(mezDetalhe.de ?? mezObjeto.de, 1000),
    mezaninoAte: numPos(mezDetalhe.ate ?? mezObjeto.ate, 1000),
    mezaninoEscada: typeof dados.escada === 'boolean' ? dados.escada
      : typeof mezDetalhe.escada === 'boolean' ? mezDetalhe.escada : null,
    mezaninoContradicao,
    calhaLados: ['frente', 'fundo', 'esquerda', 'direita'].filter((l) => obj(lados[l]).calha === true).length,
    calhaLadosLista: ['frente', 'fundo', 'esquerda', 'direita'].filter((l) => obj(lados[l]).calha === true),
    fechamentoLados: ['frente', 'fundo', 'esquerda', 'direita'].filter((l) => {
      const alvenaria = obj(lados[l]).alvenaria;
      return alvenaria === true || alvenaria === 'blocos' || alvenaria === 'placas'
        || obj(alvenaria).tipo === 'blocos' || obj(alvenaria).tipo === 'placas';
    }),
    naves: { quantidade: naves.quantidade, larguras: naves.larguras },
    vaosPorticos,
    pilaresOitao: Math.max(0, Math.round(Number(tecnico.pilaresIntermediarios ?? 1)) || 0),
    baldrameOnde: texto(obj(dados.baldrame).onde ?? obj(ad.baldrame).onde, 30) || null,
    apoioFrente: tecnico.apoioFrente === 'viga' ? 'viga' : 'tesoura',
    apoioFundo: tecnico.apoioFundo === 'viga' ? 'viga' : 'tesoura',
    portoesFicha: ['frente', 'fundo', 'esquerda', 'direita'].flatMap((lado) => {
      const lista = obj(lados[lado]).portoes;
      if (!Array.isArray(lista)) return [];
      return lista.map((bruto) => {
        const po = obj(bruto);
        return {
          lado,
          quantidade: numPos(po.qtd ?? po.quantidade, 10_000) ?? 1,
          largura: numPos(po.largura, 100),
          altura: numPos(po.altura, 100),
        };
      });
    }),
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
  if (ficha.portoesFicha.length > 0 && q.portoes.length === 0
    && !q.itens.some((i) => /port[aã]o|porta/i.test(i.descricao))) {
    const total = ficha.portoesFicha.reduce((soma, p) => soma + p.quantidade, 0);
    avisos.push(`A ficha traz ${total} portão(ões) no Lado a lado (vão). A execução do portão é decisão do orçamento e não entrou automática: inclua como item/portões dos quantitativos ou deixe fora do escopo.`);
  }
  if (ficha.mezaninoContradicao) {
    avisos.push('Ficha com mezanino marcado e tipo "não" ao mesmo tempo: o motor considera o mezanino marcado; conferir a ficha.');
  }
  const pesoTransportavel = pesoPecasToneladas(q);
  if (!pesoTransportavel) {
    avisos.push('Sem peso transportável explícito do Revit (peso_transportavel_t, ou peso_total_t já sem sapatas/cálices moldados no local): cálculo com distância e fechamento (aplicar na revisão) ficam bloqueados até informar o peso das peças pré-moldadas. Não estimamos por volume.');
  }
  if (q.peso_transportavel_t && q.peso_total_t && q.peso_transportavel_t > q.peso_total_t) {
    avisos.push('Peso transportável maior que o peso total informado: conferir os pesos do modelo.');
  }
  if (q.peso_fundacao_local_t && q.peso_total_t && q.peso_fundacao_local_t >= q.peso_total_t) {
    avisos.push('Peso da fundação local maior ou igual ao peso total informado: conferir os pesos do modelo.');
  }
  if (q.peso_transportavel_t && q.peso_fundacao_local_t && q.peso_total_t
    && Math.abs(q.peso_transportavel_t + q.peso_fundacao_local_t - q.peso_total_t) / q.peso_total_t > 0.01) {
    avisos.push('Peso transportável + fundação local não bate com o peso total informado: conferir os pesos do modelo.');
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
  memoria?: string; // origem interna da conversão (m³, CUB, m² do portão)
  // Transparência interna do resultado editável: preço-base adotado e
  // parcela de entrega/montagem embutida neste item. Nunca vão para a
  // planilha/resumo do cliente; lá só o preço final aparece.
  preco_base_unit_centavos?: number;
  acrescimo_entrega_montagem_centavos?: number; // total da linha (compat.)
  acrescimo_transporte_unit_centavos?: number;
  acrescimo_montagem_unit_centavos?: number;
  ajuste_manual?: boolean;
}

export interface ResultadoMotor {
  itens: ItemCalculado[];
  secoes: { secao: string; total_centavos: number }[];
  total_centavos: number;
  area_m2: number | null;
  avisos: string[];
  completo: boolean; // false se algum item ficou sem preço
}

export const DESCRICAO_FECHAMENTO =
  'Fechamento em alvenaria de blocos de concreto ou placas de concreto';

const semAcento = (s: string): string =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const codigoBaseItem = (codigo: string): string =>
  codigo.startsWith('padrao:') ? codigo.split(':')[1] ?? codigo : codigo;

/**
 * Regra de composição confirmada por Theophanes (17/12/2026), aplicada
 * também na apresentação de cálculo/revisão antigos: havendo fechamento
 * em alvenaria de blocos de concreto ou placas de concreto, as vigas
 * baldrame que sustentam esse fechamento — e os tocos/cálices dos
 * tocos — ficam na seção FECHAMENTOS, nunca em ADICIONAIS, e o nome do
 * fechamento é o correto (não "alvenaria ou telha"). Só classifica e
 * ordena: quantidade, preço e total de cada item não mudam, então a
 * revisão publicada continua com o mesmo valor. Sem fechamento,
 * baldrame/tocos permanecem onde estão (adicionais).
 */
export function normalizarComposicao<T extends ItemCalculado>(itens: T[]): T[] {
  const ehFechamento = (i: ItemCalculado): boolean =>
    codigoBaseItem(i.codigo) === 'fechamento_m2'
    || /^fechamento em alvenaria/.test(semAcento(i.descricao.trim()));
  const temFechamento = itens.some((i) => ehFechamento(i) && i.quantidade > 0);
  const ehBaldrame = (i: ItemCalculado): boolean =>
    codigoBaseItem(i.codigo) === 'baldrame_m3'
    || /^vigas? baldrames?\b/.test(semAcento(i.descricao.trim()));
  const ehToco = (i: ItemCalculado): boolean =>
    /^(tocos? do baldrame|calices dos tocos)\b/.test(semAcento(i.descricao.trim()));
  const ehMezanino = (i: ItemCalculado): boolean => {
    const codigo = codigoBaseItem(i.codigo);
    const descricao = semAcento(i.descricao.trim());
    return codigo === 'laje_m2' || codigo === 'escada_un'
      || /^(laje pi|laje pre-moldada|escada pre-moldada|escada)\b/.test(descricao)
      || /\b(vigas?|pilares?|apoios?)\b[^.]*\b(mezanino|laje)\b/.test(descricao)
      || /^vigas? do mezanino\b/.test(descricao);
  };
  const ajustados = itens.map((i) => {
    if (ehFechamento(i)) return { ...i, secao: 'FECHAMENTOS', descricao: DESCRICAO_FECHAMENTO };
    if (ehMezanino(i)) return { ...i, secao: 'MEZANINO' };
    if (ehBaldrame(i) || ehToco(i)) {
      return { ...i, secao: temFechamento ? 'FECHAMENTOS' : 'ADICIONAIS' };
    }
    return i;
  });
  const ordemSecao = (secao: string): number => {
    const ordem = ['ESTRUTURA GERAL', 'FECHAMENTOS', 'ADICIONAIS', 'MEZANINO',
      'ITENS COMPLEMENTARES', 'SERVIÇOS ADICIONAIS/OBRAS CIVIS'];
    const idx = ordem.indexOf(secao.toUpperCase());
    return idx >= 0 ? idx : ordem.length;
  };
  const ordemItem = (i: ItemCalculado): number => {
    if (i.secao.toUpperCase() === 'MEZANINO') {
      const descricao = semAcento(i.descricao.trim());
      if (codigoBaseItem(i.codigo) === 'laje_m2' || /^laje\b/.test(descricao)) return 0;
      if (/^vigas?\b/.test(descricao)) return 1;
      if (/^escada\b/.test(descricao) || codigoBaseItem(i.codigo) === 'escada_un') return 2;
      return 3;
    }
    if (i.secao.toUpperCase() !== 'FECHAMENTOS') return 0;
    if (ehFechamento(i)) return 0;
    if (ehBaldrame(i)) return 1;
    if (/^tocos?\b/.test(semAcento(i.descricao.trim()))) return 2;
    if (/^calices dos tocos\b/.test(semAcento(i.descricao.trim()))) return 3;
    return 4;
  };
  return ajustados
    .map((item, indice) => ({ item, indice }))
    .sort((a, b) => ordemSecao(a.item.secao) - ordemSecao(b.item.secao)
      || ordemItem(a.item) - ordemItem(b.item)
      || a.indice - b.indice)
    .map(({ item }) => item);
}

/**
 * Calcula o orçamento: quantitativos + ficha + tabela dele.
 * precosEscolhidos: {codigo: centavos} quando ele escolhe o ponto da faixa;
 * sem escolha, vale o preço padrão da tabela. Item manual/verba (secador,
 * obras civis) entra com preço fechado dele, composição fica na memória.
 */
export interface OpcoesConversao {
  cubCentavosM2?: number; // CUB editável nos insumos; 0 = não informado
  portaoCentavosM2?: number; // preço do portão por m², editável; 0 = não informado
}

export function calcularOrcamentoMotor(
  ficha: DadosFichaMotor,
  q: Quantitativos,
  tabela: PrecoTabela[],
  precosEscolhidos: Record<string, number> = {},
  itensManuais: ItemQuantitativo[] = [],
  conversao: OpcoesConversao = {},
): ResultadoMotor {
  const avisos = conferirQuantitativos(ficha, q);
  const porCodigo = new Map(tabela.map((p) => [p.codigo, p]));
  const itens: ItemCalculado[] = [];
  const projecao = q.areas.projecao_m2 ?? areaProjecaoFicha(ficha);
  const cobertura = q.areas.cobertura_m2 ?? projecao;
  // Havendo fechamento em alvenaria de blocos/placas, a viga baldrame
  // que sustenta esse fechamento sobe para a seção FECHAMENTOS (não
  // fica em ADICIONAIS); tocos e cálices dos tocos seguem a mesma lógica.
  const temFechamento = (q.areas.fechamento_m2 ?? 0) > 0;

  const adicionar = (
    codigo: string,
    quantidade: number | null | undefined,
    descricaoExtra?: string,
    memoria?: string,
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
      secao: codigo === 'baldrame_m3' && temFechamento ? 'FECHAMENTOS' : preco.secao,
      codigo,
      descricao: descricaoExtra ?? (codigo === 'fechamento_m2'
        ? DESCRICAO_FECHAMENTO
        : preco.descricao),
      unidade: preco.unidade,
      quantidade: Math.round(quantidade * 100) / 100,
      preco_unit_centavos: unit,
      total_centavos: Math.round(quantidade * unit),
      origem: 'tabela',
      faixa_min_centavos: preco.preco_min_centavos,
      faixa_max_centavos: preco.preco_max_centavos,
      memoria,
    });
  };

  // Galpão padrão por índices R$/m², como nas planilhas dele.
  // Composição sem duplicar (confirmado por Theophanes, 17/12/2026):
  // fundação inclui sapatas e cálices dos pilares; esqueleto inclui
  // pilares laterais das extremidades e tesouras/vigas da tesoura;
  // cobertura inclui as terças. Essas peças NÃO repetem em adicionais.
  adicionar('fundacao_m2', projecao, undefined,
    'Índice por m² já inclui sapatas e cálices dos pilares; essas peças não repetem em adicionais.');
  adicionar('estrutura_m2', projecao, undefined,
    'Índice por m² já inclui pilares laterais das extremidades e tesouras/vigas da tesoura; essas peças não repetem em adicionais.');
  adicionar('cobertura_m2', cobertura, undefined,
    'Índice por m² já inclui as terças; elas não repetem em adicionais.');
  adicionar('calha_m', q.comprimentos.calha_m);
  adicionar('fechamento_m2', q.areas.fechamento_m2, undefined,
    'Fechamento sustentado pelas vigas baldrame, que entram nesta mesma seção de fechamentos.');
  adicionar('baldrame_m3', q.volumes.baldrame_m3, undefined,
    temFechamento
      ? 'Vigas baldrame de sustentação do fechamento em alvenaria de blocos/placas: entram em FECHAMENTOS, não em adicionais; as mesmas vigas vindas em peças não repetem.'
      : 'Volume das vigas baldrame; as mesmas vigas vindas em peças não repetem.');
  adicionar('marquise_m2', q.areas.marquise_m2);
  adicionar('anexo_m2', q.areas.anexo_m2);
  adicionar('lanternim_m2', q.areas.lanternim_m2);
  adicionar('laje_m2', q.areas.laje_m2);
  if (q.volumes.fundacao_m3 && !projecao) {
    adicionar('fundacao_m3', q.volumes.fundacao_m3, undefined,
      'Sem projeção para o índice por m²: fundação pelo volume informado.');
  } else if (q.volumes.fundacao_m3) {
    avisos.push('Volume de fundação dos quantitativos não entrou como item: a fundação por m² já inclui sapatas e cálices dos pilares (sem duplicar).');
  }

  const fmtNum = (v: number): string => String(Math.round(v * 100) / 100).replace('.', ',');
  const precoDe = (codigo: string): PrecoTabela | undefined => porCodigo.get(codigo);
  const unitEscolhido = (codigo: string): number => {
    const preco = precoDe(codigo);
    if (!preco) return 0;
    const escolhido = precosEscolhidos[codigo];
    return Number.isInteger(escolhido) && escolhido >= 0 ? escolhido : preco.preco_padrao_centavos;
  };
  const itemConvertido = (parcial: Omit<ItemCalculado, 'origem'>): void => {
    if (parcial.preco_unit_centavos <= 0) {
      avisos.push(`"${parcial.descricao}" sem preço: preencher antes de publicar.`);
    }
    itens.push({ ...parcial, origem: 'tabela' });
  };

  // Escada: interno por volume (m³ de peças adicionais), cliente por unidade.
  const escadaQtd = q.escada.quantidade ?? null;
  const escadaVolume = q.escada.volume_m3 ?? null;
  if (escadaVolume || escadaQtd) {
    const qtd = escadaQtd ?? 1;
    if (escadaVolume) {
      const precoM3 = unitEscolhido('peca_m3');
      const total = Math.round(escadaVolume * precoM3);
      const unit = Math.round(total / qtd);
      const faixaEscada = precoDe('escada_un');
      if (faixaEscada && faixaEscada.preco_min_centavos > 0
        && (unit < faixaEscada.preco_min_centavos || unit > faixaEscada.preco_max_centavos)) {
        avisos.push('Escada convertida do volume ficou fora da faixa da escada padrão da tabela. Conferir volume/preço.');
      }
      itemConvertido({
        secao: faixaEscada?.secao ?? 'MEZANINO', codigo: 'escada_un',
        descricao: precoDe('escada_un')?.descricao ?? 'Escada pré-moldada',
        unidade: 'un', quantidade: qtd, preco_unit_centavos: unit, total_centavos: total,
        faixa_min_centavos: faixaEscada?.preco_min_centavos,
        faixa_max_centavos: faixaEscada?.preco_max_centavos,
        memoria: `Interno: ${fmtNum(escadaVolume)} m³ x ${brl(precoM3)}/m³ (peças adicionais) = ${brl(total)}; cliente vê ${fmtNum(qtd)} un.`,
      });
    } else {
      adicionar('escada_un', qtd, undefined, 'Sem volume da escada: usado o preço por unidade da tabela.');
    }
  }

  // Piso: interno por volume/espessura, cliente por m².
  const pisoEspessura = q.piso.espessura_m ?? 0.12;
  const pisoArea = q.piso.area_m2 ?? q.areas.piso_m2
    ?? (q.piso.volume_m3 ? Math.round((q.piso.volume_m3 / pisoEspessura) * 100) / 100 : null)
    ?? (ficha.adicionais.piso ? projecao : null);
  if (pisoArea) {
    if (q.piso.volume_m3) {
      // Preço interno por m³ derivado do preço por m² na espessura de
      // referência da tabela (12 cm), salvo escolha explícita em piso_m2.
      const precoM2 = unitEscolhido('piso_m2');
      const precoM3 = pisoEspessura > 0 ? Math.round(precoM2 / pisoEspessura) : 0;
      // Total exato pela área equivalente (sem erro de arredondar o m³).
      const total = pisoEspessura > 0
        ? Math.round((q.piso.volume_m3 / pisoEspessura) * precoM2) : 0;
      itemConvertido({
        secao: precoDe('piso_m2')?.secao ?? 'ADICIONAIS', codigo: 'piso_m2',
        descricao: precoDe('piso_m2')?.descricao ?? 'Piso estrutural',
        unidade: 'm2', quantidade: Math.round(pisoArea * 100) / 100,
        preco_unit_centavos: Math.round(total / pisoArea), total_centavos: total,
        faixa_min_centavos: precoDe('piso_m2')?.preco_min_centavos,
        faixa_max_centavos: precoDe('piso_m2')?.preco_max_centavos,
        memoria: `Interno: ${fmtNum(q.piso.volume_m3)} m³ (espessura ${fmtNum(pisoEspessura * 100)} cm) x ${brl(precoM3)}/m³ derivado de ${brl(precoM2)}/m²; cliente vê ${fmtNum(pisoArea)} m².`,
      });
    } else {
      adicionar('piso_m2', pisoArea);
    }
  }

  // Banheiro: interno por área x CUB (insumo editável, sem inventar),
  // cliente por unidade. Sem CUB/área, cai no banheiro padrão da tabela.
  const banheiroArea = q.banheiro.area_m2 ?? null;
  const banheiroQtd = q.banheiro.quantidade ?? (banheiroArea ? 1 : null);
  if (banheiroQtd || banheiroArea) {
    const qtd = banheiroQtd ?? 1;
    const cub = conversao.cubCentavosM2 ?? 0;
    if (banheiroArea && cub > 0) {
      const total = Math.round(banheiroArea * cub);
      itemConvertido({
        secao: precoDe('banheiro_un')?.secao ?? 'ITENS COMPLEMENTARES', codigo: 'banheiro_un',
        descricao: precoDe('banheiro_un')?.descricao ?? 'Banheiro padrão',
        unidade: 'un', quantidade: qtd,
        preco_unit_centavos: Math.round(total / qtd), total_centavos: total,
        faixa_min_centavos: precoDe('banheiro_un')?.preco_min_centavos,
        faixa_max_centavos: precoDe('banheiro_un')?.preco_max_centavos,
        memoria: `Interno: ${fmtNum(banheiroArea)} m² x CUB ${brl(cub)}/m² = ${brl(total)}; cliente vê ${fmtNum(qtd)} un.`,
      });
    } else {
      if (banheiroArea && !cub) {
        avisos.push('Banheiro com área informada, mas CUB vazio nos insumos: usado o banheiro padrão da tabela. Informe o CUB para calcular por m².');
      }
      adicionar('banheiro_un', qtd, undefined,
        banheiroArea ? 'Área informada sem CUB: usado o preço por unidade da tabela.' : undefined);
    }
  }

  // Portões: interno por m² (preço editável nos insumos, sem inventar),
  // cliente por valor unitário. Sem preço por m², cai na porta da tabela.
  for (const portao of q.portoes) {
    const precoM2 = conversao.portaoCentavosM2 ?? 0;
    if (portao.area_m2 && precoM2 > 0) {
      const total = Math.round(portao.area_m2 * precoM2);
      itemConvertido({
        secao: precoDe('porta_un')?.secao ?? 'ITENS COMPLEMENTARES', codigo: 'porta_un',
        descricao: portao.descricao,
        unidade: 'un', quantidade: portao.quantidade,
        preco_unit_centavos: Math.round(total / portao.quantidade), total_centavos: total,
        faixa_min_centavos: precoDe('porta_un')?.preco_min_centavos,
        faixa_max_centavos: precoDe('porta_un')?.preco_max_centavos,
        memoria: `Interno: ${fmtNum(portao.area_m2)} m² x ${brl(precoM2)}/m² = ${brl(total)}; cliente vê valor unitário. Vão da ficha não é execução automática.`,
      });
    } else {
      if (portao.area_m2 && !precoM2) {
        avisos.push('Portão com área informada, mas preço por m² vazio nos insumos: usado o preço por unidade da tabela (porta automática 5x6). Informe o preço por m² para converter.');
      }
      adicionar('porta_un', portao.quantidade, portao.descricao,
        portao.area_m2 ? 'Área informada sem preço por m²: usado o preço por unidade da tabela.' : undefined);
    }
  }

  // Peças do anteprojeto por volume, sem duplicar o que os índices
  // já incluem (composição confirmada por Theophanes, 17/12/2026):
  // - esqueleto: pilares laterais das extremidades + tesouras/vigas;
  // - cobertura: terças;
  // - fundação: sapatas + cálices dos pilares;
  // - fechamentos: vigas baldrame, tocos e cálices dos tocos quando há
  //   fechamento em alvenaria de blocos/placas (sem fechamento, vão
  //   para adicionais); adicionais: pilares
  //   intermediários de oitão; apoio de laje/mezanino vai no mezanino.
  const tipoNorm = (t: string) => t.toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const INCLUIDAS: Record<string, string> = {
    pilar_lateral: 'esqueleto', pilar_geminado: 'esqueleto', pilar_extremidade: 'esqueleto',
    tesoura: 'esqueleto', viga_tesoura: 'esqueleto', viga_oitao: 'esqueleto', viga_apoio: 'esqueleto',
    terca: 'cobertura', sapata: 'fundação',
  };
  const secaoTocos = temFechamento ? 'FECHAMENTOS' : 'ADICIONAIS';
  const qtdPilares = q.pecas
    .filter((p) => ['pilar_lateral', 'pilar_geminado', 'pilar_oitao'].includes(tipoNorm(p.tipo)))
    .reduce((s, p) => s + p.quantidade, 0);
  const qtdTocos = q.pecas
    .filter((p) => ['toco', 'toco_baldrame'].includes(tipoNorm(p.tipo)))
    .reduce((s, p) => s + p.quantidade, 0);
  const incluidasNaoRepetidas: string[] = [];
  let baldramePecasM3 = 0;
  const secaoInformada = (p: (typeof q.pecas)[number]): string | undefined => {
    const bruta = semAcento(String(p.secao ?? '').trim()).replace(/[^a-z0-9]+/g, ' ').trim();
    const mapa: Record<string, string> = {
      'estrutura geral': 'ESTRUTURA GERAL', estrutura: 'ESTRUTURA GERAL',
      fechamentos: 'FECHAMENTOS', fechamento: 'FECHAMENTOS',
      adicionais: 'ADICIONAIS', adicional: 'ADICIONAIS',
      mezanino: 'MEZANINO', laje: 'MEZANINO',
      'itens complementares': 'ITENS COMPLEMENTARES',
      'servicos adicionais obras civis': 'SERVIÇOS ADICIONAIS/OBRAS CIVIS',
      'obras civis': 'SERVIÇOS ADICIONAIS/OBRAS CIVIS',
    };
    return mapa[bruta];
  };
  const adicionarPeca = (p: (typeof q.pecas)[number], volume: number, descricao: string, secao?: string) => {
    const antes = itens.length;
    adicionar('peca_m3', volume, descricao,
      secao === 'FECHAMENTOS' ? 'Toco/cálice do baldrame dentro da seção de fechamentos.' : undefined);
    if (secao && itens.length > antes) itens[itens.length - 1].secao = secao;
  };
  for (const p of q.pecas) {
    if (!p.volume_m3) continue;
    const tipo = tipoNorm(p.tipo);
    const rotulo = `${p.descricao} (${p.quantidade} un${p.comprimento_m ? ` x ${String(p.comprimento_m).replace('.', ',')} m` : ''})`;
    const indicePresente = tipo === 'terca' ? !!cobertura : !!projecao;
    if (INCLUIDAS[tipo] && indicePresente) {
      incluidasNaoRepetidas.push(`${p.descricao} (no ${INCLUIDAS[tipo]})`);
      continue;
    }
    if ((tipo === 'escada' || tipo === 'escada_pre_moldada') && (escadaQtd || escadaVolume)) {
      incluidasNaoRepetidas.push(`${p.descricao} (no item da escada do mezanino)`);
      continue;
    }
    if ((tipo === 'laje' || tipo === 'laje_pi') && q.areas.laje_m2) {
      incluidasNaoRepetidas.push(`${p.descricao} (na laje PI do mezanino por m²)`);
      continue;
    }
    if (tipo === 'sapata' && (projecao || q.volumes.fundacao_m3)) {
      incluidasNaoRepetidas.push(`${p.descricao} (na fundação)`);
      continue;
    }
    if (tipo === 'calice' && (projecao || q.volumes.fundacao_m3)) {
      // Cálice combinado pilares+tocos: só a parte dos tocos é
      // adicional (proporcional à quantidade); a dos pilares já está
      // na fundação por m².
      const excedente = Math.max(0, p.quantidade - qtdPilares);
      const caliceTocoSeparado = q.pecas.some((outra) =>
        tipoNorm(outra.tipo) === 'calice_toco' && !!outra.volume_m3);
      const qtdCaliceToco = caliceTocoSeparado ? 0 : Math.min(qtdTocos, excedente);
      if (qtdCaliceToco > 0 && p.quantidade > 0) {
        adicionarPeca(p, (p.volume_m3 * qtdCaliceToco) / p.quantidade,
          `Cálices dos tocos (${qtdCaliceToco} un)`, secaoTocos);
      }
      incluidasNaoRepetidas.push(`${p.descricao} dos pilares (na fundação)`);
      continue;
    }
    if (tipo === 'calice_toco' || tipo === 'toco' || tipo === 'toco_baldrame') {
      adicionarPeca(p, p.volume_m3, rotulo, secaoTocos);
      continue;
    }
    if (tipo === 'baldrame' || tipo === 'viga_baldrame') {
      // Já entrou pelo volume total: não repete. Sem volume total,
      // soma as vigas e entra uma vez como item do baldrame.
      if (!q.volumes.baldrame_m3) baldramePecasM3 += p.volume_m3;
      else incluidasNaoRepetidas.push(`${p.descricao} (no volume do baldrame)`);
      continue;
    }
    const descricaoNorm = semAcento(p.descricao);
    const ehPecaMezanino = [
      'pilar_mezanino', 'pilar_laje', 'apoio_laje', 'apoio_mezanino',
      'pilar_intermediario_laje', 'pilar_intermediario_mezanino',
      'viga_mezanino', 'vigas_mezanino', 'viga_laje', 'vigas_laje',
      'viga_apoio_mezanino', 'viga_apoio_laje', 'viga_intermediaria_mezanino',
      'viga_intermediaria_laje', 'escada', 'escada_pre_moldada', 'laje', 'laje_pi',
    ].includes(tipo)
      || (/\b(mezanino|laje)\b/.test(descricaoNorm)
        && !/tesoura|oitao/.test(descricaoNorm));
    if (ehPecaMezanino) {
      adicionarPeca(p, p.volume_m3, rotulo, 'MEZANINO');
      continue;
    }
    if (tipo === 'sapata' || tipo === 'calice' || tipo === 'calice_pilar') {
      // Sem índice/volume de fundação, sapata/cálice de pilar é fundação
      // moldada no local: fica na estrutura geral, não vira adicional.
      adicionarPeca(p, p.volume_m3, rotulo, 'ESTRUTURA GERAL');
      continue;
    }
    // Pilar intermediário de oitão e demais peças fora do padrão:
    // adicionais, salvo seção conhecida informada pelo modelo.
    adicionarPeca(p, p.volume_m3, rotulo, secaoInformada(p));
  }
  if (baldramePecasM3 > 0) {
    adicionar('baldrame_m3', baldramePecasM3, undefined,
      temFechamento
        ? 'Vigas baldrame somadas das peças dos quantitativos, em FECHAMENTOS por sustentarem o fechamento em alvenaria de blocos/placas.'
        : 'Somadas das peças dos quantitativos (sem volume total informado).');
  }
  if (incluidasNaoRepetidas.length) {
    avisos.push(`Peças já incluídas nos índices, não repetidas em adicionais: ${incluidasNaoRepetidas.join('; ')}.`);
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

  const itensNormalizados = normalizarComposicao(itens);
  const secoesMap = new Map<string, number>();
  for (const i of itensNormalizados) secoesMap.set(i.secao, (secoesMap.get(i.secao) ?? 0) + i.total_centavos);
  const secoes = [...secoesMap.entries()].map(([secao, total_centavos]) => ({ secao, total_centavos }));
  return {
    itens: itensNormalizados,
    secoes,
    total_centavos: itensNormalizados.reduce((s, i) => s + i.total_centavos, 0),
    area_m2: projecao,
    avisos: [...new Set(avisos)],
    completo: itensNormalizados.length > 0 && itensNormalizados.every((i) => i.preco_unit_centavos > 0),
  };
}

/** Itens públicos da planilha com valor: sem faixa, sem origem, sem memória. */
export function itensPublicos(itens: ItemCalculado[]): Omit<ItemCalculado,
  'faixa_min_centavos' | 'faixa_max_centavos' | 'origem' | 'codigo' | 'memoria'
  | 'preco_base_unit_centavos' | 'acrescimo_entrega_montagem_centavos'
  | 'acrescimo_transporte_unit_centavos' | 'acrescimo_montagem_unit_centavos'
  | 'ajuste_manual'>[] {
  return normalizarComposicao(itens).map(({
    faixa_min_centavos: _a, faixa_max_centavos: _b, origem: _c, codigo: _d, memoria: _e,
    preco_base_unit_centavos: _f, acrescimo_entrega_montagem_centavos: _g,
    acrescimo_transporte_unit_centavos: _h, acrescimo_montagem_unit_centavos: _i,
    ajuste_manual: _j, ...resto
  }) => resto);
}

export const brl = (centavos: number): string =>
  `R$ ${(centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Resumo público que alimenta a Rev.00 (o que o diretor vê). As
 * seções saem dos itens já normalizados (baldrame em fechamentos
 * quando há fechamento), para o resumo bater com a planilha. */
export function resumoPublico(r: ResultadoMotor, varianteNome: string): string {
  const secoesMap = new Map<string, number>();
  for (const i of normalizarComposicao(r.itens)) {
    secoesMap.set(i.secao, (secoesMap.get(i.secao) ?? 0) + i.total_centavos);
  }
  const secoes = r.itens.length
    ? [...secoesMap.entries()].map(([secao, total_centavos]) => ({ secao, total_centavos }))
    : r.secoes;
  const linhas = secoes.map((s) => `${s.secao}: ${brl(s.total_centavos)}`);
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
  cubCentavosM2: number; // CUB p/ banheiro; 0 = não informado (não inventar)
  portaoCentavosM2: number; // portão por m²; 0 = não informado (não inventar)
  pesoTelhaKgM2: number; // estimativa editável p/ transporte da cobertura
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
  cubCentavosM2: 0,
  portaoCentavosM2: 0,
  pesoTelhaKgM2: 8, // estimativa conservadora (sanduíche), editável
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
    cubCentavosM2: cent('cubCentavosM2'),
    portaoCentavosM2: cent('portaoCentavosM2'),
    pesoTelhaKgM2: n('pesoTelhaKgM2', 0, 100),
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
  transporteLiquidoCentavos: number;
  montagemCentavos: number;
  pesoTelhaEstimadoT?: number;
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

export interface PesoTransportavel {
  transportavel_t: number | null;
  total_t: number | null;
  fundacao_local_t: number | null;
  telha_incluido: boolean;
  origem: 'transportavel_explicito' | 'total_menos_fundacao_local' | 'total_legado' | 'sem_peso';
}

/**
 * Peso que viaja: só peso explícito do Revit. Sapatas e cálices
 * moldados no local nunca entram no transporte. Ordem: campo
 * transportável explícito; total bruto menos fundação local; por fim
 * peso_total_t legado, cuja leitura combinada já era "peças
 * pré-moldadas, sem fundação local". Nunca estimar por volume.
 */
export function pesoTransportavelDetalhe(q: Quantitativos): PesoTransportavel {
  const total = q.peso_total_t && q.peso_total_t > 0 ? q.peso_total_t : null;
  const fundacaoLocal = q.peso_fundacao_local_t && q.peso_fundacao_local_t > 0
    ? q.peso_fundacao_local_t : null;
  const explicito = q.peso_transportavel_t && q.peso_transportavel_t > 0
    ? q.peso_transportavel_t : null;
  if (explicito) {
    return { transportavel_t: explicito, total_t: total, fundacao_local_t: fundacaoLocal,
      telha_incluido: q.peso_telha_incluido === true, origem: 'transportavel_explicito' };
  }
  if (total && fundacaoLocal && total > fundacaoLocal) {
    return { transportavel_t: Math.round((total - fundacaoLocal) * 1000) / 1000,
      total_t: total, fundacao_local_t: fundacaoLocal,
      telha_incluido: q.peso_telha_incluido === true, origem: 'total_menos_fundacao_local' };
  }
  if (total && !fundacaoLocal) {
    return { transportavel_t: total, total_t: total, fundacao_local_t: null,
      telha_incluido: q.peso_telha_incluido === true, origem: 'total_legado' };
  }
  return { transportavel_t: null, total_t: total, fundacao_local_t: fundacaoLocal,
    telha_incluido: q.peso_telha_incluido === true, origem: 'sem_peso' };
}

export function pesoPecasToneladas(q: Quantitativos): number | null {
  return pesoTransportavelDetalhe(q).transportavel_t;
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
  if (entrada.distanciaKm && !pesoPecasT) avisos.push('Sem peso transportável explícito das peças pré-moldadas (Revit): transporte bloqueado. Sapatas/cálices moldados no local não viajam; informe o peso transportável, sem estimar por volume.');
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
  // Entrega local já embutida desconta primeiro do transporte; sobra
  // desconta da montagem. Rateio simplificado (decisão 16/12/2026).
  const transporteLiquidoCentavos = Math.max(transporteCentavos - entrada.jaInclusoCentavos, 0);
  const montagemCentavos = Math.max(acrescimoCentavos - transporteLiquidoCentavos, 0);
  if (entrada.jaInclusoCentavos > brutoCentavos && brutoCentavos > 0) {
    avisos.push('Valor já incluso maior que o custo de distância: acréscimo zero.');
  }
  return {
    distanciaKm, pesoPecasT, viagensCaminhao, custoPorViagemCentavos,
    transporteCentavos, equipeCentavos, segurancaCentavos, brutoCentavos,
    jaInclusoCentavos: entrada.jaInclusoCentavos, acrescimoCentavos,
    transporteLiquidoCentavos, montagemCentavos, avisos,
  };
}

/** Itens de estrutura/montagem que recebem rateio simplificado. */
export const CODIGOS_RATEIO = new Set([
  'estrutura_m2', 'cobertura_m2', 'calha_m', 'baldrame_m3', 'marquise_m2',
  'anexo_m2', 'lanternim_m2', 'laje_m2', 'peca_m3', 'escada_un',
]);

/**
 * Rateio simplificado (decisão de Theophanes, 16/12/2026): transporte e
 * montagem só nos itens de estrutura/montagem, proporcional ao valor
 * base, sempre em acréscimo UNITÁRIO. Rateio completo por peso de grupo
 * fica para etapa futura, sem mexer no contrato do Revit agora.
 */
const codigoBaseRateio = (codigo: string): string =>
  codigo.startsWith('padrao:') ? codigo.split(':')[1] ?? codigo : codigo;

export function embutirAcrescimoSimplificado(
  itens: ItemCalculado[], transporteCentavos: number, montagemCentavos: number,
): ItemCalculado[] {
  const elegiveis = itens.filter((i) => CODIGOS_RATEIO.has(codigoBaseRateio(i.codigo)));
  const baseRateio = elegiveis.reduce((soma, i) => soma + i.total_centavos, 0);
  let distTransporte = 0; let distMontagem = 0;
  const ultimoElegivel = elegiveis[elegiveis.length - 1];
  return itens.map((item) => {
    const precoBase = item.preco_base_unit_centavos ?? item.preco_unit_centavos;
    if (!CODIGOS_RATEIO.has(codigoBaseRateio(item.codigo)) || baseRateio <= 0) {
      return { ...item, preco_base_unit_centavos: precoBase,
        acrescimo_transporte_unit_centavos: 0, acrescimo_montagem_unit_centavos: 0,
        acrescimo_entrega_montagem_centavos: 0 };
    }
    const ultimo = item === ultimoElegivel;
    const parteT = ultimo ? transporteCentavos - distTransporte
      : Math.round(transporteCentavos * item.total_centavos / baseRateio);
    const parteM = ultimo ? montagemCentavos - distMontagem
      : Math.round(montagemCentavos * item.total_centavos / baseRateio);
    distTransporte += parteT; distMontagem += parteM;
    const qtd = item.quantidade > 0 ? item.quantidade : 1;
    const unitT = Math.round(parteT / qtd);
    const unitM = Math.round(parteM / qtd);
    const total = Math.round(item.quantidade * precoBase) + parteT + parteM;
    return { ...item, preco_base_unit_centavos: precoBase,
      acrescimo_transporte_unit_centavos: unitT,
      acrescimo_montagem_unit_centavos: unitM,
      acrescimo_entrega_montagem_centavos: parteT + parteM,
      total_centavos: total,
      preco_unit_centavos: Math.round(total / qtd) };
  });
}

/** Compatibilidade: distribui tudo como montagem nos itens elegíveis. */
export function embutirAcrescimo(itens: ItemCalculado[], acrescimoCentavos: number): ItemCalculado[] {
  return embutirAcrescimoSimplificado(itens, 0, acrescimoCentavos);
}

/** Bloco "Não inclui" gerado do escopo marcado na ficha + itens vendidos. */
export function naoIncluiDoEscopo(ficha: DadosFichaMotor, itens: ItemCalculado[], captacaoAgua: boolean | null): string[] {
  const codigos = new Set(itens.map((i) => codigoBaseRateio(i.codigo)));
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
  if (!/port[aã]o|porta/.test(textosItens)) fora.push('execução de portões (o vão da ficha não inclui a execução)');
  fora.push('instalações não listadas nos itens');
  return fora;
}

/** Memorial de cálculo didático (só engenheiro, exportável). */
export function gerarMemorialCalculo(dados: {
  obra: string; variante: string; criadoEm: string;
  tabelaNome?: string | null; tabelaVersao?: number | null;
  quantitativoOrigem?: string | null;
  itens: ItemCalculado[]; totalCentavos: number; areaM2: number | null;
  distancia?: ResultadoDistancia | null; avisos?: string[];
  pesoTelhaKgM2?: number; coberturaM2?: number | null;
}): string {
  const n = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');
  const linhas: string[] = [
    `MEMORIAL DE CÁLCULO — ${dados.obra} · variante "${dados.variante}"`,
    `Gerado em ${dados.criadoEm}. Documento interno do engenheiro; não vai para o cliente.`,
    '',
    '1. Premissas',
    `- Tabela de preços: ${dados.tabelaNome ?? 'não informada'}${dados.tabelaVersao ? ` (versão ${dados.tabelaVersao})` : ''}.`,
    `- Quantitativos: ${dados.quantitativoOrigem ?? 'origem não registrada'}.`,
    `- Área de projeção: ${dados.areaM2 ? `${n(dados.areaM2)} m²` : 'não informada'}.`,
    '- Rateio simplificado: transporte e montagem só nos itens de estrutura/montagem, proporcional ao valor base, em acréscimo unitário. Rateio completo por peso de grupo fica para etapa futura.',
    '- Composição sem duplicar: fundação por m² inclui sapatas e cálices dos pilares; esqueleto inclui pilares laterais das extremidades e tesouras/vigas da tesoura; cobertura inclui as terças. Essas peças não repetem em adicionais.',
    '- Fechamentos: havendo fechamento em alvenaria de blocos de concreto ou placas de concreto, as vigas baldrame que sustentam esse fechamento entram na seção FECHAMENTOS (não em adicionais), e tocos/cálices dos tocos seguem a mesma lógica; sem fechamento, baldrame/tocos ficam em adicionais. Pilares intermediários de oitão ficam em adicionais; laje, vigas, escada e apoios do mezanino ficam na seção MEZANINO.',
    '- Peso de transporte: só peças pré-moldadas transportáveis; sapatas e cálices moldados no local ficam fora. Telha entra por estimativa editável quando o modelo ainda não a pesa.',
  ];
  if (dados.coberturaM2 && dados.pesoTelhaKgM2) {
    linhas.push(`- Peso da telha estimado: ${n(dados.coberturaM2)} m² × ${n(dados.pesoTelhaKgM2)} kg/m² = ${n(dados.coberturaM2 * dados.pesoTelhaKgM2 / 1000)} t (estimativa editável nos insumos; o Revit ainda não devolve esse peso).`);
  }
  linhas.push('', '2. Itens (quantidade × preço base + acréscimos unitários)');
  for (const i of dados.itens) {
    const unitT = i.acrescimo_transporte_unit_centavos ?? 0;
    const unitM = i.acrescimo_montagem_unit_centavos ?? 0;
    const base = i.preco_base_unit_centavos ?? i.preco_unit_centavos;
    linhas.push(`- ${i.descricao}: ${n(i.quantidade)} ${i.unidade} × (base ${brl(base)} + transporte ${brl(unitT)} + montagem ${brl(unitM)} = ${brl(i.preco_unit_centavos)}/${i.unidade}) = ${brl(i.total_centavos)}${i.ajuste_manual ? ' [ajustado por você]' : ''}.`);
    if (i.faixa_min_centavos || i.faixa_max_centavos) {
      linhas.push(`  Faixa da tabela: ${brl(i.faixa_min_centavos ?? 0)} a ${brl(i.faixa_max_centavos ?? 0)}; adotado ${brl(base)}.`);
    }
    if (i.memoria) linhas.push(`  Origem/conversão: ${i.memoria}`);
  }
  const d = dados.distancia;
  linhas.push('', '3. Transporte e montagem');
  if (d && (d.transporteCentavos || d.equipeCentavos || d.segurancaCentavos)) {
    linhas.push(`- Distância de ida: ${n(d.distanciaKm)} km; peso transportável (pré-moldadas${d.pesoTelhaEstimadoT ? ' + telha estimada' : ''}): ${n(d.pesoPecasT)} t; viagens de caminhão: ${d.viagensCaminhao} × ${brl(d.custoPorViagemCentavos)} = ${brl(d.transporteCentavos)}.`);
    linhas.push(`- Equipe/montagem: ${brl(d.equipeCentavos)}${d.segurancaCentavos ? `; segurança (empresa exigente): ${brl(d.segurancaCentavos)}` : ''}.`);
    linhas.push(`- Bruto ${brl(d.brutoCentavos)} − entrega local já no preço padrão ${brl(d.jaInclusoCentavos)} = acréscimo ${brl(d.acrescimoCentavos)} (transporte líquido ${brl(d.transporteLiquidoCentavos ?? 0)} + montagem ${brl(d.montagemCentavos ?? 0)}), rateado só nos itens de estrutura/montagem.`);
  } else {
    linhas.push('- Sem acréscimo de distância neste cálculo (obra local ou distância não informada).');
  }
  linhas.push('', '4. Total e conferências', `- Total do orçamento: ${brl(dados.totalCentavos)}.`);
  for (const a of dados.avisos ?? []) linhas.push(`- Aviso: ${a}`);
  linhas.push('- Na planilha do cliente os acréscimos vão somados no preço final unitário, sem abrir esta memória.');
  return linhas.join('\n');
}
