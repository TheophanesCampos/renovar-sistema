-- Seed SÓ do ambiente de teste do motor de orçamento (Worker
-- renovar-teste-motor + D1 próprio, sem dados reais; preços FICTÍCIOS de
-- R$ 500,00 só para testar o fluxo). Nunca rode isto em produção.
INSERT INTO usuarios (email, nome, perfil, ativo, telefone, administrador, eh_teste) VALUES
  ('dev.teste@exemplo.com', 'Theophanes (desenvolvedor, teste)', 'desenvolvedor', 1, NULL, 1, 1),
  ('diretor.teste@exemplo.com', 'Diretor (teste)', 'diretor', 1, NULL, 1, 1),
  ('engenheiro.teste@exemplo.com', 'Engenheiro (teste)', 'engenheiro', 1, NULL, 0, 1),
  ('encarregado.teste@exemplo.com', 'Encarregado (teste)', 'encarregado', 1, NULL, 0, 1)
ON CONFLICT(email) DO UPDATE SET perfil = excluded.perfil, nome = excluded.nome, ativo = 1, eh_teste = 1;

INSERT OR IGNORE INTO fichas
  (id, codigo, status, cliente, cidade, dados, versao, criado_por, criado_em, atualizado_em, origem, prazo_desejado)
VALUES
  ('obra-exemplo-motor', 'TESTE-001', 'enviada', 'Cliente Exemplo', 'Eunápolis',
   '{"cliente":{"nome":"Cliente Exemplo","telefone":"(73) 90000-0000"},"obra":{"cidade":"Eunápolis","prazoDesejadoData":"2026-12-23"},"galpao":{"largura":20,"comprimento":40,"peDireito":6,"telhado":{"aguas":2,"inclinacaoPct":20}},"adicionais":{"piso":{"tem":true},"baldrame":{"tem":true}},"lados":{"frente":{"calha":true}},"observacoes":""}',
   2, 'diretor.teste@exemplo.com', '2026-12-16T12:00:00.000Z', '2026-12-16T12:00:00.000Z',
   'solicitacao', '2026-12-23');

INSERT OR IGNORE INTO solicitacoes_orcamento
  (id, ficha_id, cliente, cidade, descricao, prazo_desejado, prazo_combinado, status, origem,
   solicitado_por, ciencia_por, ciencia_em, criado_em, atualizado_em)
VALUES
  ('solicitacao-exemplo-motor', 'obra-exemplo-motor', 'Cliente Exemplo', 'Eunápolis',
   'Galpão 20 x 40 m (exemplo de teste)', '2026-12-23', '2026-12-23', 'em_elaboracao', 'solicitacao',
   'diretor.teste@exemplo.com', 'engenheiro.teste@exemplo.com', '2026-12-16T12:05:00.000Z',
   '2026-12-16T12:00:00.000Z', '2026-12-16T12:05:00.000Z');

INSERT OR IGNORE INTO orcamento_variantes
  (id, solicitacao_id, ficha_id, nome, descricao, status, criado_por, criado_em, atualizado_em)
VALUES
  ('variante-exemplo-motor', 'solicitacao-exemplo-motor', 'obra-exemplo-motor',
   'Com baldrame', 'Variante de exemplo', 'ativa', 'engenheiro.teste@exemplo.com',
   '2026-12-16T12:10:00.000Z', '2026-12-16T12:10:00.000Z');

INSERT OR IGNORE INTO orcamento_revisoes
  (id, variante_id, numero, status, condicoes, resumo, criado_por, criado_em, atualizado_em)
VALUES
  ('revisao-exemplo-motor', 'variante-exemplo-motor', 0, 'rascunho', '', '',
   'engenheiro.teste@exemplo.com', '2026-12-16T12:10:00.000Z', '2026-12-16T12:10:00.000Z');

-- Tabela fictícia de teste (preço único de exemplo, não é preço real).
INSERT OR IGNORE INTO motor_tabelas_preco
  (id, nome, regiao, ano, versao, status, criado_por, criado_em)
VALUES
  ('tabela-exemplo-motor', 'Exemplo de teste (fictícia)', 'Eunápolis', 2026, 1, 'ativa',
   'engenheiro.teste@exemplo.com', '2026-12-16T12:10:00.000Z');
