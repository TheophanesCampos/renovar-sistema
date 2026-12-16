# Plano da ficha

Documento de partida para a sessão que vai desenvolver a ficha.
**[D]** decidido · **[P]** proposta · **[V]** verificar antes de usar

## 1. Objetivo
O dono pede um orçamento sozinho, pelo celular ou computador, e o engenheiro recebe os dados completos e padronizados.

Meta: galpão simples preenchido em menos de 3 minutos. **[P]**

## 2. Entrega 1 (escopo)
- Entrar com conta Google **[D]**
- Criar, salvar rascunho, enviar e editar ficha
- Engenheiro completa a parte técnica
- Lista de fichas com status
- Anexos no Drive
- Baixar o JSON da ficha

**Fora:** orçamento, preços, frete, contrato, cronograma e tela do encarregado.

## 3. Onde roda
- Web app instalável (PWA) para Android, iPhone e computador. **[D]** nos aparelhos, **[P]** na forma
- Cloudflare Workers + D1 + Drive. **[P]**
- Tela pensada primeiro para celular: botões grandes, teclado numérico nas medidas, uma etapa por tela.

## 4. Acesso
- Login com Google, só para e-mails cadastrados, cada um com um perfil: dono, engenheiro, encarregado. **[D]** Google, **[P]** lista
- Cloudflare Access com Google como provedor, validando o token no servidor. **[D]** Limite do plano gratuito **[V]**
- Permissão conferida no servidor, nunca só escondida na tela. **[D]**

## 5. Telas
| # | Tela | Quem |
|---|---|---|
| 1 | Entrar | todos |
| 2 | Minhas fichas: cliente, cidade, status, data; botão Nova ficha | D, E |
| 3 | Cliente e obra | D |
| 4 | Galpão | D |
| 5 | Mezanino e piso | D |
| 6 | Lado a lado, com desenho visto de cima | D |
| 7 | Água e anexos | D |
| 8 | Revisão: resumo, avisos e pendências; botão Enviar | D |
| 9 | Técnico | E |

Barra de progresso, voltar sem perder dados, salvamento automático a cada campo.

## 6. Campos
"Não sei" vale em todo campo do dono, exceto nome, cidade e uso; vira pendência para o engenheiro. **[P]**

| Tela | Campo (chave no JSON) | Tipo | Obrigatório | Aparece quando |
|---|---|---|---|---|
| 3 | `cliente.nome`, `cliente.telefone` | texto, telefone | sim | |
| 3 | `obra.cidade` | lista + outra | sim | |
| 3 | `obra.localizacao` | link ou "usar minha posição" | não | |
| 3 | `obra.prazoDesejadoDias` | número | não | |
| 4 | `galpao.uso` | comercial, academia, depósito, secador, oficina, galpão rural/máquinas, indústria, igreja/eventos, outro | sim | |
| 4 | `galpao.naves.quantidade` | 1, 2, 3, 4 | sim | geminado = uma obra só |
| 4 | `galpao.naves.larguras[]` | m, editáveis, soma conferida = largura total | sim | só com mais de 1 nave; cada nave até 23 m |
| 4 | `galpao.largura`, `comprimento`, `peDireito` | m | sim | largura = soma das naves |
| 4 | `galpao.pavimentos` | 1, 2, 3+ | sim | |
| 4 | `galpao.vaoLivreDesejado` | m | não | |
| 4 | `galpao.telhado.aguas` | 2, 1, não sei | sim | |
| 4 | `galpao.telhado.cobertura`, `telha` | sim/não; galvanizada, termoacústica | sim | telha só com cobertura |
| 5 | `mezanino.tipo` (um só por galpão **[D]**; casos diferentes vão em observações) | total, parcial, não | sim | |
| 5 | `mezanino.de`, `mezanino.ate` | m a partir da frente | sim | parcial |
| 5 | `escada`, `esperaLaje` | sim/não | sim | |
| 5 | `piso.tem`, `piso.trafego` | sim/não; leve (pedestres/carros), medio (empilhadeira), pesado (caminhões) | sim | tráfego só com piso; espessura 10/12/15 cm |
| 6 | `lados.<lado>.divisa` | sim/não | sim | |
| 6 | `lados.<lado>.alvenaria` | não, blocos, placas (só o tipo) | sim | altura é do engenheiro, no bloco técnico |
| 6 | `lados.<lado>.telha` | sim/não + tipo | não | faixa de/até é do engenheiro, no bloco técnico |
| 6 | `lados.<lado>.portoes[]` | qtd, largura, altura | não | |
| 6 | `lados.<lado>.beiral`, `marquise` | m (0 = não tem) | não | |
| 6 | `lados.esquerda/direita.platibanda`, `lados.<lado>.calha` | sim/não | sim | platibanda só nas laterais; frente/fundo são oitões |
| 7 | `captacaoAgua` | sim/não | sim | |
| 7 | `anexos[]` | foto, croqui, áudio, arquivo | não | |
| 7 | `observacoes` | texto | não | |

