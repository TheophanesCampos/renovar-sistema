# Gerador de anteprojeto no Revit

Documento de partida para a sessão de desenvolvimento do gerador. Cada dado está marcado como:

- **[D]** decidido pelo engenheiro
- **[R]** lido no repositório `revit-claude`
- **[V]** dedução ou dado ainda não conferido: **verificar no Revit antes de usar**

## 1. Objetivo e limites
A partir de um JSON, criar numa cópia do template o modelo de um **galpão térreo**, com eixos, fundação, pilares, cobertura e terças, e devolver quantitativos.

É pré-dimensionamento para anteprojeto e orçamento. Não substitui o cálculo estrutural. O relatório deve dizer isso.

**Fora da primeira versão:** mezanino, lajes, baldrames, marquise, platibanda, beiral especial, alvenaria, fechamentos, portões, armação e pranchas.

## 2. Onde trabalhar
- Código no repositório `revit-claude`, pasta `plugin/`, como painel **Anteprojeto** da aba Pré-Moldados. **[D]**
- Revit 2025, .NET 8, `dotnet build -c Release -p:Instalar=true` com o Revit fechado. **[R]**
- Valem as regras do `CLAUDE.md` do `revit-claude`: ler antes de alterar, confirmar, trabalhar só em cópia de teste, validar o script pelo MCP antes de levar ao plugin, apresentar plano antes de mudança estrutural. **[R]**
- Template: `RENOVAR PREMOLDADOS\04-TECNICO\FAMÍLIAS REVIT\TEMPLATES\TEMPLATE RENOVAR 2026_REV02.rte` (OneDrive). **[R]**
- Referência de peças de tesoura: projeto `PROJ-PROD-ADEVANIA-10X30`. **[R]**

## 3. Regras de geometria

### Eixos e pórticos
- Vãos entre pórticos informados na ficha. **[D]**
- Vão máximo de **7,20 m** para pórtico, baldrame **e terça** (decisão caps. 8/9, 16/12/2026). Acima disso avisar. **[D]**
- Letras no comprimento (sentido X), números na largura (sentido Y). **[R]**
- Numeração P# = S# por fileira: fileira de cima da esquerda para a direita, depois a de baixo. **[R]**

### Cotas verticais (piso = 0)
| Item | Cota | |
|---|---|---|
| Base do pilar | −1,75 m | **[D]** |
| Pé-direito de galpão simples | 6,00 m, medido na lateral até o início do console da tesoura | **[D]** |
| Nível `00-FUNDAÇÃO` | −1,85 m | **[R]** |
| Fundo do furo do cálice `SAPATA PARAMÉTRICA` (origem da família) | −1,75 m, igual à base do pilar | **[R]** medido na seção 8 |
| Fundo da base do cálice (origem − 100 mm); topo do cálice em origem + 1100 = −0,65 m | −1,85 m | **[R]** medido na seção 8 |
| `Comprimento` do pilar = topo − base (nível + deslocamentos) | pé-direito + 1,75 = 775 cm para 6,00 m | **[R]** medido: corpo termina em 6,00; console fica acima |

Níveis do template: `00-FUNDAÇÃO`, `01-PAV TERREO`, `02-PAV 02`, `03-PAV 03`, `04-COBERTURA`. **[R]**

### Pilares (cm)
| Situação | Seção | Família |
|---|---|---|
| Com tesoura Delta | 30×35 **[D]** | `PILAR RETANGULAR TESOURA` **[R]** |
| Com platibanda | 30×35 **[D]** | `PILAR RETANFULAR PLATIBANDA` (grafia do template) **[R]** |
| Tesoura com platibanda | 30×35 | `PILAR RETANGULAR TESOURA COM PLATIBANDA` **[R]** |
| Oitão | 30×30, intermediários por nave igualmente espaçados (vários valem, incl. com viga) **[D]** | `PILAR RETANGULAR`, tipo `30x30cm` existe **[R]** |
| Geminado (divisa) | 30×35 compartilhado, tesouras/vigas dos dois lados, uma vez só **[D]** | seção `lateral` do contrato |
| Mezanino (fase futura) | 30×30 **[D]** | |

