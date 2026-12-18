import { Hono } from 'hono';
import { validarToken } from './access';
import { atuarComo, carregarAgente, carregarUsuario } from './autenticacao';
import { registrarAuditoria } from './auditoria';
import { arquivos } from './arquivos';
import { clientePublico, linksCliente } from './cliente';
import { driveRotas } from './drive-rotas';
import { fichas } from './fichas';
import { contrato } from './contrato';
import { obras } from './obras';
import { motor, planilhaValor } from './motor';
import { orcamento } from './orcamento';
import { solicitacoes } from './solicitacoes';
import type { Env, Usuario } from './types';
import { v1 } from './v1';

type Vars = { usuario: Usuario };
const app = new Hono<{ Bindings: Env; Variables: Vars }>();

app.get('/api/health', (c) => c.json({ ok: true }));

// Raiz da ficha: servida pelo Worker forçando text/html. Sem isto, o
// ambiente de teste já respondeu / como text/plain (abre como código).
// O Access continua na frente em produção; aqui só o tipo é corrigido.
// Os demais estáticos têm Content-Type em app/public/_headers.
const servirIndex = async (c: { env: Env; req: { url: string } }) => {
  const asset = await c.env.ASSETS.fetch(new Request(new URL('/', c.req.url)));
  const headers = new Headers(asset.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', 'no-cache');
  headers.delete('Content-Length');
  return new Response(asset.body, { status: asset.status, headers });
};
app.get('/', servirIndex);
app.get('/index.html', servirIndex);

// Página pública do cliente (link único com validade): sem login, fora do
// Access. É o único prefixo público além de /privacidade e /termos; em
// produção, liberar só renovar.camposeng.com.br/cliente/* no Access.
app.route('/', clientePublico);

// Tudo que vem depois exige login válido e e-mail ativo na lista,
// ou a chave de serviço do agente de IA (Authorization: Bearer …).
app.use('/api/*', async (c, next) => {
  let u: Usuario | null = null;
  const auth = c.req.header('Authorization') ?? '';
  if (auth.startsWith('Bearer ')) {
    u = await carregarAgente(c.env, auth.slice('Bearer '.length).trim());
    if (!u) return c.json({ erro: 'chave de serviço inválida' }, 401);
  } else {
    let email: string | undefined;
    if (c.env.DEV_EMAIL && c.env.AMBIENTE_TESTE === '1') {
      email = c.env.DEV_EMAIL; // só desenvolvimento local / Worker de teste, sem dados reais
    } else {
      const token = c.req.header('Cf-Access-Jwt-Assertion');
      const claims = token
        ? await validarToken(token, c.env.ACCESS_TEAM_DOMAIN, c.env.ACCESS_AUD)
        : null;
      email = claims?.email;
    }
    if (!email) return c.json({ erro: 'não autenticado' }, 401);
    u = await carregarUsuario(c.env, email);
    if (!u) return c.json({ erro: 'e-mail sem acesso' }, 403);
  }

  // Modo desenvolvedor: atuar como outra função, com registro. O diretor
  // administra usuários e permissões, mas não atua como outro.
  const atuar = c.req.header('X-Atuar-Como');
  if (atuar) {
    const efetivo = atuarComo(u, atuar);
    if (!efetivo) return c.json({ erro: 'só o desenvolvedor atua como outra função' }, 403);
    u = efetivo;
  }

  // O agente de IA lê e escreve, mas aprovação, aceite, desconto, contrato
  // e exclusão pedem confirmação humana (decisão 26 do plano).
  if (u.ator_tipo === 'agente') {
    const caminho = c.req.path;
    if (
      c.req.method === 'DELETE' ||
      /\/(aprovar-interna|aceite-cliente|desconto|cancelar)$/.test(caminho)
    ) {
      return c.json({ erro: 'confirmação humana necessária para esta ação' }, 403);
    }
  }

  c.set('usuario', u);
  await next();

  // Toda escrita fica registrada: quem fez, atuando como qual função.
  if (c.req.method !== 'GET' && c.res.status < 400) {
    await registrarAuditoria(c.env.DB, u, `${c.req.method} ${c.req.path}`);
  }
});

app.get('/api/me', (c) => c.json(c.get('usuario')));
// API versionada: a interface e o agente de IA usam a mesma porta.
app.route('/api/v1', v1);
app.route('/api/v1/fichas', fichas);
app.route('/api/v1/solicitacoes', solicitacoes);
app.route('/api/v1', obras);
app.route('/api/v1', contrato);
app.route('/api/v1', linksCliente);
app.route('/api/v1', arquivos);
app.route('/api/v1', orcamento);
app.route('/api/v1', motor);
app.route('/api/v1', planilhaValor);
app.route('/api/fichas', fichas);
app.route('/api/drive', driveRotas);

export default app;
