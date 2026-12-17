import { dadosFichaMotor, type Quantitativos } from './motor-calculo';

// Interligação modelo/quantitativos -> ficha (decisão de Theophanes,
// 17/12/2026): importar o JSON nunca sobrescreve a solicitação. Cada
// divergência vira sugestão revisável campo a campo (ou Aceitar tudo);
// só o aceite do engenheiro altera ficha/prévia/orçamento em rascunho,
// com histórico e auditoria. Revisão publicada congelada não muda.

type Obj = Record<string, unknown>;

export interface SugestaoModelo {
  campo: string;
  rotulo: string;
  valor_ficha: string;
  valor_modelo: string;
  aplicavel: boolean;
  impacto: string;
  origem: 'modelo' | 'quantitativos';
  valor_aplicar: unknown;
}

export interface SugestaoAplicada {
  campo: string;
  rotulo: string;
  antes: string;
  depois: string;
}

const obj = (v: unknown): Obj =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {};
const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : (v as number);
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
const fmt = (v: number | null | undefined, casas = 2): string =>
  v == null ? 'não informado' : v.toLocaleString('pt-BR', {
    minimumFractionDigits: casas, maximumFractionDigits: casas,
  });
const fmtM = (v: number | null | undefined): string => v == null ? 'não informado' : `${fmt(v)} m`;
const fmtM2 = (v: number | null | undefined): string => v == null ? 'não informado' : `${fmt(v)} m²`;
const simNao = (v: boolean | null | undefined): string =>
  v === true ? 'Sim' : v === false ? 'Não' : 'não informado';
const ladosTxt = (lados: string[]): string => lados.length ? lados.join(', ') : 'nenhum lado';
const difere = (a: number | null | undefined, b: number | null | undefined, tol: number): boolean =>
  b != null && (a == null || Math.abs(a - b) > tol);
const mesmoConjunto = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((x) => b.includes(x));

const ROTULO_ADICIONAL: Record<string, string> = {
  piso: 'Piso',
  baldrame: 'Vigas baldrames',
  marquise: 'Marquise',
  anexo: 'Anexo',
};

