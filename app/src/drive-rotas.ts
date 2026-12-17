import { Hono } from 'hono';
import { conectado, cifrar, criarState, emailDaConta, estadoValido, trocarCodigo, urlAutorizacao } from './drive';
import { exigirPermissao } from './v1';
import type { Env, Usuario } from './types';

export const driveRotas = new Hono<{ Bindings: Env; Variables: { usuario: Usuario } }>();

// Só o engenheiro liga o Drive (conta dele; o app só enxerga o que ele mesmo criar).
driveRotas.use('*', exigirPermissao('drive.gerenciar'));

driveRotas.get('/status', async (c) => {
  const d = await conectado(c.env);
  return c.json({ conectado: !!d, conta: d?.conta ?? null });
});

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

  let t: { access_token: string; refresh_token?: string };
  let conta: string | null;
  try {
    t = await trocarCodigo(c.env, code);
    if (!t.refresh_token) return c.text('O Google não devolveu a autorização permanente. Tente de novo.', 400);
    conta = await emailDaConta(t.access_token);
  } catch (e) {
    console.error('drive callback google', e instanceof Error ? e.message : e);
    return c.text('Não foi possível concluir a autorização com o Google. Feche esta aba e tente de novo.', 502);
  }

  try {
    const tokenCifrado = await cifrar(t.refresh_token, c.env.ENC_KEY);
    await c.env.DB.prepare(
      `INSERT INTO drive_config (id, refresh_token, conta, atualizado_em) VALUES (1, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET refresh_token = excluded.refresh_token, conta = excluded.conta, atualizado_em = excluded.atualizado_em`,
    )
      .bind(tokenCifrado, conta, new Date().toISOString())
      .run();
  } catch (e) {
    console.error('drive callback salvar', e instanceof Error ? e.message : e);
    return c.text('Erro interno ao salvar a autorização do Drive. Verifique a configuração do servidor e tente de novo.', 500);
  }
  return c.redirect('/#lista');
});
