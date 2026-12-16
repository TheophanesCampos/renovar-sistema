-- Pacote do motor (decisões de 16/12/2026): insumos editáveis só do
-- engenheiro, biblioteca de textos versionada e memória do custo de
-- distância incremental por orçamento. Só tabelas/colunas novas;
-- compatível com produção (até 0008; 0009 é a do motor).

CREATE TABLE motor_insumos (
  id          TEXT PRIMARY KEY,
  versao      INTEGER NOT NULL DEFAULT 1,
  valores     TEXT NOT NULL DEFAULT '{}',  -- JSON InsumosMotor
  status      TEXT NOT NULL DEFAULT 'ativa'
              CHECK (status IN ('ativa', 'arquivada')),
  criado_por  TEXT NOT NULL,
  criado_em   TEXT NOT NULL
);

CREATE TABLE motor_textos (
  id          TEXT PRIMARY KEY,
  versao      INTEGER NOT NULL,
  textos      TEXT NOT NULL DEFAULT '{}',  -- JSON TextosBiblioteca
  status      TEXT NOT NULL DEFAULT 'ativa'
              CHECK (status IN ('ativa', 'arquivada')),
  criado_por  TEXT NOT NULL,
  criado_em   TEXT NOT NULL
);

ALTER TABLE motor_orcamentos ADD COLUMN distancia TEXT NOT NULL DEFAULT '{}';
ALTER TABLE motor_orcamentos ADD COLUMN interruptores TEXT NOT NULL DEFAULT '{}';
ALTER TABLE motor_orcamentos ADD COLUMN nao_inclui TEXT NOT NULL DEFAULT '[]';
ALTER TABLE motor_orcamentos ADD COLUMN textos_versao INTEGER NOT NULL DEFAULT 1;
ALTER TABLE motor_orcamentos ADD COLUMN insumos_snapshot TEXT NOT NULL DEFAULT '{}';