Lados: frente, fundo, esquerda, direita, **olhando da rua**. Botão "copiar para o outro lado".

### Técnico (E)
| Chave | Conteúdo |
|---|---|
| `tecnico.vaosPorticos[]` | vãos entre pórticos, em m (avisar acima de 7,20) |
| `tecnico.apoioFrente`, `apoioFundo` | tesoura ou viga inclinada (sem `portico`) |
| `tecnico.pilaresIntermediarios` | pilares de oitão por nave; vários valem com viga, par em duas águas só avisa |
| `tecnico.inclinacaoPct` | inclinação técnica, é a que vale; padrão 20 |
| `tecnico.baldrameDesnivel` | desnível opcional do baldrame (positivo sobe); vazio = topo logo abaixo do piso |
| `tecnico.fechamentoLados.<lado>` | altura da alvenaria e faixa da telha (de/até) por lado |
| `tecnico.secoesPilares` | largura ao longo do comprimento, profundidade atravessando o galpão; lateral incl. cantos/geminado, oitão, intermediário (mezanino) |
| `tecnico.mezanino` | pé-direito e sobrecarga |
| `tecnico.protensao` | sim/não e em quais peças |
| `tecnico.fundacao` | solo, cálice, sapata |
| `tecnico.secador` | equipamentos, cargas, poços, moegas (uso secador) |
| `tecnico.observacoes` | texto |

## 7. Avisos (não bloqueiam o envio)
| Condição | Aviso |
|---|---|
| Platibanda e beiral na mesma lateral | Conferir |
| Soma das naves ≠ largura total, ou nave acima de 23 m | Conferir |
| Viga em duas águas com nº par de pilares de oitão | Conferir (não trava) |
| Pilar/toco/geminado caindo em portão (posição estimada) | Ajustar vão, portão ou apoio |
| Beiral em lado de divisa | Invade o vizinho |
| Portão mais largo que o lado ou mais alto que o pé-direito | Conferir medidas |
| Captação sem calha em nenhum lado | Falta calha |
| Tráfego pesado (caminhões) | Revisar espessura e armação do piso |
| Largura acima de 23 m | Fora do padrão da tesoura Delta |
| Mezanino parcial fora do comprimento ou "de" maior que "até" | Conferir |

## 8. Status e prazo
Rascunho → Enviada → Completada → (etapas seguintes no `plano.md`)

- Dono edita em Rascunho e Enviada; depois disso, a alteração fica registrada e avisa o engenheiro. **[D]**
- **O prazo de entrega conta quando assinatura e pagamento tiverem acontecido: início = a data mais tarde das duas, em dias corridos.** **[D]**
- Guardar `contrato.dataAssinatura` e `contrato.dataPagamento`; sem as duas, mostrar "prazo não iniciado". Entra na fase do contrato, não na entrega 1.
- O texto dos contratos precisa dizer o mesmo: hoje há cláusulas que divergem.

