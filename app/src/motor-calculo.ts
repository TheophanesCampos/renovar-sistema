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
  avisos: string[];
  // Contrato v1.1 (decisões de 16/12/2026): campos aceitos quando vierem,
  // nunca exigidos. esquerda = de quem olha da rua; pé-direito = início do
  // console; pórtico até 7,20 m; caimento, seções de pilares, fundação/solo
  // e afastamentos opcionais alimentam conferência por peça.
  tecnico: {
    caimento?: string | null;
    secoesPilares?: unknown;
    fundacao?: unknown;
    solo?: unknown;
    afastamentos?: unknown;
    vaosPorticos?: number[];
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
}

/** Extrai da ficha (dados JSON da solicitação) o que o motor confere. */
export function dadosFichaMotor(dados: Obj): DadosFichaMotor {
  const galpao = obj(dados.galpao);
  const telhado = obj(galpao.telhado);
  const ad = obj(dados.adicionais);
  const mez = obj(ad.mezanino ?? dados.mezanino);
  const lados = obj(dados.lados);
  const tem = (v: unknown): boolean => obj(v).tem === true;
  return {
    largura: numPos(galpao.largura, 500),
    comprimento: numPos(galpao.comprimento, 1000),
    peDireito: numPos(galpao.peDireito, 50),
    aguas: numPos(telhado.aguas, 4),
    inclinacaoPct: numPos(telhado.inclinacaoPct, 100),
    adicionais: {
      piso: tem(ad.piso ?? dados.piso),
      baldrame: tem(ad.baldrame),
      marquise: tem(ad.marquise),
      anexo: tem(ad.anexo),
      mezanino: mez.tipo === 'total' || mez.tipo === 'parcial',
    },
    calhaLados: ['frente', 'fundo', 'esquerda', 'direita'].filter((l) => obj(lados[l]).calha === true).length,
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
