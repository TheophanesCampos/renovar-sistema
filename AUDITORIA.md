# Auditoria Técnica Completa — Renovar Sistema

**Data:** 17/12/2026  
**Repositório:** `TheophanesCampos/renovar-sistema` (branch `main`, commit limpo)  
**Escopo:** Auditoria somente leitura de todo o sistema (backend Cloudflare Workers/Hono, banco D1/migrations `0001`–`0012`, frontend `app/public/`, prévia 2D/3D, contrato Revit, scripts e testes). **Nenhum código foi alterado.**

---

## 0. Visão Geral: O que o Sistema Faz, Arquitetura e Fluxos Principais

### O que o sistema faz
O **Renovar Sistema** gerencia o ciclo inicial de obras de galpões pré-moldados da Campos Engenharia / Renovar Pré-moldados (atualmente com **E0 — fundação** e **E1 — solicitação, arquivos, link do cliente, orçamento com variantes/revisões e motor interno de preços** implementadas; **E2 a E5** — contrato, projetos, fabricação e montagem — existem como abas "em breve" previstas no plano).

### Arquitetura técnica
- **Runtime e hospedagem:** Cloudflare Workers (`app/wrangler.jsonc`), servido exclusivamente em `renovar.camposeng.com.br` (`workers_dev: false`, `preview_urls: false`).
- **Backend (`app/src/`, 27 arquivos TypeScript, ~6.300 linhas):** Framework **Hono 5** (única dependência de produção em `app/package.json`). Rotas montadas em `app/src/index.ts` sob `/api/v1/*`, além de rotas raiz/legadas (`/api/me`, `/api/fichas/*`, `/api/drive/*`) e rota pública sem login (`/cliente/:token`).
- **Banco de dados (`app/migrations/0001` a `0012`):** Cloudflare D1 (SQLite) com 23 tabelas (usuários, permissões, pedidos de permissão, contadores, fichas, histórico, anexos [legada], drive_config, auditoria, eventos, avisos, chaves_servico, idempotência, solicitações, links_cliente, sugestões, arquivos_obra, variantes, revisões, descontos e 7 tabelas `motor_*`).
- **Autenticação e autorização:**
  - Usuários humanos via JWT RS256 do Cloudflare Access (`Cf-Access-Jwt-Assertion`, validado em `app/src/access.ts`), cruzado com a tabela `usuarios`.
  - Agente de IA via `Authorization: Bearer <chave>` (SHA-256 em `chaves_servico`), com bloqueio de ações sensíveis.
  - 6 funções (`diretor`, `engenheiro`, `encarregado`, `desenvolvedor`, `vendedor`, `financeiro`) com pacotes padrão + ajustes individuais (`permissoes_usuario`) e modo desenvolvedor (`X-Atuar-Como`).
- **Armazenamento de arquivos:** Google Drive (OAuth2 `drive.file`, refresh token cifrado com AES-GCM em `drive_config`), com upload direto pelo Worker (até 25 MB) ou sessão resumível direto do navegador ao Drive (até 2 GB), e modo simulado em D1 para ambiente de teste.
- **Frontend (`app/public/index.html`, 3.108 linhas + `app/public/previa/`, ~1.080 linhas):** SPA monolítica em HTML/CSS/JS puro (sem bundler/framework), roteada por `location.hash` (`#lista`, `#f/:id`, `#obra/:id/:aba`, `#orcamentos`), com mapa Leaflet/OSM via CDN e prévia geométrica 2D/3D em SVG (`desenho.js` é compartilhada entre frontend e backend para gerar o PDF resumo).
- **Motor interno de preços (`motor.ts`, `motor-calculo.ts`, `motor-planilha.ts`, `motor-textos.ts`):** Ferramenta restrita a `engenheiro`/`desenvolvedor` (`podeUsarMotor`), separada por fronteira de servidor. Gera planilhas XLSX (OOXML manual sem biblioteca), PDF (PDF-1.4 manual sem biblioteca) e HTML imprimível, expondo ao diretor apenas o resumo público e a planilha somente leitura da revisão publicada.

### Fluxos principais
1. **Solicitação de orçamento:** Diretor/engenheiro cria ficha (`POST /api/fichas`), preenche wizard de 7 etapas (com autosave otimista por `versao`) e envia (`POST /api/fichas/:id/enviar`) → gera código `AAAA-NNN` atômico, cria `solicitacoes_orcamento` (`aguardando_ciencia`), dispara evento/aviso e sincroniza pasta + `ficha.json` no Google Drive. Obra em andamento (`origem: 'cadastro_manual'`) entra sem gerar solicitação.
2. **Link do cliente (público):** Equipe gera token único em `/cliente/:token` (só SHA-256 no banco). Cliente preenche sem login → grava em `sugestoes_cliente` → equipe revisa campo a campo (ou "Aceitar tudo") para incorporar à ficha.
3. **Ciência e elaboração (Motor):** Engenheiro dá ciência (`POST /api/v1/solicitacoes/:id/ciencia`, confirmando ou contrapropondo prazo) → cria variante(s) → importa/preenche quantitativos (Revit ou manual) → calcula orçamento com tabela de preços versionada, insumos e custo incremental de distância/montagem embutido nos itens → ajusta itens na planilha → aplica na revisão em rascunho → publica `Rev. 00`.
4. **Aprovação, revisão, aceite e desconto:** Diretor abre `#obra/:id/orcamento` (o que grava `visualizada_diretor_em` e trava exclusão da publicação) → baixa planilha com valor (`.xlsx`/`.pdf`/impressa) → pede revisão com motivo (`revisao_pedida`) ou aprova internamente (`aprovada_interna`) → registra aceite do cliente (`aceita_cliente`) e eventual desconto comercial (`descontos_comerciais`). Mudança de item gera nova revisão congelada (`Rev. 01`, `02`...).
5. **Exportação Revit e PDF Resumo:** `GET /api/v1/obras/:fichaId/exportar-json` (contrato v2.0) e `GET /api/v1/obras/:fichaId/resumo.pdf` (planta + corte vetoriais da mesma fonte `desenho.js`).

### Verificação executada nesta auditoria
- `npm run typecheck` (`tsc --noEmit`): **PASSOU sem erros**.
- `npm test` (`vitest run`): **10 arquivos, 143 testes PASSARAM** (em 2,54 s), porém **com erros reais no `stderr`**: `evento/aviso falhou FOREIGN KEY constraint failed` em `test/motor.test.ts` e `test/motor-pacote.test.ts` (engolidos silenciosamente por `try/catch` em `avisos.ts` e mascarados por mock D1 divergente — detalhado no achado **[T-01]**).

---

## Resumo Executivo dos Achados

| Gravidade | Quantidade | Principais riscos |
|---|---:|---|
| **Crítica** | 2 | Sobrescrita silenciosa de dados novos do servidor por estado velho do DOM ao trocar variante/recalcular (**[F-01]**); vazamento de eventos comerciais/negociação no histórico para `encarregado` (**[F-02]**). |
| **Alta** | 13 | Hijack de upload resumível sem checagem de pasta/dono (**[F-03]**); `PUT /motor/tabelas/:id/precos` apaga itens não enviados (**[F-04]**); piso por volume ignora espessura diferente de 12 cm (**[F-05]**); divergência `C*E` no XLSX vs total oficial (**[F-06]**); dupla cobrança de peças se `tipo` tiver espaço/hífen (**[F-07]**); `nova-revisao` colide `numero` com erro 500 (**[F-08]**); FK `motor_quantitativos.revisao_id` quebra exclusão de variante/publicação (**[S-01]**); divergência entre `orcamento_revisoes` e `motor_orcamentos` após `PUT` (**[S-02]**); race condition ao publicar orçamento sem aguardar save (**[F-09]**); engenheiro vê botões de diretor em `revisaoAcoesHTML` (**[F-10]**); anexos da ficha são stub de protótipo (**[B-01]**); escritas críticas sem transação `DB.batch()` e sem checar `changes` (**[S-03]**); `deploy.sh` salva backup de produção fora de `.gitignore` (**[F-11]**). |
| **Média** | 25 | Bugs de sincronização (`cidade` stale após sugestão, `avisos/:id/lido` quebra `atuando_como`, soft-delete de ficha deixa solicitação órfã), falhas de validação/permissão (`arquivos_obra` entre obras, `planilha-valor` sem checar perfil, `ehEngenheiro` inconsistente), erros gramaticais em `valorPorExtenso`, estilos errados no XLSX, violação da regra Não/Sim na revisão de sugestões, bugs no 3D, monolitos gigantes e duplicações críticas. |
| **Baixa** | 20 | Código morto, N+1/redirecionamentos redundantes, vazamento de ObjectURL, headers de segurança ausentes, política de privacidade desatualizada, lacunas de testes. |

---

## 1. Falhas (Bugs, Erros Não Tratados, Cálculos Errados e Segurança)

### [F-01] `atualizarAbaObraPreservando()` sobrescreve dados novos do servidor com valores antigos do DOM
- **Status:** **CONFIRMADO** | **Gravidade:** **Crítica** | **Esforço:** M
- **Arquivo e linha:** `app/public/index.html:1552-1607`, `1690`, `2455`, `2702`, `2793`
- **Evidência:** `recarregarObra()` (L1690) chama `atualizarAbaObraPreservando()`, que captura todos os `input, select, textarea` por `id` ou índice posicional (`idx:${i}:${el.className}`, L1555), substitui `alvo.innerHTML = html` e imediatamente chama `restaurarEdicaoObra(estado)` (L1604).
- **Impacto:** Ao trocar da Variante A para a Variante B (`abrir-variante`), os campos da Variante B (`dist-km`, `dist-peso`, `motor-prazo`, `motor-tabela` e todas as linhas `.res-*`) são **sobrescritos pelos valores da Variante A**. Ao recalcular o orçamento ou restaurar cálculo histórico, os novos valores vindos do servidor são imediatamente apagados pelos valores antigos no DOM.
- **Correção proposta:** Não restaurar valores de inputs após mutações, troca de variante ou recálculo; usar preservação apenas em re-render explícito de fundo e sempre condicionada à mesma chave de contexto (`variante_id` + `calculo_id` + `revisao_id`), nunca por índice posicional.

