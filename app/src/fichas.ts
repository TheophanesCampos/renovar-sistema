import { Hono } from 'hono';
import { registrarEvento } from './avisos';
import { conectado, sincronizarPasta } from './drive';
import type { Env, Usuario } from './types';
import { gerarSolicitacaoDaFicha, prazoDesejadoDaFicha, validarNovaFicha } from './solicitacoes';
import { exigirPermissao } from './v1';
import { documentoMascarado, documentoValido, ehTipoPessoa } from './cliente-dados';

type Vars = { usuario: Usuario };
type Ctx = { Bindings: Env; Variables: Vars };

interface Linha {
  id: string;
  codigo: string | null;
  status: 'rascunho' | 'enviada' | 'completada';
  cliente: string;
  cidade: string;
  dados: string;
  versao: number;
  drive_pasta: string | null;
  criado_por: string;
  criado_em: string;
  atualizado_em: string;
  origem: string;
  etapa_atual: string | null;
  nota_origem: string | null;
  prazo_desejado: string | null;
}

const MAX_DADOS = 200_000; // bytes da ficha em JSON

/** Diretor e engenheiro enxergam todas as fichas (decidido em 2026-12-16). */
const pode = (_u: Usuario, _l: Pick<Linha, 'criado_por'>): boolean => true;


const urlPasta = (id: string | null): string | null => (id ? `https://drive.google.com/drive/folders/${id}` : null);

/** Cria a pasta da obra no Drive. Nunca derruba o envio: se falhar, a ficha fica com a pasta pendente. */
async function tentarDrive(env: Env, l: Linha, ficha: unknown): Promise<{ drive: 'ok' | 'pendente' | 'desconectado'; drive_url: string | null }> {
  if (!l.codigo) return { drive: 'pendente', drive_url: null };
  if (!(await conectado(env))) return { drive: 'desconectado', drive_url: urlPasta(l.drive_pasta) };
  try {
    const json = JSON.stringify(ficha ?? { codigo: l.codigo, dados: JSON.parse(l.dados) }, null, 2);
    const p = await sincronizarPasta(env, { codigo: l.codigo, cliente: l.cliente, cidade: l.cidade }, json);
    await env.DB.prepare('UPDATE fichas SET drive_pasta = ? WHERE id = ?').bind(p.id, l.id).run();
    return { drive: 'ok', drive_url: p.url };
  } catch (e) {
    console.error('drive falhou', e instanceof Error ? e.message : e);
    return { drive: 'pendente', drive_url: urlPasta(l.drive_pasta) };
  }
}

const fichaValida = (f: unknown): boolean =>
  f === undefined || (typeof f === 'object' && f !== null && !Array.isArray(f) && JSON.stringify(f).length <= MAX_DADOS);

export const fichas = new Hono<Ctx>();

// Lista: diretor/engenheiro veem tudo; encarregado vê o básico da obra
// (sem valores) para chegar às pastas Tecnico. A ficha completa (GET /:id)
// continua exigindo ficha.ver.
fichas.get('/', async (c) => {
  const u = c.get('usuario');
  if (!u.permissoes.includes('ficha.ver') && !u.permissoes.includes('producao.atualizar')) {
    return c.json({ erro: 'sem permissão' }, 403);
  }
  const { results } = await c.env.DB.prepare(
    `SELECT f.id, f.codigo, f.status, f.cliente, f.cidade, f.atualizado_em,
            f.origem, f.etapa_atual, f.prazo_desejado,
            s.id AS solicitacao_id, s.status AS solicitacao_status,
            s.prazo_combinado
     FROM fichas f
     LEFT JOIN solicitacoes_orcamento s
       ON s.ficha_id = f.id AND s.origem = 'solicitacao'
     WHERE f.excluida_em IS NULL
     ORDER BY (s.status = 'aguardando_ciencia') DESC, f.atualizado_em DESC LIMIT 200`,
  ).all();
  return c.json({ fichas: results });
});

