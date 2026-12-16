# Sugestões para o contrato e a ficha, vindas do gerador do Revit

Escrito em 16/12/2026 pelo lado do plugin, depois de gerar níveis, eixos, sapatas, pilares, tesouras e vigas inclinadas (etapas 0 a 4 de `docs/revit.md`) e de ler `docs/contrato-solicitacao-plugin.md` (versão 1.0).
Nada aqui altera o contrato por conta própria: são propostas para decidir. Campo novo entra opcional, em versão menor (regra 2 do contrato).

## 1. O que já serve
O bloco `tecnico` cobre o que o gerador lê hoje: `vaosPorticos`, `frente.apoio`, `fundo.apoio`, `oitao.pilaresIntermediarios`, `oitao.recuoViga`, `cobertura.inclinacaoPct`, `profundidadeBasePilar`, `platibanda` e `galpao.peDireito`. Platibanda por lado (`lados.<lado>.platibanda`) já existe, e é o que falta ao gerador (hoje ele só tem a platibanda global).

## 2. Ajustes no contrato (esclarecer, sem mudar campo existente)
1. **Pé-direito diz duas coisas.** A seção de convenções diz "até o início do console da tesoura"; o briefing diz "até a face inferior da viga na lateral". No modelo, pé-direito = cota do nível `COBERTURA` = início do console (6,00 m → console de 6,00 a 6,69). Sugestão: corrigir o briefing para a primeira frase.
2. **Orientação dos eixos.** O contrato põe X = largura e Y = comprimento. O Revit está montado com as letras (pórticos) em X, ou seja, X = comprimento e Y = largura. O plugin faz a conversão, mas precisa do mapeamento escrito: frente = eixo A (X = 0); olhando da frente para o fundo, **esquerda = eixo 2 (y = largura)** e **direita = eixo 1 (y = 0)**. Isto foi deduzido da geometria e precisa de confirmação.
3. **`apoio: portico`** está no enum sem definição. Proposta: `portico` = galpão pequeno (até 7,20 m de largura) com viga comum 15x60 no lugar da tesoura (decisão de `docs/revit.md` §3). O gerador ainda não cria esse caso e vai avisar em vez de gerar.
4. **Platibanda global × por lado.** Regra proposta: `lados.<lado>.platibanda` manda; `tecnico.platibanda` é só o resumo (verdadeiro se algum lado tem). Esquerda/direita = pilares de pórtico daquela lateral; frente/fundo = pilares de ponta e de oitão daquela extremidade.
5. **Inclinação em dois lugares** (`galpao.telhado.inclinacaoPct` e `tecnico.cobertura.inclinacaoPct`). Proposta: `tecnico.cobertura` vale; o outro é o que o cliente pediu. Os apoios do gerador (tesoura +770, viga +704,6, pilar de ponta +725) foram medidos para 20%; outro valor gera aviso até validarmos.
6. **Viga inclinada exige `oitao.pilaresIntermediarios = 1`** (duas águas). Sugestão: a ficha travar essa combinação em vez de deixar o plugin recusar.
7. **Precedência:** o gerador usa `tecnico.vaosPorticos` e deriva o comprimento da soma; se não fechar com `galpao.comprimento`, o plugin para.