### Cobertura
- Padrão: tesoura Delta H90, até cerca de 23 m de largura. Acima disso, avisar e não gerar. **[D]**
- Zona rural costuma ser toda em tesoura. **[D]**
- Frente e fundo: escolha na ficha, separadamente, entre tesoura e viga inclinada. **[D]**
- Viga inclinada com dente: apoia no pilar de oitão e fica **recuada 15 cm da face externa do pilar**, para os blocos passarem na frente. **[D]**
- Inclinação padrão 20%. **[D]**
- Galpão pequeno sem tesoura Delta: viga comum 15×60, podendo ser de uma água, normalmente a 10%. **[D]** É "pequeno" até **7,20 m** de largura; acima disso, tesoura Delta. **[D]**

### Terças
- Espaçamento **máximo de 1,85 m** entre terças. **[D]**
- Proposta: em cada água, dividir em vãos iguais, n = arredondar para cima (comprimento da água / 1,85). **[V]**
- O 1,85 m é medido **na inclinação**. **[D]**

### Parâmetros das peças (lidos)
| Peça | Família | Parâmetros e origem **[R]** |
|---|---|---|
| Viga inclinada | `VIGA INCLINADA COM DENTE` | tipo: `PC_Largura`, `PC_Profundidade` (perpendicular ao eixo), `Prof. Dente`; instância: `Horizontal` (mm), `i_input` (0,2 = 20%, o único editável; `inclinacao`, `i`, `angulo`, `PC_Comprimento` e `Fundo console 1/2` são calculados e somente leitura) |
| Tesoura | `TESOURA DELTA H90 - SIMÉTRICA` | origem no meio do vão; vão = tipo; sólido medido no T 1500: X ±7500, Z −1188 a +900 (**o fundo não é plano em Z = 0**; topo central 900) |
| Terças I H-17 | `TERÇA I-BEIRAL RECEBE`, `TERÇA I-INTERMEDIÁRIA 1`, `TERÇA I-BEIRAL COBRE` | tipo: `Eixo` (entre furos), `PC_Comprimento`, `Beiral`; furo 1 em X = 0 |
| Cálice | `SAPATA PARAMÉTRICA` | origem no centro, no fundo do furo |
| Sapata | `SAPATA RETA` | um tipo só; `PC_Comprimento` 1500 (X), `PC_Largura` 1600 (Y), `PC_Profundidade` 450 (altura); **origem na base**, não no topo (medido em 14/12/2026) |

Os nomes das famílias precisam ser exatos. Na planta de locação aparece também `SAPATA DIVIDA PARAMÉTRICA` (divisa). **[R]**

A terça é uma peça **hospedada em face**: a tesoura ou viga precisa existir antes, e o Z local da terça é a altura dela. **[R]**

### Vigas (fase futura, já decidido) **[D]**
Baldrame e mezanino de borda: largura 15. Mezanino intermediária (duas lajes): largura 20. **H = vão/12, arredondado para o múltiplo de 10 cm mais próximo.**

### Baldrame, tocos e pilar de oitão (cap. 8.1, decidido 16/12/2026) **[D]**
- Vão máximo do baldrame **7,20 m eixo a eixo**, H = vão/12 arredondado a 10 cm, largura 15 cm.
- Frente/fundo: **um baldrame por nave**, apoiado em canto + pilar(es) de oitão + **tocos**, espaçamento igual: `k` = menor inteiro múltiplo de `(nº de oitões + 1)` com `larguraDaNave/k ≤ 7,20` (ex.: 20 m/1 oitão → k=4, vãos de 5 m, tocos a 5 m e 15 m, H=40). A exportação 2.0 já traz apoios e tocos derivados (`tecnico.baldrame`).
- Toco só reduz o vão do baldrame (identificado T1, T2... na prévia/planta); fundação igual à do oitão (cálice 150×150, sapata reta padrão), contada no quantitativo/transporte.
- Laterais externas e divisa do geminado **sem toco**: baldrame entre pórticos.
- Topo do baldrame = térreo − espessura do piso (leve 10, médio 12, pesado 15 cm; sem piso 10 cm) + desnível do bloco técnico quando houver (`cotaTopo` na exportação).
- Topo do pilar de oitão: tesoura → 15 cm acima do fundo da tesoura no centro; platibanda → nível PLATIBANDA; viga → topo da viga.
- **Platibanda só nas laterais** (frente/fundo são oitões, sem o campo na 2.0); inclinação que vale é a técnica; seção do pilar: largura ao longo do comprimento, profundidade atravessando o galpão; apoio só `tesoura|viga`.