fichas.post('/', exigirPermissao('ficha.editar'), async (c) => {
  const u = c.get('usuario');
  // Padrão: solicitação de orçamento (o envio gera a pendência). Obra já em
  // andamento entra com origem 'cadastro_manual' e etapa atual, sem gerar
  // solicitação — caminho separado e claro na tela inicial.
  const nova = validarNovaFicha(await c.req.json().catch(() => null));
  const agora = new Date().toISOString();
  const id = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO fichas (id, codigo, status, cliente, cidade, dados, versao, criado_por, criado_em, atualizado_em, origem, etapa_atual, nota_origem)
     VALUES (?, NULL, 'rascunho', '', '', '{}', 1, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, u.email, agora, agora, nova.origem, nova.etapa_atual, nova.nota_origem)
    .run();
  if (nova.nota_origem) {
    await c.env.DB.prepare('INSERT INTO historico (ficha_id, usuario, quando, mudou) VALUES (?, ?, ?, ?)')
      .bind(id, u.email, agora, nova.nota_origem)
      .run();
  }
  await registrarEvento(c.env.DB, u, {
    tipo: nova.origem === 'cadastro_manual' ? 'obra.cadastrada_em_andamento' : 'ficha.criada',
    entidade: 'ficha', entidadeId: id,
    titulo: nova.origem === 'cadastro_manual' ? 'Obra em andamento cadastrada' : 'Nova solicitação de orçamento (ficha)',
    mensagem: nova.origem === 'cadastro_manual'
      ? `${u.nome} cadastrou uma obra em andamento${nova.etapa_atual ? ` na etapa ${nova.etapa_atual}` : ''}.`
      : `${u.nome} começou uma ficha de solicitação de orçamento.`,
    link: `/#f/${id}`, destinatarios: ['diretor', 'engenheiro'],
  });
  return c.json({ id, origem: nova.origem, etapa_atual: nova.etapa_atual }, 201);
});

async function carregar(c: { env: Env }, id: string): Promise<Linha | null> {
  return c.env.DB.prepare('SELECT * FROM fichas WHERE id = ? AND excluida_em IS NULL').bind(id).first<Linha>();
}

fichas.get('/:id', exigirPermissao('ficha.ver'), async (c) => {
  const l = await carregar(c, c.req.param('id'));
  if (!l || !pode(c.get('usuario'), l)) return c.json({ erro: 'ficha não encontrada' }, 404);
  const { dados, criado_por: _cp, ...resto } = l;
  return c.json({ ...resto, drive_url: urlPasta(l.drive_pasta), dados: JSON.parse(dados) });
});

fichas.put('/:id', exigirPermissao('ficha.editar'), async (c) => {
  const u = c.get('usuario');
  const l = await carregar(c, c.req.param('id'));
  if (!l || !pode(u, l)) return c.json({ erro: 'ficha não encontrada' }, 404);
  if (l.status === 'completada' && u.perfil === 'diretor') {
    return c.json({ erro: 'ficha já completada pelo engenheiro' }, 403);
  }

  const corpo = await c.req.json<{ versao?: unknown; dados?: unknown }>().catch(() => null);
  const d = corpo?.dados as {
    cliente?: { nome?: unknown; tipoPessoa?: unknown; documento?: unknown };
    obra?: { cidade?: unknown };
  } | undefined;
  if (!corpo || typeof corpo.versao !== 'number' || !d || typeof d !== 'object' || Array.isArray(d)) {
    return c.json({ erro: 'corpo inválido' }, 400);
  }
  // Pessoa física/jurídica: caixinha na ficha, fácil de trocar até o
  // contrato amarrar. Documento opcional; se informado, precisa ser válido.
  const tipoPessoa = d.cliente?.tipoPessoa;
  if (tipoPessoa != null && tipoPessoa !== '' && !ehTipoPessoa(tipoPessoa)) {
    return c.json({ erro: 'tipo de pessoa deve ser física ou jurídica' }, 400);
  }
  const documento = String(d.cliente?.documento ?? '').trim();
  if (documento && !documentoValido(documento, tipoPessoa)) {
    return c.json({ erro: tipoPessoa === 'juridica' ? 'CNPJ inválido' : tipoPessoa === 'fisica' ? 'CPF inválido' : 'CPF/CNPJ inválido' }, 400);
  }
  const texto = JSON.stringify(d);
  if (new TextEncoder().encode(texto).length > MAX_DADOS) return c.json({ erro: 'ficha grande demais' }, 413);

  const agora = new Date().toISOString();
  const r = await c.env.DB.prepare(
    `UPDATE fichas SET dados = ?, cliente = ?, cidade = ?, prazo_desejado = ?, versao = versao + 1, atualizado_em = ?
     WHERE id = ? AND versao = ?`,
  )
    .bind(
      texto,
      String(d.cliente?.nome ?? '').slice(0, 200),
      String(d.obra?.cidade ?? '').slice(0, 200),
      prazoDesejadoDaFicha(d),
      agora,
      l.id,
      corpo.versao,
    )
    .run();
  if (r.meta.changes === 0) {
    const atual = await carregar(c, l.id);
    return c.json({ erro: 'conflito', versao: atual?.versao }, 409);
  }

  // Troca de pessoa/documento fica no histórico (sem documento inteiro):
  // orçamento pode nascer PF e o contrato sair PJ, sem perder a trilha.
  try {
    const antes = JSON.parse(l.dados)?.cliente ?? {};
    const tipoAntes = antes.tipoPessoa ?? null;
    const docAntes = String(antes.documento ?? '').trim();
    if ((tipoAntes ?? '') !== (tipoPessoa ?? '') || docAntes !== documento) {
      await c.env.DB.prepare('INSERT INTO historico (ficha_id, usuario, quando, mudou) VALUES (?, ?, ?, ?)')
        .bind(l.id, u.email, agora,
          `alterou contratante: ${tipoAntes ?? 'sem tipo'} -> ${tipoPessoa ?? 'sem tipo'}`
          + (documento ? `, documento ${documentoMascarado(documento)}` : ', sem documento'))
        .run();
    }
  } catch { /* ficha antiga sem JSON válido não trava a edição */ }

  // Depois do envio, a alteração fica registrada (no máximo uma vez a cada 10 minutos por pessoa).
  if (l.status !== 'rascunho') {
    const corte = new Date(Date.now() - 10 * 60_000).toISOString();
    await c.env.DB.prepare(
      `INSERT INTO historico (ficha_id, usuario, quando, mudou)
       SELECT ?, ?, ?, 'editou a ficha'
       WHERE NOT EXISTS (SELECT 1 FROM historico WHERE ficha_id = ? AND usuario = ? AND mudou = 'editou a ficha' AND quando > ?)`,
    )
      .bind(l.id, u.email, agora, l.id, u.email, corte)
      .run();
  }
  return c.json({ versao: l.versao + 1, atualizado_em: agora, status: l.status });
});

