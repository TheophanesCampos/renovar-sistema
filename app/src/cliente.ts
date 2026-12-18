import { Hono } from 'hono';
import { sha256hex } from './autenticacao';
import { registrarAuditoria } from './auditoria';
import { registrarEvento } from './avisos';
import { carregarFicha, dadosDaFicha, solicitacaoDaFicha } from './obra-base';
import type { Env, Usuario } from './types';
import { exigirPermissao } from './v1';
import { documentoValido, ehTipoPessoa } from './cliente-dados';

// Link do cliente por obra/etapa (E1, decisão 20/21 do plano): página pública
// sem login, rápida no celular, pré-preenchida. Tudo que o cliente envia
// chega como SUGESTÃO revisável campo a campo; nada sobrescreve direto.
// No banco fica só o hash do token. Rota pública: /cliente/:token — é o
// único prefixo a liberar fora do Access em produção (ver docs/e1.md).

type Ctx = { Bindings: Env; Variables: { usuario: Usuario } };

/** Campos do formulário do cliente (etapa orçamento) e onde entram na ficha. */
export const CAMPOS_CLIENTE = {
  nome: { rotulo: 'Seu nome completo ou razão social', caminho: ['cliente', 'nome'], max: 200 },
  tipo_pessoa: { rotulo: 'Você é pessoa física ou jurídica?', caminho: ['cliente', 'tipoPessoa'], max: 20 },
  documento: { rotulo: 'CPF ou CNPJ (opcional, para identificar a proposta)', caminho: ['cliente', 'documento'], max: 30 },
  cidade: { rotulo: 'Cidade da obra', caminho: ['obra', 'cidade'], max: 120 },
  uf: { rotulo: 'UF', caminho: ['obra', 'uf'], max: 2 },
  rua_bairro: { rotulo: 'Rua e bairro da obra (se souber)', caminho: ['obra', 'ruaBairro'], max: 200 },
  quadra_lote: { rotulo: 'Quadra e lote (se souber)', caminho: ['obra', 'quadraLote'], max: 120 },
  referencia: { rotulo: 'Referência do local (fazenda, estrada, km…)', caminho: ['obra', 'referencia'], max: 200 },
  contato: { rotulo: 'Telefone / WhatsApp com DDD', caminho: ['cliente', 'telefone'], max: 40 },
  email: { rotulo: 'E-mail', caminho: ['cliente', 'email'], max: 200 },
  tamanho_terreno: { rotulo: 'Tamanho do terreno', caminho: ['obra', 'tamanhoTerreno'], max: 120 },
  tamanho_galpao: { rotulo: 'Tamanho desejado do galpão', caminho: ['galpao', 'tamanhoDesejado'], max: 120 },
  pe_direito: { rotulo: 'Pé-direito desejado (altura livre)', caminho: ['galpao', 'peDireito'], max: 60 },
  observacoes: { rotulo: 'Observações', caminho: ['observacoes'], max: 2000 },
} as const;
export type CampoCliente = keyof typeof CAMPOS_CLIENTE;
export const ehCampoCliente = (v: unknown): v is CampoCliente =>
  typeof v === 'string' && v in CAMPOS_CLIENTE;

const lerCaminho = (dados: Record<string, unknown>, caminho: readonly string[]): unknown => {
  let atual: unknown = dados;
  for (const k of caminho) {
    if (!atual || typeof atual !== 'object') return undefined;
    atual = (atual as Record<string, unknown>)[k];
  }
  return atual;
};

