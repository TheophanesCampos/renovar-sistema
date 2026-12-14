-- Tabelas da entrega 1 (docs/ficha.md, seção 9).
CREATE TABLE usuarios (
  email  TEXT PRIMARY KEY,
  nome   TEXT NOT NULL,
  perfil TEXT NOT NULL CHECK (perfil IN ('dono', 'engenheiro', 'encarregado')),
  ativo  INTEGER NOT NULL DEFAULT 1
);

-- Gera o número da obra no servidor, sem repetir mesmo com dois salvamentos ao mesmo tempo.
CREATE TABLE contadores (
  ano    INTEGER PRIMARY KEY,
  ultimo INTEGER NOT NULL
);

CREATE TABLE fichas (
  id            TEXT PRIMARY KEY,
  codigo        TEXT NOT NULL UNIQUE,           -- AAAA-NNN
  status        TEXT NOT NULL DEFAULT 'rascunho'
                CHECK (status IN ('rascunho', 'enviada', 'completada')),
  cliente       TEXT NOT NULL,
  cidade        TEXT NOT NULL,
  dados         TEXT NOT NULL,                  -- ficha inteira em JSON
  versao        INTEGER NOT NULL DEFAULT 1,     -- gravação com versão, para ninguém sobrescrever o outro
  drive_pasta   TEXT,                           -- id da pasta da obra no Drive
  criado_por    TEXT NOT NULL REFERENCES usuarios (email),
  criado_em     TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);
CREATE INDEX fichas_status ON fichas (status);

CREATE TABLE historico (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  ficha_id  TEXT NOT NULL REFERENCES fichas (id),
  usuario   TEXT NOT NULL,
  quando    TEXT NOT NULL,
  mudou     TEXT NOT NULL
);

CREATE TABLE anexos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ficha_id    TEXT NOT NULL REFERENCES fichas (id),
  tipo        TEXT NOT NULL CHECK (tipo IN ('foto', 'croqui', 'audio', 'arquivo')),
  nome        TEXT NOT NULL,
  drive_id    TEXT,
  enviado_por TEXT NOT NULL
);
