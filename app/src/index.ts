import { Hono } from 'hono';
import { validarToken } from './access';
import { atuarComo, carregarAgente, carregarUsuario } from './autenticacao';
import { registrarAuditoria } from './auditoria';
import { driveRotas } from './drive-rotas';
import { fichas } from './fichas';
import { solicitacoes } from './solicitacoes';
import type { Env, Usuario } from './types';
import { v1 } from './v1';

type Vars = { usuario: Usuario };
const app = new Hono<{ Bindings: Env; Variables: Vars }>();

app.get('/api/health', (c) => c.json({ ok: true }));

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
    if (c.env.DEV_EMAIL) {
      email = c.env.DEV_EMAIL; // desenvolvimento local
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

  // O agente de IA lê e escreve, mas exclusão pede confirmação humana.
  if (u.ator_tipo === 'agente' && c.req.method === 'DELETE') {
    return c.json({ erro: 'confirmação humana necessária para excluir' }, 403);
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
app.route('/api/fichas', fichas);
app.route('/api/drive', driveRotas);

export default app;
