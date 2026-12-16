import { Hono } from 'hono';
import { conectado, cifrar, criarState, emailDaConta, estadoValido, trocarCodigo, urlAutorizacao } from './drive';
import { exigirPermissao } from './v1';
import type { Env, Usuario } from './types';

export const driveRotas = new Hono<{ Bindings: Env; Variables: { usuario: Usuario } }>();

// Só o engenheiro liga o Drive (conta dele; o app só enxerga o que ele mesmo criar).
driveRotas.use('*', exigirPermissao('drive.gerenciar'));

driveRotas.get('/status', async (c) => c.json({ conectado: !!(await conectado(c.env)), conta: (await conectado(c.env))?.conta ?? null }));

driveRotas.get('/autorizar', async (c) => {
  const state = await criarState(c.get('usuario').email, c.env.ENC_KEY);
  return c.redirect(urlAutorizacao(c.env, state));
});

driveRotas.get('/callback', async (c) => {
  const u = c.get('usuario');
  const code = c.req.query('code');
  const state = c.req.query('state') ?? '';
  if (c.req.query('error') || !code) return c.text('Autorização cancelada. Feche esta aba e tente de novo.', 400);
  if (!(await estadoValido(state, u.email, c.env.ENC_KEY))) return c.text('Pedido expirado. Comece de novo.', 400);

  const t = await trocarCodigo(c.env, code);
  if (!t.refresh_token) return c.text('O Google não devolveu a autorização permanente. Tente de novo.', 400);
  const conta = await emailDaConta(t.access_token);
  await c.env.DB.prepare(
    `INSERT INTO drive_config (id, refresh_token, conta, atualizado_em) VALUES (1, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET refresh_token = excluded.refresh_token, conta = excluded.conta, atualizado_em = excluded.atualizado_em`,
  )
    .bind(await cifrar(t.refresh_token, c.env.ENC_KEY), conta, new Date().toISOString())
    .run();
  return c.redirect('/#lista');
});