### [F-02] Vazamento de eventos comerciais para `encarregado` em `GET /obras/:fichaId/historico`
- **Status:** **CONFIRMADO** | **Gravidade:** **Crítica** | **Esforço:** P
- **Arquivo e linha:** `app/src/obras.ts:62-75` + `app/src/orcamento.ts:472-478, 567-573, 603-609, 632-638, 665-671, 709-715`
- **Evidência:** `GET /obras/:fichaId/historico` libera acesso para quem tem `producao.atualizar` (`encarregado`) e executa `SELECT tipo, payload, ator, criado_em FROM eventos WHERE entidade_id IN (ficha.id, solicitacao.id)` sem filtrar `tipo`. Todos os eventos comerciais (`orcamento.revisao_publicada`, `orcamento.revisao_pedida` com o motivo do diretor, `orcamento.aprovado_interno`, `orcamento.aceite_cliente`, `orcamento.desconto`, `cliente.sugestao_recebida`, `arquivo.enviado` em `Comercial`) têm `entidade_id = ficha.id`.
- **Impacto:** Quebra a fronteira de negócio definida no plano (encarregado nunca deve ver negociação comercial, descontos, motivos de revisão de preço ou arquivos comerciais).
- **Correção proposta:** Quando `!u.permissoes.includes('ficha.ver')`, filtrar `eventos` para retornar apenas tipos técnicos/operacionais (e nunca `orcamento.*`, `cliente.*`, nem `arquivo.enviado` de pastas comerciais).

### [F-03] `POST /arquivos/:id/confirmar` não verifica permissão na pasta nem autoria do upload
- **Status:** **CONFIRMADO** | **Gravidade:** **Alta** | **Esforço:** P
- **Arquivo e linha:** `app/src/arquivos.ts:250-261`
- **Evidência:** A rota exige apenas `arquivos.enviar` (que `encarregado` possui) e atualiza `UPDATE arquivos_obra SET drive_id = ?, status = 'pronto' WHERE id = ? AND status = 'pendente_upload'`, sem verificar `podeAcessarArquivo(u, a.pasta, a.tipo_documento)` nem `enviado_por === u.email`.
- **Impacto:** Qualquer usuário com `arquivos.enviar` pode confirmar um upload pendente de outra pasta (inclusive `Comercial` ou `planilha_orcamento`) apontando um `drive_id` arbitrário do Google Drive do engenheiro — que depois pode ser baixado via `/arquivos/:id/baixar` por quem tiver permissão naquela pasta. Além disso, a rota não dispara `registrarEvento` (diferente do upload comum).
- **Correção proposta:** Carregar o registro `arquivos_obra`, validar `podeAcessarArquivo(u, a.pasta, a.tipo_documento)` e `a.enviado_por === u.email`, e disparar `registrarEvento` ao confirmar.

### [F-04] `PUT /motor/tabelas/:id/precos` apaga itens omitidos no payload
- **Status:** **CONFIRMADO** | **Gravidade:** **Alta** | **Esforço:** P
- **Arquivo e linha:** `app/src/motor.ts:140-168`
- **Evidência:** `novos` coleta apenas itens enviados em `corpo.precos`. Na L161 (`for (const p of novos.length ? novos : [...atuais.values()])`), enviar um payload parcial (ex.: atualizar 2 preços) cria a nova versão da tabela **apenas com esses 2 itens**, descartando os outros 16.
- **Impacto:** Corrupção silenciosa da tabela ativa de preços; cálculos passam a falhar com "Código não está na tabela".
- **Correção proposta:** Mesclar `novos` sobre o mapa `atuais` por `codigo` antes de gravar a nova versão.

### [F-05] Cálculo de piso por volume/espessura anula a diferença de espessura
- **Status:** **CONFIRMADO** | **Gravidade:** **Alta** | **Esforço:** P
- **Arquivo e linha:** `app/src/motor-calculo.ts:730-742`
- **Evidência:** O comentário afirma *"derivado do preço por m² na espessura de referência da tabela (12 cm)"*, mas a fórmula faz `total = Math.round((q.piso.volume_m3 / pisoEspessura) * precoM2)`. Como `volume_m3 = area * pisoEspessura`, o fator `pisoEspessura` se cancela: um piso de 100 m² com 20 cm (20 m³) custa o mesmo que um piso de 12 cm (12 m³)!
- **Impacto:** Subprecificação relevante em pisos industriais mais espessos que 12 cm (ou superprecificação em pisos mais finos).
- **Correção proposta:** Usar a constante de referência `0.12` na conversão (`(q.piso.volume_m3 / 0.12) * precoM2`) ao derivar preço por m³ da tabela padrão de 12 cm.

### [F-06] Total calculado pela fórmula `C*E` no Excel diverge do total oficial (PDF / HTML / revisão)
- **Status:** **CONFIRMADO** | **Gravidade:** **Alta** | **Esforço:** M
- **Arquivo e linha:** `app/src/motor-planilha.ts:451-452, 473-478`; `app/src/motor-calculo.ts:709-710, 742-747, 1218-1224`
- **Evidência:** `embutirAcrescimoSimplificado` calcula `total` exato com rateio e arredonda `preco_unit_centavos = Math.round(total / qtd)`. No XLSX (L452), grava `<f>C{r}*E{r}</f><v>{total/100}</v>`. Ao abrir no Excel/LibreOffice, `C*E` recalcula com o unitário arredondado (ex.: `800 * 301,54 = 241.232,00` vs `241.234,56`), divergindo do `valorPorExtenso`, do PDF e do valor da revisão congelada.
- **Impacto:** Diferença de reais entre a planilha Excel e o PDF/valor por extenso enviados ao cliente.
- **Correção proposta:** Garantir no motor que `total_centavos = Math.round(qtd_arredondada * preco_unit_centavos)` (ajustando o rateio para múltiplos exatos da unidade ou absorvendo o resíduo no unitário), para que `qtd × unit = total` feche ao centavo em todos os formatos.

### [F-07] Divergência na normalização de `peca.tipo` pode cobrar pilares/tesouras/terças em dobro
- **Status:** **CONFIRMADO** | **Gravidade:** **Alta** | **Esforço:** P
- **Arquivo e linha:** `app/src/motor-calculo.ts:465-466` vs `817-822, 840-845`
- **Evidência:** `conferirQuantitativos` converte espaços/hífens para `_` (`replace(/[^a-z0-9]+/g, '_')`), mas `calcularOrcamentoMotor` (`tipoNorm`, L817) não converte. Se `peca.tipo` vier como `"Pilar Lateral"` ou `"pilar-lateral"`, não casa com `INCLUIDAS['pilar_lateral']` e é somado como peça adicional.
- **Impacto:** Cobrança duplicada de peças já cobertas pelos índices por m².
- **Correção proposta:** Usar uma única função `normalizarTipoPeca` em todo `motor-calculo.ts`.

### [F-08] `POST /orcamento/revisoes/:id/nova-revisao` gera colisão de `UNIQUE (variante_id, numero)`
- **Status:** **CONFIRMADO** | **Gravidade:** **Alta** | **Esforço:** P
- **Arquivo e linha:** `app/src/orcamento.ts:691`
- **Evidência:** Calcula `const numero = revisao.numero + 1;` em vez de `MAX(numero) + 1` (diferente da L372-380). Se a variante tem Rev. 00 e Rev. 01 e o usuário gera nova revisão a partir da Rev. 00, tenta inserir `numero = 1` e estoura erro 500 de constraint.
- **Impacto:** Falha 500 ao ramificar nova revisão a partir de revisão anterior.
- **Correção proposta:** Consultar `SELECT MAX(numero) FROM orcamento_revisoes WHERE variante_id = ?` e somar 1.

### [F-09] Race condition ao publicar orçamento (`motor-publicar-confirmar` não aguarda save em voo)
- **Status:** **CONFIRMADO** | **Gravidade:** **Alta** | **Esforço:** P
- **Arquivo e linha:** `app/public/index.html:2356-2373, 2686`
- **Evidência:** Se `ORC_SALVANDO === true`, `salvarItensOrc()` apenas reagenda e retorna imediatamente; `motor-publicar-confirmar` (L2686) chama `await salvarItensOrc()` em vez de `await aguardarSalvarOrc()`, prosseguindo logo para `aplicar-revisao` e `publicar`.
- **Impacto:** Revisão pode ser publicada e congelada sem as últimas edições do engenheiro.
- **Correção proposta:** Substituir `await salvarItensOrc()` por `await aguardarSalvarOrc()` na L2686.

### [F-10] Engenheiro vê botões exclusivos de Diretor em `motorCardHTML` + ações sem checagem de permissão
- **Status:** **CONFIRMADO** | **Gravidade:** **Alta** | **Esforço:** P
- **Arquivo e linha:** `app/public/index.html:2279, 1976-1989`
- **Evidência:** L2279 chama `revisaoAcoesHTML(varianteSel, true, true)` com `diretor = true` hardcoded, expondo "Pedir revisão" e "Aprovar internamente" para o engenheiro. E L1981–1988 renderizam "Registrar aceite" e "Registrar desconto" sem `temPerm(...)`.
- **Impacto:** Interface confusa e erros 403 ao clicar em botões que não pertencem ao perfil.
- **Correção proposta:** Passar `USER.perfil==='diretor'||USER.perfil==='desenvolvedor'` e proteger cada botão com `temPerm(...)`.

### [F-11] `deploy.sh` exporta backup de produção para pasta não ignorada no `.gitignore`
- **Status:** **CONFIRMADO** | **Gravidade:** **Alta** | **Esforço:** P
- **Arquivo e linha:** `app/scripts/deploy.sh:12-14` e ausência de `.gitignore` na raiz (só existe `app/.gitignore`)
- **Evidência:** `deploy.sh` cria `../backup-pre-deploy/backup-YYYY-MM-DD-HHMM.sql` contendo todos os dados de produção (incluindo CPFs/CNPJs e `drive_config` cifrado). Não existe `.gitignore` na raiz ignorando `backup-pre-deploy/`.
- **Impacto:** Alto risco de vazamento de dados de clientes e tokens no GitHub caso alguém rode `git add .` após um deploy (violando a regra de `README.md:19`).
- **Correção proposta:** Criar `.gitignore` na raiz contendo `backup-pre-deploy/` e `*.sql` temporários, ou gravar backups em `/tmp` / diretório fora do repositório.