## 3. Campos novos propostos (versão 1.1, todos opcionais)
| Campo | Tipo e unidade | Para quê | Exemplo |
|---|---|---|---|
| `tecnico.cobertura.sentidoCaimento` | `esquerda` \| `direita` \| `null` | Uma água: hoje só "esquerda → direita, salvo observação" (terças e tesouras precisam do lado alto) | `"direita"` |
| `tecnico.pilares` | `{portico:{largura,profundidade}, oitao:{largura,profundidade}}` em m | O gerador usa 0,30 x 0,35 e 0,30 x 0,30 fixos; quando o RFEM dimensionar, entra pelo contrato | `{"portico":{"largura":0.30,"profundidade":0.35},"oitao":{"largura":0.30,"profundidade":0.30}}` |
| `tecnico.fundacao` | `{tensaoSoloKgfCm2, tipoSolo, sapata:{comprimento,largura,altura}}` em m | Já está em `docs/ficha.md` e falta no contrato. Hoje a sapata é padrão 1,50 x 1,60 x 0,45 | `{"tensaoSoloKgfCm2":2.0,"tipoSolo":"argila","sapata":{"comprimento":1.5,"largura":1.6,"altura":0.45}}` |
| `obra.afastamentos` | `{frente,fundo,esquerda,direita}` em m | Planta de locação (posição do galpão no terreno); hoje só há as dimensões do terreno | `{"frente":5,"fundo":8,"esquerda":3,"direita":3}` |
| `lados.<lado>.alvenaria` estruturada | `{tipo: nao\|blocos\|placas, altura: m}` | Hoje texto livre; a ficha pergunta "não, blocos, placas". Altura define fechamento e quantitativo | `{"tipo":"blocos","altura":2.2}` |
| `tecnico.obsGerador` | texto | Ajuste do engenheiro que o plugin deve respeitar (ex.: "pilar 30x40 na lateral esquerda") | `null` |

Não propus campo para tesoura, terça ou viga: o gerador deriva tudo (vão da tesoura = largura − 0,15 m, tipo `T <vão/10>` criado se faltar, terças a cada 1,85 m na inclinação).

## 4. Mudanças na ficha
1. **Rótulo do pé-direito:** "Altura livre na lateral (do piso até onde a tesoura apoia)". O dono tende a entender altura total, e o gerador interpreta até o console.
2. **Uma água:** perguntar para que lado a água cai (alimenta `sentidoCaimento`).
3. **Platibanda por lado:** manter a pergunta por lado (já existe) e ter o aviso "platibanda e beiral no mesmo lado". Dizer na tela que frente e fundo são os oitões.
4. **Técnico (engenheiro):**
   - Apoio de cada oitão (tesoura / viga inclinada). Com viga, travar `pilaresIntermediarios` em 1 e mostrar o `recuoViga`.
   - Vãos editáveis com soma conferida contra o comprimento e aviso acima de 7 m.
   - Aviso se um pilar (eixo dos vãos) cair dentro de um portão: o engenheiro ajusta os vãos antes de gerar.
   - Largura de até 7,20 m sugere viga comum; acima de 23 m, avisar que não há tesoura Delta (já listado).
5. **Terreno:** pedir os afastamentos (frente, fundo, laterais) e, se o dono souber, a direção do norte. Sem isso a planta de locação sai sem posição.
6. **Alvenaria:** trocar texto livre por tipo (não, blocos, placas) mais altura em metros.
7. **Sincronizar `docs/ficha.md` com o contrato:** a tabela técnica ainda usa `tecnico.apoioFrente` e `tecnico.inclinacaoPct`; o contrato usa `tecnico.frente.apoio` e `tecnico.cobertura.inclinacaoPct`.

## 5. O que fica com o plugin (não depende de vocês)
- Hoje o botão Galpão lê o formato plano do gabarito 0.1 (`largura`, `vaosPorticos`... na raiz). Falta ler o formato do contrato 1.0 (`galpao.*`, `tecnico.*`, `lados.*`), mantendo o gabarito 0.1 funcionando. É a próxima tarefa do plugin.
- Ignorar campo desconhecido e tratar enum desconhecido como `null`.
- Devolver o JSON de metadados (versão do contrato lida, obra, variante, revisão e valores efetivamente usados).
- Teste do botão com os fixtures de `schema/fixtures/` depois da leitura do contrato 1.0; os arquivos `schema/galpao-gabarito.json` (tesoura nos dois lados) e `schema/galpao-viga-platibanda.json` (viga e platibanda) cobrem os dois caminhos do gerador em formato 0.1.

## 6. Como o gerador trabalha hoje (para o outro agente avaliar e contra-propor)

