-- Motor interno de orçamento do engenheiro (ferramenta dele, fora da vista
-- do diretor/cliente/encarregado). Tabela de preços versionada por
-- região/ano, quantitativos do anteprojeto (Revit) ou manuais e o cálculo
-- amarrado por obra + variante + revisão. Nada daqui entra na exportação
-- geral nem nas respostas para outras funções: permissão 'orcamento.motor'
-- conferida no servidor, só engenheiro/desenvolvedor.
-- Compatível com produção (até 0008): só tabelas novas.

CREATE TABLE motor_tabelas_preco (
  id          TEXT PRIMARY KEY,
  nome        TEXT NOT NULL,
  regiao      TEXT NOT NULL DEFAULT '',
  ano         INTEGER NOT NULL,
  versao      INTEGER NOT NULL DEFAULT 1,  -- editar gera versão nova; a antiga fica
  status      TEXT NOT NULL DEFAULT 'ativa'
              CHECK (status IN ('ativa', 'arquivada')),
  criado_por  TEXT NOT NULL,
  criado_em   TEXT NOT NULL
);
CREATE INDEX motor_tabelas_status ON motor_tabelas_preco (status, ano, versao);

CREATE TABLE motor_precos (
  id                     TEXT PRIMARY KEY,
  tabela_id              TEXT NOT NULL REFERENCES motor_tabelas_preco (id),
  codigo                 TEXT NOT NULL,  -- fundacao_m2, estrutura_m2, calha_m...
  descricao              TEXT NOT NULL,
  secao                  TEXT NOT NULL DEFAULT 'ESTRUTURA GERAL',
  unidade                TEXT NOT NULL CHECK (unidade IN ('m2', 'm3', 'm', 'un', 'vb')),
  preco_min_centavos     INTEGER NOT NULL DEFAULT 0,
  preco_max_centavos     INTEGER NOT NULL DEFAULT 0,
  preco_padrao_centavos  INTEGER NOT NULL DEFAULT 0,
  ordem                  INTEGER NOT NULL DEFAULT 0,
  UNIQUE (tabela_id, codigo)
);
CREATE INDEX motor_precos_tabela ON motor_precos (tabela_id, ordem);

-- Quantitativos estruturados do anteprojeto (plugin Revit) ou preenchidos
-- à mão enquanto o plugin amadurece. itens = JSON validado no servidor
-- (áreas, comprimentos, peças, itens avulsos); avisos = conferência
-- ficha x quantitativos (avisa, nunca bloqueia sozinho).
CREATE TABLE motor_quantitativos (
  id              TEXT PRIMARY KEY,
  ficha_id        TEXT NOT NULL REFERENCES fichas (id),
  variante_id     TEXT REFERENCES orcamento_variantes (id),
  revisao_id      TEXT REFERENCES orcamento_revisoes (id),
  origem          TEXT NOT NULL DEFAULT 'manual'
                  CHECK (origem IN ('revit', 'manual')),
  identificacao   TEXT NOT NULL DEFAULT '{}',  -- JSON obra/variante/revisão do contrato
  itens           TEXT NOT NULL DEFAULT '{}',  -- JSON quantitativos
  avisos          TEXT NOT NULL DEFAULT '[]',  -- JSON conferências
  criado_por      TEXT NOT NULL,
  criado_em       TEXT NOT NULL
);
CREATE INDEX motor_quant_ficha ON motor_quantitativos (ficha_id, criado_em);

-- Cálculo do motor: itens precificados (memória interna dele) + condições.
-- Ao aplicar numa revisão em rascunho, só o resumo público (total, área,
-- prazo, condições, seções com valor) vai para a Rev. que o diretor vê.
CREATE TABLE motor_orcamentos (
  id                TEXT PRIMARY KEY,
  ficha_id          TEXT NOT NULL REFERENCES fichas (id),
  variante_id       TEXT REFERENCES orcamento_variantes (id),
  revisao_id        TEXT REFERENCES orcamento_revisoes (id),
  tabela_id         TEXT REFERENCES motor_tabelas_preco (id),
  quantitativo_id   TEXT REFERENCES motor_quantitativos (id),
  itens             TEXT NOT NULL DEFAULT '[]',  -- JSON memória interna completa
  avisos            TEXT NOT NULL DEFAULT '[]',
  total_centavos    INTEGER NOT NULL DEFAULT 0,
  area_m2           REAL,
  prazo_dias        INTEGER,
  pagamento         TEXT NOT NULL DEFAULT '',
  validade_dias     INTEGER NOT NULL DEFAULT 15,
  condicoes         TEXT NOT NULL DEFAULT '',
  status            TEXT NOT NULL DEFAULT 'rascunho'
                    CHECK (status IN ('rascunho', 'aplicado')),
  aplicado_em       TEXT,
  criado_por        TEXT NOT NULL,
  criado_em         TEXT NOT NULL,
  atualizado_em     TEXT NOT NULL
);
CREATE INDEX motor_orc_ficha ON motor_orcamentos (ficha_id, criado_em);