### [F-12] `PUT /motor/tabelas/:id/precos` permite editar tabela arquivada; `/restaurar` arquiva todas as regiões
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/src/motor.ts:108, 128-169`
- **Evidência:** `/restaurar` arquiva `WHERE status = 'ativa'` (todas as tabelas, mesmo de outras regiões/anos). `PUT /precos` usa `tabela.versao + 1` sem checar se está arquivada e arquiva apenas `WHERE id = tabela.id`, podendo criar duas tabelas ativas ou versões duplicadas.
- **Impacto:** Perda de rastreabilidade de versões e desativação involuntária de tabelas regionais.
- **Correção proposta:** Usar `MAX(versao) + 1`, bloquear `PUT` em tabela arquivada e definir regra única de unicidade (1 ativa global ou 1 por região/ano).

### [F-13] Checagem inconsistente de perfil em `planilha-valor.{xlsx,pdf}`, `orcamento` e rotas de elaboração
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/src/motor.ts:1003, 1023` (vs `1045-1046, 1075-1076`); `app/src/orcamento.ts:194, 276, 365, 401, 443, 676` (vs `308, 345, 487`)
- **Evidência:** `planilha-valor.xlsx`/`.pdf` e `GET /orcamento` checam só `ficha.ver`, enquanto `planilha-impressa` e `planilha-diretor` exigem também `perfil` em `['diretor', 'engenheiro', 'desenvolvedor']`. Em `orcamento.ts`, apenas 3 das 8 rotas de elaboração checam `ehEngenheiro(u)`.
- **Impacto:** Comportamento inconsistente e risco de exposição de valores se `ficha.ver` for concedida a outro perfil.
- **Correção proposta:** Padronizar checagem de perfil/permissão dedicada (`orcamento.ver`) em todas as rotas de orçamento e planilhas.

### [F-14] `registrarVisualizacaoDiretor` marca visualização mesmo quando a rota retorna 404
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/src/motor.ts:1007-1009, 1027-1029, 1052-1054`
- **Evidência:** `await registrarVisualizacaoDiretor(...)` roda ANTES de `const orc = await orcamentoDaRevisao(...)`. Se não houver cálculo do motor (`!orc`), devolve 404 mas já travou a exclusão da publicação no banco.
- **Impacto:** Engenheiro fica impedido de excluir publicação mesmo quando o diretor recebeu erro 404 e nada visualizou.
- **Correção proposta:** Mover `registrarVisualizacaoDiretor` para depois da validação de `orc` e `cab`.

### [F-15] `PUT /orcamento/revisoes/:id` permite anexar `arquivos_obra` de outra obra; `/quantitativos` e `/calcular` não validam `variante_id`/`revisao_id`
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/src/orcamento.ts:422-430`; `app/src/motor.ts:431-432, 602-603`
- **Evidência:** Consulta em `arquivos_obra` não filtra `AND ficha_id = ?`. Em `motor.ts`, `variante_id` e `revisao_id` do payload são inseridos sem checar pertencimento à obra `ficha.id`.
- **Impacto:** Vínculo cruzado indevido entre obras distintas ou erro 500 de FK.
- **Correção proposta:** Validar `ficha_id` de todos os IDs referenciados antes de persistir.

### [F-16] `PUT /motor/orcamentos/:id/itens` sobrescreve `memoria`/`faixa` de peças/portões com mesmo `codigo`
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/src/motor.ts:718, 741, 756-759`
- **Evidência:** `const porCodigo = new Map(existentes.map((i) => [i.codigo, i]))`. Como várias peças adicionais usam `codigo: 'peca_m3'` e vários portões usam `codigo: 'porta_un'`, apenas a última linha de cada código sobrevive no `Map`.
- **Impacto:** Ao editar a planilha do motor, peças/portões perdem sua memória original e herdam a memória do último item.
- **Correção proposta:** Indexar por chave composta (`${codigo}::${descricao}` ou ID único de linha).

### [F-17] `normalizarComposicao` sobrescreve edições manuais da descrição do fechamento
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/src/motor-calculo.ts:567`; `app/src/motor.ts:786`
- **Evidência:** `if (ehFechamento(i)) return { ...i, secao: 'FECHAMENTOS', descricao: DESCRICAO_FECHAMENTO };` sobrescreve qualquer texto customizado pelo engenheiro no item de fechamento.
- **Impacto:** Edições manuais do engenheiro na descrição do fechamento desaparecem silenciosamente ao salvar.
- **Correção proposta:** Só substituir quando o texto bater com o padrão legado incorreto (`/alvenaria ou telha/i`) ou estiver vazio.

### [F-18] Aviso falso "Peso manual difere do anteprojeto" causado pela soma do peso da telha
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/src/motor.ts:565-572`; `app/src/motor-calculo.ts:1125-1128`
- **Evidência:** `motor.ts:566` soma `pesoTelhaT` em `entradaComTelha.pesoPecasT` e compara com `pesoPecasToneladas(quantitativos)` (sem telha). Se a telha passar de 10% do peso das peças, dispara aviso falso de divergência de peso manual e o memorial (L1294) imprime a soma como "peso das peças".
- **Impacto:** Alerta falso recorrente em galpões leves/grandes e rótulo impreciso no memorial.
- **Correção proposta:** Passar `pesoTelhaEstimadoT` em parâmetro separado para `calcularDistancia`.

### [F-19] Erros gramaticais em `valorPorExtenso` na proposta oficial do cliente
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/src/motor-planilha.ts:133-160`
- **Evidência:** Para `R$ 1.000.000,00` gera `"Um milhão reais."` (falta `"de"`); para `R$ 1.200,00` gera `"Mil, duzentos reais."` (falta `"e"` em centena exata); para `R$ 1.002.050,00` coloca `"e"` entre todos os grupos.
- **Impacto:** Erros de português no documento comercial oficial (PDF, Excel, HTML).
- **Correção proposta:** Corrigir regras de `"de reais"` (múltiplos exatos de milhão/bilhão) e junção `" e "` apenas antes do último grupo quando `< 100` ou múltiplo de 100.

### [F-20] Estilos errados (`s: 7` e `s: 8` de moeda) aplicados a títulos e textos no XLSX
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/src/motor-planilha.ts:354-355, 392-394, 403-404, 463, 488, 503`
- **Evidência:** Em `STYLES_XML`, `s=7` e `s=8` são estilos de moeda (`numFmtId="164"`) com borda inferior, mas foram usados em `cab.cliente`, `'Galpão pré-moldado'`, `'Resumo dos valores'`, rodapé e dados da empresa (confusão com `fontId="7"` e `fontId="8"`). Além disso, na L477, se `itens` estiver vazio, gera fórmula invertida `SUM(F15:F14)`.
- **Impacto:** Formatação visual quebrada no Excel.
- **Correção proposta:** Criar `xf` específicos para os títulos (`fontId="7"`) e legendas (`fontId="8"`) sem `numFmtId`/borda, e proteger `SUM` para lista vazia.

### [F-21] `JSON.parse` sem `try/catch` em 20+ pontos de `motor.ts` + falta de `try/catch` no callback do Drive
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/src/motor.ts:185, 194, 214, 239, 248, 268, 446-448, 479, 634-636, 649, 676-678, 717, 827, 837, 899-901, 907, 910, 944, 958, 974, 1012, 1032, 1057, 1099`; `app/src/drive-rotas.ts:18-35`
- **Evidência:** Qualquer JSON corrompido no D1 derruba rotas inteiras com HTTP 500; em `drive-rotas.ts`, erro na troca de código OAuth ou `ENC_KEY` inválida devolve 500 sem tratamento.
- **Impacto:** Indisponibilidade de listagens por um único registro malformado e tela de erro crua no OAuth do Drive.
- **Correção proposta:** Criar `parseJsonSeguro(raw, fallback)` e envolver o callback OAuth em `try/catch` com resposta clara.

### [F-22] Bugs geométricos na prévia 3D (`desenho3d.js` e `previa.js`) e crash potencial em `mostrarObra()`
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/public/previa/desenho3d.js:197-201, 227, 230`; `app/public/previa/previa.js:22`; `app/public/index.html:1680`
- **Evidência:** (1) Em galpões geminados assimétricos, `vigaTrans` e mezanino usam `v * vao` em vez de `eixosN[v]`; (2) vigas baldrame são desenhadas sempre, ignorando `r.baldrame.marcado`/`onde`; (3) `previa.js:22` colapsa calhas dos 4 lados em um único booleano; (4) `index.html:1680` chama `LN[l].toLowerCase()` sem fallback se `l` for desconhecido; (5) `desenho3d.js:95` interpola `t.txt` sem escape (**SUSPEITA** de XSS caso receba texto dinâmico no futuro).
- **Impacto:** Prévia 3D diverge da ficha e da planta 2D; risco de erro JS em tela da obra.
- **Correção proposta:** Usar `eixosN`, respeitar `r.baldrame` e calhas por lado, adicionar fallback `(LN[l]||l)` e escapar texto em `svg3d()`.

### [F-23] `POST /orcamento/revisoes/:id/publicar` não valida `area_m2` nem `prazo_dias`
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/src/orcamento.ts:449-451`
- **Evidência:** A mensagem exige valor, área, prazo e resumo, mas o `if` checa só `!revisao.valor_centavos || !revisao.resumo.trim()`.
- **Impacto:** Permite publicar revisão sem área ou prazo.
- **Correção proposta:** Incluir `|| !revisao.area_m2 || !revisao.prazo_dias`.