/** Divergências modelo/quantitativos x ficha, sem alterar nada. */
export function gerarSugestoesModelo(
  dados: Obj,
  q: Quantitativos,
): SugestaoModelo[] {
  const ficha = dadosFichaMotor(dados);
  const modelo = q.modelo;
  const sugestoes: SugestaoModelo[] = [];
  const add = (s: SugestaoModelo) => sugestoes.push(s);

  const temNavesModelo = modelo.naves.larguras_m.length > 0;
  if (!temNavesModelo && difere(ficha.largura, modelo.largura_m, 0.02)) {
    add({
      campo: 'largura', rotulo: 'Largura do galpão',
      valor_ficha: fmtM(ficha.largura), valor_modelo: fmtM(modelo.largura_m),
      aplicavel: true, origem: 'modelo', valor_aplicar: modelo.largura_m,
      impacto: ficha.naves.quantidade > 1
        ? 'Atualiza a largura total e escala as naves na mesma proporção; prévia e orçamento em rascunho acompanham.'
        : 'Atualiza a ficha e a prévia; o orçamento em rascunho deve ser recalculado.',
    });
  }
  if (difere(ficha.comprimento, modelo.comprimento_m, 0.02)) {
    add({
      campo: 'comprimento', rotulo: 'Comprimento do galpão',
      valor_ficha: fmtM(ficha.comprimento), valor_modelo: fmtM(modelo.comprimento_m),
      aplicavel: true, origem: 'modelo', valor_aplicar: modelo.comprimento_m,
      impacto: 'Atualiza a ficha e a prévia; vãos técnicos que não somarem o novo comprimento voltam a ser derivados.',
    });
  }
  if (difere(ficha.peDireito, modelo.pe_direito_m, 0.02)) {
    add({
      campo: 'pe_direito', rotulo: 'Pé-direito',
      valor_ficha: fmtM(ficha.peDireito), valor_modelo: fmtM(modelo.pe_direito_m),
      aplicavel: true, origem: 'modelo', valor_aplicar: modelo.pe_direito_m,
      impacto: 'Atualiza a ficha, o corte da prévia/PDF e o cabeçalho do orçamento em rascunho.',
    });
  }
  if (temNavesModelo) {
    const largurasModelo = modelo.naves.larguras_m;
    const somaModelo = Math.round(largurasModelo.reduce((a, v) => a + v, 0) * 100) / 100;
    const difereNaves = ficha.naves.quantidade !== largurasModelo.length
      || ficha.naves.larguras.some((v, i) => Math.abs(v - (largurasModelo[i] ?? 0)) > 0.02)
      || difere(ficha.largura, somaModelo, 0.02);
    if (difereNaves) {
      add({
        campo: 'naves', rotulo: 'Naves do galpão',
        valor_ficha: `${ficha.naves.quantidade} nave(s): ${ficha.naves.larguras.map((v) => fmt(v)).join(' + ')} m`,
        valor_modelo: `${largurasModelo.length} nave(s): ${largurasModelo.map((v) => fmt(v)).join(' + ')} m`,
        aplicavel: true, origem: 'modelo',
        valor_aplicar: { quantidade: largurasModelo.length, larguras: largurasModelo },
        impacto: 'Atualiza largura total, naves, prévia e conferência do pilar compartilhado.',
      });
    }
  }
  if (modelo.aguas != null && ficha.aguas !== modelo.aguas) {
    add({
      campo: 'aguas', rotulo: 'Águas do telhado',
      valor_ficha: ficha.aguas ? `${ficha.aguas} água(s)` : 'não informado',
      valor_modelo: `${modelo.aguas} água(s)`,
      aplicavel: true, origem: 'modelo', valor_aplicar: modelo.aguas,
      impacto: 'Atualiza a ficha e o corte da prévia.',
    });
  }
  if (difere(ficha.inclinacaoPct, modelo.inclinacao_pct, 0.5)) {
    add({
      campo: 'inclinacao', rotulo: 'Inclinação do telhado',
      valor_ficha: ficha.inclinacaoPct == null ? 'não informado' : `${fmt(ficha.inclinacaoPct, 1)}%`,
      valor_modelo: `${fmt(modelo.inclinacao_pct, 1)}%`,
      aplicavel: true, origem: 'modelo', valor_aplicar: modelo.inclinacao_pct,
      impacto: 'Atualiza a inclinação técnica que manda na prévia e na exportação para o plugin.',
    });
  }

  // Mezanino: ausência no JSON não desmarca nada (pode ainda não estar
  // modelado, como a escada do Ivan). Só "não" explícito sugere tirar.
  const mezModelo = modelo.mezanino;
  const mezExplicito = modelo.adicionais_explicitos.mezanino;
  if (mezExplicito === false && modelo.adicionais.mezanino === true) {
    add({
      campo: 'mezanino_contradicao', rotulo: 'Mezanino no modelo',
      valor_ficha: ficha.adicionais.mezanino ? `Sim (${ficha.mezaninoTipo})` : 'Não',
      valor_modelo: 'Bloco do modelo diz não, mas os quantitativos trazem laje/escada/vigas',
      aplicavel: false, origem: 'quantitativos', valor_aplicar: null,
      impacto: 'Conferir o JSON: nada é desmarcado automaticamente.',
    });
  } else if (mezModelo.tem === true && !ficha.adicionais.mezanino) {
    const projecao = q.areas.projecao_m2 ?? modelo.area_projecao_m2;
    const tipo = mezModelo.tipo && mezModelo.tipo !== 'nao' ? mezModelo.tipo
      : q.areas.laje_m2 && projecao && q.areas.laje_m2 >= projecao * 0.95 ? 'total' : 'parcial';
    add({
      campo: 'mezanino', rotulo: 'Mezanino',
      valor_ficha: 'Não',
      valor_modelo: `Sim (${tipo}${mezModelo.altura_m ? `, altura ${fmtM(mezModelo.altura_m)}` : ''})`,
      aplicavel: true, origem: mezExplicito === true ? 'modelo' : 'quantitativos',
      valor_aplicar: {
        tem: true, tipo,
        de: mezModelo.de_m ?? null, ate: mezModelo.ate_m ?? null,
        altura: mezModelo.altura_m ?? null, escada: mezModelo.escada ?? null,
      },
      impacto: 'Marca o mezanino na ficha e na prévia; laje/vigas/escada ficam na seção MEZANINO do orçamento.',
    });
  } else if (mezExplicito === false && ficha.adicionais.mezanino) {
    add({
      campo: 'mezanino', rotulo: 'Mezanino',
      valor_ficha: `Sim (${ficha.mezaninoTipo})`, valor_modelo: 'Não (explícito no modelo)',
      aplicavel: true, origem: 'modelo', valor_aplicar: { tem: false },
      impacto: 'Desmarca o mezanino na ficha e na prévia. Só aparece porque o modelo disse "não" explicitamente.',
    });
  } else if (ficha.adicionais.mezanino && mezModelo.tem === true) {
    if (mezModelo.tipo && mezModelo.tipo !== 'nao' && mezModelo.tipo !== ficha.mezaninoTipo) {
      add({
        campo: 'mezanino_tipo', rotulo: 'Tipo do mezanino',
        valor_ficha: ficha.mezaninoTipo, valor_modelo: mezModelo.tipo,
        aplicavel: true, origem: 'modelo', valor_aplicar: mezModelo.tipo,
        impacto: 'Atualiza o tipo na ficha e na planta da prévia.',
      });
    }
    if ((mezModelo.de_m != null || mezModelo.ate_m != null)
      && (difere(ficha.mezaninoDe, mezModelo.de_m, 0.02)
        || difere(ficha.mezaninoAte, mezModelo.ate_m, 0.02))) {
      add({
        campo: 'mezanino_faixa', rotulo: 'Faixa do mezanino',
        valor_ficha: `de ${fmtM(ficha.mezaninoDe)} a ${fmtM(ficha.mezaninoAte)}`,
        valor_modelo: `de ${fmtM(mezModelo.de_m)} a ${fmtM(mezModelo.ate_m)}`,
        aplicavel: true, origem: 'modelo',
        valor_aplicar: { de: mezModelo.de_m ?? null, ate: mezModelo.ate_m ?? null },
        impacto: 'Atualiza a faixa do mezanino parcial na ficha e na prévia.',
      });
    }
    if (difere(ficha.mezaninoAltura, mezModelo.altura_m, 0.02)) {
      add({
        campo: 'mezanino_altura', rotulo: 'Altura do mezanino',
        valor_ficha: fmtM(ficha.mezaninoAltura), valor_modelo: fmtM(mezModelo.altura_m),
        aplicavel: true, origem: 'modelo', valor_aplicar: mezModelo.altura_m,
        impacto: 'Guarda a altura na ficha e usa no corte da prévia.',
      });
    }
    if (mezModelo.escada != null && ficha.mezaninoEscada !== mezModelo.escada) {
      add({
        campo: 'escada', rotulo: 'Escada do mezanino',
        valor_ficha: simNao(ficha.mezaninoEscada), valor_modelo: simNao(mezModelo.escada),
        aplicavel: true, origem: 'modelo', valor_aplicar: mezModelo.escada,
        impacto: 'Atualiza a ficha; a escada do orçamento continua na seção MEZANINO.',
      });
    }
  }

  for (const chave of ['piso', 'baldrame', 'marquise', 'anexo'] as const) {
    const explicito = modelo.adicionais_explicitos[chave];
    const modeloTem = modelo.adicionais[chave];
    const fichaTem = !!ficha.adicionais[chave];
    if (explicito === false && modeloTem === true) {
      add({
        campo: `adicional_${chave}_contradicao`, rotulo: ROTULO_ADICIONAL[chave],
        valor_ficha: simNao(fichaTem),
        valor_modelo: 'Bloco do modelo diz não, mas os quantitativos trazem o item',
        aplicavel: false, origem: 'quantitativos', valor_aplicar: null,
        impacto: 'Conferir o JSON: nada é desmarcado automaticamente.',
      });
    } else if (modeloTem === true && !fichaTem) {
      add({
        campo: `adicional_${chave}`, rotulo: ROTULO_ADICIONAL[chave],
        valor_ficha: 'Não', valor_modelo: 'Sim',
        aplicavel: true, origem: explicito === true ? 'modelo' : 'quantitativos',
        valor_aplicar: true,
        impacto: 'Marca o adicional na ficha e na prévia; o orçamento em rascunho acompanha no recálculo.',
      });
    } else if (explicito === false && fichaTem) {
      add({
        campo: `adicional_${chave}`, rotulo: ROTULO_ADICIONAL[chave],
        valor_ficha: 'Sim', valor_modelo: 'Não (explícito no modelo)',
        aplicavel: true, origem: 'modelo', valor_aplicar: false,
        impacto: 'Desmarca o adicional na ficha e na prévia. Só aparece porque o modelo disse "não" explicitamente.',
      });
    }
  }
  if (modelo.baldrame_onde && ficha.adicionais.baldrame
    && ficha.baldrameOnde !== modelo.baldrame_onde) {
    add({
      campo: 'baldrame_onde', rotulo: 'Vigas baldrames: onde',
      valor_ficha: ficha.baldrameOnde ?? 'não informado', valor_modelo: modelo.baldrame_onde,
      aplicavel: true, origem: 'modelo', valor_aplicar: modelo.baldrame_onde,
      impacto: 'Atualiza onde o baldrame entra na ficha e na prévia.',
    });
  }

  if (modelo.fechamento.lados.length
    && !mesmoConjunto(ficha.fechamentoLados, modelo.fechamento.lados)) {
    const tipo = modelo.fechamento.tipo;
    const tipoValido = tipo === 'blocos' || tipo === 'placas';
    add({
      campo: 'fechamento_lados', rotulo: 'Fechamento em alvenaria/placas: lados',
      valor_ficha: ladosTxt(ficha.fechamentoLados),
      valor_modelo: `${ladosTxt(modelo.fechamento.lados)}${tipo ? ` (${tipo})` : ''}`,
      aplicavel: tipoValido, origem: 'modelo',
      valor_aplicar: tipoValido ? { lados: modelo.fechamento.lados, tipo } : null,
      impacto: tipoValido
        ? 'Atualiza os lados do fechamento na ficha; baldrame/tocos sobem para FECHAMENTOS no orçamento.'
        : 'O modelo não informou se é bloco ou placa: conferir antes de marcar os lados.',
    });
  }
  if (modelo.calha_lados.length && !mesmoConjunto(ficha.calhaLadosLista, modelo.calha_lados)) {
    add({
      campo: 'calha_lados', rotulo: 'Calha: lados',
      valor_ficha: ladosTxt(ficha.calhaLadosLista), valor_modelo: ladosTxt(modelo.calha_lados),
      aplicavel: true, origem: 'modelo', valor_aplicar: modelo.calha_lados,
      impacto: 'Atualiza os lados com calha na ficha e na prévia.',
    });
  }

  // Conferências sem campo direto na ficha: mostram a divergência, mas
  // não inventam dimensão/lado a partir de área ou comprimento solto.
  const areaFicha = ficha.largura && ficha.comprimento
    ? Math.round(ficha.largura * ficha.comprimento * 100) / 100 : null;
  const areaModelo = modelo.area_projecao_m2;
  if (areaModelo && areaFicha && Math.abs(areaModelo - areaFicha) / areaFicha > 0.02
    && modelo.largura_m == null && modelo.comprimento_m == null && !temNavesModelo) {
    add({
      campo: 'area_projecao', rotulo: 'Área de projeção',
      valor_ficha: fmtM2(areaFicha), valor_modelo: fmtM2(areaModelo),
      aplicavel: false, origem: 'quantitativos', valor_aplicar: null,
      impacto: 'Área sozinha não diz largura/comprimento: conferir as dimensões no modelo.',
    });
  }
  if ((q.areas.fechamento_m2 ?? 0) > 0 && ficha.fechamentoLados.length === 0
    && modelo.fechamento.lados.length === 0) {
    add({
      campo: 'fechamento_area', rotulo: 'Área de fechamento',
      valor_ficha: 'nenhum lado com alvenaria/placas marcado',
      valor_modelo: fmtM2(q.areas.fechamento_m2),
      aplicavel: false, origem: 'quantitativos', valor_aplicar: null,
      impacto: 'Sem os lados/tipo no JSON, o sistema não marca lado nenhum sozinho; baldrame/tocos já sobem para FECHAMENTOS pela área.',
    });
  }
  if ((q.comprimentos.calha_m ?? 0) > 0 && ficha.calhaLadosLista.length === 0
    && modelo.calha_lados.length === 0) {
    add({
      campo: 'calha_comprimento', rotulo: 'Comprimento de calha',
      valor_ficha: 'nenhum lado com calha marcado',
      valor_modelo: fmtM(q.comprimentos.calha_m),
      aplicavel: false, origem: 'quantitativos', valor_aplicar: null,
      impacto: 'Comprimento sozinho não diz os lados: conferir no modelo ou marcar na ficha.',
    });
  }
  if (ficha.adicionais.mezanino && q.areas.laje_m2) {
    const esperado = ficha.mezaninoTipo === 'total' ? areaFicha
      : ficha.largura && ficha.mezaninoDe != null && ficha.mezaninoAte != null
        ? ficha.largura * Math.max(0, ficha.mezaninoAte - ficha.mezaninoDe) : null;
    if (esperado && Math.abs(q.areas.laje_m2 - esperado) / esperado > 0.05) {
      add({
        campo: 'laje_area', rotulo: 'Área de laje do mezanino',
        valor_ficha: `${fmtM2(esperado)} esperado pela ficha (${ficha.mezaninoTipo})`,
        valor_modelo: fmtM2(q.areas.laje_m2),
        aplicavel: false, origem: 'quantitativos', valor_aplicar: null,
        impacto: 'Conferir abertura da escada, faixa do mezanino e desconto de vazios antes de publicar.',
      });
    }
  }
  return sugestoes;
}