### Galpões geminados (cap. 9, decidido 16/12/2026) **[D]**
- `galpao.naves {quantidade, larguras[]}` na exportação 2.0; soma = largura total, cada nave até 23 m, quantidade 1 = único. Comprimento/pé-direito/inclinação/apoios/vãos/seções/fundação iguais para todas as naves.
- Pilar da divisa compartilhado 30×35, uma vez só no modelo, quantitativo e transporte (o motor confere e avisa duplicidade); **duas calhas** em cada divisa, sem platibanda; eixos numerados 1..n+1.
- Uma ficha, **uma obra e um orçamento**. Prévia/PDF já desenham n naves.

## 4. Entrada
Contrato **2.0**: `docs/contrato-solicitacao-plugin.md` + briefing em `docs/briefing-agente-plugin.md`, schema em `schema/solicitacao.schema.json`, fixtures em `schema/fixtures/` (incl. baldrame com tocos e geminado). O formato plano `schema/galpao-gabarito.json` (0.1) é só teste do gerador.

## 5. Desenho do código (proposta)
- `RegrasAnteprojeto`: C# puro, sem API do Revit. Recebe o JSON e devolve a lista de peças com posição, seção e comprimento. Pode ser testado fora do Revit.
- `Anteprojeto.cs`: cria no Revit o que a lista pede, reutilizando `Etapa.Rodar` (uma transação por etapa) dentro de um grupo: erro desfaz tudo.
- Comando: escolher o JSON → simular e mostrar resumo e avisos → confirmar → criar → relatório.
- Só roda em desenho vazio de galpão; se já houver peças, avisar e parar.
- Nomes de tipos em `Nomes.cs`; itens exigidos em `Referencia.Itens`.
- Unidades: JSON em metros; API em pés.

## 6. Etapas e critério de aceite
| # | Etapa | Pronto quando |
|---|---|---|
| 0 | Inventário só de leitura no template: famílias, tipos, parâmetros, tipo de hospedagem | Todos os itens **[V]** respondidos e este documento atualizado |
| 1 | Níveis e eixos | Cotas entre eixos iguais às do JSON |
| 2 | Sapatas e cálices | Posição e cota corretas, sem avisos |
| 3 | Pilares | Base em −1,75, pé-direito conferido, numeração P/S |
| 4 | Tesouras e vigas de oitão | Apoios corretos, recuo de 15 cm, inclinação (feita em 16/12/2026) |
| 5 | Terças | Hospedadas, beiral e intermediárias corretas |
| 6 | Quantitativos | JSON com volume por família, contagem de peças, área de cobertura |
| 7 | Comparação | Diferenças para o orçamento do gabarito explicadas |

A tabela `Volume Concreto` do template é o ponto de partida dos quantitativos. **[R]**

## 7. Em aberto
- [x] O 1,85 m das terças é na inclinação (decidido)
- [x] Galpão "pequeno" (viga 15×60): até 7,20 m de largura (decidido)
- [x] Família do pilar com tesoura **sem** platibanda: `PILAR RETANGULAR TESOURA` (existe no template, com tipo 30x35cm). Ver seção 8
- [x] Cálice e sapata por padrão (decidido em 14/12/2026): cálice = tipo de menor base que bate com a seção do pilar (30x35 → `P=30X35cm 120x125`; 30x30 → `P=30x30cm B=150X150`, pelos valores e não pelo nome); `SAPATA RETA` padrão 1500 x 1600 x 450 **sob** o cálice, centrada, topo em −1,85 m (fundo −2,30 m); pilares centrados nos eixos
- [ ] Vãos da tesoura: o vão é o **tipo** (`PC_Comprimento`), mas só há tipos até 20 m e o tipo `T 1000` está com 20,96 m (ver seção 8). Decidir se entram tipos novos até 23 m
- [ ] Qual projeto modelado serve de gabarito
- [ ] Altura mínima das vigas

## 8. Inventário do template (etapa 0, lido em 14/12/2026 na cópia de `TEMPLATE RENOVAR 2026_REV02`) **[R]**
Níveis: `00-FUNDAÇÃO` −1850, `01-PAV TERREO` 0, `02-PAV 02` 3700, `03-PAV 03` 7300, `04-COBERTURA` 10800 mm. Nenhuma instância das famílias abaixo no template (4.482 elementos, só tipos).

