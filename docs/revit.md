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
- Limite usual de 7 m (terça). Acima disso avisar; permitido em caso especial. **[D]**
- Letras no comprimento (sentido X), números na largura (sentido Y). **[R]**
- Numeração P# = S# por fileira: fileira de cima da esquerda para a direita, depois a de baixo. **[R]**

### Cotas verticais (piso = 0)
| Item | Cota | |
|---|---|---|
| Base do pilar | −1,75 m | **[D]** |
| Pé-direito de galpão simples | 6,00 m, medido na lateral até o início do console da tesoura | **[D]** |
| Nível `00-FUNDAÇÃO` | −1,85 m | **[R]** |
| Fundo do furo do cálice `SAPATA PARAMÉTRICA` (origem da família) | −1,75 m, igual à base do pilar | **[V]** |
| Fundo da base do cálice / topo da sapata | −1,85 m | **[V]** |
| `Comprimento` do pilar | pé-direito + 1,75 = 775 cm para 6,00 m | **[V]** conferir onde o parâmetro termina na família |

Níveis do template: `00-FUNDAÇÃO`, `01-PAV TERREO`, `02-PAV 02`, `03-PAV 03`, `04-COBERTURA`. **[R]**

### Pilares (cm)
| Situação | Seção | Família |
|---|---|---|
| Com tesoura Delta | 30×35 **[D]** | ver pendência |
| Com platibanda | 30×35 **[D]** | `PILAR RETANFULAR PLATIBANDA` (grafia do template) **[R]** |
| Tesoura com platibanda | 30×35 | `PILAR RETANGULAR TESOURA COM PLATIBANDA` **[R]** |
| Oitão | 30×30, **um no meio do vão** **[D]** | `PILAR RETANGULAR` **[V]** |
| Mezanino (fase futura) | 30×30 **[D]** | |

### Cobertura
- Padrão: tesoura Delta H90, até cerca de 23 m de largura. Acima disso, avisar e não gerar. **[D]**
- Zona rural costuma ser toda em tesoura. **[D]**
- Frente e fundo: escolha na ficha, separadamente, entre tesoura e viga inclinada. **[D]**
- Viga inclinada com dente: apoia no pilar de oitão e fica **recuada 15 cm da face externa do pilar**, para os blocos passarem na frente. **[D]**
- Inclinação padrão 20%. **[D]**
- Galpão pequeno sem tesoura Delta: viga comum 15×60, podendo ser de uma água, normalmente a 10%. **[D]**

### Terças
- Espaçamento **máximo de 1,85 m** entre terças. **[D]**
- Proposta: em cada água, dividir em vãos iguais, n = arredondar para cima (comprimento da água / 1,85). **[V]**
- Confirmar se o 1,85 m é medido na inclinação ou em planta. Até lá, medir na inclinação (lado mais seguro). **[V]**

### Parâmetros das peças (lidos)
| Peça | Família | Parâmetros e origem **[R]** |
|---|---|---|
| Viga inclinada | `VIGA INCLINADA COM DENTE` | tipo: `PC_Largura`, `PC_Profundidade` (perpendicular ao eixo), `Prof. Dente`; instância: `Horizontal`, `inclinacao` (0,2 = 20%) |
| Tesoura | `TESOURA DELTA H90 - SIMÉTRICA` | origem no meio do vão; fundo plano em Z = 0; topo = 900 − 0,2·\|X\| mm |
| Terças I H-17 | `TERÇA I-BEIRAL RECEBE`, `TERÇA I-INTERMEDIÁRIA 1`, `TERÇA I-BEIRAL COBRE` | tipo: `Eixo` (entre furos), `PC_Comprimento`, `Beiral`; furo 1 em X = 0 |
| Cálice | `SAPATA PARAMÉTRICA` | origem no centro, no fundo do furo |
| Sapata | `SAPATA RETA` | origem no centro do topo; exemplo existente 120×120×25 |

Os nomes das famílias precisam ser exatos. Na planta de locação aparece também `SAPATA DIVIDA PARAMÉTRICA` (divisa). **[R]**

A terça é uma peça **hospedada em face**: a tesoura ou viga precisa existir antes, e o Z local da terça é a altura dela. **[R]**

### Vigas (fase futura, já decidido) **[D]**
Baldrame e mezanino de borda: largura 15. Mezanino intermediária (duas lajes): largura 20. **H = vão/12, arredondado para o múltiplo de 10 cm mais próximo.**

## 4. Entrada
Arquivo `schema/galpao-gabarito.json`. Primeira versão lida de arquivo local; a integração com o app vem depois.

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
| 4 | Tesouras e vigas de oitão | Apoios corretos, recuo de 15 cm, inclinação |
| 5 | Terças | Hospedadas, beiral e intermediárias corretas |
| 6 | Quantitativos | JSON com volume por família, contagem de peças, área de cobertura |
| 7 | Comparação | Diferenças para o orçamento do gabarito explicadas |

A tabela `Volume Concreto` do template é o ponto de partida dos quantitativos. **[R]**

## 7. Em aberto
- [ ] O 1,85 m das terças é na inclinação ou em planta
- [ ] Até que largura o galpão é "pequeno" (viga 15×60 em vez de tesoura Delta)
- [ ] Família do pilar com tesoura **sem** platibanda
- [ ] Qual tipo do cálice e que sapata usar por padrão
- [ ] Parâmetros da tesoura para mudar o vão (tipo ou instância) e vãos disponíveis até 23 m
- [ ] Qual projeto modelado serve de gabarito
- [ ] Altura mínima das vigas
