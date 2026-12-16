-- E0: fundação escalável (docs/plano-fluxo-completo.md).
-- Dono vira diretor; entram desenvolvedor e a base de vendedor/financeiro,
-- pacotes de permissões com ajustes por pessoa, pedidos de permissão,
-- auditoria, eventos + fila de avisos, chaves de serviço do agente de IA
-- e idempotência. Compatível com os dados atuais: nada é apagado.

PRAGMA defer_foreign_keys = on;

CREATE TABLE usuarios_nova (
  email         TEXT PRIMARY KEY,
  nome          TEXT NOT NULL,
  perfil        TEXT NOT NULL CHECK (perfil IN
                  ('diretor', 'engenheiro', 'encarregado', 'desenvolvedor', 'vendedor', 'financeiro')),
  ativo         INTEGER NOT NULL DEFAULT 1,
  telefone      TEXT,                            -- destino do botão de WhatsApp
  administrador INTEGER NOT NULL DEFAULT 0,      -- administra usuários e permissões
  eh_teste      INTEGER NOT NULL DEFAULT 0       -- login teste (diretor/encarregado)
);
INSERT INTO usuarios_nova (email, nome, perfil, ativo)
  SELECT email, nome, CASE perfil WHEN 'dono' THEN 'diretor' ELSE perfil END, ativo
  FROM usuarios;
DROP TABLE usuarios;
ALTER TABLE usuarios_nova RENAME TO usuarios;
-- O diretor administra usuários e permissões (decidido na rodada 2).
UPDATE usuarios SET administrador = 1 WHERE perfil = 'diretor';

-- Ajustes de permissão pessoa a pessoa, sobre o pacote padrão da função.
CREATE TABLE permissoes_usuario (
  email     TEXT NOT NULL REFERENCES usuarios (email),
  permissao TEXT NOT NULL,
  concedida INTEGER NOT NULL CHECK (concedida IN (0, 1)), -- 1 concede, 0 retira
  PRIMARY KEY (email, permissao)
);

CREATE TABLE pedidos_permissao (
  id           TEXT PRIMARY KEY,
  email        TEXT NOT NULL REFERENCES usuarios (email),
  permissao    TEXT NOT NULL,
  motivo       TEXT,
  status       TEXT NOT NULL DEFAULT 'pendente'
               CHECK (status IN ('pendente', 'aprovado', 'recusado')),
  criado_em    TEXT NOT NULL,
  decidido_por TEXT,
  decidido_em  TEXT
);

-- Quem fez o quê, atuando como qual função (desenvolvedor e agente incluídos).
CREATE TABLE auditoria (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  quando        TEXT NOT NULL,
  ator_email    TEXT NOT NULL,
  ator_tipo     TEXT NOT NULL CHECK (ator_tipo IN ('usuario', 'agente', 'desenvolvedor_atuando')),
  funcao_atuada TEXT,
  acao          TEXT NOT NULL,
  entidade      TEXT,
  entidade_id   TEXT,
  detalhes      TEXT
);
CREATE INDEX auditoria_quando ON auditoria (quando);

-- Eventos do domínio; os avisos nascem deles (fila/outbox).
CREATE TABLE eventos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo        TEXT NOT NULL,
  entidade    TEXT NOT NULL,
  entidade_id TEXT NOT NULL,
  payload     TEXT NOT NULL,
  ator        TEXT NOT NULL,
  criado_em   TEXT NOT NULL
);

CREATE TABLE avisos (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  evento_id          INTEGER REFERENCES eventos (id),
  destinatario_email TEXT NOT NULL,
  canal              TEXT NOT NULL DEFAULT 'sistema'
                     CHECK (canal IN ('sistema', 'whatsapp')),
  titulo             TEXT NOT NULL,
  mensagem           TEXT NOT NULL,
  link               TEXT NOT NULL,
  telefone_destino   TEXT,  -- salvo no cadastro; editável na hora do envio
  status             TEXT NOT NULL DEFAULT 'pendente'
                     CHECK (status IN ('pendente', 'enviado', 'lido')),
  criado_em          TEXT NOT NULL,
  enviado_em         TEXT,
  lido_em            TEXT
);
CREATE INDEX avisos_destinatario ON avisos (destinatario_email, status);

-- Identidade do agente de IA: só o hash da chave fica no banco.
CREATE TABLE chaves_servico (
  id            TEXT PRIMARY KEY,
  nome          TEXT NOT NULL,
  hash          TEXT NOT NULL UNIQUE,  -- SHA-256 da chave, em hexadecimal
  permissoes    TEXT NOT NULL,         -- lista JSON de permissões próprias
  ativo         INTEGER NOT NULL DEFAULT 1,
  criado_em     TEXT NOT NULL,
  ultimo_uso_em TEXT
);

-- Proteção contra envio duplicado nas escritas novas (cabeçalho Idempotency-Key).
CREATE TABLE idempotencia (
  chave           TEXT NOT NULL,
  ator            TEXT NOT NULL,
  rota            TEXT NOT NULL,
  resposta_status INTEGER NOT NULL,
  resposta_corpo  TEXT NOT NULL,
  criado_em       TEXT NOT NULL,
  PRIMARY KEY (chave, ator)
);
