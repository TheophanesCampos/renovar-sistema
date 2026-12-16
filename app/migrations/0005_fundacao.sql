-- E0: fundação escalável (docs/plano-fluxo-completo.md).
-- Dono vira diretor; entram desenvolvedor e a base de vendedor/financeiro,
-- pacotes de permissões com ajustes por pessoa, pedidos de permissão,
-- auditoria, eventos + fila de avisos, chaves de serviço do agente de IA
-- e idempotência. Compatível com os dados atuais: nada é apagado.
-- Forma corrigida em 2026-12-16: reconstrói usuarios/fichas/historico/anexos
-- copiando os dados, porque o DROP direto de usuarios falhou no D1 remoto
-- por chave estrangeira (fichas.criado_por -> usuarios). É exatamente a
-- forma aplicada em produção; não altera o que já foi aplicado.

CREATE TABLE usuarios_nova (
  email TEXT PRIMARY KEY, nome TEXT NOT NULL,
  perfil TEXT NOT NULL CHECK (perfil IN ('diretor','engenheiro','encarregado','desenvolvedor','vendedor','financeiro')),
  ativo INTEGER NOT NULL DEFAULT 1, telefone TEXT,
  administrador INTEGER NOT NULL DEFAULT 0, eh_teste INTEGER NOT NULL DEFAULT 0);
INSERT INTO usuarios_nova (email,nome,perfil,ativo)
  SELECT email,nome,CASE perfil WHEN 'dono' THEN 'diretor' ELSE perfil END,ativo FROM usuarios;
CREATE TABLE fichas_nova (
  id TEXT PRIMARY KEY, codigo TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','enviada','completada')),
  cliente TEXT NOT NULL, cidade TEXT NOT NULL, dados TEXT NOT NULL,
  versao INTEGER NOT NULL DEFAULT 1, drive_pasta TEXT,
  criado_por TEXT NOT NULL REFERENCES usuarios_nova (email),
  criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL, excluida_em TEXT, excluida_por TEXT);
INSERT INTO fichas_nova SELECT * FROM fichas;
CREATE TABLE historico_nova (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ficha_id TEXT NOT NULL REFERENCES fichas_nova (id),
  usuario TEXT NOT NULL, quando TEXT NOT NULL, mudou TEXT NOT NULL);
INSERT INTO historico_nova SELECT * FROM historico;
CREATE TABLE anexos_nova (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ficha_id TEXT NOT NULL REFERENCES fichas_nova (id),
  tipo TEXT NOT NULL CHECK (tipo IN ('foto','croqui','audio','arquivo')),
  nome TEXT NOT NULL, drive_id TEXT, enviado_por TEXT NOT NULL);
INSERT INTO anexos_nova SELECT * FROM anexos;
DROP TABLE historico;
DROP TABLE anexos;
DROP TABLE fichas;
DROP TABLE usuarios;
ALTER TABLE usuarios_nova RENAME TO usuarios;
ALTER TABLE fichas_nova RENAME TO fichas;
ALTER TABLE historico_nova RENAME TO historico;
ALTER TABLE anexos_nova RENAME TO anexos;
CREATE INDEX fichas_status ON fichas (status);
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