| Família | Hospedagem (`FamilyPlacementType`) | Tipos |
|---|---|---|
| `PILAR RETANGULAR`, `...TESOURA`, `...TESOURA COM PLATIBANDA`, `...PLATIBANDA`, `PILAR DE BRAÇO` | dois níveis (base e topo) | 20x30, 20x40, 25x30, 30x30, 30x35, 30x40 cm (`PC_Largura`, `PC_Profundidade`) |
| `SAPATA PARAMÉTRICA` (cálice) | **plano de trabalho** | `P=20x40cm B=150X150`, `P=30x30cm B=150X150`, `P=30X35cm 120x125`, `SAPATA PARAMÉTRICA` |
| `SAPATA DIVIDA PARAMÉTRICA` | plano de trabalho | os mesmos + `P=30X40cm 120x130` |
| `CÁLICE DIVISA PADRÃO` | um nível | `CÁLICE DIVISA PADRÃO`, `P=20X40cm B=100x120` |
| `TESOURA DELTA H90 - SIMÉTRICA` | um nível | `T 800`, `T 1198`, `T 1250`, `T 1500`, `T 1680`, `T 2000`, `T 1000` |
| `VIGA INCLINADA COM DENTE` | um nível | 15x40, 15X50, 15X60, 20x40, 20x50 |
| `TERÇA I-BEIRAL COBRE` / `RECEBE` / `INTERMEDIÁRIA 1` | plano de trabalho (face) | por comprimento: 500 a 700 cm (ver abaixo) |

**Ausente do template:** `SAPATA RETA` (só existe como arquivo em `FAMÍLIAS REVIT\SAPATA RETA.rfa` e `SAPATA RETA-2025.rfa`). Precisa entrar em `Referencia.Itens`/importação.

**Tesoura:** o vão muda pelo **tipo** (parâmetro de tipo `PC_Comprimento`, mm). Vãos disponíveis: 8000, 11980, 12500, 15000, 16800, 20000. O tipo `T 1000` tem `PC_Comprimento` = 20961,5 e `Aba_tesoura` = 9099,3, incoerente com o nome (parece erro de cadastro). Não há tipo até 23 m: vão intermediário exige duplicar tipo (escrita) ou escolher o tipo imediatamente maior.

**Cálice (`SAPATA PARAMÉTRICA`):** parâmetros de tipo `PC_Comprimento` 1100 (todos os tipos), `Altura da base` 250, `Altura base menor` 100, `Parede colarinho` 100, `PC_Largura`/`PC_Profundidade` (base), `Larg. Pilar`/`Prof. Pilar`, `Prof. Base Colarinho` 700, `Larg. Base Colarinho`. Para pilar 30x35 o tipo coerente é `P=30X35cm 120x125` (base 1200 x 1250). Os nomes `B=150X150` têm base de 1200 x 1200 nos parâmetros: nome e valor não batem. O tipo `SAPATA PARAMÉTRICA` tem base 1500 x 1500.

**Terças:** o comprimento é **tipo** (`Eixo`, mm, mais `Beiral`). Tipos existentes: `BEIRAL COBRE` 500/570/598/662/700 cm; `BEIRAL RECEBE` 500/600/612/662/700; `INTERMEDIÁRIA 1` 27/500/590,5/604,5/605/654/700. O gerador terá de escolher o tipo pelo vão ou duplicar tipo.

**Ainda sem resposta (precisam de instância ou da família aberta):** cota do fundo do furo e da base do cálice, onde termina `Comprimento` do pilar, parâmetros de instância (`Horizontal`, `inclinacao` etc.). O `send_code_to_revit` roda dentro de transação e não deixa abrir a família (`EditFamily`).

### Medições com instâncias de teste (14/12/2026, criadas e apagadas na cópia; contagem voltou a 4.482) **[R]**
Todas as cotas em mm, Z absoluto (piso = 0).

- **Cálice `P=30X35cm 120x125`** colocado com `NewFamilyInstance(XYZ, símbolo, nível 00-FUNDAÇÃO, Footing)` em Z = −1850: sólido X ±600, Y ±625 (largura 1200 × profundidade 1250), **Z −1950 a −750**. Logo a origem está 100 mm acima do fundo da base e 1100 abaixo do topo. Com origem em −1750 (base do pilar): base −1850 (= nível `00-FUNDAÇÃO`), topo −650. Sem parâmetros de instância além do deslocamento de nível.
- **Pilar** (instância: `Nível base`, `Nível superior`, `Deslocamento da base`, `Deslocamento superior`; `Comprimento` e `PC_Comprimento` só leitura): com base −1750 e topo 6000, `Comprimento` = 7750.
  - `PILAR RETANGULAR` 30x30: sólido −1750 a 6000, sem console.
  - `PILAR RETANGULAR TESOURA` 30x35: corpo −1750 a 6000, console de 6000 a 6690 com balanço de 350 mm na direção **+Y local** (a rotação do pilar decide o lado da tesoura).
  - `PILAR RETANGULAR TESOURA COM PLATIBANDA` 30x35: corpo −1750 a 6000, a caixa total chega a 8000 e também tem balanço em +Y.
  - Confirma: pé-direito de 6,00 m = topo do corpo, início do console.
