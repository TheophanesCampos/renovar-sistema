-- O número da obra (AAAA-NNN) passa a ser gerado ao enviar, e não ao criar o rascunho,
-- para fichas abandonadas não deixarem buracos na numeração.
-- SQLite não tira o NOT NULL de uma coluna, então fichas é refeita. As tabelas que apontam
-- para ela (historico, anexos) são refeitas junto, apontando para a tabela nova; ao renomear,
-- o SQLite acerta as referências sozinho.
PRAGMA defer_foreign_keys = on;

CREATE TABLE fichas_nova (
  id            TEXT PRIMARY KEY,
  codigo        TEXT UNIQUE,                    -- AAAA-NNN; nulo enquanto for rascunho
  status        TEXT NOT NULL DEFAULT 'rascunho'
                CHECK (status IN ('rascunho', 'enviada', 'completada')),
  cliente       TEXT NOT NULL,
  cidade        TEXT NOT NULL,
  dados         TEXT NOT NULL,
  versao        INTEGER NOT NULL DEFAULT 1,
  drive_pasta   TEXT,
  criado_por    TEXT NOT NULL REFERENCES usuarios (email),
  criado_em     TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);
CREATE TABLE historico_nova (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  ficha_id  TEXT NOT NULL REFERENCES fichas_nova (id),
  usuario   TEXT NOT NULL,
  quando    TEXT NOT NULL,
  mudou     TEXT NOT NULL
);
CREATE TABLE anexos_nova (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ficha_id    TEXT NOT NULL REFERENCES fichas_nova (id),
  tipo        TEXT NOT NULL CHECK (tipo IN ('foto', 'croqui', 'audio', 'arquivo')),
  nome        TEXT NOT NULL,
  drive_id    TEXT,
  enviado_por TEXT NOT NULL
);

INSERT INTO fichas_nova SELECT * FROM fichas;
INSERT INTO historico_nova SELECT * FROM historico;
INSERT INTO anexos_nova SELECT * FROM anexos;

DROP TABLE historico;
DROP TABLE anexos;
DROP TABLE fichas;

ALTER TABLE fichas_nova RENAME TO fichas;
ALTER TABLE historico_nova RENAME TO historico;
ALTER TABLE anexos_nova RENAME TO anexos;
CREATE INDEX fichas_status ON fichas (status);
