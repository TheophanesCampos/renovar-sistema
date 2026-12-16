import { Hono } from 'hono';
import { validarToken } from './access';
import { driveRotas } from './drive-rotas';
import { fichas } from './fichas';
import type { Env, Usuario } from './types';

type Vars = { usuario: Usuario };
const app = new Hono<{ Bindings: Env; Variables: Vars }>();

app.get('/api/health', (c) => c.json({ ok: true }));

// Tudo que vem depois exige login válido e e-mail ativo na lista.
app.use('/api/*', async (c, next) => {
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

  const u = await c.env.DB.prepare(
    'SELECT email, nome, perfil FROM usuarios WHERE email = ? AND ativo = 1',
  )
    .bind(email.toLowerCase())
    .first<Usuario>();
  if (!u) return c.json({ erro: 'e-mail sem acesso' }, 403);

  c.set('usuario', u);
  await next();
});

app.get('/api/me', (c) => c.json(c.get('usuario')));
app.route('/api/fichas', fichas);
app.route('/api/drive', driveRotas);

export default app;
