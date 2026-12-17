# Regras de projeto — todos os agentes (decisão de Theophanes, 16/12/2026)

Vale para qualquer agente de IA ou pessoa trabalhando neste repositório,
em qualquer ferramenta. Nasceu do retrabalho de 16/12/2026: branch que
nasceu de main velha, cresceu por dias e chegou ao PR com 9 arquivos em
conflito. Não repetir.

## Git e branches

1. **Fetch frequente.** Antes de começar, antes de commitar e antes de
   abrir/atualizar PR: `git fetch` e conferir se a main andou.
2. **Branch nasce da main atual.** Nunca de commit velho, de outra
   branch esquecida ou de cópia local desatualizada.
3. **Trazer a main para a branch antes de ela crescer** — e de novo
   antes do PR. Conflito pequeno e cedo é barato; conflito de 9
   arquivos na véspera do merge é retrabalho.
4. **Push cedo.** Trabalho que só existe na máquina de um agente não
   existe para os outros. Commitou algo coerente, push.
5. **Branch curta, merge logo.** Fatia pequena que funciona, testa no
   link separado, aprova e mergeia. Branch longa vira outro projeto.

## Quem edita o quê (um dono por arquivo)

6. **Um dono por arquivo de contrato/schema.** Contrato
   (`docs/contrato-solicitacao-plugin.md`), schema
   (`schema/solicitacao.schema.json`), fixtures e briefing têm **um**
   agente dono por vez — hoje, o agente do sistema. O outro agente
   **não edita** esses arquivos direto.
7. **Proposta em seção própria numerada.** Quem não é dono propõe em
   seção própria e numerada no documento de sugestões
   (`docs/sugestoes-contrato-ficha-revit.md`, próximo capítulo livre),
   com decisão do dono registrada. O dono do arquivo incorpora e
   responde em seção numerada de resposta (ex.: "10. Resposta do
   sistema").
8. **Combinar quem edita o quê antes de começar.** Dois agentes no
   mesmo arquivo ao mesmo tempo só com combinação explícita de
   trechos/ordem. Na dúvida, um escreve e o outro revisa/propõe.

## Contrato entre sistema e plugin

- Campo novo: propor nome, tipo, unidade, significado e exemplo;
  entra opcional em versão nova com doc + schema + fixture **antes**
  de qualquer lado depender dele.
- Decisão do dono registrada com data no contrato e no briefing, para
  o outro agente ler e continuar sem rediscutir.

## Interface (decisões de Theophanes)

- **Não sempre à esquerda, Sim sempre à direita** — em toda tela atual e
  futura do sistema (16/12/2026). Vale para qualquer par Não/Sim,
  Cancelar/confirmar e equivalente: a negação fica à esquerda.
- Tela densa de fluxo (orçamento, variantes, revisões): **mockup
  clicável aprovado antes de implementar**; poucos textos/comentários
  na tela, uma linha enxuta por item com opção de abrir.