const garantirObj = (pai: Obj, chave: string): Obj => {
  if (!pai[chave] || typeof pai[chave] !== 'object' || Array.isArray(pai[chave])) pai[chave] = {};
  return pai[chave] as Obj;
};

/** Aplica só as sugestões aceitas, numa cópia. Publicado não é tocado aqui. */
export function aplicarSugestoesModelo(
  dados: Obj,
  sugestoes: SugestaoModelo[],
): { dados: Obj; aplicadas: SugestaoAplicada[] } {
  const copia = JSON.parse(JSON.stringify(dados)) as Obj;
  const aplicadas: SugestaoAplicada[] = [];
  for (const s of sugestoes) {
    if (!s.aplicavel) continue;
    const galpao = garantirObj(copia, 'galpao');
    const telhado = garantirObj(galpao, 'telhado');
    const adicionais = garantirObj(copia, 'adicionais');
    const tecnico = garantirObj(copia, 'tecnico');
    const valor = s.valor_aplicar;
    let ok = true;
    switch (s.campo) {
      case 'largura': {
        const largura = num(valor);
        if (!largura || largura <= 0) { ok = false; break; }
        const naves = obj(galpao.naves);
        const larguras = Array.isArray(naves.larguras)
          ? naves.larguras.map(num).filter((v): v is number => !!v && v > 0) : [];
        if (larguras.length > 1) {
          const soma = larguras.reduce((a, v) => a + v, 0);
          const novas = larguras.map((v) => Math.round(v * largura / soma * 100) / 100);
          novas[novas.length - 1] = Math.round(
            (largura - novas.slice(0, -1).reduce((a, v) => a + v, 0)) * 100) / 100;
          galpao.naves = { quantidade: novas.length, larguras: novas };
        } else {
          galpao.naves = { quantidade: 1, larguras: [largura] };
        }
        galpao.largura = largura;
        break;
      }
      case 'comprimento': {
        const comprimento = num(valor);
        if (!comprimento || comprimento <= 0) { ok = false; break; }
        galpao.comprimento = comprimento;
        const vaos = Array.isArray(tecnico.vaosPorticos)
          ? tecnico.vaosPorticos.map(num).filter((v): v is number => !!v && v > 0) : [];
        if (vaos.length && Math.abs(vaos.reduce((a, v) => a + v, 0) - comprimento) > 0.05) {
          delete tecnico.vaosPorticos;
        }
        break;
      }
      case 'pe_direito': {
        const pe = num(valor);
        if (!pe || pe <= 0) { ok = false; break; }
        galpao.peDireito = pe;
        break;
      }
      case 'naves': {
        const v = obj(valor);
        const larguras = Array.isArray(v.larguras)
          ? v.larguras.map(num).filter((x): x is number => !!x && x > 0) : [];
        if (!larguras.length) { ok = false; break; }
        galpao.naves = { quantidade: larguras.length, larguras };
        galpao.largura = Math.round(larguras.reduce((a, x) => a + x, 0) * 100) / 100;
        break;
      }
      case 'aguas': {
        const aguas = num(valor);
        if (aguas !== 1 && aguas !== 2) { ok = false; break; }
        telhado.aguas = aguas;
        break;
      }
      case 'inclinacao': {
        const inclinacao = num(valor);
        if (!inclinacao || inclinacao <= 0) { ok = false; break; }
        tecnico.inclinacaoPct = inclinacao;
        telhado.inclinacaoPct = inclinacao;
        break;
      }
      case 'mezanino': {
        const v = obj(valor);
        const mez = garantirObj(copia, 'mezanino');
        if (v.tem === false) {
          adicionais.mezanino = false;
          mez.tipo = 'nao';
          copia.escada = null;
          copia.esperaLaje = null;
        } else if (v.tem === true) {
          adicionais.mezanino = true;
          mez.tipo = v.tipo === 'total' ? 'total' : 'parcial';
          mez.de = num(v.de);
          mez.ate = num(v.ate);
          if (num(v.altura)) mez.altura = num(v.altura);
          if (typeof v.escada === 'boolean') copia.escada = v.escada;
        } else ok = false;
        break;
      }
      case 'mezanino_tipo': {
        if (valor !== 'total' && valor !== 'parcial') { ok = false; break; }
        adicionais.mezanino = true;
        garantirObj(copia, 'mezanino').tipo = valor;
        break;
      }
      case 'mezanino_faixa': {
        const v = obj(valor);
        const mez = garantirObj(copia, 'mezanino');
        if (num(v.de) != null) mez.de = num(v.de);
        if (num(v.ate) != null) mez.ate = num(v.ate);
        break;
      }
      case 'mezanino_altura': {
        const altura = num(valor);
        if (!altura || altura <= 0) { ok = false; break; }
        garantirObj(copia, 'mezanino').altura = altura;
        break;
      }
      case 'escada': {
        if (typeof valor !== 'boolean') { ok = false; break; }
        copia.escada = valor;
        break;
      }
      case 'adicional_piso':
      case 'adicional_baldrame':
      case 'adicional_marquise':
      case 'adicional_anexo': {
        if (typeof valor !== 'boolean') { ok = false; break; }
        const chave = s.campo.replace('adicional_', '');
        adicionais[chave] = valor;
        if (chave === 'piso') garantirObj(copia, 'piso').tem = valor;
        if (chave === 'baldrame' && valor) {
          const baldrame = garantirObj(copia, 'baldrame');
          if (!baldrame.onde) baldrame.onde = 'perimetro';
        }
        if (chave === 'marquise') garantirObj(copia, 'marquise').tem = valor;
        if (chave === 'anexo') garantirObj(copia, 'anexo').tem = valor;
        break;
      }
      case 'baldrame_onde': {
        if (typeof valor !== 'string' || !valor) { ok = false; break; }
        adicionais.baldrame = true;
        garantirObj(copia, 'baldrame').onde = valor;
        break;
      }
      case 'fechamento_lados': {
        const v = obj(valor);
        const ladosModelo = Array.isArray(v.lados) ? v.lados.map(String) : [];
        if ((v.tipo !== 'blocos' && v.tipo !== 'placas') || !ladosModelo.length) { ok = false; break; }
        const lados = garantirObj(copia, 'lados');
        for (const lado of ['frente', 'fundo', 'esquerda', 'direita']) {
          garantirObj(lados, lado).alvenaria = ladosModelo.includes(lado) ? v.tipo : 'nao';
        }
        break;
      }
      case 'calha_lados': {
        const ladosModelo = Array.isArray(valor) ? valor.map(String) : [];
        if (!ladosModelo.length) { ok = false; break; }
        const lados = garantirObj(copia, 'lados');
        for (const lado of ['frente', 'fundo', 'esquerda', 'direita']) {
          garantirObj(lados, lado).calha = ladosModelo.includes(lado);
        }
        break;
      }
      default:
        ok = false;
    }
    if (ok) {
      aplicadas.push({
        campo: s.campo, rotulo: s.rotulo,
        antes: s.valor_ficha, depois: s.valor_modelo,
      });
    }
  }
  return { dados: copia, aplicadas };
}
