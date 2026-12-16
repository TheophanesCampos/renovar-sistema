-- E1 completa (issue #2, docs/plano-fluxo-completo.md): link do cliente com
-- sugestão revisável, arquivos por pasta com permissão e orçamento com
-- variantes, revisões congeladas, aprovação interna, aceite do cliente e
-- desconto como registro comercial. Compatível com produção (até 0007):
-- nada é apagado; a tabela de solicitações é reconstruída só para ampliar
-- os status possíveis, copiando todas as linhas.

-- Status novos da solicitação: aguardando_aprovacao (Rev. publicada),
-- revisao_pedida, aprovada_interna e aceita_cliente.
CREATE TABLE solicitacoes_orcamento_nova (
  id              TEXT PRIMARY KEY,
  ficha_id        TEXT REFERENCES fichas (id),
  cliente         TEXT NOT NULL,
  cidade          TEXT NOT NULL DEFAULT '',
  descricao       TEXT NOT NULL DEFAULT '',
  prazo_desejado  TEXT,
  prazo_combinado TEXT,
  status          TEXT NOT NULL DEFAULT 'aguardando_ciencia'
                  CHECK (status IN ('aguardando_ciencia', 'em_elaboracao',
                    'aguardando_aprovacao', 'revisao_pedida',
                    'aprovada_interna', 'aceita_cliente', 'cancelada')),
  origem          TEXT NOT NULL DEFAULT 'solicitacao'
                  CHECK (origem IN ('solicitacao', 'cadastro_manual')),
  etapa_atual     TEXT,
  nota_origem     TEXT,
  solicitado_por  TEXT NOT NULL,
  ciencia_por     TEXT,
  ciencia_em      TEXT,
  criado_em       TEXT NOT NULL,
  atualizado_em   TEXT NOT NULL
);
INSERT INTO solicitacoes_orcamento_nova SELECT * FROM solicitacoes_orcamento;
DROP TABLE solicitacoes_orcamento;
ALTER TABLE solicitacoes_orcamento_nova RENAME TO solicitacoes_orcamento;
CREATE INDEX solicitacoes_status ON solicitacoes_orcamento (status, prazo_desejado);
CREATE UNIQUE INDEX solicitacoes_uma_por_ficha
  ON solicitacoes_orcamento (ficha_id)
  WHERE ficha_id IS NOT NULL AND origem = 'solicitacao';

-- Link do cliente por obra/etapa. No banco fica SÓ o hash do token; o token
-- aberto aparece uma única vez, na resposta de quem gerou o link.
CREATE TABLE links_cliente (
  id             TEXT PRIMARY KEY,
  ficha_id       TEXT NOT NULL REFERENCES fichas (id),
  solicitacao_id TEXT REFERENCES solicitacoes_orcamento (id),
  etapa          TEXT NOT NULL DEFAULT 'orcamento'
                 CHECK (etapa IN ('orcamento', 'contrato')),
  token_hash     TEXT NOT NULL UNIQUE,  -- SHA-256 do token, em hexadecimal
  criado_por     TEXT NOT NULL,
  criado_em      TEXT NOT NULL,
  expira_em      TEXT NOT NULL,
  cancelado_em   TEXT,
  cancelado_por  TEXT,
  max_envios     INTEGER NOT NULL DEFAULT 5,
  envios         INTEGER NOT NULL DEFAULT 0,
  ultimo_envio_em TEXT
);
CREATE INDEX links_cliente_ficha ON links_cliente (ficha_id, criado_em);

-- O que o cliente preenche chega como sugestão, nunca direto no dado
-- oficial. campos = valores sugeridos; decisoes = aceitar/recusar campo a
-- campo, com quem decidiu, quando e o valor que estava antes.
CREATE TABLE sugestoes_cliente (
  id          TEXT PRIMARY KEY,
  link_id     TEXT NOT NULL REFERENCES links_cliente (id),
  ficha_id    TEXT NOT NULL REFERENCES fichas (id),
  campos      TEXT NOT NULL,             -- JSON {campo: valor sugerido}
  decisoes    TEXT NOT NULL DEFAULT '{}', -- JSON {campo: {decisao, por, em, valor_anterior}}
  status      TEXT NOT NULL DEFAULT 'pendente'
              CHECK (status IN ('pendente', 'parcial', 'revisada')),
  criado_em   TEXT NOT NULL,
  revisado_em TEXT
);
CREATE INDEX sugestoes_ficha ON sugestoes_cliente (ficha_id, status, criado_em);

-- Arquivos da obra por pasta, com permissão conferida no servidor.
-- Conteúdo no Drive (drive_id); armazenamento 'simulado' só existe no
-- ambiente de teste sem Drive real (conteudo_simulado em base64, com limite).
CREATE TABLE arquivos_obra (
  id                 TEXT PRIMARY KEY,
  ficha_id           TEXT NOT NULL REFERENCES fichas (id),
  pasta              TEXT NOT NULL CHECK (pasta IN
                       ('Cliente', 'Arquitetonico', 'Comercial',
                        'Tecnico/Montagem', 'Tecnico/Fabricacao')),
  tipo_documento     TEXT NOT NULL DEFAULT 'geral'
                     CHECK (tipo_documento IN ('geral', 'planilha_orcamento', 'anteprojeto')),
  nome               TEXT NOT NULL,
  mime               TEXT NOT NULL DEFAULT 'application/octet-stream',
  tamanho            INTEGER NOT NULL DEFAULT 0,
  armazenamento      TEXT NOT NULL DEFAULT 'drive'
                     CHECK (armazenamento IN ('drive', 'simulado')),
  drive_id           TEXT,
  drive_pasta_id     TEXT,
  conteudo_simulado  TEXT,               -- base64; só no ambiente de teste
  status             TEXT NOT NULL DEFAULT 'pronto'
                     CHECK (status IN ('pendente_upload', 'pronto')),
  enviado_por        TEXT NOT NULL,
  criado_em          TEXT NOT NULL,
  excluido_em        TEXT,
  excluido_por       TEXT
);
CREATE INDEX arquivos_ficha_pasta ON arquivos_obra (ficha_id, pasta, criado_em);

-- Orçamento: variantes dentro da mesma solicitação, lado a lado.
CREATE TABLE orcamento_variantes (
  id             TEXT PRIMARY KEY,
  solicitacao_id TEXT NOT NULL REFERENCES solicitacoes_orcamento (id),
  ficha_id       TEXT NOT NULL REFERENCES fichas (id),
  nome           TEXT NOT NULL,
  descricao      TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'ativa'
                 CHECK (status IN ('ativa', 'aprovada', 'nao_escolhida', 'arquivada')),
  criado_por     TEXT NOT NULL,
  criado_em      TEXT NOT NULL,
  atualizado_em  TEXT NOT NULL
);
CREATE INDEX variantes_solicitacao ON orcamento_variantes (solicitacao_id);

-- Revisões congeladas: publicada, a revisão não muda mais. Pedido de
-- revisão ou mudança de item gera a Rev. seguinte em rascunho.
-- Aprovação interna (diretor) e aceite do cliente são registros separados.
CREATE TABLE orcamento_revisoes (
  id                    TEXT PRIMARY KEY,
  variante_id           TEXT NOT NULL REFERENCES orcamento_variantes (id),
  numero                INTEGER NOT NULL,  -- 0, 1, 2... (Rev. 00, 01, 02)
  status                TEXT NOT NULL DEFAULT 'rascunho'
                        CHECK (status IN ('rascunho', 'publicada', 'revisao_pedida',
                          'aprovada_interna', 'aceita_cliente')),
  valor_centavos        INTEGER,
  area_m2               REAL,
  prazo_dias            INTEGER,
  condicoes             TEXT NOT NULL DEFAULT '',
  resumo                TEXT NOT NULL DEFAULT '',
  planilha_arquivo_id   TEXT REFERENCES arquivos_obra (id),  -- só o engenheiro vê
  anteprojeto_arquivo_id TEXT REFERENCES arquivos_obra (id),
  motivo_revisao        TEXT,
  mudanca_item          TEXT,              -- o que mudou para gerar esta revisão
  criado_por            TEXT NOT NULL,
  criado_em             TEXT NOT NULL,
  atualizado_em         TEXT NOT NULL,
  publicada_por         TEXT,
  publicada_em          TEXT,
  revisao_pedida_por    TEXT,
  revisao_pedida_em     TEXT,
  aprovada_interna_por  TEXT,
  aprovada_interna_em   TEXT,
  aceite_cliente_por    TEXT,              -- quem registrou o aceite
  aceite_cliente_em     TEXT,
  aceite_cliente_obs    TEXT,
  UNIQUE (variante_id, numero)
);
CREATE INDEX revisoes_variante ON orcamento_revisoes (variante_id, numero);

-- Desconto é registro comercial sobre a revisão aprovada: não altera a
-- revisão nem gera revisão nova. Mudança de item, sim, gera revisão nova.
CREATE TABLE descontos_comerciais (
  id                   TEXT PRIMARY KEY,
  revisao_id           TEXT NOT NULL REFERENCES orcamento_revisoes (id),
  tipo                 TEXT NOT NULL CHECK (tipo IN ('percentual', 'valor')),
  percentual           REAL,
  valor_desconto_centavos INTEGER NOT NULL,
  valor_final_centavos INTEGER NOT NULL,
  motivo               TEXT NOT NULL DEFAULT '',
  registrado_por       TEXT NOT NULL,
  criado_em            TEXT NOT NULL
);
CREATE INDEX descontos_revisao ON descontos_comerciais (revisao_id, criado_em);
