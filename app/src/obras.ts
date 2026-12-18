import { Hono } from 'hono';
import { pastasVisiveis } from './arquivos';
import { carregarFicha, dadosDaFicha, ladosPendentes, proximaAcao, solicitacaoDaFicha } from './obra-base';
import type { Env, Usuario } from './types';

// Página da obra (E1): visão geral + histórico único. As abas Solicitação,
// Orçamento e Arquivos usam as rotas próprias; Contrato, Projetos,
// Fabricação e Montagem são "em breve" (E2 a E5). Encarregado enxerga a
// obra sem valores nem dados comerciais: só o necessário e as pastas Tecnico.

type Ctx = { Bindings: Env; Variables: { usuario: Usuario } };

export const obras = new Hono<Ctx>();

const podeVerObra = (u: Usuario): boolean =>
  u.permissoes.includes('ficha.ver') || u.permissoes.includes('producao.atualizar');

obras.get('/obras/:fichaId', async (c) => {
  const u = c.get('usuario');
  if (!podeVerObra(u)) return c.json({ erro: 'sem permissão' }, 403);
  const ficha = await carregarFicha(c.env, c.req.param('fichaId'));
  if (!ficha) return c.json({ erro: 'obra não encontrada' }, 404);
  const solicitacao = await solicitacaoDaFicha(c.env, ficha.id);
  const completa = u.permissoes.includes('ficha.ver');
  const sugestoes = completa
    ? await c.env.DB.prepare(
        "SELECT COUNT(*) AS n FROM sugestoes_cliente WHERE ficha_id = ? AND status != 'revisada'",
      )
        .bind(ficha.id)
        .first<{ n: number }>()
    : null;
  return c.json({
    obra: {
      id: ficha.id,
      codigo: ficha.codigo,
      cliente: ficha.cliente,
      cidade: ficha.cidade,
      status_ficha: ficha.status,
      origem: ficha.origem,
      etapa_atual: ficha.etapa_atual,
      nota_origem: ficha.nota_origem,
      prazo_desejado: ficha.prazo_desejado,
      atualizado_em: ficha.atualizado_em,
      drive_url: completa && ficha.drive_pasta
        ? `https://drive.google.com/drive/folders/${ficha.drive_pasta}`
        : null,
      dados: completa ? dadosDaFicha(ficha) : null,
    },
    solicitacao: completa ? solicitacao : solicitacao
      ? { id: solicitacao.id, status: solicitacao.status, prazo_combinado: solicitacao.prazo_combinado }
      : null,
    proxima_acao: proximaAcao(solicitacao?.status ?? null, ficha.origem, completa && ladosPendentes(dadosDaFicha(ficha)).length > 0),
    lado_a_lado_pendente: completa ? ladosPendentes(dadosDaFicha(ficha)) : [],
    sugestoes_pendentes: sugestoes?.n ?? 0,
    pastas_visiveis: pastasVisiveis(u),
    permissoes: u.permissoes,
    perfil: u.perfil,
  });
});

/** Histórico único da obra: eventos do domínio + edições da ficha. */
obras.get('/obras/:fichaId/historico', async (c) => {
  const u = c.get('usuario');
  if (!podeVerObra(u)) return c.json({ erro: 'sem permissão' }, 403);
  const ficha = await carregarFicha(c.env, c.req.param('fichaId'));
  if (!ficha) return c.json({ erro: 'obra não encontrada' }, 404);
  const completa = u.permissoes.includes('ficha.ver');
  const solicitacao = completa ? await solicitacaoDaFicha(c.env, ficha.id) : null;
  const ids = [ficha.id, solicitacao?.id].filter(Boolean) as string[];
  const marcas = ids.map(() => '?').join(',');
  const { results: eventos } = await c.env.DB.prepare(
    `SELECT tipo, payload, ator, criado_em FROM eventos WHERE entidade_id IN (${marcas}) ORDER BY criado_em DESC LIMIT 200`,
  )
    .bind(...ids)
    .all<{ tipo: string; payload: string; ator: string; criado_em: string }>();
  const { results: edicoes } = completa
    ? await c.env.DB.prepare(
        'SELECT usuario, quando, mudou FROM historico WHERE ficha_id = ? ORDER BY quando DESC LIMIT 100',
      )
        .bind(ficha.id)
        .all<{ usuario: string; quando: string; mudou: string }>()
    : { results: [] as { usuario: string; quando: string; mudou: string }[] };
  const linha = [
    ...eventos.flatMap((e) => {
      let titulo = e.tipo;
      let mensagem = '';
      try {
        const p = JSON.parse(e.payload) as { titulo?: string; mensagem?: string };
        titulo = p.titulo ?? titulo;
        mensagem = p.mensagem ?? '';
      } catch { /* payload antigo */ }
      if (!completa) {
        if (
          e.tipo.startsWith('orcamento.') ||
          e.tipo.startsWith('cliente.') ||
          e.tipo.startsWith('ficha.') ||
          e.tipo.startsWith('permissao.')
        ) {
          return [];
        }
        if (e.tipo === 'arquivo.enviado' && !mensagem.includes('Tecnico/')) {
          return [];
        }
      }
      return [{ quando: e.criado_em, titulo, mensagem, ator: e.ator }];
    }),
    ...edicoes.map((e) => ({ quando: e.quando, titulo: e.mudou, mensagem: '', ator: e.usuario })),
  ].sort((a, b) => b.quando.localeCompare(a.quando));
  return c.json({ historico: linha });
});