fichas.post('/:id/enviar', exigirPermissao('ficha.editar'), async (c) => {
  const u = c.get('usuario');
  const l = await carregar(c, c.req.param('id'));
  if (!l || !pode(u, l)) return c.json({ erro: 'ficha não encontrada' }, 404);
  if (l.status !== 'rascunho') return c.json({ erro: 'ficha já enviada' }, 409);
  if (!l.cliente.trim() || !l.cidade.trim()) {
    return c.json({ erro: 'faltam nome do cliente e cidade' }, 422);
  }
  const corpo = await c.req.json<{ versao?: unknown; ficha?: unknown }>().catch(() => null);
  if (!corpo || typeof corpo.versao !== 'number' || !fichaValida(corpo.ficha)) return c.json({ erro: 'corpo inválido' }, 400);

  const agora = new Date().toISOString();
  const ano = new Date().getFullYear();
  await c.env.DB.prepare('INSERT OR IGNORE INTO contadores (ano, ultimo) VALUES (?, 0)').bind(ano).run();
  // Número da obra gerado no envio. As duas instruções rodam juntas, numa transação:
  // o contador só avança se a ficha de fato foi enviada, então não sobram buracos.
  const [envio] = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE fichas SET status = 'enviada', versao = versao + 1, atualizado_em = ?,
         codigo = ? || '-' || printf('%03d', (SELECT ultimo + 1 FROM contadores WHERE ano = ?))
       WHERE id = ? AND versao = ? AND status = 'rascunho'`,
    ).bind(agora, String(ano), ano, l.id, corpo.versao),
    c.env.DB.prepare('UPDATE contadores SET ultimo = ultimo + 1 WHERE ano = ? AND changes() > 0').bind(ano),
  ]);
  if (!envio || envio.meta.changes === 0) return c.json({ erro: 'conflito' }, 409);
  const nova = await carregar(c, l.id);
  await c.env.DB.prepare('INSERT INTO historico (ficha_id, usuario, quando, mudou) VALUES (?, ?, ?, ?)')
    .bind(l.id, u.email, agora, 'enviou a ficha')
    .run();
  await registrarEvento(c.env.DB, u, {
    tipo: 'ficha.enviada', entidade: 'ficha', entidadeId: l.id,
    titulo: 'Ficha enviada',
    mensagem: `A ficha ${nova?.codigo ?? ''} (${l.cliente} - ${l.cidade}) foi enviada.`,
    link: `/#f/${l.id}`, destinatarios: ['diretor', 'engenheiro'],
  });
  // Enviar a ficha É solicitar o orçamento: gera a pendência para o
  // engenheiro dar ciência (obra em andamento não gera). Uma por ficha.
  let solicitacaoId: string | null = null;
  if (nova) {
    let observacoes = '';
    try { observacoes = String(JSON.parse(nova.dados)?.observacoes ?? ''); } catch { observacoes = ''; }
    solicitacaoId = await gerarSolicitacaoDaFicha(c.env.DB, u, {
      id: nova.id, codigo: nova.codigo, cliente: nova.cliente, cidade: nova.cidade,
      origem: nova.origem, prazo_desejado: nova.prazo_desejado, observacoes,
    });
    if (solicitacaoId) {
      await c.env.DB.prepare('INSERT INTO historico (ficha_id, usuario, quando, mudou) VALUES (?, ?, ?, ?)')
        .bind(l.id, u.email, agora, 'enviou a ficha e gerou a solicitação de orçamento')
        .run();
    }
  }
  // Lado a lado pulado/incompleto não trava o envio: vira pendência visível.
  let ladoALadoPendente = false;
  try {
    const dados = JSON.parse(nova?.dados ?? '{}') as Record<string, unknown>;
    const lados = (dados.lados ?? {}) as Record<string, Record<string, unknown>>;
    const ns = (dados.ns ?? {}) as Record<string, unknown>;
    ladoALadoPendente = ['frente', 'fundo', 'esquerda', 'direita'].some((l) =>
      ['divisa', 'alvenaria', 'calha', ...(l === 'esquerda' || l === 'direita' ? ['platibanda'] : [])].some(
        (f) => (lados[l]?.[f] ?? null) === null && ns[`lados.${l}.${f}`] !== true,
      ),
    );
  } catch { ladoALadoPendente = false; }
  if (ladoALadoPendente) {
    await c.env.DB.prepare('INSERT INTO historico (ficha_id, usuario, quando, mudou) VALUES (?, ?, ?, ?)')
      .bind(l.id, u.email, agora, 'enviou com o Lado a lado pendente para completar depois')
      .run();
    await registrarEvento(c.env.DB, u, {
      tipo: 'ficha.lado_a_lado_pendente', entidade: 'ficha', entidadeId: l.id,
      titulo: 'Lado a lado pendente',
      mensagem: `A ficha ${nova?.codigo ?? ''} (${l.cliente} - ${l.cidade}) foi enviada com o Lado a lado incompleto: completar as respostas dos lados depois.`,
      link: `/#f/${l.id}/resumo`, destinatarios: ['diretor', 'engenheiro'],
    });
  }
  const drive = nova ? await tentarDrive(c.env, nova, corpo.ficha) : { drive: 'pendente' as const, drive_url: null };
  return c.json({
    status: 'enviada', codigo: nova?.codigo ?? null, versao: l.versao + 1,
    atualizado_em: agora, origem: nova?.origem ?? l.origem,
    solicitacao_id: solicitacaoId,
    solicitacao_status: solicitacaoId ? 'aguardando_ciencia' : null,
    lado_a_lado_pendente: ladoALadoPendente,
    ...drive,
  });
});