### [F-24] Violação da regra de interface "Não à esquerda, Sim à direita" (`AGENTS.md`)
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/public/index.html:1730-1731`
- **Evidência:** Na revisão de sugestões do cliente, o botão `Aceitar` está à **esquerda** e `Recusar` à **direita** (contrariando a decisão de Theophanes de 16/12/2026).
- **Impacto:** Quebra consistência obrigatória de UI e aumenta risco de aceite acidental.
- **Correção proposta:** Inverter: `Recusar` à esquerda, `Aceitar` à direita.

### [F-25] `resumo-pdf.ts` trunca `observacoes` em 44 caracteres, usa fuso UTC e `motor.ts:847` usa UTC na validade
- **Status:** **CONFIRMADO** | **Gravidade:** **Baixa** | **Esforço:** P
- **Arquivo e linha:** `app/src/resumo-pdf.ts:327, 379, 452`; `app/src/motor.ts:847`; `app/src/motor-planilha.ts:203-206`
- **Evidência:** `resumo-pdf.ts:327` corta `observacoes` em 110 chars, mas L379 corta TODOS os valores em 44 chars. `resumo-pdf.ts:452` e `motor.ts:847` usam `.toLocaleDateString('pt-BR')` em UTC (Workers), divergindo em 1 dia entre 21h e 23h59 BRT da data de `motor-planilha.ts:98` (UTC-3). Em `motor-planilha.ts:204`, data inválida causa `RangeError`.
- **Impacto:** Observações cortadas no PDF resumo; datas divergentes à noite; possível erro 500 com data inválida.
- **Correção proposta:** Centralizar formatação de data em `America/Sao_Paulo`, quebrar linha nas observações do PDF e validar `Invalid Date` em `validadeDataBR`.

### [F-26] `arquivos.ts` serve `Content-Type` do usuário sem `nosniff`; `app/public/_headers` sem headers de segurança; `privacidade.html` desatualizada
- **Status:** **CONFIRMADO** | **Gravidade:** **Baixa** | **Esforço:** P
- **Arquivo e linha:** `app/src/arquivos.ts:274-277`; `app/public/_headers:1-18`; `app/public/privacidade.html:6`
- **Evidência:** Download de arquivo não envia `X-Content-Type-Options: nosniff`; `_headers` não define `X-Frame-Options`, `Referrer-Policy`, `nosniff` nem `CSP`; `privacidade.html` omite tratamento de CPF/CNPJ, telefone e e-mail coletados na ficha e em `/cliente/:token`.
- **Impacto:** Menor endurecimento contra clickjacking/MIME sniffing e lacuna de transparência LGPD.
- **Correção proposta:** Adicionar headers de segurança em `_headers` e no download de arquivos; atualizar `privacidade.html`.

### [F-27] Pequenas falhas pontuais (simulador diretor, `cabecalhoDaObra`, `quantidade` arredondada, curvas `Q` no PDF, `ObjectURL`, `Formula Injection`)
- **Status:** **CONFIRMADO** (exceto Formula Injection: **SUSPEITA**) | **Gravidade:** **Baixa** | **Esforço:** P
- **Arquivo e linha:**
  - `app/public/index.html:1916-1931`: simulador do diretor aceita desconto > 100% (gera valor negativo) e tem `.replace('R$ ','R$ ')` inútil.
  - `app/src/motor.ts:667`: `cliente ?? ficha.cliente` falha se `cliente` for string vazia `""`.
  - `app/src/motor.ts:742-755` e `motor-calculo.ts:648-650`: `quantidade` arredondada depois do cálculo de `total_centavos`, e `secao` vazia `""` é aceita.
  - `app/src/motor-planilha.ts:600`: curvas quadráticas `Q` da logo aproximadas com operador cúbico `v` (enquanto `resumo-pdf.ts:208-210` converte exatamente).
  - `app/public/index.html:1280, 1292, 1299, 1627`: `URL.createObjectURL` sem `revokeObjectURL`.
  - `app/src/motor-planilha.ts:514`: (**SUSPEITA**) strings livres iniciadas com `=`, `+`, `-`, `@` gravadas em `inlineStr` sem prefixo de neutralização (seguro no Excel nativo, risco residual em conversores).

---

## 2. Organização (Arquivos Gigantes, Responsabilidades Misturadas, Nomes Confusos)

### [O-01] Monolito único de 3.108 linhas em `app/public/index.html` com CSS conflitante
- **Status:** **CONFIRMADO** | **Gravidade:** **Alta** | **Esforço:** G
- **Arquivo e linha:** `app/public/index.html:1-3108` (CSS L12–601 com dois temas sobrepostos: tema azul/Barlow + dark mode quebrado em L13–201 vs tema Renovar em L202–525; JS L608–3107 com estado global mutável e 2 blocos distintos de `app.addEventListener('click')` em L1322 e L2538).
- **Impacto:** Altíssimo risco de regressão, conflitos de merge (exatamente o problema citado em `AGENTS.md`), impossibilidade de testar o front isoladamente e dark mode visualmente quebrado no SO escuro.
- **Correção proposta:** Extrair CSS consolidado para `app/public/css/app.css` e dividir o JS em módulos ES nativos (`app/public/js/api.js`, `ficha.js`, `obra.js`, `orcamento.js`, `planilha-diretor.js`, `orcamentos-admin.js`, `nav.js`).

### [O-02] Três monolitos no backend do motor (> 3.450 linhas em 3 arquivos)
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** G
- **Arquivo e linha:** `app/src/motor-calculo.ts` (1.304 linhas), `app/src/motor.ts` (1.170 linhas, 36 rotas e 2 roteadores), `app/src/motor-planilha.ts` (982 linhas misturando ZIP/OOXML, PDF/SVG e HTML/CSS).
- **Impacto:** Dificulta manutenção, revisão de PRs e testes direcionados.
- **Correção proposta:** Separar por responsabilidade (`motor-tabelas.ts`, `motor-insumos.ts`, `motor-distancia.ts`, `planilha-xlsx.ts`, `planilha-pdf.ts`, `planilha-html.ts`, `planilha-diretor.ts`).

### [O-03] Uso disseminado de `any` em `motor.ts` e CRUD incompleto de `motor_composicoes`
- **Status:** **CONFIRMADO** | **Gravidade:** **Baixa** | **Esforço:** P
- **Arquivo e linha:** `app/src/motor.ts:175-176, 193, 200, 221, 247, 254, 275, 302, 333, 343, 349-397, 507, 516, 619, 631, 772, 827`
- **Evidência:** >20 anotações `any` anulando `strict: true` do TypeScript; `motor_composicoes` só tem `GET` e `POST` (sem `PUT`/`DELETE`).
- **Impacto:** Erros de contrato/coluna só aparecem em runtime; composições criadas não podem ser editadas ou arquivadas pela API.
- **Correção proposta:** Definir interfaces para todas as linhas D1 e adicionar `PUT`/`DELETE` de composições.

### [O-04] Inconsistência de contratos: `insumos_snapshot` retornado como string JSON crua; `buildJSON()` com `versao: '0.4'`
- **Status:** **CONFIRMADO** | **Gravidade:** **Baixa** | **Esforço:** P
- **Arquivo e linha:** `app/src/motor.ts:633-637`; `app/public/index.html:1193`
- **Evidência:** `GET /obras/:fichaId/motor/orcamentos` faz `JSON.parse` em 5 colunas JSON mas esquece `insumos_snapshot`. `buildJSON()` envia `versao: '0.4'` enquanto a UI e `contrato.ts` falam em contrato `2.0`.
- **Impacto:** Confusão para consumidores da API (e agente de IA).
- **Correção proposta:** Parsear `insumos_snapshot` no endpoint e documentar/alinhar a versão do `ficha.json` salvo no Drive.

---

## 3. Reaproveitamento (Lógica, Componentes e Cálculos Duplicados)

| ID | O que está duplicado | Arquivos e linhas | Gravidade | Esforço |
|---|---|---|---:|---:|
| **[R-01]** | Motor próprio de geração PDF-1.4 (`winAnsi`, `escPdf`, parser SVG→PDF, xref, WinAnsi bytes) implementado **2 vezes** com divergência nas curvas `Q` | `app/src/resumo-pdf.ts:30-252, 455-481` vs `app/src/motor-planilha.ts:562-641, 799-825` | **Média** | M |
| **[R-02]** | Regra `ladosPendentes` replicada **3 vezes** | `app/src/obra-base.ts:65-73`, `app/src/fichas.ts:252-262`, `app/src/resumo-pdf.ts:276-280` | **Média** | P |
| **[R-03]** | `semMensagemFreteEmbutido` vs `semMensagemFrete` duplicadas e **divergentes** (uma limpa 2 regexes, outra só 1) | `app/src/orcamento.ts:165-170` vs `app/src/motor-planilha.ts:84-89` | **Média** | P |
| **[R-04]** | 3 funções de normalização de texto no mesmo arquivo (causa do bug **[F-07]**) + `codigoBaseItem`/`codigoBaseRateio` idênticas | `app/src/motor-calculo.ts:465-466, 540-543, 817, 1192-1193` | **Média** | P |
| **[R-05]** | Formatadores (`esc`, `brl`, `numBR`, `reais`, `fmt`, `UN`), downloads de Blob (5 versões) e `<header class="top">` (3 versões) duplicados no frontend | `app/public/index.html:732-733, 1278-1299, 1517, 1623, 1650, 1835-1837, 2057-2059, 2078, 2378-2379, 2477, 2560, 2941, 2958-2959` | **Média** | M |
| **[R-06]** | Agrupamento por seção repetido em 6 pontos + 6 rotas de planilha quase idênticas + versionamento insumos/textos duplicado + upsert de catálogo divergente | `app/src/motor-calculo.ts:909, 943`; `app/src/motor.ts:180-286, 513-533, 576, 763-782, 838, 939-1061, 1104`; `app/src/motor-planilha.ts:178` | **Baixa** | M |
| **[R-07]** | Tabela oficial Eunápolis 2025 duplicada em TS e SQL + logos SVG duplicadas em `public/logo/`, `resumo-pdf.ts` e `logo-renovar.ts` | `app/src/motor-calculo.ts:86-107` vs `app/scripts/seed-tabela-oficial-eunapolis-2025.sql`; `app/src/resumo-pdf.ts:13`, `app/src/logo-renovar.ts:4` | **Baixa** | P |
| **[R-08]** | Mock SQLite do D1 duplicado em 3 arquivos de teste com bug em 2 deles (`last_row_id: 0`) | `app/test/e1.test.ts:284-287` vs `app/test/motor.test.ts:350-352` e `app/test/motor-pacote.test.ts:241-243` | **Baixa** | P |
| **[R-09]** | `planSVG()` no wizard duplica desenho de planta de `desenho.js` (sem suportar geminado) + `carregar()` em `fichas.ts` duplica `carregarFicha()` de `obra-base.ts` | `app/public/index.html:1148-1181`; `app/src/fichas.ts:111-113` vs `app/src/obra-base.ts:43-46` | **Baixa** | P |

---

## 4. Sincronização (Divergências Front/Back/Banco, Estado Desatualizado, Condições de Corrida)

### [S-01] Excluir variante ou publicação falha por FK em `motor_quantitativos.revisao_id`
- **Status:** **CONFIRMADO** | **Gravidade:** **Alta** | **Esforço:** P
- **Arquivo e linha:** `app/src/orcamento.ts:325-336, 503-521`; `app/migrations/0009_motor_orcamento.sql:45`
- **Evidência:** `motor_quantitativos.revisao_id` referencia `orcamento_revisoes(id)`. Ao excluir variante (L334) só zera `variante_id`; ao excluir publicação (L503-513) não zera `revisao_id`, e o `.catch` engole o erro de FK.
- **Impacto:** Exclusão de variante ou de publicação não vista pelo diretor falha sempre que existir quantitativo vinculado àquela revisão.
- **Correção proposta:** Executar `UPDATE motor_quantitativos SET revisao_id = NULL WHERE revisao_id = ?` antes do `DELETE FROM orcamento_revisoes`, dentro do `DB.batch()`.

### [S-02] Divergência entre `orcamento_revisoes` e `motor_orcamentos` se rascunho for editado após `aplicar-revisao`
- **Status:** **CONFIRMADO** | **Gravidade:** **Alta** | **Esforço:** M
- **Arquivo e linha:** `app/src/orcamento.ts:401-439`; `app/src/motor.ts:1001-1061, 1100-1101`
- **Evidência:** `PUT /orcamento/revisoes/:id` permite alterar `valor_centavos`, `area_m2`, `prazo_dias` e `condicoes` depois do `aplicar-revisao`, mas os downloads `.xlsx`/`.pdf`/impressa leem tudo de `motor_orcamentos` (e `planilha-diretor` mistura `total_centavos` da revisão com `itens` do motor).
- **Impacto:** Planilha entregue ao diretor/cliente pode apresentar valor/prazo diferentes dos registrados na revisão publicada.
- **Correção proposta:** Bloquear edição manual de valor/área/prazo na revisão quando há cálculo do motor aplicado, e priorizar campos da revisão em `cabecalhoDaObra`.

### [S-03] Escritas múltiplas sem `DB.batch()` e sem checar `meta.changes` (corridas em mutações críticas)
- **Status:** **CONFIRMADO** | **Gravidade:** **Alta** | **Esforço:** M
- **Arquivo e linha:** `app/src/motor.ts:73-82, 108-119, 158-169, 377-394, 851-857`; `app/src/orcamento.ts:464-471, 560-566, 588-602, 624-631, 694-708`; `app/src/cliente.ts:231-273`; `app/src/v1.ts:27-45`
- **Evidência:** Criação/restauração de tabela (20 queries), `aplicar-revisao`, `aprovar-interna` (4 UPDATEs), `pedir-revisao`, `aceite-cliente`, `nova-revisao`, `sugestoes/:id/campos/:campo` e `comIdempotencia` rodam sem transação `batch()` e sem checagem atômica de `changes === 0` (ou trava otimista `versao`).
- **Impacto:** Duplo clique ou requisições simultâneas deixam banco inconsistente, duplicam eventos/avisos ou sobrescrevem edições concorrentes na ficha.
- **Correção proposta:** Agrupar mutações relacionadas em `env.DB.batch()`, checar `meta.changes === 0` retornando 409, e usar `WHERE versao = ?` ao atualizar `fichas` na revisão de sugestões.

### [S-04] Aceitar sugestão de `cidade` do cliente atualiza JSON mas deixa `fichas.cidade` desatualizada
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/src/cliente.ts:255-261, 293-304`
- **Evidência:** Ao aceitar sugestão, atualiza a coluna desnormalizada `fichas.cliente` se `campo === 'nome'`, mas **nunca atualiza `fichas.cidade`** quando `campo === 'cidade'`.
- **Impacto:** Listagem de obras, pasta no Google Drive, solicitações e cabeçalho da planilha do motor continuam exibindo a cidade antiga.
- **Correção proposta:** Atualizar `cidade = ?` junto com `dados` e `cliente` quando `campo === 'cidade'`.

