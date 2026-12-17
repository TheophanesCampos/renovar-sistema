-- Tabela oficial inicial de preços: Eunápolis, bloco RENOVAR-2025 da aba
-- PREÇOS PADRÃO de MODELO_DE_ORCAMENTO-RENOVAR-REV04.xlsx.
-- IDEMPOTENTE e sem apagar histórico: rodar de novo não duplica nem
-- reativa versão antiga por cima de versão nova do engenheiro.
-- Se uma tabela fictícia/de teste estiver ativa, ela é ARQUIVADA (fica
-- no histórico) e a oficial vira a ativa.
--
-- DÚVIDAS registradas (confirmar com Theophanes):
-- 1) A tabela RENOVAR-2025 continua vigente em 2026?
-- 2) Padrão = máximo da planilha, faixas mínimo/máximo da planilha
--    mantidas. O +25%/-15% só foi aplicado onde a planilha traz valor
--    único sem faixa (porta automática 5x6 e banheiro padrão). Se o
--    +25%/-15% vale para todas as linhas substituindo as faixas, gerar
--    versão nova pela tela.
-- 3) Anexo/marquise/lanternim só têm valor na coluna INCOLAJES
--    (230/180/150), sem Eunápolis: nascem ZERADOS, sem inventar.
-- 4) Fechamento em alvenaria de blocos de concreto ou placas de concreto: preço 2025 (240/260), um
--    código só. Baldrame m³ usa o preço de peças adicionais.
-- Rodar só onde o engenheiro mandar (teste/produção na publicação).

INSERT INTO motor_tabelas_preco (id, nome, regiao, ano, versao, status, criado_por, criado_em)
SELECT 'tabela-oficial-eunapolis-2025', 'Padrão Eunápolis 2025 (oficial inicial)',
       'Eunápolis', 2025, 1, 'ativa', 'seed-tabela-oficial', '2026-12-16T00:00:00.000Z'
WHERE NOT EXISTS (
  SELECT 1 FROM motor_tabelas_preco
  WHERE nome = 'Padrão Eunápolis 2025 (oficial inicial)'
);

INSERT OR IGNORE INTO motor_precos
  (id, tabela_id, codigo, descricao, secao, unidade,
   preco_min_centavos, preco_max_centavos, preco_padrao_centavos, ordem)
