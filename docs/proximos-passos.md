# Próximos passos

**Desenvolvimento pausado em 17/12/2026 a pedido de Theophanes, para auditoria
do código.** Situação completa em [estado-atual.md](estado-atual.md);
pendências em [pendencias.md](pendencias.md). Nada de funcionalidade nova nem
correção antes do relatório da auditoria e da decisão dele sobre a ordem.

## 1. Auditoria do código (próxima etapa)

Objetivo: entender por que a tela de orçamento publicado voltou à apresentação
antiga e mapear riscos equivalentes antes de mexer. Roteiro mínimo:

- [ ] Mapear os caminhos de apresentação do orçamento por estado e função
      (rascunho/publicado × engenheiro/diretor/encarregado/desenvolvedor
      atuando como outra função) e apontar duplicações com o mockup aprovado.
- [ ] Conferir fronteiras de permissão no servidor: motor interno só do
      engenheiro (diretor/encarregado/vendedor/financeiro/agente = 403),
      diretor só vê revisão publicada, encarregado nunca vê valores nem a
      pasta Comercial, agente de IA fora de aprovação/contrato/exclusão.
- [ ] Revisar composição do orçamento sem duplicar (esqueleto, cobertura,
      fundação, fechamentos, adicionais, mezanino) e as conversões
      (escada m³→un, piso→m², banheiro CUB→un, portão m²→un) contra as
      decisões registradas.
- [ ] Revisar contrato solicitação ↔ plugin Revit (2.0 em produção; 2.1 só no
      PR #13), schema, fixtures e exportação/importação de quantitativos.
- [ ] Estado das migrações (0001–0012 em produção; `0013` só no PR #13),
      seeds idempotentes e risco de reaplicação em banco de teste.
- [ ] Cobertura de testes do fluxo completo: ficha → solicitação → orçamento
      → publicar → visão do diretor → revisão nova; e o que falta para a
      regressão visual não se repetir (teste de tela por estado/função).
- [ ] Entregar relatório com achados priorizados (grave/médio/leve), esforço
      estimado e ordem sugerida — sem corrigir nada na auditoria.

## 2. Retomada (ordem a confirmar com Theophanes após a auditoria)

1. Corrigir a regressão visual do orçamento publicado, com link de teste e
   conferência do fluxo como engenheiro e como diretor antes de anunciar.
2. Decidir o PR #13 (interligação modelo × ficha do Ivan): trazer a main
   atual para a branch, resolver conflitos, retestar e só então merge/deploy
   com aprovação.
3. Decidir a implementação do mockup de documentos da revisão (PDF/Excel na
   pasta ao publicar, anteprojeto para o diretor, exclusão sincronizada).
4. Fechar as dúvidas da tabela oficial uma a uma (vigência 2025, faixas,
   anexo/marquise/lanternim, CUB, portão/m²).
5. Operação: Drive ponta a ponta, encarregado real, fichas/contador, token
   da Cloudflare até 22/12/2026.
6. Só depois, a próxima etapa do plano (E2 contrato/planejamento ou a frente
   que o serviço real pedir).

## Regras da retomada

- Branch curta nascida da main atual, fetch frequente, push cedo, um dono por
  arquivo de contrato/schema (`AGENTS.md`).
- Tela densa: mockup clicável aprovado antes; link de teste sempre; anunciar
  pronto só depois de abrir o link e percorrer o fluxo como Theophanes.
- Não sempre à esquerda, Sim sempre à direita; poucos textos; logo oficial;
  sem mensagem de frete embutido para diretor/cliente.
- Motor de orçamento só do engenheiro; publicar/enviar/agendar só com
  confirmação dele; autorizações agrupadas quando possível.
- Ambiente de teste `renovar-teste-ivan` fica no ar até ele mandar derrubar.

## Segredos (nunca no repositório)

- `GOOGLE_CLIENT_SECRET` e `ENC_KEY`: segredos do Worker. Se a `ENC_KEY` for
  trocada, autorizar o Drive de novo em `/api/drive/autorizar`.
- Páginas `/privacidade` e `/termos` públicas de propósito; link do cliente
  `/cliente/*` público por token, uso único.
