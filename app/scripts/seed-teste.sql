-- Logins teste de diretor e encarregado (E0). Sem segredos: são só cadastros.
-- Troque os e-mails de exemplo por e-mails reais que vocês controlam, libere
-- os mesmos e-mails na política do Cloudflare Access e rode, por exemplo:
--   npx wrangler d1 execute DB --remote --file scripts/seed-teste.sql
-- Para virar desenvolvedor (atuar como qualquer função), promova o seu usuário:
--   UPDATE usuarios SET perfil = 'desenvolvedor', administrador = 1
--   WHERE email = 'SEU-EMAIL-AQUI';
INSERT INTO usuarios (email, nome, perfil, ativo, telefone, administrador, eh_teste) VALUES
  ('diretor.teste@exemplo.com', 'Diretor (teste)', 'diretor', 1, NULL, 1, 1),
  ('encarregado.teste@exemplo.com', 'Encarregado (teste)', 'encarregado', 1, NULL, 0, 1)
ON CONFLICT(email) DO UPDATE SET perfil = excluded.perfil, eh_teste = 1, ativo = 1;