WITH v(id, tabela_id, codigo, descricao, secao, unidade,
       preco_min_centavos, preco_max_centavos, preco_padrao_centavos, ordem) AS (VALUES
  ('preco-oficial-2025-fundacao_m2', 'tabela-oficial-eunapolis-2025', 'fundacao_m2', 'Fundação do galpão (sapatas e cálices)', 'ESTRUTURA GERAL', 'm2', 5500, 7000, 7000, 10),
  ('preco-oficial-2025-fundacao_m3', 'tabela-oficial-eunapolis-2025', 'fundacao_m3', 'Fundação (volume de concreto)', 'ESTRUTURA GERAL', 'm3', 125000, 135000, 135000, 15),
  ('preco-oficial-2025-estrutura_m2', 'tabela-oficial-eunapolis-2025', 'estrutura_m2', 'Esqueleto/estrutura pré-fabricada do galpão', 'ESTRUTURA GERAL', 'm2', 27000, 30000, 30000, 20),
  ('preco-oficial-2025-cobertura_m2', 'tabela-oficial-eunapolis-2025', 'cobertura_m2', 'Cobertura comum (telhas e terças)', 'ESTRUTURA GERAL', 'm2', 11000, 12000, 12000, 30),
  ('preco-oficial-2025-calha_m', 'tabela-oficial-eunapolis-2025', 'calha_m', 'Calha pré-fabricada', 'ESTRUTURA GERAL', 'm', 35000, 44000, 44000, 40),
  ('preco-oficial-2025-fechamento_m2', 'tabela-oficial-eunapolis-2025', 'fechamento_m2', 'Fechamento em alvenaria de blocos de concreto ou placas de concreto', 'FECHAMENTOS', 'm2', 24000, 26000, 26000, 50),
  ('preco-oficial-2025-baldrame_m3', 'tabela-oficial-eunapolis-2025', 'baldrame_m3', 'Vigas baldrames (peças)', 'ADICIONAIS', 'm3', 555000, 570000, 570000, 60),
  ('preco-oficial-2025-peca_m3', 'tabela-oficial-eunapolis-2025', 'peca_m3', 'Peças adicionais pré-moldadas (pilares, vigas)', 'ADICIONAIS', 'm3', 555000, 570000, 570000, 70),
  ('preco-oficial-2025-marquise_m2', 'tabela-oficial-eunapolis-2025', 'marquise_m2', 'Marquise pré-fabricada', 'ADICIONAIS', 'm2', 0, 0, 0, 80),
  ('preco-oficial-2025-anexo_m2', 'tabela-oficial-eunapolis-2025', 'anexo_m2', 'Anexo pré-fabricado (estrutura e cobertura)', 'ADICIONAIS', 'm2', 0, 0, 0, 90),
  ('preco-oficial-2025-lanternim_m2', 'tabela-oficial-eunapolis-2025', 'lanternim_m2', 'Lanternim (largura 2 m)', 'ADICIONAIS', 'm2', 0, 0, 0, 95),
  ('preco-oficial-2025-laje_m2', 'tabela-oficial-eunapolis-2025', 'laje_m2', 'Laje PI pré-moldada do mezanino/pavimento', 'MEZANINO', 'm2', 35000, 38000, 38000, 100),
  ('preco-oficial-2025-escada_un', 'tabela-oficial-eunapolis-2025', 'escada_un', 'Escada pré-moldada', 'MEZANINO', 'un', 2500000, 2900000, 2900000, 110),
  ('preco-oficial-2025-piso_m2', 'tabela-oficial-eunapolis-2025', 'piso_m2', 'Piso estrutural 12 cm (30 ton, FCK 30)', 'ADICIONAIS', 'm2', 23000, 25000, 25000, 120),
  ('preco-oficial-2025-porta_un', 'tabela-oficial-eunapolis-2025', 'porta_un', 'Porta automática 5x6 / portão (execução)', 'ITENS COMPLEMENTARES', 'un', 1275000, 1875000, 1500000, 130),
  ('preco-oficial-2025-banheiro_un', 'tabela-oficial-eunapolis-2025', 'banheiro_un', 'Banheiro padrão (levante e instalações)', 'ITENS COMPLEMENTARES', 'un', 1700000, 2500000, 2000000, 140),
  ('preco-oficial-2025-captacao_vb', 'tabela-oficial-eunapolis-2025', 'captacao_vb', 'Captação de águas pluviais', 'ITENS COMPLEMENTARES', 'vb', 0, 0, 0, 150),
  ('preco-oficial-2025-obra_civil_vb', 'tabela-oficial-eunapolis-2025', 'obra_civil_vb', 'Obras civis especiais (composição manual)', 'SERVIÇOS ADICIONAIS/OBRAS CIVIS', 'vb', 0, 0, 0, 160)
)
SELECT id, tabela_id, codigo, descricao, secao, unidade,
       preco_min_centavos, preco_max_centavos, preco_padrao_centavos, ordem
FROM v
WHERE EXISTS (SELECT 1 FROM motor_tabelas_preco WHERE id = 'tabela-oficial-eunapolis-2025');

-- Fictícia/outra ativa sai de cena (arquivada, histórico preservado),
-- só na instalação inicial: se o engenheiro já gerou versão nova da
-- oficial (versao > 1), este seed não mexe em nada.
UPDATE motor_tabelas_preco SET status = 'arquivada'
WHERE status = 'ativa'
  AND id <> 'tabela-oficial-eunapolis-2025'
  AND EXISTS (SELECT 1 FROM motor_tabelas_preco
              WHERE id = 'tabela-oficial-eunapolis-2025' AND status = 'ativa')
  AND NOT EXISTS (SELECT 1 FROM motor_tabelas_preco
                  WHERE nome = 'Padrão Eunápolis 2025 (oficial inicial)' AND versao > 1);
