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
