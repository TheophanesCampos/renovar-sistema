# Plano — Documentos do orçamento (Opção B, em 2 fatias)

Baseado no mockup clicável **"Documentos do orçamento · Renovar"** aprovado em 17/12/2026.
Dividido em duas fatias independentes para entregas curtas, seguras para a obra real `2026-002` em produção e com menor consumo de contexto/cota por sessão.

Regras preservadas ([AGENTS.md](../AGENTS.md)):
- **Não à esquerda, Sim à direita** em todos os modais.
- Logo oficial do repositório (nunca redesenhar).
- Pastas reais do Drive preservadas: **PDF + Excel** em `Comercial`, **Anteprojeto** em `Arquitetonico`, **Lixeira / Arquivo** na subpasta `Arquivo` da obra.
- Encarregado nunca vê `Comercial`, valores nem lixeira comercial.
- Se o Drive estiver desconectado ou falhar, a operação no banco não trava e exibe aviso claro.

---

## Fatia 1 — MVP: Documentos da revisão (publicação automática + anteprojeto)

**Branch:** `feat-documentos-revisao-mvp`  
**Objetivo:** ao publicar o orçamento, PDF e Excel são gerados e salvos automaticamente na pasta da obra (`Comercial`), e o engenheiro anexa, substitui ou exclui o anteprojeto (PDF) direto no cartão da revisão, aparecendo na hora para o diretor.

### Etapas
- [x] **1.1 Migration `app/migrations/0014_documentos_revisao.sql`** (somente `ALTER TABLE` + índices, sem recriar tabelas):
  - `arquivos_obra`: adicionar `revisao_id TEXT REFERENCES orcamento_revisoes(id)` e `motivo_exclusao TEXT`.
  - `orcamento_revisoes`: adicionar `pdf_arquivo_id TEXT REFERENCES arquivos_obra(id)` e `xlsx_arquivo_id TEXT REFERENCES arquivos_obra(id)` *(a coluna `anteprojeto_arquivo_id` já existe)*.
  - Criar índices `idx_arquivos_obra_revisao` e `idx_arquivos_obra_ficha_excluido`.
- [x] **1.2 Publicação com geração automática de PDF + Excel (`app/src/orcamento.ts` + `app/src/motor.ts`)**:
  - Em `POST /api/v1/orcamento/revisoes/:id/publicar`: gerar `gerarPlanilhaValorPdf` e `gerarPlanilhaValorXlsx` com `nomeArquivoPlanilha`, salvar ambos em `arquivos_obra` (pasta `Comercial`, `revisao_id = rev.id`), enviar ao Drive (ou D1 simulado em teste) e gravar `pdf_arquivo_id` e `xlsx_arquivo_id`.
  - Se o Drive estiver desconectado/falhar, publicar normalmente e retornar `aviso_drive`.
- [x] **1.3 Rotas de anteprojeto da revisão (`app/src/orcamento.ts`)**:
  - `POST /api/v1/orcamento/revisoes/:id/anteprojeto` (multipart): sobe PDF em `Arquitetonico` (`tipo_documento = 'anteprojeto'`, `revisao_id = rev.id`); se já existia anteprojeto na revisão, marca o anterior com `excluido_em` e `motivo_exclusao = 'substituído'`.
  - `DELETE /api/v1/orcamento/revisoes/:id/anteprojeto`: marca `excluido_em` (`motivo_exclusao = 'excluído'`), limpa `anteprojeto_arquivo_id` e registra no histórico/eventos.
- [x] **1.4 Interface (`app/public/index.html` + `app/public/css/app.css`)**:
  - Cartão enxuto **Documentos da revisão** na aba Orçamento com 3 linhas: Planilha PDF (`Baixar`), Planilha Excel (`Baixar`) e Anteprojeto PDF (`Anexar PDF` / `Substituir` / `Excluir` com modal Não à esquerda / Sim à direita).
  - Na visão do diretor: exibir botão `Abrir` do anteprojeto junto da revisão publicada (ou aviso "Anteprojeto ainda não anexado").