## 9. Dados (D1) **[P]**
| Tabela | Colunas principais |
|---|---|
| `usuarios` | email, nome, perfil, ativo |
| `fichas` | id, codigo (AAAA-NNN), status, cliente, cidade, dados (JSON), versao, criado_por, datas |
| `historico` | ficha_id, usuario, quando, o que mudou |
| `anexos` | ficha_id, tipo, nome, drive_id, enviado_por |

A ficha inteira fica no JSON; só o que a lista filtra vira coluna. O código é gerado no servidor. Gravação com versão, para dono e engenheiro não se sobrescreverem.

## 10. Drive
- Estrutura: `Renovar-Sistema/AAAA-NNN Cliente - Cidade/Comercial` e `/Tecnico`, mais `ficha.json`. A pasta raiz `Renovar-Sistema` é criada pelo app. **[D]**
- A pasta é criada ao enviar a ficha. Se o Drive falhar, a ficha é enviada mesmo assim, fica com a pasta pendente e o engenheiro vê o botão "Tentar de novo" (também atualiza o `ficha.json`). **[D]**
- Feito em 2026-12-16: OAuth publicado "Em produção" (sem verificação, escopo `drive.file`), refresh token cifrado no D1 (AES-GCM, chave `ENC_KEY` como segredo do Worker). **[F]**
- Acesso ao Drive por OAuth da conta do engenheiro, autorizado uma vez; conta de serviço não serve, pois não grava em Drive pessoal. **[D]**
- Pasta da obra: `AAAA-NNN Cliente - Cidade`, com `Comercial`, `Tecnico` e a ficha em JSON dentro; o número vem do servidor. **[D]**
- Com a permissão `drive.file`, o app só enxerga o que ele mesmo criou ou o que for escolhido pelo seletor. Deixar o app criar a pasta raiz. **[V]**
- App OAuth em modo "Teste" expira o acesso em poucos dias; publicar antes de usar de verdade. **[V]**

## 11. Ligação com o Revit
A exportação é o contrato **2.0** (`docs/contrato-solicitacao-plugin.md`,
briefing em `docs/briefing-agente-plugin.md`). A ficha simples traz o
pedido; o bloco técnico do engenheiro traz o que o gerador usa:

| Ficha | Exportação 2.0 |
|---|---|
| `galpao.naves` (quantidade + larguras) | `galpao.naves`, soma = `galpao.largura` |
| `tecnico.vaosPorticos` (soma = comprimento) | `tecnico.vaosPorticos`, cada vão até 7,20 m |
| `tecnico.inclinacaoPct` | `tecnico.cobertura.inclinacaoPct` (é a que vale) |
| `tecnico.apoioFrente`, `apoioFundo` | `tecnico.frente/fundo.apoio` (`tesoura\|viga`) |
| `lados.esquerda/direita.platibanda` | idem + resumo `tecnico.platibanda` (só laterais) |
| `lados.<lado>.alvenaria` (tipo) + `tecnico.fechamentoLados` | `lados.<lado>.alvenaria {tipo, altura}`, `telha {tipo, de, ate}` |
| `baldrame.onde` + `tecnico.baldrameDesnivel` | `adicionais.baldrame` + `tecnico.baldrame` derivado (tocos T#, H=vao/12) |

## 12. Etapas e aceite
| # | Etapa | Pronto quando |
|---|---|---|
| 1 | Protótipo das telas 3 a 8, sem servidor | O dono preenche no celular dele e as dúvidas viram ajustes |
| 2 | Login, perfis e banco | E-mail fora da lista não entra |
| 3 | Salvar, enviar, listar, editar | Fechar no meio e reabrir sem perder nada |
| 4 | Tela técnica e JSON | Ficha exemplo gera um gabarito aceito pelo formato |
| 5 | Anexos no Drive | Foto do celular aparece na pasta da obra |

Testar em Android, iPhone e computador.

## 13. Em aberto
- [ ] E-mails Google do dono e do encarregado
- [ ] Lista de cidades
- [x] Endereço do app: subdomínio de camposeng.com.br (`renovar.camposeng.com.br`: o app guarda todo o histórico da obra, do pedido de orçamento ao contrato e aos projetos)