- **Tesoura T 1500** (um nível, sem parâmetro de instância de vão): X de −7500 a +7500 a partir da origem, Y ±150, Z −1188 a 900 a partir da cota do nível. A posição vertical certa sobre o console ainda tem de ser definida na etapa 4 comparando com `PROJ-PROD-ADEVANIA-10X30`.
- **Viga inclinada 15X60**: `Horizontal` 4000 e `i_input` 0,2 dão comprimento 4079,2, topo de 0 na origem a 800 na ponta, fundo 612 abaixo (profundidade perpendicular 600 / cos). Origem na face superior da extremidade baixa.
- **Falta (etapas 4 e 5):** hospedagem exata das terças (face ou plano) e posição da tesoura sobre o console.

### Etapa 2 (sapatas), feita em 14/12/2026 na cópia do template **[R]**
- Script `scripts/anteprojeto/sapatas.cs` (revit-claude, branch `anteprojeto`): galpão do gabarito (10 x 35 m) = 14 cálices + 14 sapatas retas (12 nos pórticos, 2 no oitão em A e F, y = 5 m). Cálices em Z −1850 a −650, retas em −2300 a −1850, centros iguais aos eixos, S1 a S14 por fileira (de cima para baixo, esquerda para a direita) em Comentários do cálice, 0 avisos do Revit.
- A `SAPATA RETA` não vem no template: o botão carrega de `FAMÍLIAS REVIT\SAPATA RETA.rfa` (OneDrive) se faltar.
- Risco conhecido: o script de planta de locação (`planta-locacao-parte1.cs`) pareia cada pilar com a sapata mais próxima; com cálice e reta no mesmo ponto o pareamento fica ambíguo. Resolver na etapa de pranchas (a reta fica sem número).

### Etapa 3 (pilares), feita em 16/12/2026 na cópia do template **[R]**
- Script `scripts/anteprojeto/pilares.cs` (revit-claude, branch `anteprojeto`): um pilar sobre cada cálice, P# = S#. Galpão do gabarito = 14 pilares, 14 de 14 sobre o cálice de mesmo número, 0 avisos.
- **Famílias (decisão de 16/12/2026):** pórtico com tesoura = `PILAR RETANGULAR TESOURA` 30x35 (com platibanda: `PILAR RETANGULAR TESOURA COM PLATIBANDA`); lado com viga inclinada (frente = primeiro eixo, fundo = último) e oitão intermediário 30x30 = `PILAR RETANGULAR` (com platibanda: `PILAR RETANFULAR PLATIBANDA`, grafia do template; `PILAR RETANGULAR PLATIBANDA` não existe). A ficha só tem `platibanda` global no JSON do galpão; aplica-se a todos os pilares.
- **Cotas:** base −1750 (nível `01-PAV TERREO` com deslocamento −1750), topo do corpo 6000 (nível `02-PAV 02` com deslocamento +2300 = 6000 − 3700), `Comprimento` 7750. Alturas totais da caixa: tesoura 6950, tesoura com platibanda 8000, platibanda 7500, retangular 6000.
- **Rotação:** o console sai para +Y local (balanço 350). Pilar no eixo 1 (y = 0) com rotação 0; no eixo 2 (y = largura) com rotação 180° (console para −Y, medido). Pilares sem console (oitão, lado com viga) ficam sem rotação.
- Botão **Galpão** (eixos, sapatas e pilares num grupo de transação) testado pelo usuário em cópia limpa do template e conferido por leitura em 16/12/2026; etapa 3 aprovada.