### [S-05] Soft-delete de ficha deixa `solicitacoes_orcamento` órfã na listagem
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/src/fichas.ts:286-304`; `app/src/solicitacoes.ts:165-179`
- **Evidência:** `DELETE /fichas/:id` marca `fichas.excluida_em`, mas `GET /api/v1/solicitacoes` faz `LEFT JOIN fichas f ON f.id = s.ficha_id WHERE s.origem = 'solicitacao'` sem filtrar `AND (f.id IS NULL OR f.excluida_em IS NULL)`.
- **Impacto:** Solicitações de fichas excluídas continuam aparecendo como pendentes na fila.
- **Correção proposta:** Filtrar fichas excluídas no `GET /solicitacoes` e opcionalmente cancelar a solicitação pendente ao excluir a ficha.

### [S-06] `POST /api/v1/avisos/:id/lido` ignora `atuando_como` (quebra modo desenvolvedor)
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/src/v1.ts:179-187` (vs `162-169` e `191-198`)
- **Evidência:** `GET /avisos` e `GET /avisos/:id/whatsapp` filtram por `d.perfil = u.atuando_como`, mas `POST /avisos/:id/lido` filtra apenas `destinatario_email = u.email`.
- **Impacto:** Desenvolvedor atuando como diretor/engenheiro vê os avisos da função, mas ao clicar em "Lido" recebe 404 (silenciado pelo `.catch(()=>null)` no front).
- **Correção proposta:** Suportar `u.atuando_como` no `UPDATE` de `avisos/:id/lido`.

### [S-07] Corrida em versionamento (`versao + 1`) de `motor_insumos` e `motor_textos` + `pagehide` concorrente com `gravar()`
- **Status:** **CONFIRMADO** | **Gravidade:** **Baixa** | **Esforço:** P
- **Arquivo e linha:** `app/migrations/0010_motor_distancia_textos.sql:6-24`; `app/src/motor.ts:203-283`; `app/public/index.html:1452-1470, 1546`
- **Evidência:** `motor_insumos` e `motor_textos` não têm `UNIQUE (versao)`. No front, `pagehide` dispara `PUT /api/fichas/:id` mesmo quando `GRAVANDO === true`, causando 409 espúrio.
- **Impacto:** Possível duplicação de versão em edições simultâneas; conflitos 409 ao fechar aba durante autosave.
- **Correção proposta:** Adicionar `UNIQUE (versao)` via migration e checar `!GRAVANDO` no `pagehide`.

---

## 5. Páginas e Rotas (Obsoletas, Órfãs, Duplicadas, Sem Sentido ou Incompletas)

| ID | Rota / Página | Situação | Evidência (arquivo:linha) | Gravidade | Esforço |
|---|---|---|---|---:|---:|
| **[P-01]** | `/api/fichas/*` (legada) vs `/api/v1/fichas/*` | **Duplicada** — o frontend ainda usa `/api/fichas` (L1401–1546), enquanto a API v1 expõe `/api/v1/fichas` | `app/src/index.ts:98, 107`; `app/public/index.html:1401-1546` | Média | P |
| **[P-02]** | `/api/me` vs `/api/v1/me` | **Duplicada** — frontend chama `/api/me`, não `/api/v1/me` | `app/src/index.ts:95`; `app/src/v1.ts:50`; `app/public/index.html:1318, 3102` | Baixa | P |
| **[P-03]** | `GET/POST /api/v1/pedidos-permissao*`, `GET /api/v1/permissoes`, `GET /api/v1/exportacao*`, `PUT /api/v1/motor/itens-especiais/:id`, `GET /api/v1/motor/textos/historico` | **Órfãs no frontend** — implementadas e testadas no backend, sem nenhuma tela/botão em `index.html` (embora úteis para agente de IA/API) | `app/src/v1.ts:68-156, 224-247`; `app/src/motor.ts:244, 323` | Média | M |
| **[P-04]** | `/cliente/:token` com `etapa === 'contrato'` | **Incompleta** — `POST /links-cliente` aceita `etapa: 'contrato'`, mas `GET /cliente/:token` ignora `link.etapa` e renderiza o formulário de **orçamento** | `app/src/cliente.ts:170, 351-397` | Média | M |
| **[P-05]** | `#obra/:id/{contrato,projetos,fabricacao,montagem}` e 6 itens `data-soon` na nav | **Incompletas ("em breve")** — previstas para E2–E5 no plano, mas "Início" e "Obras e solicitações" na nav são **duplicadas** (ambas `data-act="lista"`) | `app/public/index.html:1590, 3082-3088` | Baixa | P |
| **[P-06]** | `prototipo/index.html` | **Obsoleta** — protótipo antigo de 627 linhas sem nenhuma referência no repositório | `prototipo/index.html:1-627` | Baixa | P |
| **[P-07]** | `fichas.status = 'completada'` | **Estado órfão** — validado no SQL e bloqueado para diretor em `fichas.ts:126`, mas nenhuma rota jamais grava `'completada'` | `app/src/fichas.ts:15, 126`; `app/migrations/0005_fundacao.sql:20` | Baixa | P |

---

## 6. Botões e Formulários (Rastreamento Clique → Banco → Retorno)

### [B-01] Anexos da etapa 5 da ficha (`s4()`) são stub de protótipo em produção
- **Status:** **CONFIRMADO** | **Gravidade:** **Alta** | **Esforço:** M
- **Arquivo e linha:** `app/public/index.html:1013-1020, 1321`
- **Evidência:** Os 4 inputs de arquivo (`Foto`, `Croqui`, `Áudio`, `Arquivo`) apenas inserem `{tipo, nome}` no JSON `S.anexos` e exibem o aviso *"Neste protótipo os arquivos não são enviados, só os nomes ficam na lista."* Nenhum upload é feito.
- **Impacto:** Usuário anexa fotos/croquis achando que serão entregues ao engenheiro, mas os arquivos nunca saem do dispositivo.
- **Correção proposta:** Conectar ao `subirArquivo()` real da aba Arquivos ou remover o bloco e orientar o envio na aba Arquivos.