// Exclusão lógica: some do sistema; a linha no banco e a pasta no Drive continuam.
fichas.delete('/:id', exigirPermissao('ficha.excluir'), async (c) => {
  const u = c.get('usuario');
  const agora = new Date().toISOString();
  const r = await c.env.DB.prepare(
    'UPDATE fichas SET excluida_em = ?, excluida_por = ? WHERE id = ? AND excluida_em IS NULL',
  )
    .bind(agora, u.email, c.req.param('id'))
    .run();
  if (r.meta.changes === 0) return c.json({ erro: 'ficha não encontrada' }, 404);
  await c.env.DB.prepare('INSERT INTO historico (ficha_id, usuario, quando, mudou) VALUES (?, ?, ?, ?)')
    .bind(c.req.param('id'), u.email, agora, 'excluiu a ficha')
    .run();
  await registrarEvento(c.env.DB, u, {
    tipo: 'ficha.excluida', entidade: 'ficha', entidadeId: c.req.param('id'),
    titulo: 'Ficha excluída', mensagem: `${u.nome} excluiu uma ficha.`,
    link: '/#lista', destinatarios: ['diretor', 'engenheiro'],
  });
  return c.json({ ok: true });
});

// Tentar de novo (ou atualizar o ficha.json) quando a pasta ficou pendente.
fichas.post('/:id/drive', exigirPermissao('drive.gerenciar'), async (c) => {
  const l = await carregar(c, c.req.param('id'));
  if (!l) return c.json({ erro: 'ficha não encontrada' }, 404);
  if (l.status === 'rascunho') return c.json({ erro: 'ficha ainda não enviada' }, 409);
  const corpo = await c.req.json<{ ficha?: unknown }>().catch(() => null);
  if (!corpo || !fichaValida(corpo.ficha)) return c.json({ erro: 'corpo inválido' }, 400);
  return c.json(await tentarDrive(c.env, l, corpo.ficha));
});
