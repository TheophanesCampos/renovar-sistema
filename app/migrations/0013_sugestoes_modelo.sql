-- Interligação modelo/quantitativos -> ficha (17/12/2026): importar o
-- JSON do Revit nunca sobrescreve a solicitação. Divergências de
-- pé-direito, dimensões, mezanino, adicionais etc. ficam como sugestões
-- revisáveis campo a campo (ou Aceitar tudo), só do engenheiro. Aceitar
-- atualiza a ficha e gera cálculo novo em rascunho; revisão publicada
-- congelada não muda. O cabeçalho da planilha aplicada também congela
-- em snapshot, para aceite posterior não reescrever o que o diretor viu.

CREATE TABLE motor_sugestoes_modelo (
  id               TEXT PRIMARY KEY,
  ficha_id         TEXT NOT NULL REFERENCES fichas (id),
  quantitativo_id  TEXT NOT NULL REFERENCES motor_quantitativos (id),
  variante_id      TEXT REFERENCES orcamento_variantes (id),
  revisao_id       TEXT REFERENCES orcamento_revisoes (id),
  campos           TEXT NOT NULL DEFAULT '[]',  -- JSON SugestaoModelo[]
  decisoes         TEXT NOT NULL DEFAULT '{}',  -- JSON campo -> decisão
  status           TEXT NOT NULL DEFAULT 'pendente'
                   CHECK (status IN ('pendente', 'parcial', 'revisada')),
  criado_por       TEXT NOT NULL,
  criado_em        TEXT NOT NULL,
  revisado_em      TEXT
);
CREATE INDEX motor_sugestoes_ficha ON motor_sugestoes_modelo (ficha_id, status, criado_em);
CREATE INDEX motor_sugestoes_quant ON motor_sugestoes_modelo (quantitativo_id);

ALTER TABLE motor_orcamentos ADD COLUMN cabecalho_snapshot TEXT;