### [B-02] `window.open` em `planilha-impressa` e `motor-impressa` quebra modo desenvolvedor (`X-Atuar-Como`)
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/public/index.html:2580-2581`
- **Evidência:** `window.open('/api/v1/orcamento/revisoes/.../planilha-impressa', '_blank')` não envia o header `X-Atuar-Como` (e falta `noopener`).
- **Impacto:** Desenvolvedor atuando como diretor abre a prévia impressa como `desenvolvedor` (não registra `visualizada_diretor_em` e não testa a visão real do diretor).
- **Correção proposta:** Buscar o HTML via `fetch` com o header `X-Atuar-Como` e abrir em `Blob` URL (ou nova aba via `document.write`) com `noopener`.

### [B-03] Botões da `.bottomnav` mortos em telas de erro + destaque `.on` incorreto
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** M
- **Arquivo e linha:** `app/public/index.html:3071-3097, 1682-1684`
- **Evidência:** Sem `header.top .wrap` (telas de erro), `injetarNav()` insere a barra em `document.body` (fora de `#app`), onde os listeners de `data-act` não existem. Além disso, "Início" fica marcado `.on` mesmo em `#orcamentos` e no mobile.
- **Impacto:** Usuário preso em tela de erro no mobile; indicação visual errada da página ativa.
- **Correção proposta:** Renderizar a navegação dentro do container escutado (sem `MutationObserver`) e calcular `.on` pela rota atual.

### [B-04] Erros silenciados sem feedback ao usuário em mutações e carregamentos
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/public/index.html:2452` (`PUT /motor/orcamentos/:id/itens` com `.catch(()=>null)`), `2868` (`POST /avisos/:id/lido` com `.catch(()=>null)`), `1513, 1709, 1721, 1768, 2023-2024, 2062, 2523, 2950, 2956`
- **Evidência:** Falha ao reaplicar ajustes manuais após recálculo (`L2452`) é engolida silenciosamente; falhas de rede em avisos, links, sugestões e motor viram listas vazias sem aviso.
- **Impacto:** Engenheiro pode perder ajustes manuais no recálculo sem saber; usuário pode achar que não há sugestões/avisos quando na verdade houve falha de rede/500.
- **Correção proposta:** Exibir `toast()` de erro na L2452 e L2868, e mostrar estado de erro com botão "Tentar de novo" nas seções que falharem ao carregar.

### [B-05] `buildJSON()` descarta `cliente.documento` e `cliente.email` ao enviar ficha/Drive
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/public/index.html:810-811, 1194`
- **Evidência:** Os campos são coletados na etapa 0 e salvos em `PUT /api/fichas/:id`, mas `buildJSON()` (enviado em `POST /enviar` e `POST /drive`) só inclui `{nome, telefone, tipoPessoa}`.
- **Impacto:** `ficha.json` gravado no Google Drive fica incompleto (sem CPF/CNPJ nem e-mail). Nota: para o JSON do plugin Revit (`contrato.ts:158`), omitir documento/e-mail é **intencional**; no `ficha.json` do Drive, vale confirmar se também deve ficar fora.
- **Correção proposta:** Alinhar explicitamente se `ficha.json` do Drive deve ou não conter documento/e-mail e documentar.

### [B-06] `motor-textos-restaurar` e listeners `.ie-*` sem botões/elementos no DOM + `driveBox` oculta para `desenvolvedor`
- **Status:** **CONFIRMADO** | **Gravidade:** **Baixa** | **Esforço:** P
- **Arquivo e linha:** `app/public/index.html:1238, 1513, 2738-2741, 2881-2889, 2929-2933`
- **Evidência:** Handler `motor-textos-restaurar` não tem botão nem tela de histórico de textos; `driveBox()` e `mostrarLista()` checam `USER.perfil==='engenheiro'` em vez de `temPerm('drive.gerenciar')`, escondendo o Drive do `desenvolvedor`.
- **Impacto:** Desenvolvedor não consegue gerenciar Drive sem impersonar; código morto nos handlers.
- **Correção proposta:** Usar `temPerm('drive.gerenciar')` e remover handlers órfãos (ou criar UI de histórico de textos).

### [B-07] `POST /fichas/:id/enviar` grava duas entradas quase idênticas no histórico ao mesmo tempo
- **Status:** **CONFIRMADO** | **Gravidade:** **Baixa** | **Esforço:** P
- **Arquivo e linha:** `app/src/fichas.ts:226-228, 246-248`
- **Evidência:** Insere `'enviou a ficha'` (L227) e, milissegundos depois, `'enviou a ficha e gerou a solicitação de orçamento'` (L247).
- **Impacto:** Histórico da obra poluído com entradas duplicadas no envio.
- **Correção proposta:** Registrar apenas uma entrada de histórico por envio.

---

## 7. Dados Escondidos (Backend Calcula/Salva/Retorna vs Frontend Mostra)

| Dado existente no backend | Onde nasce / retorna | Situação no frontend | Gravidade | Esforço |
|---|---|---|---:|---:|
| **Fluxo completo de pedidos de permissão** (`pedidos_permissao`, `/permissoes`, `/pedidos-permissao/*`) | `app/src/v1.ts:68-156` | **Totalmente inacessível** — nenhuma tela para usuário pedir permissão ou diretor aprovar/recusar | Média | M |
| **Exportação / Cópia de segurança do banco e da ficha** (`/api/v1/exportacao`, `/exportacao/fichas/:id`) | `app/src/v1.ts:224-247` | **Totalmente inacessível** — nenhum botão na UI para baixar backup JSON | Média | P |
| **Histórico de versões da biblioteca de textos** (`GET /motor/textos/historico` + `POST /restaurar`) | `app/src/motor.ts:244-269` | **Inacessível** — handler `motor-textos-restaurar` existe em `index.html:2738`, mas não há listagem nem botão | Média | P |
| **Edição de item especial no catálogo** (`PUT /motor/itens-especiais/:id`) | `app/src/motor.ts:323-337` | **Inacessível** — UI só permite criar e excluir; para corrigir preço/nome precisa excluir e recriar | Média | P |
| **Histórico de links do cliente** (expirados, usados, cancelados) | `app/migrations/0008:42-57`; `app/src/cliente.ts:190-200` | **Oculto na API e UI** — `GET /links-cliente` filtra apenas ativos não usados (`envios = 0`) | Baixa | P |
| **Auditoria do sistema** (`tabela auditoria`, ações de desenvolvedor/agente) | `app/src/auditoria.ts` | **Sem rota de leitura nem UI** — gravada em toda escrita, só acessível via SQL/exportação | Média | M |
| **Dados do contratante e endereço detalhado na Visão Geral** (`documento`, `tipoPessoa`, `ruaBairro`, `quadraLote`, `referencia`) | `app/src/obras.ts:47` (`obra.dados`) | **Não exibidos** em `abaVisao()` (`index.html:1693-1704`) | Baixa | P |
| **`tecnico.fundacao.soloDescricao` e `obra.prazoDesejadoDias`** | `index.html:646, 661, 1195, 1211`; `contrato.ts:176, 294` | **Sem input na UI** — existem no estado padrão e no contrato, mas usuário não consegue preencher | Baixa | P |
| **`GeometriaEsperada`** (contagem esperada de pilares, sapatas, cálices, tesouras, volume baldrame) | `app/src/motor-calculo.ts:388-423` | **Não retornada** — usada apenas internamente para gerar strings em `avisos[]` | Baixa | P |
| **`endereco` estruturado (`ruaBairro`, `quadraLote`, `referencia`) no JSON do Revit** | `app/src/cliente.ts:25-27` vs `app/src/contrato.ts:165-177` | **Não exportados** em `contrato.ts` (só exporta `obra.endereco` legado) | Baixa | P |

---

## 8. Escalabilidade (Acoplamento, Valores Fixos, Performance e Pontos Frágeis)

### [E-01] `motor-textos.ts` desliga cláusulas por prefixo exato de frase
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** M
- **Arquivo e linha:** `app/src/motor-textos.ts:134-148`
- **Evidência:** Os interruptores filtram por `t.startsWith('Canteiro de obras')`, `'Fornecer hospedagem'`, `'Fornecer materiais'` e `t.includes('placa de publicidade')`.
- **Impacto:** Se o engenheiro reformular uma frase em `PUT /motor/textos`, o interruptor da obra para de funcionar silenciosamente.
- **Correção proposta:** Estruturar cláusulas com chave/ID explícito (ex.: `id: 'hospedagem'`) em vez de casar texto livre.

### [E-02] Dados da empresa, constantes técnicas e listas de domínio hardcoded em múltiplos lugares
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** M
- **Arquivo e linha:** `app/src/motor-planilha.ts:73-79, 107, 163-175` (endereço, CNPJ, telefone, `Eunápolis/BA`, `DETALHE_PUBLICO` indexado pela string exata de `descricao`); `app/src/motor.ts:1115-1120` (regex em `descricao` para R$/m²); `app/src/motor-calculo.ts:329, 402, 454, 462, 730` (`7.2m`, `23m`, `0.15m`, `0.12m`); `app/public/index.html:614-615, 1478, 1516, 1608-1613, 2630-2631, 2743-2744` (cidades, usos, perfis, etapas, chaves de insumos).
- **Impacto:** Qualquer mudança simples (novo insumo, novo status, editar descrição de item na tabela, mudar telefone/endereço da empresa) exige alterar vários arquivos ou quebra silenciosamente detalhes/indicadores.
- **Correção proposta:** Indexar `DETALHE_PUBLICO` e indicadores R$/m² por `codigo` (antes de `itensPublicos`), mover dados da empresa para configuração e dirigir a UI por `USER.permissoes` e metadados do backend.

### [E-03] Queries N+1, chamadas redundantes ao Google OAuth/Drive e falta de índices no D1
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** M
- **Arquivo e linha:**
  - **N+1:** `app/src/orcamento.ts:211-265` (até 4 queries por revisão dentro de loop duplo); `app/src/motor.ts:353-362` (1 query por composição); `app/public/index.html:2948-2952` (5 `await` sequenciais em vez de `Promise.all`).
  - **Drive redundante:** `app/src/drive-rotas.ts:11` chama `conectado()` 2× na mesma linha; `app/src/drive.ts:166-168` troca `refresh_token` por `access_token` **2×** na mesma `sincronizarPasta` (e sem cache de token entre chamadas); `drive.ts:150-156` busca/cria a pasta `Tecnico` **2×** por obra.
  - **Índices faltantes:** `eventos(entidade_id, criado_em)` (`0005`), `historico(ficha_id, quando)` (`0005`), `motor_orcamentos(revisao_id, status)` e `motor_orcamentos(variante_id)` (`0009`), `motor_quantitativos(variante_id)` / `(revisao_id)` (`0009`), `motor_insumos(status, versao)` e `motor_textos(status, versao)` (`0010`).
