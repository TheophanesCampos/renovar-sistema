-- Onda 4A [E-03]: índices faltantes no D1 para histórico, eventos, orçamento e motor.
-- Todos criados com IF NOT EXISTS para aplicação segura e idempotente.

CREATE INDEX IF NOT EXISTS idx_eventos_entidade_criado
  ON eventos (entidade_id, criado_em);

CREATE INDEX IF NOT EXISTS idx_historico_ficha_quando
  ON historico (ficha_id, quando);

CREATE INDEX IF NOT EXISTS idx_motor_orcamentos_revisao_status
  ON motor_orcamentos (revisao_id, status);

CREATE INDEX IF NOT EXISTS idx_motor_orcamentos_variante
  ON motor_orcamentos (variante_id);

CREATE INDEX IF NOT EXISTS idx_motor_quantitativos_variante
  ON motor_quantitativos (variante_id);

CREATE INDEX IF NOT EXISTS idx_motor_quantitativos_revisao
  ON motor_quantitativos (revisao_id);

CREATE INDEX IF NOT EXISTS idx_motor_insumos_status_versao
  ON motor_insumos (status, versao);

CREATE INDEX IF NOT EXISTS idx_motor_textos_status_versao
  ON motor_textos (status, versao);

CREATE INDEX IF NOT EXISTS idx_descontos_revisao_criado
  ON descontos_comerciais (revisao_id, criado_em);

CREATE INDEX IF NOT EXISTS idx_motor_comp_itens_comp_ordem
  ON motor_composicao_itens (composicao_id, ordem);