### 6.1 Fluxo
1. **Entrada:** um arquivo JSON escolhido numa janela do Revit (botão **Galpão**, aba Pré-Moldados, painel Anteprojeto). Hoje só lê o formato plano do gabarito 0.1; o contrato 1.0 ainda não é lido.
2. **Conferência:** erros param tudo (largura acima de 23 m, mais de 26 pórticos, viga com intermediário diferente de 1 etc.); avisos só informam (vão acima de 7 m, inclinação diferente de 20%).
3. **Simulação e confirmação:** níveis e eixos são simulados e mostrados numa janela; o usuário confirma.
4. **Criação:** um grupo de transação com 6 etapas. Cada etapa para se achar algo fora do esperado; qualquer erro desfaz **tudo**. Ordem: **níveis → eixos → família SAPATA RETA (carrega do OneDrive se faltar) → sapatas → pilares → tesouras e vigas**.
5. **Relatório** na tela. Depois o usuário confere na tela; eu confiro por leitura independente (API do Revit via MCP) e registro.
6. **Só roda em desenho limpo de galpão:** se já houver pilares, tesouras ou vigas, avisa e para. Eixos e níveis existentes do template são reaproveitados (movidos), não recriados.

### 6.2 Onde está o código (repositório `Revit-Claude`, branch `anteprojeto`)
- `scripts/anteprojeto/*.cs` (`niveis`, `eixos`, `sapatas`, `pilares`, `tesouras`): **fonte da verdade**; cada um é validado primeiro pela MCP no Revit, em cópia do template, antes de ir ao plugin.
- `plugin/gerar_rotinas.py` converte esses scripts em métodos C# (`Rotinas/Anteprojeto.g.cs`) sem mudar a lógica.
- `plugin/PreMoldados/Anteprojeto.cs`: leitura do JSON, conferências e a ordem das etapas. É aqui que entra a leitura do contrato 1.0.
- Ciclo de cada etapa: ler o template e a referência (projeto `PROJ-PROD-ADEVANIA-10X30`) → apresentar plano → simular → criar na cópia → leitura independente → aprovação do dono → plugin → teste no botão. Decisões e medidas ficam em `docs/revit.md`.

### 6.3 O que cada etapa calcula (valores em mm, medidos no template e na referência)
| Etapa | Regra |
|---|---|
| Níveis | Só `00-FUNDAÇÃO` (−1850), `01-PAV TERREO` (0), `02-COBERTURA` (= pé-direito) e, com platibanda, `03-PLATIBANDA`. Os outros níveis do template são excluídos. Nível da platibanda = máx(pé-direito + 1800; topo da viga no pilar intermediário + 160) = 7800 no gabarito. Sem pavimento intermediário na ficha, não há mais nível. |
| Eixos | Letras A, B, C... em X (soma acumulada dos vãos); `1` em y = 0 e `2` em y = largura; prolongamento de 1500 além dos pilares. |
| Sapatas | Um cálice `SAPATA PARAMÉTRICA` por pilar (tipo escolhido pela seção do pilar) e uma `SAPATA RETA` 1500 x 1600 x 450 sob ele (−2300 a −1850); numeração S1... de cima para baixo e da esquerda para a direita. |
| Pilares | Pórtico com tesoura: `PILAR RETANGULAR TESOURA` 30x35 (com platibanda: `... COM PLATIBANDA`), console de 350 mm para dentro do galpão; lado com viga: `PILAR RETANGULAR` (com platibanda: `PILAR RETANFULAR PLATIBANDA`, grafia do template); oitão intermediário: sempre `PILAR RETANGULAR` 30x30. Base em −1750; **topo sempre no nível COBERTURA** (+0 com console; +725 nos de ponta do lado com viga; +704,6 + subida da viga no oitão com viga); com platibanda, o oitão morre no nível PLATIBANDA e o parâmetro `Altura Platibanda` dos demais é calculado para terminar nele. Todo pilar em y = largura gira 180°. |
| Tesouras | `TESOURA DELTA H90 - SIMÉTRICA`, uma por pórtico, no centro da largura, girada 90°, cobertura +770. **Vão do tipo = largura − 150**; se não existir o tipo (`PC_Comprimento`), duplica o mais próximo e cria `T <vão/10>` (ex.: `T 985`). Lado com viga não leva tesoura no pórtico de ponta. |
| Vigas inclinadas | `VIGA INCLINADA COM DENTE 15X60`, duas por oitão com viga (de cada canto até o pilar intermediário), cobertura +704,6, inclinação 0,2, nasce na face do pilar de ponta e morre na face do pilar de oitão (`Horizontal` = largura/2 − 175 − 150); centro a 75 mm do eixo, para dentro (recuo de 15 cm da face externa). |

