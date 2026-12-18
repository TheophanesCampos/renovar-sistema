-- Fatia 1 (Issue #21, docs/plano-documentos-revisao.md): documentos da revisão
-- (PDF + Excel gerados automaticamente na publicação + anteprojeto vinculado).
-- Somente ALTER TABLE + índices para preservar integralmente dados em produção.

ALTER TABLE arquivos_obra ADD COLUMN revisao_id TEXT REFERENCES orcamento_revisoes (id);
ALTER TABLE arquivos_obra ADD COLUMN motivo_exclusao TEXT;

ALTER TABLE orcamento_revisoes ADD COLUMN pdf_arquivo_id TEXT REFERENCES arquivos_obra (id);
ALTER TABLE orcamento_revisoes ADD COLUMN xlsx_arquivo_id TEXT REFERENCES arquivos_obra (id);

CREATE INDEX IF NOT EXISTS idx_arquivos_obra_revisao
  ON arquivos_obra (revisao_id) WHERE revisao_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_arquivos_obra_ficha_excluido
  ON arquivos_obra (ficha_id, excluido_em);
