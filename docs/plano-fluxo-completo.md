# Renovar Sistema — plano do fluxo completo

Plano revisado em 16/12/2026, depois das rodadas 1 e 2 de dúvidas respondidas por Theophanes. É a referência para construir o sistema já pensando no ciclo inteiro, com a base refatorada primeiro e as etapas ordenadas para o uso real começar o quanto antes pela solicitação e elaboração de orçamento. Plano salvo no repositório na branch `e0-fundacao`; a E0 está implementada nessa branch, aguardando revisão, merge e deploy aprovados por Theophanes (issues #1 a #7).

**Regra de trabalho:** antes de produzir qualquer coisa, perguntar a Theophanes se ele tem algo mais a acrescentar. Toda pergunta em caixinha de opções leva uma opção para ele escrever algo diferente das sugeridas.

## Decisões da rodada 1

1. Prazo definido pelo diretor é **desejado**; o engenheiro confirma ou contrapropõe ao dar ciência, e o prazo combinado é o que vale.
2. Ciência e início da elaboração são **um clique só**: status muda para "em elaboração".
3. **Dois registros** de aprovação: diretor aprova internamente; depois registra-se o aceite do cliente.
4. **Desconto** é registro comercial sobre a revisão aprovada; **mudança de item** (acréscimo/decréscimo) gera revisão nova.
5. **Variantes** (com/sem baldrame, com/sem fechamento) ficam dentro da mesma solicitação, lado a lado para comparar e aprovar uma; as não escolhidas ficam registradas.
6. **Planilha completa só do engenheiro**; diretor vê resumo do orçamento e anteprojeto.
7. Contrato puxa os dados da ficha e pede só o que falta; diretor ou engenheiro completam.
8. Planejamento de entregas: sistema **sugere os marcos para trás** a partir do prazo final e ajusta-se caso a caso.
9. **ART** é marco do engenheiro, junto do projeto montagem/legal, com documento anexado.
10. Verificação montagem/legal tem **prazo**; se não verificar, sistema cobra, registra a omissão e segue — orienta, não trava.
11. Pedido de atualização vira **comentário**; se a prancha mudar, sai revisão nova.
12. Partes de fabricação: **lista padrão ajustável por obra**; diretor/encarregado definem a urgência.
13. Checklist de fabricação por **peça individual identificada**, uma linha por peça.
14. **Cura padrão por tipo de peça**; peça só conta como pronta depois do prazo de cura.
15. Montagem parcial é **decisão do diretor/encarregado**; sistema informa prontidão e gargalo, não bloqueia.
16. Qualquer um pode atualizar fabricação e montagem, mas a **obrigação é do encarregado**; diretor e engenheiro acompanham.
17. Avisos **no sistema e no WhatsApp** para pendência nova e prazo vencendo, já com link direto para a pendência.
18. Encarregado com **login próprio desde o início**.

## Decisões da rodada 2

19. **Dono passa a se chamar diretor** em todo o sistema e neste plano.
20. **Link do cliente por obra e por etapa**, gerado por quem tem permissão: na solicitação, o cliente preenche nome, contato, e-mail, tamanho do terreno, tamanho desejado do galpão, pé-direito e observações; no contrato, profissão, endereço, estado civil e demais dados. Formulário simples, rápido, no celular, sem login, pré-preenchido com o que já se sabe, com link único, prazo de validade e cancelamento.
21. Tudo que o cliente preencher chega como **sugestão revisável**, campo a campo; só entra no sistema após revisão. Nada sobrescreve direto.
22. **Aviso gratuito no início:** aviso dentro do sistema e botão de WhatsApp com mensagem pronta e link da pendência. O número de destino fica salvo no cadastro de cada pessoa, com opção de trocar na hora do envio; quem toca envia do próprio aparelho — Theophanes, do número secundário comercial da Campos Engenharia. O canal oficial entra depois, atrás da mesma fila de avisos, sem mudar o fluxo; aí todas as mensagens passam a sair do número da empresa, automaticamente.
23. Montagem parcial se enxerga por **lista simples das peças que faltam** e quando cada uma fica pronta, deixando claro o que já foi realizado, o que pode dar erro e o que não fica pronto a tempo.
24. **Painel de desenvolvedor** de Theophanes: entrar no sistema real atuando como diretor, encarregado, engenheiro ou qualquer função futura, fazendo alterações reais como aquele usuário, com aviso visível na tela e registro no histórico de que foi ele atuando naquela função. Logins teste de diretor e encarregado aceleram o desenvolvimento.
25. Funções ao nascer: **diretor, encarregado, engenheiro e desenvolvedor**, com base pronta para **vendedor e financeiro**. Cada função tem um **pacote padrão de permissões**, ajustável pessoa a pessoa pelo administrador, inclusive a pedido do próprio usuário pelo sistema. Administradores no início: Theophanes e o diretor. Diretor administra usuários e permissões; atuar como outra função é só do desenvolvedor.
26. **API desde já**, pensada para um agente de IA alimentar todas as etapas. O agente lê e escreve, mas **aprovação, contrato e exclusão pedem confirmação humana**. Toda ação do agente fica registrada.
27. **Refatoração da base primeiro**, mesmo atrasando a primeira entrega nova: o sistema nasce e cresce inteligente e escalável, sem preguiça no desenvolvimento.
28. **Online primeiro, leve** para sinal fraco, com rascunho salvo no aparelho se a conexão cair; offline completo fica para depois, se a prática pedir, para não pagar agora o custo e o risco de sincronização.
29. Sistema **gera o contrato pronto**; a assinatura acontece fora e o contrato assinado é anexado de volta.
30. **Cópia de segurança automática** e **exportação da obra completa** quando quiser.

## A ideia que amarra tudo: pendência com responsável e prazo

Toda solicitação vira uma pendência visível para quem precisa agir, com prazo desejado, prazo combinado, status e próxima ação. A tela inicial é a fila de pendências de cada pessoa: novas aguardando ciência, em elaboração, aguardando revisão/aprovação/verificação, vencendo e atrasadas. Obras recentes abaixo. Cada mudança de estado gera um aviso registrado, entregue no sistema e pelo botão de WhatsApp; amanhã, pelo canal oficial, sem mudar o fluxo.

## Fluxo completo

### 1. Solicitação e elaboração de orçamento
Diretor preenche a ficha (com o prazo desejado) e envia — **preencher e enviar a ficha é a solicitação**: o envio gera a pendência para o engenheiro, que dá ciência num clique, confirmando ou contrapropondo o prazo, e entra em elaboração. Não são dois cadastros; padrão análogo nas telas futuras: preencher o formulário da etapa gera a pendência correspondente. Obra já em andamento entra pela ficha na etapa atual, sem gerar solicitação e com as etapas anteriores sem registro. Quem criou a solicitação pode gerar o **link do cliente** para ele preencher os dados iniciais; o que voltar chega como sugestão para revisão e só então entra na ficha. Engenheiro sobe planilha (só dele) e anteprojeto, publicados para o diretor como **Rev. 00** com data e resumo → diretor pede revisão com motivo ou aprova internamente → revisão volta como Rev. 01, 02... → aceite do cliente registrado à parte.

Variantes vivem dentro da mesma solicitação, comparáveis lado a lado, cada uma com suas revisões; aprova-se uma.

### 2. Negociação e contrato
Desconto e condição comercial são registros sobre a revisão aprovada. Acréscimo/decréscimo de item gera revisão nova, que volta ao ciclo de aprovação. Fechada a negociação, o orçamento final vira contrato sem redigitar: dados puxados da ficha, link do cliente para os dados que faltam (sugestão revisável), valor, parcelas e escopo da variante aprovada. O sistema gera o contrato pronto; assinatura e pagamento são eventos registrados, com o assinado anexado; o prazo de entrega conta em dias corridos da data mais tarde entre assinatura e pagamento. Frete embutido no preço por m², como já é regra da Renovar.

### 3. Planejamento de entregas
Do contrato, o sistema sugere os marcos para trás a partir do prazo final — projeto montagem/legal + ART, partes do projeto de fabricação, fabricação, montagem, entrega — e os três ajustam caso a caso. Cada marco vira pendência com responsável e prazo.

### 4. Projetos solicitados com prazo
Diretor/encarregado solicitam cada projeto como solicitaram o orçamento: pendência, ciência com prazo combinado, elaboração, entrega com revisão e data.

- **Montagem/legal:** prancha única. Diretor e encarregado têm verificação obrigatória com prazo; o sistema cobra, registra quem viu e quem não viu, e segue mesmo sem verificação. Pedido de atualização é comentário; mudança na prancha gera revisão nova, que pede verificação de novo. ART anexada como marco do engenheiro junto dessa entrega.
- **Fabricação por partes:** lista padrão (pilares, vigas, terças, tesouras, fundação, cálices etc.) ajustável por obra. Diretor/encarregado solicitam cada parte na urgência da produção — forma liberada primeiro — e a fila do engenheiro ordena por prazo e prioridade.

### 5. Fabricação: checklist por peça
Cada peça é uma linha identificada, ligada à parte do projeto correspondente, com estados: a fabricar → fabricada → em cura → pronta (só depois da cura padrão do tipo) → montada. Qualquer um pode atualizar; a obrigação é do encarregado. A leitura principal é a lista simples do que falta e quando cada peça fica pronta.

### 6. Montagem e entrega
Registro de início, avanço, fotos e pendências de campo. Montagem parcial é decisão do diretor/encarregado; o sistema deixa claro o que já foi realizado, o que falta, o que pode dar erro e o que não fica pronto a tempo, sem bloquear. Conclusão e entrega fecham a obra com o histórico completo.

## Interface

- **Início:** fila de pendências por pessoa + obras recentes + busca por código/cliente/cidade. Diretor e encarregado no celular, botões grandes e linguagem simples; engenheiro no computador, mais denso.
- **Página da obra:** cabeçalho com código, cliente, cidade, etapa, prazo de entrega e próxima ação. Abas: Visão geral, Solicitação/Ficha, Orçamento (variantes e revisões), Contrato, Projetos, Fabricação, Montagem, Arquivos, Histórico.
- **Planejamento:** prazos de todas as obras numa lista/calendário, para enxergar choque de agenda antes de prometer data.
- **Produção:** lista das peças que faltam por obra, com data prevista de prontidão.
- **Avisos:** pendência nova e prazo vencendo, no sistema e por botão de WhatsApp com mensagem pronta, número salvo e editável na hora, link direto para a pendência.
- **Administração:** usuários, funções, pacotes de permissões e pedidos de permissão; painel de desenvolvedor para atuar como qualquer função, com aviso visível.

## Permissões

Cada função nasce com um pacote padrão; o administrador ajusta pessoa a pessoa. Permissão é conferida no servidor, nunca só escondida na tela.

| Recurso | Diretor | Engenheiro | Encarregado |
|---|---|---|---|
| Solicitar orçamento/projetos, definir prazo desejado | Sim | Sim | Projetos sim |
| Gerar link do cliente | Sim | Sim | Não |
| Revisar sugestões do cliente | Sim | Sim | Não |
| Ficha e dados do cliente | Sim | Sim | Só o necessário à obra |
| Planilha completa do orçamento | Não | Sim | Não |
| Resumo, anteprojeto, variantes | Sim | Sim | Não |
| Contrato e valores | Sim | Sim | Não |
| Projeto montagem/legal e verificação | Verifica | Elabora | Verifica |
| Partes de fabricação e urgência | Solicita | Elabora | Solicita |
| Checklist de peças e montagem | Atualiza | Atualiza | Atualiza (obrigação) |
| Arquivos Comercial | Sim | Sim | Não |
| Arquivos Tecnico | A decidir no uso | Sim | Sim |
| Usuários e permissões | Administra | Não | Não |
| Atuar como outra função | Não | Não | Não |

Desenvolvedor (Theophanes) atua como qualquer função, com registro. Vendedor e financeiro nascem como funções previstas, com pacotes a definir quando entrarem. O agente de IA tem identidade própria na API, com permissões próprias e confirmação humana para aprovação, contrato e exclusão.

## Base técnica que nasce na refatoração

- **Domínio modular:** obra, pendência, orçamento, contrato, projeto, peça, arquivo, aviso e usuário como módulos com regras próprias, sem lógica espalhada pela tela.
- **API versionada** como porta única: a própria interface usa a mesma API que o agente de IA vai usar, com autenticação por identidade, permissões conferidas no servidor, registro de quem fez o quê e proteção contra envio duplicado.
- **Eventos e fila de avisos:** toda mudança relevante gera evento registrado; o aviso nasce do evento e o canal de entrega (sistema, botão de WhatsApp, canal oficial amanhã) é trocável sem tocar no fluxo.
- **Sugestões externas:** link do cliente grava em área de sugestão, nunca direto no dado oficial; revisão aceita ou recusa campo a campo, com histórico.
- **Histórico único da obra:** linha do tempo com solicitações, prazos, revisões, aprovações, verificações, atualizações de produção e ações do desenvolvedor atuando como outra função ou do agente de IA.
- **Arquivos** continuam entrando pelo sistema, por causa do escopo `drive.file` do Drive; metadados no banco, conteúdo no Drive, permissão por pasta.
- **Cópia de segurança automática** do banco e **exportação da obra completa** (dados + arquivos) sob demanda.
- **Testes automatizados** das regras que não podem quebrar: permissões, revisões congeladas, prazos, cura e prontidão.
- **Online leve:** telas rápidas em sinal fraco, rascunho salvo no aparelho, aviso claro de "ainda não enviado"; base preparada para fila de envio futura.

## Etapas de construção — uso real o quanto antes

A ordem é a mais rápida para começar a usar de verdade, sem abrir mão da base escalável: a fundação entra enxuta, só com o que a primeira fatia usa, mas já no desenho final.

- **E0 — Fundação escalável (refatoração da base):** reorganizar o que já existe (login, ficha, Drive) nos módulos do domínio; funções diretor/encarregado/engenheiro/desenvolvedor com pacotes de permissões; painel de desenvolvedor atuando como qualquer função; API versionada com registro de ações; eventos e fila de avisos; cópia de segurança e exportação; testes das regras centrais; documentos do repositório atualizados. Inclui fechar a base atual: confirmar pasta da ficha de teste no Drive, excluir o teste, zerar o contador, cadastrar diretor e encarregado reais e os logins teste. **Pronto quando:** a ficha atual continua funcionando sobre a base nova, cada função enxerga só o que pode, e Theophanes consegue atuar como diretor e como encarregado no sistema real.
- **E1 — Solicitação e elaboração de orçamento (primeiro uso real):** diretor preenche e envia a ficha com prazo desejado → o envio gera a solicitação/pendência e o aviso no sistema + botão de WhatsApp → engenheiro dá ciência num clique confirmando/contrapropondo prazo → link do cliente para dados iniciais, com revisão das sugestões → upload de planilha privada e anteprojeto, resumo para o diretor, publicação como Rev. 00 → pedido de revisão com motivo e revisões seguintes congeladas → aprovação interna do diretor e aceite do cliente → variantes lado a lado e desconto como registro comercial. Arquivos mínimos desta etapa: enviar/listar/baixar nas pastas da obra com permissão, incluindo arquivo grande. **Pronto quando:** uma solicitação real atravessar do pedido à aprovação dentro do sistema, sem WhatsApp paralelo para controlar prazo e revisão.
- **E2 — Contrato e planejamento:** contrato gerado do orçamento final, link do cliente para os dados que faltam, assinatura fora com assinado anexado, registro de pagamento, contagem do prazo em dias corridos e marcos sugeridos para trás virando pendências. **Pronto quando:** um contrato real sair do sistema sem redigitar dado nenhum.
- **E3 — Projetos:** solicitação com prazo para montagem/legal (prancha única, verificação do diretor e do encarregado com cobrança e registro, comentários, revisão nova) com ART anexada, e fabricação por partes na urgência da produção. **Pronto quando:** um galpão real tiver os projetos solicitados, entregues e verificados pelo sistema.
- **E4 — Peças e produção:** checklist por peça individual, cura padrão por tipo, lista simples do que falta e quando fica pronto. **Pronto quando:** o encarregado atualizar a produção pelo celular e a lista de faltantes bater com a fábrica.
- **E5 — Montagem:** registro de avanço, fotos, pendências de campo, montagem parcial com prontidão e risco claros, conclusão e entrega. **Pronto quando:** uma montagem real for acompanhada do início à entrega no sistema.
- **E6 — Canal oficial de WhatsApp e visão geral de prazos:** envio automático pelo número da empresa atrás da mesma fila de avisos, e planejamento de todas as obras numa tela só. **Pronto quando:** o aviso sair sozinho, sem toque, e o choque de agenda aparecer antes de prometer data.

A ligação com o gerador de anteprojeto do Revit e a ponte RFEM → Revit entram puxadas pelas etapas E1/E3, quando o galpão real pedir, sem virar frente separada. Vendedor e financeiro entram quando a operação pedir, sobre a base de funções e permissões já pronta.
