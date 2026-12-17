// Biblioteca de textos da planilha com valor, versionada (decisão de
// 16/12/2026): condições, obrigações e considerações num lugar só, com
// trechos fixos e interruptores por obra. Cada orçamento guarda a versão
// usada; corrigir a redação vale só para as próximas propostas. O texto
// base é o das planilhas dele (ORC-*.xlsx), com os ajustes decididos:
// prazo em dias corridos da mais tarde entre assinatura e pagamento,
// validade com data final, CNO/INSS detalhado como hoje, garantia
// resumida na proposta e bloco "Não inclui" gerado do escopo.

export interface InterruptoresTextos {
  hospedagem: boolean;        // 2.8 entra (cliente fornece) ou sai
  materiaisFundacao: boolean; // 2.9 entra ou sai
  canteiro: boolean;          // 2.5 entra ou sai
  placa: boolean;             // 4.5 entra ou sai
}

export const INTERRUPTORES_PADRAO: InterruptoresTextos = {
  hospedagem: true, materiaisFundacao: true, canteiro: true, placa: true,
};

export function validarInterruptores(v: unknown): InterruptoresTextos {
  const o = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const b = (k: keyof InterruptoresTextos): boolean =>
    typeof o[k] === 'boolean' ? (o[k] as boolean) : INTERRUPTORES_PADRAO[k];
  return {
    hospedagem: b('hospedagem'), materiaisFundacao: b('materiaisFundacao'),
    canteiro: b('canteiro'), placa: b('placa'),
  };
}

export interface TextosBiblioteca {
  // Trechos editáveis pelo engenheiro; {prazo}, {pagamento}, {validadeDias},
  // {validadeData} e {contratado} são substituídos na geração.
  condicaoPrazo: string;
  condicaoPagamento: string;
  condicaoValidade: string;
  garantia: string;
  obrigacoesContratante: string[];
  obrigacoesContratado: string[];
  consideracoes: string[];
  // Chaves opcionais que vinculam cláusulas aos interruptores por ID explícito
  // (mesmo índice da lista correspondente), evitando depender de texto livre [E-01].
  chavesContratante?: (keyof InterruptoresTextos | null)[];
  chavesConsideracoes?: (keyof InterruptoresTextos | null)[];
}

export const CHAVES_CONTRATANTE_V1: (keyof InterruptoresTextos | null)[] = [
  null, null, null, null, 'canteiro', null, null, 'hospedagem', 'materiaisFundacao',
];
export const CHAVES_CONSIDERACOES_V1: (keyof InterruptoresTextos | null)[] = [
  null, null, null, null, 'placa',
];