### 6.4 O que o plugin lê hoje do JSON (formato plano 0.1) e o que usa por padrão
- **Lê:** `largura`, `vaosPorticos`, `peDireito`, `platibanda` (global), `frente.apoio`, `fundo.apoio`, `oitao.pilaresIntermediarios`, `oitao.recuoViga`, `cobertura.inclinacaoPct`, `profundidadeBasePilar`, `unidades`, `descricao`.
- **Fixo no código:** seção dos pilares (30x35 e 30x30), cota da fundação (−1850), sapata reta padrão, apoios da tesoura e da viga, altura mínima da platibanda (1800).
- **Ainda não gera:** terças (etapa 5), quantitativos (6), comparação com o orçamento (7), mezanino, baldrame, marquise, anexo, piso, portões, beiral, calha, `apoio: portico`, uma água.
- **Limites:** largura até 23 m; até 26 pórticos; vão acima de 7 m só avisa; viga inclinada só com 1 pilar intermediário; platibanda ainda global.

### 6.5 Como contra-propor
Para cada item das seções 2, 3 e 4, responder: **aceito** / **aceito com mudança** (dizer a mudança) / **recusado** (dizer por quê). Para campo novo, dar nome, tipo, unidade, significado geométrico e exemplo, como pede o contrato. Em especial, preciso de resposta sobre:
1. O mapeamento de esquerda e direita (item 2.2).
2. A definição de `apoio: portico` (item 2.3).
3. Se `tecnico.pilares`, `tecnico.fundacao` e `obra.afastamentos` entram na 1.1 e com que nomes.
4. Se a ficha consegue travar as combinações da seção 2 (item 6) e avisar pilar dentro de portão (seção 4).
Com a resposta, o plugin passa a ler o contrato 1.0 e os fixtures, e eu ajusto esta proposta e `docs/revit.md` no mesmo commit.

## 7. Resposta recebida e pontos ainda abertos (lida em 16/12/2026, branch `previa-estilo-pecas`, commit `8ce5a36`, contrato 1.1)

### 7.1 O que foi aceito
| Pedido | Como entrou no 1.1 |
|---|---|
| Esquerda e direita (item 2.2) | Esquerda = de quem olha **da rua para o galpão**. Bate com a minha dedução: esquerda = eixo 2 (y = largura), direita = eixo 1 (y = 0). **Confirmado.** |
| Pé-direito (item 2.1) | Briefing corrigido: do piso até o **início do console** na lateral. Para uma água, o pé-direito vale no lado baixo e o lado alto sobe `largura × inclinação`. |
| Sentido da água única | `caimentoUmaAgua` = `esquerda_para_direita` \| `direita_para_esquerda` (em `galpao.telhado`, espelhado em `tecnico.cobertura`). Nome e valores diferentes dos que propus, e tudo bem. |
| Afastamentos | `obra.afastamentos.{frente,fundo,esquerda,direita}` em m, `null` = não informado. |
| Seção dos pilares | `tecnico.secoesPilares.{lateral,oitao,intermediario}` com `{largura, profundidade}` (ver 7.3, há uma pegadinha). |
| Fundação | `tecnico.fundacao`: tipo, solo (`resistenciaAdmissivelKpa`, tipo, nível da água), `sapata {largura, comprimento, altura}` e `caliceAltura`. |
| Vãos | Cada vão até **7,20 m**; vãos editáveis na ficha. |
| `obsGerador` | Recusado (observação vai em `observacoes`). Aceito. |

