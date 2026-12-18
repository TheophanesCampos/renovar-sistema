# Estado atual — pausa para auditoria (17/12/2026)

Registro feito a pedido de Theophanes em 17/12/2026, ao encerrar a sessão e
**pausar o desenvolvimento para uma auditoria do código**. Este documento só
anota a situação e as pendências; nenhuma correção foi implementada nesta pausa.

## Decisão de pausa

- Desenvolvimento pausado. Próxima etapa: **auditoria do código** antes de
  qualquer correção ou funcionalidade nova (roteiro em
  [proximos-passos.md](proximos-passos.md)).
- Motivo imediato: regressão visual na tela de orçamento publicado (abaixo) e
  acúmulo de frentes mexidas em sequência rápida em 16–17/12/2026, com risco de
  caminhos de apresentação e regras duplicados sem cobertura de teste do fluxo
  completo (rascunho → publicar → visão do diretor).

## Produção e teste

- **Produção:** `renovar.camposeng.com.br` (Cloudflare Workers + D1, login por
  código no e-mail via Cloudflare Access). Migrações **0001–0012** aplicadas;
  tabela “Padrão Eunápolis 2025 (oficial inicial)” ativa (18 preços).
- **Teste:** `renovar-teste-ivan.theophanes-asos.workers.dev` — ambiente
  separado, **mantido no ar a pedido de Theophanes** (não desfazer).
- API verificada em 17/12/2026: em produção as rotas respondem 302 para o
  login do Access sem autenticação (esperado); no mesmo código em teste,
  `/api/health`, `/api/v1/me`, `/api/v1/fichas`, `/api/v1/motor/tabelas`,
  exportação JSON e orçamentos do motor responderam 200.
- Dados de produção preservados nos deploys: fichas 2026-001 e 2026-002,
  contador de 2026 em 2, usuários desenvolvedor e diretor ativos.
- Backups lógicos pré-deploy fora do repositório, em
  `~/workspace/renovar-motor/backup-pre-deploy/` na máquina do agente.

## GitHub — main e PRs recentes

