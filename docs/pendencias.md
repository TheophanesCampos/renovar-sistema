# Pendências

Atualizado em 17/12/2026, na pausa para auditoria do código. Situação completa
em [estado-atual.md](estado-atual.md); roteiro da auditoria e da retomada em
[proximos-passos.md](proximos-passos.md). O plano vigente continua
[plano-fluxo-completo.md](plano-fluxo-completo.md) (etapas nas issues #1–#7).

## Bloqueio atual — auditoria antes de corrigir

- [ ] **Regressão visual do orçamento publicado** (produção, obra 2026-002):
      tela voltou à apresentação antiga (“Nova variante” grande, cartão
      REV00, barra lateral sem Orçamentos) em vez da tela única do mockup
      aprovado. Confirmar na auditoria se há dois caminhos de apresentação
      (edição × publicado) e unificar com teste do fluxo completo.
- [ ] Auditoria do código (ver roteiro em proximos-passos.md) e relatório com
      achados priorizados antes de qualquer correção nova.

## PR aberto

- [ ] **PR #13** (rascunho, sem merge/produção): aviso falso de laje sem
      mezanino, peso transportável só das pré-moldadas, interligação
      modelo × ficha com sugestões campo a campo, contrato 2.1 e migração
      `0013` não aplicada. Branch nasceu de main antiga: trazer a main atual,
      resolver conflitos e retestar antes de decidir merge.
- [ ] Decisões do caso Ivan ligadas ao PR #13: confirmar fechamento
      (existe? área/tipo/lados — define se baldrame/tocos ficam em
      FECHAMENTOS ou ADICIONAIS), leitura de quantitativos vigente (laje com
      ou sem desconto da abertura da escada), viga do mezanino 20×60 para
      11 m no cálculo estrutural e formato real do JSON do plugin
      (bloco `modelo`/pesos do contrato 2.1).

## Mockup aguardando aprovação para implementar

- [ ] Documentos da revisão: publicar salva PDF + Excel na pasta do cliente;
      anteprojeto PDF anexável aparecendo para o diretor; exclusão
      sincronizada com lixeira/restaurar e regra do diretor já ter
      visualizado (mockup entregue em 17/12/2026, sem aprovação registrada).

## Tabela oficial e insumos (decisão de Theophanes)

- [ ] Valores Eunápolis 2025 seguem vigentes em 2026?
- [ ] Faixas +25%/−15% valem para todas as linhas ou só onde a planilha não
      traz faixa (hoje: só onde falta)?
- [ ] Anexo, marquise e lanternim sem preço Eunápolis (só INCOLAJES): preço
      a definir — hoje zerados, sem inventar.
- [ ] CUB (banheiro) e preço de portão por m²: insumos vazios/provisórios.
- [ ] Preencher responsável técnico/CREA reais e insumos que nascem vazios.
- [ ] Confirmar em produção, atuando como diretor, que o motor interno segue
      invisível (403) para diretor/encarregado.

## Operação e cadastro

- [ ] Drive real ponta a ponta: confirmar pasta criada ao enviar e arquivos
      entrando pelo sistema (escopo `drive.file`).
- [ ] Cadastrar e-mail/telefone reais do encarregado (Access + `usuarios`).
- [ ] Fichas 2026-001/2026-002 e contador de 2026: decidir o que é teste e o
      que fica (a obra do Ivan já ocupa a 2026-002); nada excluir sem ele
      mandar.
- [ ] Apagar o token de API da Cloudflare até 22/12/2026.
- [ ] Ambiente de teste `renovar-teste-ivan` mantido no ar a pedido dele;
      derrubar só quando ele mandar.
- [ ] Acesso do diretor à pasta `Tecnico` do Drive: decidir no uso.

## Etapas do plano não iniciadas

- [ ] E2 — Contrato e planejamento (issue #3)
- [ ] E3 — Projetos: montagem/legal com verificação e ART; fabricação por
      partes (issue #4)
- [ ] E4 — Peças e produção: checklist por peça, cura, lista do que falta
      (issue #5)
- [ ] E5 — Montagem: avanço, fotos, parcial, entrega (issue #6)
- [ ] E6 — Canal oficial de WhatsApp e visão geral de prazos (issue #7)
