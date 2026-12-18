-- Fatia 2 (Issue #20, docs/plano-documentos-revisao.md): Lixeira/Arquivo,
-- arquivamento pós-visualização do diretor e movimentação física no Drive.
-- Somente ALTER TABLE + índice para preservar integralmente dados em produção.

ALTER TABLE arquivos_obra ADD COLUMN pasta_drive_ativa_id TEXT;

ALTER TABLE orcamento_revisoes ADD COLUMN arquivada_em TEXT;
ALTER TABLE orcamento_revisoes ADD COLUMN arquivada_por TEXT;
ALTER TABLE orcamento_revisoes ADD COLUMN excluida_em TEXT;
ALTER TABLE orcamento_revisoes ADD COLUMN excluida_por TEXT;

CREATE INDEX IF NOT EXISTS idx_revisoes_variante_excluida
  ON orcamento_revisoes (variante_id, excluida_em);