/** Valores pré-preenchidos do formulário, a partir do que já se sabe da ficha. */
export function prePreencher(dados: Record<string, unknown>): Record<CampoCliente, string> {
  const saida = {} as Record<CampoCliente, string>;
  for (const [campo, def] of Object.entries(CAMPOS_CLIENTE) as [CampoCliente, (typeof CAMPOS_CLIENTE)[CampoCliente]][]) {
    const v = lerCaminho(dados, def.caminho);
    saida[campo] = v == null ? '' : String(v);
  }
  // Tamanho do galpão: se a ficha já tem largura x comprimento, mostra isso.
  if (!saida.tamanho_galpao) {
    const g = (dados.galpao ?? {}) as Record<string, unknown>;
    if (g.largura && g.comprimento) saida.tamanho_galpao = `${g.largura} x ${g.comprimento} m`;
  }
  if (saida.pe_direito && !/m$/.test(saida.pe_direito.trim())) saida.pe_direito = `${saida.pe_direito} m`;
  if (!saida.tamanho_terreno) {
    const o = (dados.obra ?? {}) as Record<string, unknown>;
    if (o.terrenoLargura && o.terrenoComprimento) {
      saida.tamanho_terreno = `${o.terrenoLargura} x ${o.terrenoComprimento} m`;
    }
  }
  return saida;
}

/**
 * Aplica UM campo aceito numa CÓPIA dos dados. A sugestão sozinha nunca
 * sobrescreve: só a revisão campo a campo chama isto, e o original fica
 * intacto (o valor anterior vai para o registro da decisão).
 */
export function aplicarCampoAceito(
  dados: Record<string, unknown>,
  campo: CampoCliente,
  valor: string,
): { dados: Record<string, unknown>; valorAnterior: string } {
  const copia = JSON.parse(JSON.stringify(dados)) as Record<string, unknown>;
  const caminho = CAMPOS_CLIENTE[campo].caminho;
  const anterior = lerCaminho(copia, caminho);
  let atual: Record<string, unknown> = copia;
  for (const k of caminho.slice(0, -1)) {
    if (!atual[k] || typeof atual[k] !== 'object') atual[k] = {};
    atual = atual[k] as Record<string, unknown>;
  }
  const ultimo = caminho[caminho.length - 1] as string;
  // Tamanho do terreno "30 x 60 m" também vira largura/comprimento
  // numéricos na ficha (contrato JSON), além do texto original.
  if (campo === 'tamanho_terreno') {
    const nums = String(valor).replace(',', '.').match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    atual[ultimo] = valor;
    if (nums.length >= 2 && nums[0] > 0 && nums[1] > 0) {
      atual.terrenoLargura = nums[0];
      atual.terrenoComprimento = nums[1];
    }
  } else if (campo === 'pe_direito') {
    const n = Number(String(valor).replace(',', '.').replace(/[^\d.]/g, ''));
    atual[ultimo] = Number.isFinite(n) && n > 0 ? n : valor;
  } else {
    atual[ultimo] = valor;
  }
  return { dados: copia, valorAnterior: anterior == null ? '' : String(anterior) };
}

/** Valida o corpo enviado pelo cliente: só campos conhecidos, com limite. */
export function validarSugestao(corpo: unknown): Partial<Record<CampoCliente, string>> | null {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) return null;
  const b = corpo as Record<string, unknown>;
  const saida: Partial<Record<CampoCliente, string>> = {};
  for (const campo of Object.keys(CAMPOS_CLIENTE) as CampoCliente[]) {
    const v = b[campo];
    if (v == null || v === '') continue;
    if (typeof v !== 'string') return null;
    const texto = v.trim();
    if (!texto) continue;
    if (texto.length > CAMPOS_CLIENTE[campo].max) return null;
    saida[campo] = texto;
  }
  if (saida.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(saida.email)) return null;
  if (saida.tipo_pessoa && !ehTipoPessoa(saida.tipo_pessoa)) return null;
  if (saida.documento && !documentoValido(saida.documento, saida.tipo_pessoa)) return null;
  if (saida.uf) saida.uf = saida.uf.toUpperCase();
  return Object.keys(saida).length ? saida : null;
}

export interface LinkLinha {
  id: string;
  ficha_id: string;
  solicitacao_id: string | null;
  etapa: string;
  expira_em: string;
  cancelado_em: string | null;
  max_envios: number;
  envios: number;
}