- **Impacto:** Lentidão progressiva nas abas Orçamento e Histórico, e risco de atingir limites de subrequests do Cloudflare Worker em operações de Drive.
- **Correção proposta:** Criar migration de índices, fazer queries em lote com `IN (...)`, cachear `access_token` em memória (com margem de expiração) e deduplicar criação de pasta `Tecnico`.

### [E-04] Regra de confirmação humana do agente de IA usa regex hardcoded em `index.ts` e ignora `CONFIRMACAO_HUMANA`
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/src/index.ts:76-84` vs `app/src/permissoes.ts:124-133`
- **Evidência:** `index.ts:80` bloqueia o agente por regex `/\/(aprovar-interna|aceite-cliente|desconto|cancelar)$/` + `DELETE`. Novas rotas de aprovação/contrato (E2+) que não terminem exatamente com esses sufixos passarão desprotegidas, enquanto `exigeConfirmacaoHumana()` em `permissoes.ts` não é usada em `exigirPermissao()`.
- **Impacto:** Risco de o agente de IA executar ações de compromisso (ex.: aprovar contrato em E2) sem confirmação humana.
- **Correção proposta:** Integrar `exigeConfirmacaoHumana(permissao)` diretamente dentro do middleware `exigirPermissao()` em `app/src/v1.ts:10-17`.

### [E-05] Backend importa arquivo JS de `app/public/` e listagens têm `LIMIT` fixo sem paginação
- **Status:** **CONFIRMADO** | **Gravidade:** **Baixa** | **Esforço:** M
- **Arquivo e linha:** `app/src/contrato.ts:12`, `app/src/resumo-pdf.ts:7`, `app/src/motor-calculo.ts:17`; `app/src/fichas.ts:75` (`LIMIT 200`), `app/src/motor.ts:57, 192, 246, 441, 630` (`LIMIT 50/100`).
- **Impacto:** Acoplamento invertido backend → pasta pública; obras/históricos além do limite ficam invisíveis sem paginação.
- **Correção proposta:** Mover lógica geométrica compartilhada para um módulo neutro e adicionar paginação opcional (`limit`/`offset`).

---

## 9. Código Morto, Dependências Inúteis e Lacunas de Testes

### 9.1 Dependências (`app/package.json`)
- **Situação excelente:** Apenas **1 dependência de produção** (`hono`) e **5 de desenvolvimento** (`@cloudflare/workers-types`, `@types/node`, `typescript`, `vitest`, `wrangler`). **Zero dependências inúteis** e 0 vulnerabilidades reportadas pelo `npm audit`.

### 9.2 Código e estruturas mortas (todos **CONFIRMADOS**, Gravidade **Baixa**, Esforço **P**)
1. `app/src/codigo.ts` (`formatarCodigo`): nunca importado em `src/` (o código é formatado em SQL em `fichas.ts:219`); só usado em `test/nomes.test.ts`.
2. `app/src/drive-nome.ts:9` (`SUBPASTAS`): exportada e nunca usada em lugar algum.
3. `app/src/permissoes.ts:124-133` (`CONFIRMACAO_HUMANA`, `exigeConfirmacaoHumana`): só usadas em `test/fundacao.test.ts`, nunca em `src/` (ver **[E-04]**).
4. `app/src/motor-calculo.ts:74-110, 1229-1231`: `TABELA_OFICIAL_NOME`, `PRECOS_OFICIAIS_EUNAPOLIS_2025`, `tabelaOficialEunapolis2025` e `embutirAcrescimo` nunca usadas em `src/` (só em testes).
5. `app/src/resumo-pdf.ts:266-268, 338-343`: variáveis `largura`, `comprimento`, `peDireito` e helpers `textoCentro`, `linha` declarados e nunca usados.
6. `app/src/motor-planilha.ts:27, 361`: `CabecalhoPlanilha.textosVersao` gravado e nunca lido; estilo `s=14` nunca usado.
7. Tabela `anexos` (`migrations/0001`, `0002`, `0005`): substituída por `arquivos_obra` na `0008`, nunca gravada por nenhuma rota (só exportada vazia em `v1.ts:219, 242`).
8. `prototipo/index.html` (627 linhas): protótipo antigo sem referências.
9. `app/public/index.html`: handler `motor-textos-restaurar` (L2738), listeners `.ie-*` (L2881–2889, L2929–2933), CSS órfão (L53–54, L147, L194, L392), variáveis mortas (L1177, L1185, L1651) e atributo `data-act-overlay="1"` (L2309).

### 9.3 Lacunas de testes

#### [T-01] Mock D1 quebrado em 2 arquivos de teste mascarando erro de FK em `registrarEvento`
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** P
- **Arquivo e linha:** `app/test/motor.test.ts:350-352`; `app/test/motor-pacote.test.ts:241-243`; `app/src/avisos.ts:33, 51-54`
- **Evidência:** Os testes passam, mas imprimem `stderr: evento/aviso falhou FOREIGN KEY constraint failed` porque o mock SQLite retorna `last_row_id: 0` fixo (enquanto `e1.test.ts:287` consulta `last_insert_rowid()`). Como `avisos.ts` engole erros, o teste nunca falhou.
- **Correção proposta:** Extrair um único helper compartilhado `test/helpers/d1-mock.ts` usando `r.lastInsertRowid` e validar que nenhum `console.error` inesperado ocorre nos testes.

#### [T-02] Módulos e fluxos críticos sem cobertura de testes
- **Status:** **CONFIRMADO** | **Gravidade:** **Média** | **Esforço:** M
- **Evidência:**
  - **0 testes** cobrindo `app/src/drive-rotas.ts` e `app/src/auditoria.ts`.
  - **0 testes** para `PUT /motor/tabelas/:id/precos` parcial (teria pego **[F-04]**), `nova-revisao` a partir de revisão não-última (teria pego **[F-08]**), exclusão de variante/publicação com `motor_quantitativos.revisao_id` vinculado (teria pego **[S-01]**), acesso do `encarregado` ao `GET /obras/:fichaId/historico` com eventos comerciais (teria pego **[F-02]**), e `POST /arquivos/:id/confirmar` por `encarregado` em pasta restrita (teria pego **[F-03]**).
  - **0 testes E2E/DOM** para `app/public/index.html` (`orcamento-ui.test.ts` faz apenas verificações estáticas de regex/string sobre o HTML, por isso não pegou **[F-01]** nem **[F-09]**).
- **Correção proposta:** Adicionar testes de regressão para cada bug crítico/alto no Vitest e introduzir testes de UI (Playwright ou Vitest + happy-dom) após modularizar o frontend.

---

## 10. O Que Não Foi Possível Analisar

1. **Ambiente de produção (`renovar.camposeng.com.br`):** estado real do banco D1 remoto, migrations aplicadas, registros existentes, políticas do Cloudflare Access (incluindo liberação real de `/cliente/*`) e segredos configurados (`GOOGLE_CLIENT_SECRET`, `ENC_KEY`).
2. **Integração real com Google Drive:** fluxo OAuth em produção, upload resumível >25 MB direto do navegador (incluindo CORS do Google Drive para o domínio da Campos) e comportamento de expiração de tokens.
3. **Plugin Revit externo:** o código C#/.NET do plugin não faz parte deste repositório; foi auditado apenas o lado do sistema (`contrato.ts`, `schema/solicitacao.schema.json` e `schema/fixtures/`).
4. **Execução do runtime `workerd` (`wrangler dev`):** no ambiente sandbox desta auditoria os scripts `postinstall` de `workerd` e `esbuild` foram bloqueados; porém `tsc --noEmit` e toda a suíte Vitest (143 testes usando `node:sqlite`) foram executados integralmente.
5. **Abertura visual dos arquivos gerados (`.xlsx` e `.pdf`):** o conteúdo foi auditado via leitura do gerador OOXML/PDF-1.4 e testes automatizados, sem abrir o arquivo final no Microsoft Excel ou Adobe Acrobat.

---

## 11. Dúvidas e Decisões de Negócio (respondidas por Theophanes em 17/12/2026)

1. **Múltiplos descontos sobre a mesma revisão** (`app/src/orcamento.ts:643-673`): **DECIDIDO** — manter histórico, mas **só o último desconto registrado vale** como valor final (calculado sobre o valor da revisão).
2. **Visualização do diretor em lote ao abrir a aba Orçamento** (`app/src/orcamento.ts:222-228`): **DECIDIDO (confirmado como bug)** — **só travar a exclusão quando o diretor abrir a planilha ou os detalhes daquela revisão específica**, e não em lote ao abrir a aba Orçamento.
3. **Engenheiro registrar aceite do cliente e desconto** (`app/src/orcamento.ts:614, 643`; `app/src/permissoes.ts:85`): **DECIDIDO (regra de negócio)** — manter liberado para diretor e engenheiro, como está hoje.
4. **Encarregado excluir arquivos técnicos** (`app/src/arquivos.ts:292-304`): **DECIDIDO (confirmado como bug de permissão)** — **apenas diretor e engenheiro** podem excluir arquivos; encarregado só envia e visualiza nas pastas Técnico.
5. **Múltiplas tabelas de preço ativas** (`app/src/motor.ts:74, 108, 169`): **DECIDIDO** — **uma única tabela de preços ativa por vez** (a base é sempre Eunápolis e a distância faz o ajuste). Portanto `POST /motor/tabelas` e `PUT /motor/tabelas/:id/precos` também devem arquivar qualquer outra tabela ativa, igual ao `/restaurar`.
6. **`segurancaCentavos` com `distanciaKm === 0`** (`app/src/motor-calculo.ts:1157-1161`): **DECIDIDO (regra de negócio)** — sim, empresa exigente cobra técnico de segurança/EPI mesmo em obra local (0 km).
7. **`portoes[].area_m2` quando `quantidade > 1`** (`app/src/motor-calculo.ts:238, 788-794`): **CONVENÇÃO TÉCNICA** — manter como área total da linha (como o código já faz) e deixar explícito no contrato do plugin Revit para evitar ambiguidade.
8. **CPF/CNPJ e e-mail no `ficha.json` e no JSON do plugin Revit** (`app/public/index.html:1194`; `app/src/contrato.ts:158-164`): **DECIDIDO (mudança de regra)** — Theophanes quer **incluir CPF/CNPJ, tipo de pessoa e e-mail em tudo** (`ficha.json` no Drive e JSON exportado para o plugin Revit), para o plugin preencher automaticamente os dados no projeto/carimbo. (Atualizar junto `docs/contrato-solicitacao-plugin.md`, `schema/solicitacao.schema.json` e fixtures conforme `AGENTS.md`).

---

## 12. Plano de Correção em Fases (do Mais Crítico ao Menos)

### Fase 1 — Emergencial (Segurança, Corrupção de Dados e Bugs Críticos) — *Esforço: 1–2 dias*
1. **[F-01]** Corrigir `atualizarAbaObraPreservando()` em `app/public/index.html` para nunca sobrescrever dados novos do servidor após troca de variante, recálculo ou restauração.
2. **[F-02]** Filtrar eventos comerciais em `GET /obras/:fichaId/historico` (`app/src/obras.ts`) para `encarregado` (sem `ficha.ver`).
3. **[F-03]** Validar pasta e autoria em `POST /arquivos/:id/confirmar` (`app/src/arquivos.ts`) e disparar `registrarEvento`.
4. **[F-04]** Corrigir `PUT /motor/tabelas/:id/precos` (`app/src/motor.ts`) para mesclar sobre `atuais` sem apagar itens não enviados.
5. **[F-11]** Criar `.gitignore` na raiz ignorando `backup-pre-deploy/` e ajustar `app/scripts/deploy.sh`.
6. **[F-09]** Trocar `salvarItensOrc()` por `aguardarSalvarOrc()` antes de publicar em `app/public/index.html:2686`.

### Fase 2 — Integridade de Cálculos, Transações e Fluxo Comercial — *Esforço: 2–3 dias*
1. **[F-05]** Corrigir fórmula de piso por volume/espessura em `app/src/motor-calculo.ts:739-742` (usar referência `0.12 m`).
2. **[F-06]** Garantir consistência exata `qtd × preco_unit = total` entre motor, XLSX, PDF e HTML.
3. **[F-07]** Unificar `normalizarTipoPeca` em `app/src/motor-calculo.ts` (evita cobrança dupla de peças).
4. **[F-08]** Corrigir `POST /orcamento/revisoes/:id/nova-revisao` para usar `MAX(numero) + 1`.
5. **[S-01]** Limpar `motor_quantitativos.revisao_id = NULL` antes de deletar revisões em `DELETE /variantes` e `DELETE /publicacao`.
6. **[S-02]** Impedir divergência entre `orcamento_revisoes` e `motor_orcamentos` após `aplicar-revisao`.
7. **[S-03]** Agrupar mutações múltiplas em `DB.batch()` e checar `meta.changes === 0` em `motor.ts`, `orcamento.ts` e `cliente.ts`.
8. **[F-14, F-15, F-16, F-17, F-18, F-23]** Corrigir `registrarVisualizacaoDiretor` antes do 404, validação de `ficha_id` em anexos/quantitativos/cálculo, `Map` de itens duplicados em `/itens`, sobrescrita de descrição em `normalizarComposicao`, aviso falso de peso da telha e validação de área/prazo no `/publicar`.
9. **[S-04, S-05, S-06]** Atualizar `fichas.cidade` ao aceitar sugestão, filtrar fichas excluídas em `GET /solicitacoes` e suportar `atuando_como` em `POST /avisos/:id/lido`.

### Fase 3 — Correções de Interface, Documentos ao Cliente e Fronteira de Permissões — *Esforço: 2 dias*
1. **[F-10, F-24, B-01, B-02, B-03, B-04]** Corrigir `revisaoAcoesHTML` no motor, inverter `Recusar`/`Aceitar` (regra Não à esquerda / Sim à direita), resolver stub de anexos da etapa 5, corrigir `window.open` com `X-Atuar-Como`, corrigir `.bottomnav` fora de `#app` e exibir erros hoje silenciados.
2. **[F-19, F-20, F-25]** Corrigir `valorPorExtenso`, `STYLES_XML` do XLSX, truncamento de observações no PDF resumo e fuso horário `America/Sao_Paulo` unificado.
3. **[F-12, F-13, E-04]** Padronizar versionamento de tabelas de preço, checagem de perfil nas rotas de planilha/orçamento e mover `exigeConfirmacaoHumana` para o middleware `exigirPermissao()`.
4. **[F-21, F-22, F-26]** Proteger `JSON.parse` em `motor.ts`, tratar erros no callback do Drive, corrigir bugs geométricos do 3D e adicionar headers de segurança + atualizar `privacidade.html`.
5. **[T-01, T-02]** Unificar mock D1 dos testes (zerando o erro de FK no `stderr`) e adicionar testes de regressão para todos os itens das Fases 1–3.

### Fase 4 — Refatoração Estrutural, Performance e Escalabilidade — *Esforço: 4–6 dias*
1. **[O-01, R-05]** Fatiar `app/public/index.html` (CSS único + módulos ES em `app/public/js/`), eliminando o tema antigo/dark-mode quebrado e duplicações de formatadores/downloads.
2. **[O-02, R-01 a R-07]** Modularizar `motor.ts`, `motor-calculo.ts` e `motor-planilha.ts`; unificar gerador PDF-1.4 (`resumo-pdf.ts` + `motor-planilha.ts`), `ladosPendentes` e `semMensagemFrete`.
3. **[E-01, E-02, E-03]** Substituir matching por texto livre em `motor-textos.ts` e `DETALHE_PUBLICO` por chaves explícitas; eliminar queries N+1, adicionar migration de índices no D1 e cachear `access_token` do Drive.
4. **Dados escondidos (Seção 7):** Expor na UI, conforme prioridade operacional, o painel de pedidos de permissão, botão de exportação/backup, edição de item especial no catálogo e histórico de textos do motor.
5. **Limpeza de código morto (Seção 9.2):** Remover `prototipo/index.html`, `codigo.ts` (ou usar na formatação), `SUBPASTAS`, handlers/CSS órfãos e avaliar remoção/migração da tabela `anexos` legada.

---

## 13. Adendo — Cruzamento com a Pausa do Agente Anterior (commit `617a25c`)

Após a entrega inicial desta auditoria, o agente anterior publicou o commit `617a25c` (`docs/estado-atual.md`, `docs/pendencias.md`, `docs/proximos-passos.md`, `ATA.md`). Pontos críticos incorporados ao planejamento:

### 13.1 Diagnóstico do "Problema aberto nº 1" (regressão visual do orçamento publicado)
O relato em `docs/estado-atual.md` descreve dois sintomas simultâneos no print de produção (obra `2026-002`, Rev. 00 publicada): **barra lateral sem "Orçamentos"** e **tela de orçamento voltando ao layout antigo** ("Nova variante", cartão REV00).

No código atual de `app/public/index.html`, **não existe** desvio separado para `status === 'publicada'` quando `podeMotor()` é `true` (`abaOrcamento()` L1764 sempre renderiza o layout do mockup). Porém, a auditoria identificou **três causas confirmadas** que explicam o sintoma e precisam ser corrigidas juntas:
1. **[F-28 — NOVO BUG CONFIRMADO, Gravidade Alta, Esforço P] Troca direta de função no Modo Desenvolvedor falha com 403 (`app/src/v1.ts:79-89`)**: quando o desenvolvedor está atuando como `diretor` (`X-Atuar-Como: diretor`) e tenta trocar direto para `engenheiro` no `<select id="atuarcomo">`, o middleware em `index.ts:67-72` já substituiu `u.permissoes` pelo pacote de `diretor` (sem `desenvolvedor.atuar`). Na L83 de `v1.ts`, `atuarComo({ ...u, perfil: u.perfil_real, atuando_como: null }, corpo.funcao)` **não restaura `u.permissoes`**, fazendo `autenticacao.ts:46` retornar `403` e mantendo o usuário preso como `diretor` (onde `podeMotor()` é `false` → some "Orçamentos" da barra lateral e cai no `else` antigo L1804–1823).
2. **Caminho `else` de `abaOrcamento()` (`index.html:1804-1823`) e `revisaoAcoesHTML()` (`L1943-2005`)**: sempre que `podeMotor()` é `false` (ex.: diretor ou falha na troca de perfil), a tela renderiza `<details class="linha-revisoes">` + `<details class="motor-extra">Nova variante (opcional)</details>` com os cartões antigos — precisa ser alinhado visualmente ao mockup aprovado e testado em ambos os perfis (engenheiro e diretor) nos estados rascunho e publicado.
3. **`servirIndex` sem `Cache-Control: no-cache` (`app/src/index.ts:26-32`)**: sem header explícito de revalidação em `/` e `/index.html`, o navegador pode manter em cache uma versão anterior do `index.html` após deploy.

### 13.2 Itens de contexto que impactam a ordem do plano
- **Produção com obra real ativa:** `2026-002` (Ivan Moura) tem `Rev. 00` publicada em R$ 1.168.410,00 aguardando o diretor. Nenhuma correção/migration pode perder dados ou alterar o valor dessa revisão publicada.
- **PR #13 aberto em rascunho (`fix-ivan-mezanino-peso`, base antiga `f85b833`):** contém migração `0013` (não aplicada em produção), contrato 2.1, correção de aviso falso "laje sem mezanino", peso transportável só das pré-moldadas e interligação modelo × ficha. **Recomendação:** fechar primeiro a Fase 1 (bugs críticos/segurança) na `main`, e só então atualizar/decidir o PR #13 para não acumular mais conflitos.
- **Ambiente de teste `renovar-teste-ivan`:** manter no ar (não derrubar).
- **Mockup "Documentos do orçamento":** aguarda aprovação de Theophanes; entra como nova frente após estabilização das Fases 1–2.
- **Prazo operacional:** apagar token temporário de API da Cloudflare até **22/12/2026**.

