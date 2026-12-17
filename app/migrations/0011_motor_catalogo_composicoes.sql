-- Pacote orçamento (16/12/2026): catálogo de itens especiais e base de
-- composições do engenheiro. Só tabelas novas; compatível com produção
-- (até 0008; 0009/0010 são do motor). Nada daqui entra na exportação
-- geral nem nas respostas para outras funções: rotas /motor/* conferem
-- permissão 'orcamento.motor' + função no servidor.
--
-- A base de composições nasce VAZIA de propósito: é a estrutura para as
-- composições futuras (OrçaObra). Não há integração fingida — cadastro
-- manual honesto até a integração existir.

CREATE TABLE motor_itens_especiais (
  id             TEXT PRIMARY KEY,
  descricao      TEXT NOT NULL,
  unidade        TEXT NOT NULL DEFAULT 'vb'
                 CHECK (unidade IN ('m2', 'm3', 'm', 'un', 'vb')),
  preco_centavos INTEGER NOT NULL DEFAULT 0,
  secao          TEXT NOT NULL DEFAULT 'SERVIÇOS ADICIONAIS/OBRAS CIVIS',
  ativo          INTEGER NOT NULL DEFAULT 1,
  criado_por     TEXT NOT NULL,
  criado_em      TEXT NOT NULL,
  atualizado_em  TEXT NOT NULL
);
CREATE INDEX motor_itens_esp_ativo ON motor_itens_especiais (ativo, descricao);

CREATE TABLE motor_composicoes (
  id          TEXT PRIMARY KEY,
  codigo      TEXT NOT NULL DEFAULT '',
  descricao   TEXT NOT NULL,
  unidade     TEXT NOT NULL DEFAULT 'vb'
              CHECK (unidade IN ('m2', 'm3', 'm', 'un', 'vb')),
  fonte       TEXT NOT NULL DEFAULT 'manual',  -- manual hoje; orcaobra no futuro
  status      TEXT NOT NULL DEFAULT 'ativa'
              CHECK (status IN ('ativa', 'arquivada')),
  criado_por  TEXT NOT NULL,
  criado_em   TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);
CREATE INDEX motor_comp_status ON motor_composicoes (status, descricao);

CREATE TABLE motor_composicao_itens (
  id             TEXT PRIMARY KEY,
  composicao_id  TEXT NOT NULL REFERENCES motor_composicoes (id),
  descricao      TEXT NOT NULL,
  unidade        TEXT NOT NULL DEFAULT 'vb'
                 CHECK (unidade IN ('m2', 'm3', 'm', 'un', 'vb')),
  quantidade     REAL NOT NULL DEFAULT 1,
  preco_centavos INTEGER NOT NULL DEFAULT 0,
  ordem          INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX motor_comp_itens_comp ON motor_composicao_itens (composicao_id, ordem);
