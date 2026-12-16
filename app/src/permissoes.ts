// Funções e pacotes de permissões (E0, docs/plano-fluxo-completo.md).
// Cada função nasce com um pacote padrão; o administrador ajusta pessoa a
// pessoa (tabela permissoes_usuario). A conferência é sempre no servidor.

export type Funcao =
  | 'diretor'
  | 'engenheiro'
  | 'encarregado'
  | 'desenvolvedor'
  | 'vendedor'
  | 'financeiro';

export const FUNCOES: Funcao[] = [
  'diretor',
  'engenheiro',
  'encarregado',
  'desenvolvedor',
  'vendedor',
  'financeiro',
];

export const ehFuncao = (v: unknown): v is Funcao =>
  typeof v === 'string' && (FUNCOES as string[]).includes(v);

export const PERMISSOES = [
  'ficha.ver',
  'ficha.editar',
  'ficha.excluir',
  'drive.gerenciar',
  'orcamento.solicitar',
  'orcamento.elaborar',
  'orcamento.planilha_ver',
  'orcamento.aprovar_interno',
  'cliente.link_gerar',
  'cliente.sugestao_revisar',
  'contrato.ver',
  'contrato.gerar',
  'contrato.aprovar',
  'producao.atualizar',
  'montagem.atualizar',
  'financeiro.ver',
  'usuarios.administrar',
  'permissoes.administrar',
  'exportar',
  'desenvolvedor.atuar',
  'avisos.ver',
  'arquivos.ver',
  'arquivos.enviar',
  'orcamento.aceite_registrar',
  'orcamento.desconto',
  // Motor interno de orçamento: ferramenta do engenheiro. Tabela, composições,
  // custos e memória nunca aparecem para diretor/cliente/encarregado — o
  // servidor também confere a função (ver podeUsarMotor em motor.ts), para
  // administrador não se conceder o acesso pelo painel de permissões.
  'orcamento.motor',
] as const;

export type Permissao = (typeof PERMISSOES)[number];

export const ehPermissao = (v: unknown): v is Permissao =>
  typeof v === 'string' && (PERMISSOES as readonly string[]).includes(v);

/** Pacote padrão de cada função. Vendedor e financeiro são base para depois. */
export const PACOTES: Record<Funcao, Permissao[]> = {
  diretor: [
    'ficha.ver', 'ficha.editar', 'ficha.excluir',
    'orcamento.solicitar', 'orcamento.aprovar_interno',
    'cliente.link_gerar', 'cliente.sugestao_revisar',
    'contrato.ver', 'contrato.gerar', 'contrato.aprovar',
    'producao.atualizar', 'montagem.atualizar',
    'usuarios.administrar', 'permissoes.administrar',
    'exportar', 'avisos.ver',
    'arquivos.ver', 'arquivos.enviar',
    'orcamento.aceite_registrar', 'orcamento.desconto',
  ],
  engenheiro: [
    'ficha.ver', 'ficha.editar', 'ficha.excluir', 'drive.gerenciar',
    'orcamento.solicitar', 'orcamento.elaborar', 'orcamento.planilha_ver', 'orcamento.motor',
    'orcamento.aprovar_interno',
    'cliente.link_gerar', 'cliente.sugestao_revisar',
    'contrato.ver', 'contrato.gerar',
    'producao.atualizar', 'montagem.atualizar',
    'exportar', 'avisos.ver',
    'arquivos.ver', 'arquivos.enviar',
    'orcamento.aceite_registrar', 'orcamento.desconto',
  ],
  // Encarregado vê só as pastas Tecnico (conferido no servidor, por pasta);
  // nunca Comercial, valores nem a planilha completa.
  encarregado: ['producao.atualizar', 'montagem.atualizar', 'avisos.ver', 'arquivos.ver', 'arquivos.enviar'],
  desenvolvedor: [...PERMISSOES],
  vendedor: ['orcamento.solicitar', 'cliente.link_gerar', 'avisos.ver'],
  financeiro: ['contrato.ver', 'financeiro.ver', 'avisos.ver', 'arquivos.ver'],
};

export interface Ajuste {
  permissao: string;
  concedida: number; // 1 concede além do pacote, 0 retira do pacote
}

/** Permissões efetivas: pacote da função, mais/menos os ajustes da pessoa. */
export function resolverPermissoes(
  funcao: Funcao,
  ajustes: Ajuste[] = [],
  administrador = false,
): Permissao[] {
  const conj = new Set<Permissao>(PACOTES[funcao]);
  for (const a of ajustes) {
    if (!ehPermissao(a.permissao)) continue;
    if (a.concedida) conj.add(a.permissao);
    else conj.delete(a.permissao);
  }
  if (administrador) {
    conj.add('usuarios.administrar');
    conj.add('permissoes.administrar');
  }
  return PERMISSOES.filter((p) => conj.has(p));
}

/**
 * Regra do agente de IA: ele lê e escreve, mas o que cria compromisso —
 * aprovação, contrato e exclusão — pede confirmação humana. A E1+ usa esta
 * lista nos endpoints próprios; o guarda da API já barra exclusão do agente.
 */
export const CONFIRMACAO_HUMANA: Permissao[] = [
  'orcamento.aprovar_interno',
  'orcamento.aceite_registrar',
  'orcamento.desconto',
  'contrato.aprovar',
  'ficha.excluir',
];

export const exigeConfirmacaoHumana = (p: Permissao): boolean =>
  CONFIRMACAO_HUMANA.includes(p);