- [x] **1.5 Testes (`app/test/documentos-revisao.test.ts`)**:
  - Publicar gera PDF + XLSX em `Comercial` vinculados à revisão.
  - Anexar, substituir (anterior marcado como `'substituído'`) e excluir anteprojeto.
  - Fronteira de permissões: `encarregado` recebe 403.
  - `npm run typecheck` e suíte completa verdes.

---

## Fatia 2 — Lixeira/Arquivo, Arquivar pós-visualização e Drive físico (Opção B)

**Branch:** `feat-documentos-revisao-lixeira-drive`  
**Objetivo:** exclusão sincronizada do pacote (revisão + PDF + Excel + anteprojeto), arquivamento obrigatório quando o diretor já visualizou (abrindo `Rev. N+1` em rascunho), Lixeira/Arquivo com restauração e movimentação física dos arquivos para a subpasta `Arquivo` no Google Drive.

### Etapas
- [x] **2.1 Migration `app/migrations/0015_lixeira_arquivamento.sql`**:
  - `arquivos_obra`: adicionar `pasta_drive_ativa_id TEXT` (ID da pasta original no Drive para devolver ao restaurar).
  - `orcamento_revisoes`: adicionar `arquivada_em TEXT`, `arquivada_por TEXT`, `excluida_em TEXT`, `excluida_por TEXT`.
- [x] **2.2 Movimentação física no Google Drive (`app/src/drive.ts`)**:
  - Garantir subpasta `Arquivo` sob a pasta da obra (`Renovar-Sistema/AAAA-NNN Cliente - Cidade/Arquivo`).
  - Implementar `moverArquivoDrive(env, driveId, pastaDestinoId)` via `PATCH /drive/v3/files/:id?addParents=...&removeParents=...`, com fallback resiliente caso o Drive esteja desconectado ou falhe.
- [x] **2.3 Exclusão sincronizada e Arquivamento (`app/src/orcamento.ts`)**:
  - Evoluir `DELETE /api/v1/orcamento/revisoes/:id/publicacao` (quando `!visualizada_diretor_em`): marca `revisao.excluida_em` e exclui em conjunto PDF, XLSX e anteprojeto (`motivo_exclusao = 'orçamento excluído'`), movendo fisicamente para `Arquivo` no Drive.
  - Criar `POST /api/v1/orcamento/revisoes/:id/arquivar` (quando `visualizada_diretor_em != null`): marca `revisao.arquivada_em`, move os arquivos para `Arquivo` (`motivo_exclusao = 'revisão arquivada'`), cria automaticamente a `Rev. N+1` em rascunho e registra no histórico.
  - Integrar `moverArquivoDrive` também na substituição/exclusão de anteprojeto da Fatia 1.
- [x] **2.4 Lixeira / Arquivo da obra e Restauração (`app/src/arquivos.ts` + `app/src/orcamento.ts`)**:
  - `GET /api/v1/obras/:fichaId/arquivos/lixeira`: lista arquivos excluídos/arquivados (filtrando `Comercial` para encarregado).
  - `POST /api/v1/arquivos/:id/restaurar`: restaura anteprojeto excluído da revisão ativa e devolve fisicamente no Drive para `pasta_drive_ativa_id`.
  - `POST /api/v1/orcamento/revisoes/:id/restaurar`: restaura o pacote inteiro da revisão excluída antes de o diretor ver e devolve os arquivos fisicamente no Drive.
- [x] **2.5 Interface (`app/public/index.html`)**:
  - Modal de exclusão muda automaticamente conforme `visualizada_diretor_em` (`Sim, excluir tudo` vs `Sim, arquivar`), sempre com `Não` à esquerda.
  - Bloco recolhível **Lixeira / Arquivo da obra** na aba Arquivos (e atalho quando houver revisão excluída na aba Orçamento), com botão `↺ Restaurar` para itens restauráveis e rótulo `registro` para revisões arquivadas.
- [x] **2.6 Testes (`app/test/documentos-revisao.test.ts`)**:
  - Excluir pacote sem visualização do diretor + restaurar tudo.
  - Arquivar com visualização do diretor + criação automática de `Rev. N+1` + bloqueio de restauração como ativa.
  - Mock de `fetch` validando `PATCH` de movimentação para `Arquivo` e devolução para a pasta ativa no Drive.
  - `npm run typecheck` e suíte completa verdes.