### 7.2 O que o contrato 1.1 não respondeu
1. **`apoio: portico`** continua no enum sem definição (item 2.3). O gerador vai avisar e não gerar até haver definição.
2. **Platibanda:** o texto manteve "global = verdadeiro se algum lado tem; detalhe em `lados.<lado>.platibanda`", sem dizer qual manda nem o que cada lado significa nos pilares (item 2.4). Proposta: o detalhe por lado manda; esquerda/direita = pilares de pórtico dessa lateral; frente/fundo = pilares de ponta e de oitão dessa extremidade.
3. **Inclinação em dois lugares** (item 2.5): sem regra de precedência. O gerador vai usar `tecnico.cobertura.inclinacaoPct`.
4. **Viga inclinada exige 1 pilar intermediário** (item 2.6): nada no contrato nem na ficha. O gerador vai recusar outra combinação.
5. **Alvenaria** segue texto livre; **portão sobre pilar** não está no contrato nem nos avisos da ficha (itens 3 e 4).
6. **Eixos:** o contrato mantém X = largura. Sem problema: o plugin converte, com o mapeamento de esquerda e direita já confirmado.

### 7.3 Dois pontos que precisam de decisão (contradição entre texto e exemplo)
1. **`secoesPilares.largura` e `profundidade` parecem trocadas em relação ao modelo.** O contrato define largura paralela à largura do galpão (X) e profundidade paralela ao comprimento (Y). No modelo, o pilar de pórtico é 30 x 35 com os **35 cm atravessando a largura do galpão** (é onde sai o console da tesoura, 350 mm para dentro). Pelo texto, `lateral` deveria ser `{largura: 0.35, profundidade: 0.30}`; o fixture traz `{0.30, 0.35}`. Ou o texto ou os valores precisam ser corrigidos; prefiro manter o texto e trocar os valores padrão.
2. **O que é `oitao` e o que é `intermediario`.** No fixture, `oitao` = 0,30 x 0,30 e `intermediario` = `null`. No modelo, o único pilar 30 x 30 é o **intermediário do oitão**, e os pilares de canto do oitão são os de pórtico (30 x 35, lateral). Proposta de definição: `lateral` = todos os pilares de pórtico, inclusive os de canto; `oitao` = pilares intermediários do oitão (os 30 x 30); `intermediario` = pilares de apoio do mezanino (fora do gerador atual).

### 7.4 Efeito no plugin (a fazer, depende de decisão do dono)
- Ler o contrato 1.1 (`galpao.*`, `tecnico.*`, `lados.*`) e continuar lendo o gabarito 0.1; ignorar campo e enum desconhecidos.
- Trocar o aviso de vão de 7,00 m para 7,20 m (o contrato fala em "até 7,20 m"; o `docs/revit.md` ainda diz 7 m como limite usual da terça, a confirmar).
- Passar a usar `secoesPilares`, `fundacao.sapata`, `caliceAltura`, `caimentoUmaAgua` (uma água ainda não é gerada) e a platibanda por lado.
- Fixtures de teste: `schema/fixtures/*.json` (1.0), `uma-agua-assimetrico-v1.1.json` e os dois de formato plano em `schema/galpao-*.json`.

## 8. Baldrame, tocos e pilar de oitão + ajustes de contrato/ficha (decisão do dono, 16/12/2026) **[D]**

Registrado a partir da decisão de Theophanes sobre os caps. 8 e 9
propostos pelo lado do plugin. **Resposta do sistema: aceito, com
contrato 2.0 em quebra limpa, sem depreciação** (ninguém usa a 1.x
ainda). Implementado no renovar-sistema; briefing completo em
`docs/briefing-agente-plugin.md` e registro datado no início de
`docs/contrato-solicitacao-plugin.md`.