export const TEXTOS_V1: TextosBiblioteca = {
  condicaoPrazo: 'Prazo de entrega: {prazo} (dias corridos, contados da mais tarde entre a assinatura do contrato e o pagamento inicial, com o local liberado e o projeto de montagem aprovado)',
  condicaoPagamento: 'Pagamentos: {pagamento}',
  condicaoValidade: 'Validade do orçamento: {validadeDias} dias, até {validadeData}. Após a validade, preço e prazo serão reconfirmados.',
  garantia: 'Garantia de fabricação e montagem conforme contrato, contada da entrega da obra.',
  obrigacoesContratante: [
    'Terraplanagem da área e quaisquer movimentações de terra.',
    'Sondagem e fundações especiais se necessário.',
    'Projetos e taxas para regularização da obra junto aos órgãos competentes (municipais, estaduais e/ou federais), bem como, abertura e fechamento de CNO e comunicação ao TEM sobre o início das obras.',
    'Encaminhar ao CONTRATADO, no prazo de 15 dias após a assinatura do contrato, a matrícula CNO (cadastro nacional da obra), para que seja feita a vinculação junto ao INSS dos funcionários que trabalharão na obra. Caso o CNO não seja encaminhado no prazo acima, os funcionários permanecerão vinculados junto ao CNPJ da CONTRATADA.',
    'Canteiro de obras dotado de: água, energia, banheiro, almoxarifado e vigilância.',
    'Limpeza de excedentes de terra e entulhos (bota-fora)',
    'Liberar o local para montagem, com acessos livres ao pessoal e equipamento e terreno adequado para movimentação de carretas e guindastes. O local deve estar livre também de redes públicas ou privadas que possam dificultar a montagem.',
    'Fornecer hospedagem e alimentação para os montadores.',
    'Fornecer materiais (areia, cimento e brita) para fundação.',
  ],
  obrigacoesContratado: [
    'Projeto executivo.',
    'Industrialização, transporte, descarga e montagem da estrutura e cobertura.',
    'ART (Anotação de Responsabilidade Técnica) referente a fabricação e montagem.',
    'Fornecer mão de obra qualificada para execução dos serviços.',
    'Manter na obra o número suficiente de funcionários ao bom andamento dos serviços e de acordo com as solicitações da CONTRATANTE.',
    "Certificar-se de que todos os seus funcionários e os de suas possíveis subcontratadas façam o uso dos Equipamentos de Proteção Individual (EPI's).",
    'Atender e respeitar normas de segurança e de conduta interna imposta pelo contratante.',
    'Responsabilidade trabalhista de acordo com a legislação vigente.',
  ],
  consideracoes: [
    'As fundações diretas são calculadas considerando a resistência do terreno igual ou superior a 2 kgf/cm², com terreno coeso, cota de apoio das fundações acima do nível da água e sem obstáculos que possam dificultar a escavação (redes de água/esgoto, pisos de concreto, sapatas existentes, calçadas, terrenos rochosos ou com incidência de pedras e entulhos, etc.). Em caso da necessidade de fundações especiais (estaqueadas, sapatas/bloco excêntricos, tubulões, etc.), o preço deverá ser reavaliado.',
    'A produção e montagem das peças, bem como a contagem do prazo de entrega, se iniciarão somente após a aprovação do projeto de montagem.',
    'Na elaboração desta proposta foram consideradas as condições normais de montagem dentro de uma sequência lógica, sem interrupções e com acesso de guindastes e carretas em todo o interior e contorno da obra. Para condições especiais o preço e prazo deverão ser reavaliados.',
    'Serviços extras, condutas ou prazos estendidos, por influência direta ou indireta de normas específicas de empresas, serão inseridos num orçamento complementar, não inclusos no presente.',
    'A {contratado} reserva-se o direito de instalar na obra placa de publicidade durante a execução de seus serviços.',
  ],
  chavesContratante: CHAVES_CONTRATANTE_V1,
  chavesConsideracoes: CHAVES_CONSIDERACOES_V1,
};

const CHAVES_VALIDAS = new Set<string>(['hospedagem', 'materiaisFundacao', 'canteiro', 'placa']);
const chavesLimpas = (
  v: unknown,
  tamanhoLista: number,
  padrao?: (keyof InterruptoresTextos | null)[],
): (keyof InterruptoresTextos | null)[] | undefined => {
  if (Array.isArray(v) && v.length === tamanhoLista) {
    return v.map((x) => (typeof x === 'string' && CHAVES_VALIDAS.has(x) ? (x as keyof InterruptoresTextos) : null));
  }
  return padrao && padrao.length === tamanhoLista ? padrao : undefined;
};

const textoLimpo = (v: unknown, max = 4000): string | null => {
  const s = String(v ?? '').trim().slice(0, max);
  return s ? s : null;
};
const listaLimpa = (v: unknown, padrao: string[]): string[] => {
  if (!Array.isArray(v)) return padrao;
  const lista = v.map((x) => textoLimpo(x)).filter((x): x is string => !!x).slice(0, 40);
  return lista.length ? lista : padrao;
};

/** Mescla edição do engenheiro sobre a versão vigente (gera versão nova). */
export function validarTextos(v: unknown, base: TextosBiblioteca = TEXTOS_V1): TextosBiblioteca {
  const o = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const obrigacoesContratante = listaLimpa(o.obrigacoesContratante, base.obrigacoesContratante);
  const consideracoes = listaLimpa(o.consideracoes, base.consideracoes);
  const chavesContratante = chavesLimpas(o.chavesContratante, obrigacoesContratante.length, base.chavesContratante);
  const chavesConsideracoes = chavesLimpas(o.chavesConsideracoes, consideracoes.length, base.chavesConsideracoes);
  return {
    condicaoPrazo: textoLimpo(o.condicaoPrazo, 1000) ?? base.condicaoPrazo,
    condicaoPagamento: textoLimpo(o.condicaoPagamento, 1000) ?? base.condicaoPagamento,
    condicaoValidade: textoLimpo(o.condicaoValidade, 1000) ?? base.condicaoValidade,
    garantia: textoLimpo(o.garantia, 1000) ?? base.garantia,
    obrigacoesContratante,
    obrigacoesContratado: listaLimpa(o.obrigacoesContratado, base.obrigacoesContratado),
    consideracoes,
    ...(chavesContratante ? { chavesContratante } : {}),
    ...(chavesConsideracoes ? { chavesConsideracoes } : {}),
  };
}