### Etapa 4 (tesouras e vigas de oitão), feita em 16/12/2026 na cópia do template **[R]**
- Script `scripts/anteprojeto/tesouras.cs` (revit-claude, branch `anteprojeto`). Medido em `PROJ-PROD-ADEVANIA-10X30` e reproduzido na cópia, com leitura independente (geometria real, não a caixa, que na tesoura vem inflada).
- **Tesoura** (`TESOURA DELTA H90 - SIMÉTRICA`, um nível): origem no centro do pórtico (x do eixo, y = largura/2), girada 90°, nível `02-PAV 02` com deslocamento = pé-direito + 770 − 3700 (cota 6770). **Vão (`PC_Comprimento`) = largura − 150** (tesoura termina a 75 do eixo do pilar, sobre o console). Se não existir tipo com esse vão, o script duplica o tipo mais próximo e cria `T <vão/10>` (ex.: `T 985`); a aba da tesoura acompanha (fórmula da família) e a geometria vai a 9850 de comprimento.
- **Viga inclinada** (`VIGA INCLINADA COM DENTE` 15X60, um nível): cota da origem = pé-direito + 740; começa a 175 da linha do pilar de ponta (meia profundidade do pilar) e termina na face do pilar de oitão (`Horizontal` = largura/2 − 175 − 150); inclinação `i_input` = 0,2; em y = 0 gira 90°, em y = largura gira 270°. **Recuo decidido em 16/12/2026:** viga de 15 cm na metade interna do pilar (centro a 75 do eixo para dentro), a referência foi corrigida pelo usuário para isso.
- **Pilares do lado com viga** (ajustados nesta etapa, pois a etapa 3 os fazia com 6000): sem platibanda, ponta com topo do corpo 6740 e intermediário 6740 + inclinação × Horizontal (7675 no gabarito); com platibanda, o topo da platibanda fica 160 acima do topo da viga no intermediário (7835 no gabarito, 7800 na referência) e a família sobe 1500 acima do corpo, então o corpo vai a esse topo − 1500.
- **Limite:** viga inclinada só com 1 pilar intermediário no oitão (duas águas); outro número dá erro. Sem viga na ficha o script só cria tesouras (gabarito: 6, nos eixos A a F).
- **Testes na cópia:** tesoura nos dois lados (6 tesouras); frente e fundo em viga (4 tesouras e 4 vigas); frente em viga e fundo em tesoura (5 e 2); frente e fundo em viga com platibanda. Todos sem avisos do Revit nas peças novas.
- **Fora do escopo:** as vigas `VIGA RETANGULAR COM DENTE` 15x40 a 4400 (nível `VIGA OITÃO`) do projeto de referência não são geradas; entram se a ficha pedir.

## 4.1 Campos do JSON usados pelo gerador (situação em 16/12/2026)
| Campo | Usado em | Situação |
|---|---|---|
| `largura`, `vaosPorticos`, `peDireito` | eixos, sapatas, pilares, tesouras | lido |
| `frente.apoio`, `fundo.apoio` (`tesoura` ou `viga...`) | pilares, tesouras e vigas | lido; frente = primeiro eixo, fundo = último |
| `oitao.pilaresIntermediarios` | sapatas, pilares, vigas | lido; com viga só vale 1 |
| `platibanda` (booleano) | pilares, alturas | lido; **global**: vale para todos os lados ao mesmo tempo |
| `oitao.recuoViga` (0,15) | posição da viga | lido pelo plugin: centro a partir do eixo = recuo − 150 + 75 (75 mm com 0,15) |
| `cobertura.inclinacaoPct` (20) | inclinação da viga | lido pelo plugin; apoios 725/704,6/770 foram medidos para 20%, outro valor gera aviso |
| `profundidadeBasePilar` (1,75) | cota da base | lido pelo plugin (−1750 com 1,75) |
| `platibanda` por lado (`frente.platibanda`, `fundo.platibanda`) | pilares | **necessário se um lado tem platibanda e o outro não** (como na referência ADEVANIA); hoje só existe o global |
| `cobertura.espacamentoMaxTercas` (1,85) | terças (etapa 5) | ainda não usado |