/** Antiabuso: expirado, cancelado ou com envios esgotados não aceita mais. */
export function estadoLink(
  link: Pick<LinkLinha, 'expira_em' | 'cancelado_em' | 'max_envios' | 'envios'>,
  agora = new Date(),
): { ok: true } | { ok: false; motivo: 'cancelado' | 'expirado' | 'limite' } {
  if (link.cancelado_em) return { ok: false, motivo: 'cancelado' };
  if (new Date(link.expira_em).getTime() <= agora.getTime()) return { ok: false, motivo: 'expirado' };
  if (link.envios >= link.max_envios) return { ok: false, motivo: 'limite' };
  return { ok: true };
}

const tokenNovo = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

// ---------- rotas internas (com login e permissão) ----------
export const linksCliente = new Hono<Ctx>();

linksCliente.post('/obras/:fichaId/links-cliente', exigirPermissao('cliente.link_gerar'), async (c) => {
  const u = c.get('usuario');
  const ficha = await carregarFicha(c.env, c.req.param('fichaId'));
  if (!ficha) return c.json({ erro: 'obra não encontrada' }, 404);
  const corpo = (await c.req.json().catch(() => ({}))) as { validade_dias?: unknown; etapa?: unknown };
  const dias = Number(corpo.validade_dias ?? 15);
  if (!Number.isInteger(dias) || dias < 1 || dias > 90) {
    return c.json({ erro: 'validade entre 1 e 90 dias' }, 400);
  }
  const etapa = corpo.etapa === 'contrato' ? 'contrato' : 'orcamento';
  const solicitacao = await solicitacaoDaFicha(c.env, ficha.id);
  const token = tokenNovo();
  const id = crypto.randomUUID();
  const agora = new Date();
  const expira = new Date(agora.getTime() + dias * 86_400_000);
  await c.env.DB.prepare(
    `INSERT INTO links_cliente (id, ficha_id, solicitacao_id, etapa, token_hash, criado_por, criado_em, expira_em, max_envios)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
  )
    .bind(id, ficha.id, solicitacao?.id ?? null, etapa, await sha256hex(token), u.email, agora.toISOString(), expira.toISOString())
    .run();
  await registrarAuditoria(c.env.DB, u, 'cliente.link_gerado', 'ficha', ficha.id, { link_id: id, etapa, expira_em: expira.toISOString() });
  // O token aberto só aparece aqui, uma vez. No banco ficou só o hash.
  return c.json(
    { id, etapa, expira_em: expira.toISOString(), url: `${new URL(c.req.url).origin}/cliente/${token}` },
    201,
  );
});

linksCliente.get('/obras/:fichaId/links-cliente', exigirPermissao('cliente.link_gerar'), async (c) => {
  const { results } = await c.env.DB.prepare(
`SELECT id, etapa, criado_por, criado_em, expira_em, cancelado_em, max_envios, envios, ultimo_envio_em
     FROM links_cliente
     WHERE ficha_id = ? AND cancelado_em IS NULL AND envios = 0 AND expira_em > ?
     ORDER BY criado_em DESC LIMIT 50`,
  )
    .bind(c.req.param('fichaId'), new Date().toISOString())
    .all();
  return c.json({ links: results });
});

linksCliente.post('/links-cliente/:id/cancelar', exigirPermissao('cliente.link_gerar'), async (c) => {
  const u = c.get('usuario');
  const r = await c.env.DB.prepare(
    'UPDATE links_cliente SET cancelado_em = ?, cancelado_por = ? WHERE id = ? AND cancelado_em IS NULL',
  )
    .bind(new Date().toISOString(), u.email, c.req.param('id'))
    .run();
  if (r.meta.changes === 0) return c.json({ erro: 'link não encontrado ou já cancelado' }, 404);
  await registrarAuditoria(c.env.DB, u, 'cliente.link_cancelado', 'link_cliente', c.req.param('id'));
  return c.json({ ok: true });
});

linksCliente.get('/obras/:fichaId/sugestoes', exigirPermissao('cliente.sugestao_revisar'), async (c) => {
  const ficha = await carregarFicha(c.env, c.req.param('fichaId'));
  if (!ficha) return c.json({ erro: 'obra não encontrada' }, 404);
  const { results } = await c.env.DB.prepare(
    'SELECT id, campos, decisoes, status, criado_em, revisado_em FROM sugestoes_cliente WHERE ficha_id = ? ORDER BY criado_em DESC LIMIT 50',
  )
    .bind(ficha.id)
    .all<{ campos: string; decisoes: string } & Record<string, unknown>>();
  const atuais = prePreencher(dadosDaFicha(ficha));
  return c.json({
    sugestoes: results.map((r) => ({ ...r, campos: JSON.parse(r.campos), decisoes: JSON.parse(r.decisoes) })),
    valores_atuais: atuais,
    rotulos: Object.fromEntries(Object.entries(CAMPOS_CLIENTE).map(([k, v]) => [k, v.rotulo])),
  });
});

/** Revisão campo a campo: aceitar aplica só aquele campo; recusar só registra. */
linksCliente.post('/sugestoes/:id/campos/:campo', exigirPermissao('cliente.sugestao_revisar'), async (c) => {
  const u = c.get('usuario');
  const campo = c.req.param('campo');
  if (!ehCampoCliente(campo)) return c.json({ erro: 'campo desconhecido' }, 400);
  const corpo = (await c.req.json().catch(() => null)) as { decisao?: unknown } | null;
  if (corpo?.decisao !== 'aceitar' && corpo?.decisao !== 'recusar') {
    return c.json({ erro: 'decisão deve ser aceitar ou recusar' }, 400);
  }
  const sug = await c.env.DB.prepare('SELECT * FROM sugestoes_cliente WHERE id = ?')
    .bind(c.req.param('id'))
    .first<{ id: string; ficha_id: string; campos: string; decisoes: string; status: string }>();
  if (!sug) return c.json({ erro: 'sugestão não encontrada' }, 404);
  const campos = JSON.parse(sug.campos) as Partial<Record<CampoCliente, string>>;
  const decisoes = JSON.parse(sug.decisoes) as Record<string, unknown>;
  if (!(campo in campos)) return c.json({ erro: 'campo não veio nesta sugestão' }, 400);
  if (campo in decisoes) return c.json({ erro: 'campo já revisado' }, 409);

  const agora = new Date().toISOString();
  const completa = Object.keys(campos).every((k) => k === campo || k in decisoes);
  if (corpo.decisao === 'aceitar') {
    const ficha = await carregarFicha(c.env, sug.ficha_id);
    if (!ficha) return c.json({ erro: 'obra não encontrada' }, 404);
    const aplicado = aplicarCampoAceito(dadosDaFicha(ficha), campo, campos[campo] as string);
    const clienteNome =
      campo === 'nome' ? (campos.nome as string).slice(0, 200) : ficha.cliente;
    const cidade =
      campo === 'cidade' ? (campos.cidade as string).slice(0, 200) : ficha.cidade;
    decisoes[campo] = { decisao: corpo.decisao, por: u.email, em: agora, valor_anterior: aplicado.valorAnterior };
    const [atualizacao] = await c.env.DB.batch([
      c.env.DB.prepare(
        'UPDATE fichas SET dados = ?, cliente = ?, cidade = ?, versao = versao + 1, atualizado_em = ? WHERE id = ? AND versao = ?',
      ).bind(JSON.stringify(aplicado.dados), clienteNome, cidade, agora, ficha.id, ficha.versao),
      c.env.DB.prepare(
        'INSERT INTO historico (ficha_id, usuario, quando, mudou) SELECT ?, ?, ?, ? WHERE changes() > 0',
      ).bind(ficha.id, u.email, agora, `aceitou sugestão do cliente: ${CAMPOS_CLIENTE[campo].rotulo}`),
      c.env.DB.prepare(
        'UPDATE sugestoes_cliente SET decisoes = ?, status = ?, revisado_em = ? WHERE id = ? AND changes() > 0',
      ).bind(JSON.stringify(decisoes), completa ? 'revisada' : 'parcial', completa ? agora : null, sug.id),
    ]);
    if (!atualizacao || atualizacao.meta.changes === 0) {
      return c.json({ erro: 'obra foi alterada por outra pessoa; tente novamente' }, 409);
    }
  } else {
    decisoes[campo] = { decisao: corpo.decisao, por: u.email, em: agora, valor_anterior: '' };
    await c.env.DB.prepare('UPDATE sugestoes_cliente SET decisoes = ?, status = ?, revisado_em = ? WHERE id = ?')
      .bind(JSON.stringify(decisoes), completa ? 'revisada' : 'parcial', completa ? agora : null, sug.id)
      .run();
  }
  await registrarAuditoria(c.env.DB, u, `cliente.sugestao_${corpo.decisao === 'aceitar' ? 'aceita' : 'recusada'}`, 'sugestao_cliente', sug.id, { campo });
  return c.json({ ok: true, campo, decisao: corpo.decisao, status: completa ? 'revisada' : 'parcial' });
});

/** Aceitar tudo: aplica de uma vez todos os campos ainda pendentes. */
linksCliente.post('/sugestoes/:id/aceitar-tudo', exigirPermissao('cliente.sugestao_revisar'), async (c) => {
  const u = c.get('usuario');
  const sug = await c.env.DB.prepare('SELECT * FROM sugestoes_cliente WHERE id = ?')
    .bind(c.req.param('id'))
    .first<{ id: string; ficha_id: string; campos: string; decisoes: string; status: string }>();
  if (!sug) return c.json({ erro: 'sugestão não encontrada' }, 404);
  const campos = JSON.parse(sug.campos) as Partial<Record<CampoCliente, string>>;
  const decisoes = JSON.parse(sug.decisoes) as Record<string, unknown>;
  const pendentes = (Object.keys(campos) as CampoCliente[]).filter(
    (campo) => ehCampoCliente(campo) && !(campo in decisoes),
  );
  if (!pendentes.length) return c.json({ erro: 'nenhum campo pendente nesta sugestão' }, 409);

  const ficha = await carregarFicha(c.env, sug.ficha_id);
  if (!ficha) return c.json({ erro: 'obra não encontrada' }, 404);
  const agora = new Date().toISOString();
  let dados = dadosDaFicha(ficha);
  let clienteNome = ficha.cliente;
  let cidade = ficha.cidade;
  for (const campo of pendentes) {
    const aplicado = aplicarCampoAceito(dados, campo, campos[campo] as string);
    dados = aplicado.dados;
    if (campo === 'nome') clienteNome = (campos.nome as string).slice(0, 200);
    if (campo === 'cidade') cidade = (campos.cidade as string).slice(0, 200);
    decisoes[campo] = { decisao: 'aceitar', por: u.email, em: agora, valor_anterior: aplicado.valorAnterior };
  }
  const completa = Object.keys(campos).every((k) => k in decisoes);
  const [atualizacao] = await c.env.DB.batch([
    c.env.DB.prepare(
      'UPDATE fichas SET dados = ?, cliente = ?, cidade = ?, versao = versao + 1, atualizado_em = ? WHERE id = ? AND versao = ?',
    ).bind(JSON.stringify(dados), clienteNome, cidade, agora, ficha.id, ficha.versao),
    c.env.DB.prepare(
      'INSERT INTO historico (ficha_id, usuario, quando, mudou) SELECT ?, ?, ?, ? WHERE changes() > 0',
    ).bind(
      ficha.id, u.email, agora,
      `aceitou todas as sugestões do cliente: ${pendentes.map((campo) => CAMPOS_CLIENTE[campo].rotulo).join(', ')}`,
    ),
    c.env.DB.prepare(
      'UPDATE sugestoes_cliente SET decisoes = ?, status = ?, revisado_em = ? WHERE id = ? AND changes() > 0',
    ).bind(
      JSON.stringify(decisoes), completa ? 'revisada' : 'parcial', completa ? agora : null, sug.id,
    ),
  ]);
  if (!atualizacao || atualizacao.meta.changes === 0) {
    return c.json({ erro: 'obra foi alterada por outra pessoa; tente novamente' }, 409);
  }
  await registrarAuditoria(c.env.DB, u, 'cliente.sugestao_aceita_tudo', 'sugestao_cliente', sug.id, { campos: pendentes });
  return c.json({ ok: true, aceitos: pendentes, status: completa ? 'revisada' : 'parcial' });
});

// ---------- página pública do cliente (sem login) ----------
export const clientePublico = new Hono<{ Bindings: Env }>();

async function linkPorToken(env: Env, token: string): Promise<(LinkLinha & { cliente: string; cidade: string; codigo: string | null }) | null> {
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) return null;
  return env.DB.prepare(
    `SELECT l.id, l.ficha_id, l.solicitacao_id, l.etapa, l.expira_em, l.cancelado_em,
            l.max_envios, l.envios, f.cliente, f.cidade, f.codigo
     FROM links_cliente l JOIN fichas f ON f.id = l.ficha_id
     WHERE l.token_hash = ? AND f.excluida_em IS NULL`,
  )
    .bind(await sha256hex(token))
    .first();
}

const pagina = (titulo: string, corpo: string): string => `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${esc(titulo)} — Renovar</title>
<style>
:root{--vermelho:#B8121B;--grafite:#23272E;--muted:#66707c;--line:#e3e7ec}
*{box-sizing:border-box}body{margin:0;font:16px/1.45 system-ui,-apple-system,sans-serif;color:var(--grafite);background:#f6f7f9}
main{max-width:560px;margin:0 auto;padding:20px 16px 48px}
header{background:var(--grafite);color:#fff;padding:16px}header .in{max-width:560px;margin:0 auto;display:flex;align-items:center;gap:12px}
header img{height:40px}h1{font-size:22px;margin:18px 0 6px}.lead{color:var(--muted);margin:0 0 18px}
.card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:16px}
label{display:block;font-weight:600;margin:14px 0 6px}label:first-child{margin-top:0}
input,textarea,select{width:100%;padding:12px;border:1px solid #c9d1da;border-radius:10px;font:inherit}
button{width:100%;margin-top:20px;padding:15px;border:0;border-radius:12px;background:var(--vermelho);color:#fff;font:700 17px system-ui;cursor:pointer}
button:disabled{opacity:.6}.hint{color:var(--muted);font-size:14px}.ok{background:#e9f6ec;border:1px solid #bfe3c8;border-radius:12px;padding:16px}
</style></head><body>
<header><div class="in"><img src="/logo/renovar-logo-light.svg" alt="Renovar"></div></header>
<main>${corpo}</main></body></html>`;

clientePublico.get('/cliente/:token', async (c) => {
  const link = await linkPorToken(c.env, c.req.param('token'));
  if (!link) return c.html(pagina('Link inválido', '<h1>Link inválido</h1><p class="lead">Confira o endereço ou peça um link novo à Renovar.</p>'), 404);
  const estado = estadoLink(link);
  if (!estado.ok) {
    const texto = estado.motivo === 'limite'
      ? 'Este link já foi utilizado e deixou de existir. Peça um link novo à Renovar se precisar corrigir algo.'
      : 'Este link não está mais válido. Peça um link novo à Renovar.';
    return c.html(pagina('Link encerrado', `<h1>Link encerrado</h1><p class="lead">${texto}</p>`), 410);
  }
  const ficha = await carregarFicha(c.env, link.ficha_id);
  const valores = prePreencher(ficha ? dadosDaFicha(ficha) : {});
  const campos = (Object.entries(CAMPOS_CLIENTE) as [CampoCliente, (typeof CAMPOS_CLIENTE)[CampoCliente]][])
    .map(([campo, def]) => {
      const tipo = campo === 'email' ? 'email' : campo === 'contato' ? 'tel' : 'text';
      const entrada = campo === 'tipo_pessoa'
        ? `<select id="${campo}"><option value="">Escolha…</option><option value="fisica"${valores[campo] === 'fisica' ? ' selected' : ''}>Pessoa física</option><option value="juridica"${valores[campo] === 'juridica' ? ' selected' : ''}>Pessoa jurídica</option></select>`
        : campo === 'observacoes'
        ? `<textarea id="${campo}" rows="4" maxlength="${def.max}">${esc(valores[campo])}</textarea>`
        : `<input id="${campo}" type="${tipo}" maxlength="${def.max}" value="${esc(valores[campo])}">`;
      return `<label for="${campo}">${esc(def.rotulo)}</label>${entrada}`;
    })
    .join('');
  return c.html(pagina('Dados para o orçamento', `
    <h1>Dados para o seu orçamento</h1>
    <p class="lead">Confira e complete as informações${link.cidade ? ` da obra em ${esc(link.cidade)}` : ''}.
    Ao enviar, a equipe da Renovar confere tudo antes de atualizar o seu cadastro.</p>
    <form class="card" id="f">${campos}
      <button type="submit" id="btn">Enviar para a Renovar</button>
      <p class="hint" id="msg" role="status"></p>
    </form>
    <script>
    document.getElementById('f').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('btn'), msg = document.getElementById('msg');
      btn.disabled = true; msg.textContent = 'Enviando…';
      const corpo = {};
      for (const id of ${JSON.stringify(Object.keys(CAMPOS_CLIENTE))}) corpo[id] = document.getElementById(id).value;
      try {
        const r = await fetch(location.pathname + '/enviar', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(corpo)});
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.erro || 'Não foi possível enviar. Tente de novo.');
        document.querySelector('main').innerHTML = '<h1>Recebido!</h1><div class="ok">Obrigado. Suas informações foram enviadas e a equipe da Renovar vai conferir. Este link era de uso único e já foi encerrado.</div>';
      } catch (err) { msg.textContent = err.message; btn.disabled = false; }
    });
    </script>`));
});

clientePublico.post('/cliente/:token/enviar', async (c) => {
  const link = await linkPorToken(c.env, c.req.param('token'));
  if (!link) return c.json({ erro: 'link inválido' }, 404);
  const estado = estadoLink(link);
  if (!estado.ok) return c.json({ erro: 'este link não está mais válido' }, 410);
  const bruto = await c.req.text();
  if (bruto.length > 16_384) return c.json({ erro: 'envio grande demais' }, 413);
  let corpo: unknown = null;
  try { corpo = JSON.parse(bruto); } catch { corpo = null; }
  const campos = validarSugestao(corpo);
  if (!campos) return c.json({ erro: 'confira os campos e tente de novo' }, 400);

  const agora = new Date().toISOString();
  const id = crypto.randomUUID();
  // Incremento com trava: dois envios ao mesmo tempo não passam do limite.
  const [incremento] = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE links_cliente SET envios = envios + 1, ultimo_envio_em = ?
       WHERE id = ? AND cancelado_em IS NULL AND expira_em > ? AND envios < max_envios`,
    ).bind(agora, link.id, agora),
    c.env.DB.prepare(
      `INSERT INTO sugestoes_cliente (id, link_id, ficha_id, campos, criado_em)
       SELECT ?, ?, ?, ?, ? WHERE changes() > 0`,
    ).bind(id, link.id, link.ficha_id, JSON.stringify(campos), agora),
  ]);
  if (!incremento || incremento.meta.changes === 0) {
    return c.json({ erro: 'este link não está mais válido' }, 410);
  }
  const atorCliente: Usuario = {
    email: 'cliente:link', nome: 'Cliente (link)', perfil: 'vendedor', perfil_real: 'vendedor',
    telefone: null, administrador: false, permissoes: [], atuando_como: null, ator_tipo: 'usuario',
  };
  await registrarEvento(c.env.DB, atorCliente, {
    tipo: 'cliente.sugestao_recebida',
    entidade: 'ficha',
    entidadeId: link.ficha_id,
    titulo: 'Sugestão do cliente recebida',
    mensagem: `${link.cliente || 'O cliente'} enviou dados pelo link${link.codigo ? ` da obra ${link.codigo}` : ''}. Revise campo a campo antes de aceitar.`,
    link: `/#obra/${link.ficha_id}/visao`,
    destinatarios: ['diretor', 'engenheiro'],
  });
  return c.json({ ok: true, sugestao_id: id }, 201);
});
