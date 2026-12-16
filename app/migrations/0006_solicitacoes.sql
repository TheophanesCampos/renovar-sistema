-- Fatia demonstrável da E1 (reunião com o diretor): solicitação de orçamento.
-- Diretor pede com prazo desejado -> pendência -> engenheiro dá ciência
-- confirmando ou contrapropondo o prazo -> status em elaboração.
-- A mesma tabela recebe o cadastro manual de obra em andamento (origem
-- 'cadastro_manual', etapa_atual preenchida): etapas anteriores ficam sem
-- registro, sem travar nada, e o histórico começa do cadastro.
CREATE TABLE solicitacoes_orcamento (
  id              TEXT PRIMARY KEY,
  ficha_id        TEXT REFERENCES fichas (id),
  cliente         TEXT NOT NULL,
  cidade          TEXT NOT NULL DEFAULT '',
  descricao       TEXT NOT NULL DEFAULT '',
  prazo_desejado  TEXT,  -- data AAAA-MM-DD definida pelo diretor
  prazo_combinado TEXT,  -- confirmado/contraproposto na ciência do engenheiro
  status          TEXT NOT NULL DEFAULT 'aguardando_ciencia'
                  CHECK (status IN ('aguardando_ciencia', 'em_elaboracao', 'cancelada')),
  origem          TEXT NOT NULL DEFAULT 'solicitacao'
                  CHECK (origem IN ('solicitacao', 'cadastro_manual')),
  etapa_atual     TEXT,  -- obra em andamento: etapa em que ela entra no sistema
  nota_origem     TEXT,  -- ex.: 'obra cadastrada em andamento, sem registro das etapas anteriores'
  solicitado_por  TEXT NOT NULL,
  ciencia_por     TEXT,
  ciencia_em      TEXT,
  criado_em       TEXT NOT NULL,
  atualizado_em   TEXT NOT NULL
);
CREATE INDEX solicitacoes_status ON solicitacoes_orcamento (status, prazo_desejado);
