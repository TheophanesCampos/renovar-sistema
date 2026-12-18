-- Orçamento v2 — Fatia B (docs/plano-orcamento-v2.md):
-- Prazo "A combinar" e cláusulas customizadas por proposta.
-- Somente ALTER TABLE para preservar integralmente dados em produção.

ALTER TABLE motor_orcamentos ADD COLUMN prazo_a_combinar INTEGER NOT NULL DEFAULT 0;
ALTER TABLE motor_orcamentos ADD COLUMN clausulas_custom TEXT;

ALTER TABLE orcamento_revisoes ADD COLUMN prazo_a_combinar INTEGER NOT NULL DEFAULT 0;
