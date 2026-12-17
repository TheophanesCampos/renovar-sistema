import type { Env } from './types';

// Base comum da página da obra (E1): a obra é a ficha; a solicitação de
// orçamento nasce do envio dela. Módulos cliente/arquivos/orçamento/obras
// compartilham estas leituras para não duplicar regra.

export interface FichaLinha {
  id: string;
  codigo: string | null;
  status: string;
  cliente: string;
  cidade: string;
  dados: string;
  versao: number;
  drive_pasta: string | null;
  origem: string;
  etapa_atual: string | null;
  nota_origem: string | null;
  prazo_desejado: string | null;
  criado_por: string;
  criado_em: string;
  atualizado_em: string;
}

export interface SolicitacaoLinha {
  id: string;
  ficha_id: string | null;
  cliente: string;
  cidade: string;
  descricao: string;
  prazo_desejado: string | null;
  prazo_combinado: string | null;
  status: string;
  origem: string;
  etapa_atual: string | null;
  solicitado_por: string;
  ciencia_por: string | null;
  ciencia_em: string | null;
  criado_em: string;
  atualizado_em: string;
}

export const carregarFicha = (env: Env, id: string): Promise<FichaLinha | null> =>
  env.DB.prepare('SELECT * FROM fichas WHERE id = ? AND excluida_em IS NULL')
    .bind(id)
    .first<FichaLinha>();

export const solicitacaoDaFicha = (env: Env, fichaId: string): Promise<SolicitacaoLinha | null> =>
  env.DB.prepare(
    "SELECT * FROM solicitacoes_orcamento WHERE ficha_id = ? AND origem = 'solicitacao' ORDER BY criado_em DESC LIMIT 1",
  )
    .bind(fichaId)
    .first<SolicitacaoLinha>();

export const dadosDaFicha = (f: FichaLinha): Record<string, unknown> => {
  try {
    const d = JSON.parse(f.dados) as unknown;
    return d && typeof d === 'object' && !Array.isArray(d) ? (d as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

/** Lados com resposta faltando na etapa Lado a lado (sem contar "não sei"). */
export function ladosPendentes(dados: Record<string, unknown>): string[] {
  const lados = (dados.lados ?? {}) as Record<string, Record<string, unknown>>;
  const ns = (dados.ns ?? {}) as Record<string, unknown>;
  return ['frente', 'fundo', 'esquerda', 'direita'].filter((l) =>
    ['divisa', 'alvenaria', 'calha', ...(l === 'esquerda' || l === 'direita' ? ['platibanda'] : [])].some(
      (f) => (lados[l]?.[f] ?? null) === null && ns[`lados.${l}.${f}`] !== true,
    ),
  );
}

/** Próxima ação em linguagem simples, para o cabeçalho da obra. */
export function proximaAcao(statusSolicitacao: string | null, origem: string, ladoALadoPendente = false): string {
  const pendencia = ladoALadoPendente ? ' Completar o Lado a lado da ficha (ficou pendente).' : '';
  if (origem === 'cadastro_manual') return 'Obra em andamento: acompanhar a etapa atual.';
  switch (statusSolicitacao) {
    case 'aguardando_ciencia':
      return 'Engenheiro dar ciência e confirmar ou contrapropor o prazo.' + pendencia;
    case 'em_elaboracao':
      return 'Engenheiro elaborar e publicar a revisão do orçamento.' + pendencia;
    case 'aguardando_aprovacao':
      return 'Diretor aprovar internamente ou pedir revisão com motivo.';
    case 'revisao_pedida':
      return 'Engenheiro publicar a revisão seguinte.';
    case 'aprovada_interna':
      return 'Registrar o aceite do cliente (e desconto, se houver).';
    case 'aceita_cliente':
      return 'Orçamento aceito: seguir para o contrato.';
    case 'cancelada':
      return 'Solicitação cancelada.';
    default:
      return 'Enviar a ficha para gerar a solicitação de orçamento.';
  }
}