export interface LinhaBloco { numero: string; texto: string; titulo?: boolean }

export interface ContextoBloco {
  prazoDias: number | null;
  pagamento: string;
  validadeDias: number;
  validadeData: string; // DD/MM/AAAA já formatada
  contratado: string;
  interruptores: InterruptoresTextos;
  naoInclui: string[];
}

/** Bloco final da planilha a partir da biblioteca + interruptores da obra. */
export function montarBlocoFinal(textos: TextosBiblioteca, ctx: ContextoBloco): LinhaBloco[] {
  const sub = (s: string): string => s
    .replaceAll('{prazo}', ctx.prazoDias ? `${ctx.prazoDias} DIAS` : 'a combinar')
    .replaceAll('{pagamento}', ctx.pagamento || 'a combinar')
    .replaceAll('{validadeDias}', String(ctx.validadeDias))
    .replaceAll('{validadeData}', ctx.validadeData)
    .replaceAll('{contratado}', ctx.contratado);
  const linhas: LinhaBloco[] = [
    { numero: '1', texto: 'Condições', titulo: true },
    { numero: '1.1', texto: sub(textos.condicaoPrazo) },
    { numero: '1.2', texto: sub(textos.condicaoPagamento) },
    { numero: '1.3', texto: sub(textos.condicaoValidade) },
  ];
  if (ctx.naoInclui.length) {
    linhas.push({ numero: '1.4', texto: `Não inclui: ${ctx.naoInclui.join(', ')}.` });
  }
  // Interruptores: prioridade para chave explícita da cláusula [E-01];
  // fallback por prefixo/trecho apenas para versões antigas sem chavesContratante.
  const chavesCont = textos.chavesContratante;
  const temChavesCont = Array.isArray(chavesCont) && chavesCont.length === textos.obrigacoesContratante.length;
  const desligados: { ligado: boolean; comeca: string }[] = [
    { ligado: ctx.interruptores.canteiro, comeca: 'Canteiro de obras' },
    { ligado: ctx.interruptores.hospedagem, comeca: 'Fornecer hospedagem' },
    { ligado: ctx.interruptores.materiaisFundacao, comeca: 'Fornecer materiais' },
  ];
  const contratante = textos.obrigacoesContratante.filter((t, i) => {
    if (temChavesCont) {
      const chave = chavesCont[i];
      if (chave) return ctx.interruptores[chave];
      return true;
    }
    return !desligados.some((d) => !d.ligado && t.startsWith(d.comeca));
  });
  linhas.push({ numero: '2', texto: 'Obrigações do contratante', titulo: true });
  contratante.forEach((t, i) => linhas.push({ numero: `2.${i + 1}`, texto: sub(t) }));
  linhas.push({ numero: '3', texto: 'Obrigações do contratado:', titulo: true });
  textos.obrigacoesContratado.forEach((t, i) => linhas.push({ numero: `3.${i + 1}`, texto: sub(t) }));
  const chavesCons = textos.chavesConsideracoes;
  const temChavesCons = Array.isArray(chavesCons) && chavesCons.length === textos.consideracoes.length;
  const consideracoes = textos.consideracoes.filter((t, i) => {
    if (temChavesCons) {
      const chave = chavesCons[i];
      if (chave) return ctx.interruptores[chave];
      return true;
    }
    return ctx.interruptores.placa || !t.includes('placa de publicidade');
  });
  linhas.push({ numero: '4', texto: 'Considerações importantes:', titulo: true });
  consideracoes.forEach((t, i) => linhas.push({ numero: `4.${i + 1}`, texto: sub(t) }));
  if (textos.garantia) {
    linhas.push({ numero: `4.${consideracoes.length + 1}`, texto: sub(textos.garantia) });
  }
  return linhas;
}