### Regras de nível (decisão de 16/12/2026) **[D]**
- Galpão sem pavimento intermediário na ficha: só `00-FUNDAÇÃO`, `01-PAV TERREO` e `COBERTURA` (= pé-direito). Com platibanda entra o nível `PLATIBANDA` (7835 no gabarito com viga; 7800 na referência). Ao rodar a ficha, os níveis são atualizados e os que sobram são excluídos (script `niveis.cs`). Mezanino fica para depois.
- O pilar trava o nível superior sempre na `COBERTURA` (com deslocamento: console 0, ponta do lado com viga +740, ponta com platibanda +335), salvo pilar de mezanino (futuro).
- Pilar de oitão é o `PILAR RETANGULAR` 30x30 normal, nunca o de platibanda; com platibanda ele morre no nível `PLATIBANDA`.
- Todo pilar no eixo 2 (y = largura) gira 180° (inclui os pilares de ponta do lado com viga).
- Tesouras e vigas inclinadas ficam no nível `COBERTURA` com deslocamentos 770 e 740, como no projeto de referência.

### Ajustes do usuário na cópia (16/12/2026) **[D]**
- Nomes dos níveis em sequência pelos que existem: `00-FUNDAÇÃO`, `01-PAV TERREO`, `02-COBERTURA`, `03-PLATIBANDA` (com pavimento intermediário no futuro, a numeração cresce). O gerador renomeia ao rodar.
- O banzo superior da tesoura e o da viga inclinada têm a mesma cota: tesoura na cobertura +770; viga na cobertura +706, começando em y = 182 da linha do pilar de ponta (valores lidos da cópia corrigida pelo usuário).
- Pilares de ponta do lado com viga: deslocamento superior +725 para casar com a viga. Com platibanda, a altura é ajustada pelo parâmetro de instância `Altura Platibanda` (nível PLATIBANDA − topo do corpo); o nível PLATIBANDA no gabarito fica em 7801 (topo da viga no intermediário 7641 + 160).

### Correções de 16/12/2026 (tarde) **[D]**
- A viga inclinada nasce na face do pilar de ponta (y = 175) e morre na face do pilar de oitão (y = 4850 no gabarito); `Horizontal` = largura/2 − 175 − 150. Para o banzo superior seguir na mesma linha do da tesoura, o deslocamento na cobertura é 704,6 (706 a 7 mm da face). Com isso o nível PLATIBANDA do gabarito dá 7800, igual à referência.
- A platibanda de **todo** pilar com platibanda (de tesoura ou de ponta) morre no nível PLATIBANDA: `Altura Platibanda` = nível PLATIBANDA − (cobertura + deslocamento superior).

### Etapa 4 aprovada e no botão Galpão (16/12/2026) **[R]**
- Aprovada pelo usuário com as correções de nível, viga e platibanda. O botão **Galpão** agora roda, num grupo de transação: níveis, eixos, família SAPATA RETA, sapatas, pilares, tesouras e vigas inclinadas. Compilado; falta instalar com o Revit fechado e testar o botão em cópia limpa do template.
- Limites do plugin: viga inclinada só com 1 pilar intermediário; platibanda global; a simulação de tesouras só roda depois dos pilares (o resumo antes de confirmar só informa a contagem).

### Baldrame, tocos e pilar de oitão (decisão de 16/12/2026) **[D]**
Detalhe completo e pedido de aceite ao agente do sistema em `docs/sugestoes-contrato-ficha-revit.md` §8.
- Baldrame: 15 cm de largura, altura = vão/12 arredondada a 10 cm, vão máximo 7,20 m eixo a eixo; topo no térreo menos a espessura do piso (leve 10, médio 12, pesado 15 cm; sem piso, 10 cm).
- Frente e fundo: apoios (canto, pilar de oitão, toco) igualmente espaçados; toco só reduz o vão; laterais sem toco.
- Pilar de oitão com tesoura: sobe até 15 cm acima do fundo da tesoura no centro; com platibanda, morre no nível PLATIBANDA; com viga inclinada, no topo da viga.
- Viga inclinada: vários pilares de oitão permitidos (duas águas: ímpar, pilar central obrigatório; uma água: qualquer número); vigas entre cada par de pilares.
- Platibanda só nas laterais (esquerda = eixo 2, direita = eixo 1); pilares de canto seguem a lateral.
- Pendente de medida: fundo da tesoura no centro (T 985 ≈ 6770, estimado).

### Galpões geminados (decisão de 16/12/2026) **[D]**
Detalhe e pedido de aceite em `docs/sugestoes-contrato-ficha-revit.md` §9. Naves iguais por padrão e editáveis, dividindo a frente; divisa com `PILAR GEMINADO` compartilhado; uma ficha com campo "quantas naves"; duas calhas na divisa (uma de cada nave), com as terças. Falta medir no template: cálice e sapata para a seção do pilar geminado e o apoio da tesoura nele.