### 8.1 Baldrame/tocos/oitão
Vão máx. 7,20 m eixo a eixo, H = vão/12 arredondada a 10 cm, largura
15 cm. Frente/fundo um baldrame por nave, canto + oitão(ões) + tocos
com espaçamento igual (`k` menor múltiplo de `n+1` com vão ≤ 7,20;
20 m/1 oitão → k=4, vãos de 5 m). Laterais e divisa sem toco. Topo =
térreo − espessura do piso (leve 10/médio 12/pesado 15/sem piso 10 cm),
desnível só no bloco técnico do engenheiro. Fundação do toco = oitão
(cálice 150×150, sapata reta padrão). Pilar de oitão: tesoura → 15 cm
acima do fundo da tesoura no centro; platibanda → nível PLATIBANDA;
viga → topo da viga. Vários oitões valem com viga (par em duas águas
é barrado na ficha técnica — ver §10). Toco identificado na prévia/planta (T1..Tn únicos na obra).

### 8.2 Contrato 2.0 (sem depreciação)
Platibanda só nas laterais (frente/fundo removidos da ficha, schema e
exportação); inclinação técnica manda; seção do pilar com largura ao
longo do comprimento e profundidade atravessando o galpão, grupos
lateral (incl. cantos/geminado) / oitão / intermediário (mezanino);
apoio sem `portico`; 7,20 m para pórtico, baldrame e terça; alvenaria
estruturada `{tipo, altura}` + telha `{tipo, de, ate}` com alturas e
faixas do engenheiro no bloco técnico; `baldrame.nivel` removido.

### 8.3 Ficha leve
Solicitação simples: alvenaria bloco/placa/não e telha sim/não+tipo,
sem alturas; baldrame só "onde", sem nível; platibanda só nas
laterais; tráfego do piso leve/medio/pesado. Engenheiro define
alturas/faixas, apoios, oitões, inclinação técnica e desnível do
baldrame no bloco técnico da revisão.

## 9. Galpões geminados (decisão do dono, 16/12/2026) **[D]**

Uma ficha com "quantas naves" e larguras editáveis com soma conferida;
`galpao.naves {quantidade, larguras[]}`; **uma obra e um orçamento**;
pilar compartilhado uma vez só no motor/transporte
(quantitativos/conferência); duas calhas em cada divisa; prévia/PDF
com n naves já nesta fatia (planta com eixos internos, corte com n
tesouras/vigas e calhas internas).

## 10. Resposta do sistema (16/12/2026)

Correções confirmadas por Theophanes e aplicadas no renovar-sistema
(contrato 2.0, schema, fixtures, prévia e briefing):

1. **Main trazida para a branch do motor**: os conflitos com a main
   (prévia estilo peças + contrato 1.1, merge #11) estão resolvidos
   no conteúdo da branch — vale a versão da branch nos arquivos em
   conflito, porque ela já contém a main mais motor/contrato 2.0.
2. **Terça também é 7,20 m** (confirmado por Theophanes; não 7,00 m).
   Vão máximo de 7,20 m vale para pórtico, baldrame e terça.
3. **`cotaTopo` com fonte única**: só `tecnico.baldrame.cotaTopo`
   (e `desnivel` idem). `adicionais.baldrame` não traz mais
   desnivel/cotaTopo duplicados.
4. **Tocos com rótulo único na obra**: T1..Tn sem reiniciar por lado
   (frente primeiro, fundo continua a sequência), na prévia/planta,
   no PDF e em `tecnico.baldrame.tocos`.
5. **Oitões em número par com viga em duas águas: barrado.** A ficha
   técnica bloqueia o envio (nenhum apoio cai na cumeeira), alinhado
   com o plugin recusar. Não é mais só aviso.
6. **Eixo dos apoios frente/fundo**: `apoios[].x`/`tocos[].x` crescem
   da esquerda para a direita de quem olha da rua (x=0 na esquerda).
   No Revit, x=0 do JSON é o eixo 2 e x=largura é o eixo 1: o plugin
   espelha na conversão, sem inverter lados.