`main` em `c3d50c26` (merge do PR #16) na hora deste registro.

| PR | Estado | Conteúdo |
|---|---|---|
| #12 Motor interno de orçamento | Mesclado e em produção | Motor só do engenheiro, tabela oficial Eunápolis 2025, distância/equipe, planilha do diretor somente leitura com simulação e indicadores internos, planilha impressa PDF/Excel com logo oficial, composição sem duplicar (baldrame/tocos em fechamentos quando há fechamento). Migrações 0009–0012. |
| #13 Ivan Moura: mezanino, peso transportável e sugestões do modelo | **Aberto, rascunho, sem merge e sem produção** | Corrige aviso falso “laje sem mezanino”, peso transportável só das pré-moldadas, interligação modelo × ficha na importação de quantitativos (sugestões campo a campo/Aceitar tudo), contrato 2.1 e migração `0013` (**não aplicada** em produção). Branch `fix-ivan-mezanino-peso`, base antiga (`f85b833`): trazer a main atual e resolver conflitos antes de qualquer retomada. Testes relatados na branch: 147–149 passando (confirmar na auditoria). |
| #14 Hotfix exportação contrato 2.0 | Mesclado e em produção | Botão JSON da ficha baixava o formato interno 0.4 sem `tecnico.vaosPorticos`; agora baixa/copia o contrato 2.0 da API, com vãos derivados quando a ficha não traz vãos válidos. |
| #15 Publicar nomeia campo faltante | Mesclado e em produção | Publicar diz exatamente o que falta (no caso Ivan era só o prazo), faixa de pendências com botão “Completar agora” que rola/foca/destaca o campo. |
| #16 Orçamento não recarrega durante a edição | Mesclado e em produção | Recálculo remontava a página (“Carregando…”, perda de foco/rolagem); agora atualiza só a aba preservando valores, foco, seleção e rolagem. 143 testes relatados. |

## Obra 2026-002 (Ivan Moura) — onde parou

- Galpão 33 × 30 m, 990 m², 3 naves de 11 m, mezanino total, pé-direito
  **7,80 m** na ficha (atualizada) e mezanino em 4,80 m no modelo.
- **Rev. 00 publicada** em 17/12/2026: R$ 1.168.410,00, área 990 m², prazo
  90 dias, validade 15 dias. Aguardando aprovação interna do diretor ou pedido
  de revisão com motivo.
- Quantitativos do modelo Revit prontos e validados pelo motor; prévia interna
  com a tabela padrão chegou a R$ 1.230.255,80 antes dos ajustes da obra
  (valor final é o da Rev. 00 publicada acima). Peso transportável relatado:
  482,1 t no cálculo publicado (489 t na leitura anterior do modelo), só peças
  pré-moldadas — sapatas e cálices moldados no local ficam fora do transporte.
- Escada modelada no Revit e abertura descontada da laje na leitura mais
  recente (laje 946,5 m²); confirmar qual leitura de quantitativos vale para a
  próxima revisão. Viga do mezanino 20×60 para 11 m segue **sujeita ao cálculo
  estrutural**.
- A interligação modelo × ficha (importar quantitativos e o sistema sugerir
  atualizar a ficha campo a campo, sem sobrescrever direto) está implementada
  **só no PR #13**, ainda sem merge/produção.

## Problema aberto nº 1 — regressão visual do orçamento publicado

Print de Theophanes em 17/12/2026 (produção, obra 2026-002, aba Orçamento,
atuando como engenheiro, Rev. 00 publicada): a página voltou à apresentação
antiga — cartão grande “Nova variante”, cartão “REV00/Rev. 00 publicada”,
cabeçalho carregado e barra lateral sem o item Orçamentos — diferente da tela
única do mockup aprovado (variantes explícitas no topo, tabela tipo Excel,
revisão em linha enxuta).

Hipótese registrada na conversa (a confirmar na auditoria): existem dois
caminhos de apresentação do orçamento — o da edição, corrigido para o mockup,
e um caminho antigo que aparece quando a revisão já está publicada. A falha de
processo foi anunciar pronto sem percorrer o fluxo completo nos estados
rascunho e publicado, como engenheiro e como diretor.

**Não corrigido nesta pausa**, por decisão de auditar antes.

## Mockup entregue, implementação pendente

Mockup clicável “Documentos do orçamento” entregue em 17/12/2026, ainda
**sem aprovação registrada para implementar** (a sessão foi encerrada para
auditoria antes disso). Ideias desenhadas:

- Ao publicar o orçamento, salvar automaticamente **PDF e Excel na pasta do
  cliente**, nomeados por cliente/obra/variante/revisão; revisão nova gera
  pacote novo sem apagar o anterior.
- Cartão **Documentos da revisão** na tela do orçamento: planilha PDF, Excel
  e **anteprojeto PDF** anexável/substituível pelo engenheiro, aparecendo para
  o diretor junto da revisão; status salvo na pasta / aguardando anteprojeto /
  anteprojeto anexado.
- **Exclusão sincronizada:** excluir anteprojeto ou orçamento tira da visão do
  diretor e move os arquivos da pasta ativa para lixeira/arquivo da obra, com
  registro de quem excluiu e botão restaurar. Se o diretor já visualizou a
  publicação, não apaga: arquiva/substitui e abre revisão nova. Se ainda não
  visualizou, pode excluir com os arquivos junto.

## Pendências conhecidas (detalhe em pendencias.md)

- Tabela oficial: vigência dos valores Eunápolis 2025 em 2026; alcance do
  +25%/−15% (todas as linhas ou só onde falta faixa); anexo/marquise/lanternim
  sem preço Eunápolis (zerados, sem inventar); CUB e preço de portão/m²
  vazios/provisórios; responsável técnico/CREA e insumos que nascem vazios.
- Confirmar em produção, atuando como diretor, que o motor interno segue
  invisível para ele (403 provado por testes e no ambiente de teste).
- Drive real ponta a ponta ainda não confirmado; cadastrar e-mail/telefone
  reais do encarregado; decidir sobre fichas de teste e contador de 2026
  (a obra real do Ivan já é a 2026-002); apagar o token de API da Cloudflare
  até 22/12/2026.
- Etapas seguintes do plano (E2 contrato/planejamento, E3 projetos, E4 peças e
  produção, E5 montagem, E6 WhatsApp oficial) não iniciadas; issues #3–#7.

## Regras que continuam valendo na retomada

- Mockup clicável aprovado antes de implementar tela densa; link de teste
  sempre, branch curta, fetch frequente e um dono por arquivo de contrato
  (`AGENTS.md`).
- Não sempre à esquerda, Sim sempre à direita. Poucos textos na tela. Logo
  oficial do arquivo do projeto, nunca redesenhado. Sem mensagem de frete
  embutido para diretor/cliente.
- Motor de orçamento é ferramenta só do engenheiro: tabela, faixas,
  composições, transporte e memorial nunca aparecem para diretor, encarregado
  ou cliente.
- Publicar, enviar e agendar só com confirmação de Theophanes; autorizações
  agrupadas para pedir uma vez só, quando possível.
