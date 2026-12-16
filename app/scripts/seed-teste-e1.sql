-- Seed SÓ do ambiente de teste da E1 (Worker renovar-teste-e1 + D1 próprio,
-- sem dados reais). Theophanes entra como desenvolvedor sem login
-- (DEV_EMAIL + AMBIENTE_TESTE=1) e atua como diretor/engenheiro/encarregado
-- pela barra Dev. Nunca rode isto no banco de produção.
INSERT INTO usuarios (email, nome, perfil, ativo, telefone, administrador, eh_teste) VALUES
  ('dev.teste@exemplo.com', 'Theophanes (desenvolvedor, teste)', 'desenvolvedor', 1, NULL, 1, 1),
  ('diretor.teste@exemplo.com', 'Diretor (teste)', 'diretor', 1, NULL, 1, 1),
  ('engenheiro.teste@exemplo.com', 'Engenheiro (teste)', 'engenheiro', 1, NULL, 0, 1),
  ('encarregado.teste@exemplo.com', 'Encarregado (teste)', 'encarregado', 1, NULL, 0, 1)
ON CONFLICT(email) DO UPDATE SET perfil = excluded.perfil, nome = excluded.nome, ativo = 1, eh_teste = 1;

-- Obra de exemplo já enviada, com solicitação em elaboração, para testar
-- link do cliente, arquivos e orçamento sem precisar preencher a ficha.
INSERT OR IGNORE INTO fichas
  (id, codigo, status, cliente, cidade, dados, versao, criado_por, criado_em, atualizado_em,
   origem, prazo_desejado)
VALUES
  ('obra-exemplo-e1', 'TESTE-001', 'enviada', 'Cliente Exemplo', 'Eunápolis',
   '{"cliente":{"nome":"Cliente Exemplo","telefone":"(73) 90000-0000"},"obra":{"cidade":"Eunápolis","prazoDesejadoData":"2026-12-23"},"galpao":{"largura":20,"comprimento":40,"peDireito":6},"observacoes":""}',
   2, 'diretor.teste@exemplo.com', '2026-12-16T12:00:00.000Z', '2026-12-16T12:00:00.000Z',
   'solicitacao', '2026-12-23');

INSERT OR IGNORE INTO solicitacoes_orcamento
  (id, ficha_id, cliente, cidade, descricao, prazo_desejado, prazo_combinado, status, origem,
   solicitado_por, ciencia_por, ciencia_em, criado_em, atualizado_em)
VALUES
  ('solicitacao-exemplo-e1', 'obra-exemplo-e1', 'Cliente Exemplo', 'Eunápolis',
   'Galpão 20 x 40 m (exemplo de teste)', '2026-12-23', '2026-12-23', 'em_elaboracao', 'solicitacao',
   'diretor.teste@exemplo.com', 'engenheiro.teste@exemplo.com', '2026-12-16T12:05:00.000Z',
   '2026-12-16T12:00:00.000Z', '2026-12-16T12:05:00.000Z');
