# Contrato solicitação ↔ plugin Revit

Versão atual do contrato: **2.1** (`schema/solicitacao.schema.json`).
Este documento é a fonte da verdade entre o renovar-sistema (quem produz o
JSON) e o plugin do Revit (quem consome para gerar o anteprojeto).
**Briefing pronto para passar ao agente do plugin:**
`docs/briefing-agente-plugin.md` (o mesmo texto está no fim deste
documento, para copiar/colar).

## Registro de decisões — caps. 8 e 9 e contrato 2.0 (16/12/2026)

Decidido por Theophanes em 16/12/2026, sobre os capítulos 8 (baldrame,
tocos, pilar de oitão e ajustes de contrato/ficha) e 9 (galpões
geminados) de `docs/sugestoes-contrato-ficha-revit.md`. **Tudo novo, sem
depreciação:** como ninguém usa o contrato ainda, a quebra é limpa na
**2.0** — campo removido some da ficha, do schema e da exportação, sem
campo depreciado convivendo. Vale para os dois lados:

- **Baldrame:** vão máximo 7,20 m eixo a eixo, H = vão/12 arredondada a
  10 cm, largura 15 cm. Frente/fundo um por nave, apoiado em canto +
  pilar(es) de oitão + tocos, espaçamento igual (`k` menor inteiro
  múltiplo de `nº de oitões + 1` com `larguraDaNave/k ≤ 7,20`). Toco só
  reduz o vão, aparece identificado na prévia/planta (T1, T2...) e a
  fundação dele é igual à do oitão (cálice 150×150, sapata reta padrão).
  Rótulos T1..Tn são únicos na obra inteira: frente primeiro, fundo
  continua a sequência (não reinicia por lado).
  Laterais e divisa sem toco, baldrame entre pórticos. Topo do baldrame
  = térreo − espessura do piso (leve 10, médio 12, pesado 15 cm; sem
  piso 10 cm); desnível diferente só no bloco técnico do engenheiro
  (`tecnico.baldrameDesnivel` na ficha; na exportação,
  `tecnico.baldrame.desnivel`/`cotaTopo` são a **fonte única** —
  `adicionais.baldrame` não traz desnivel/cotaTopo).
- **Pilar de oitão:** tesoura → 15 cm acima do fundo da tesoura no
  centro; platibanda → nível PLATIBANDA; viga → topo da viga. Vários
  pilares de oitão valem, inclusive com viga inclinada; em duas
  águas com viga, número par é **barrado na ficha técnica** (nenhum
  apoio cai na cumeeira) e o plugin recusa — alinhado dos dois lados.
- **Platibanda só nas laterais:** `lados.frente/fundo.platibanda`
  removidos; quem manda é esquerda/direita e `tecnico.platibanda` é o
  resumo das laterais.
- **Inclinação técnica manda:** vale `tecnico.cobertura.inclinacaoPct`;
  `galpao.telhado.inclinacaoPct` é o pedido original (pode ser `null`).
- **Seções de pilares:** `largura` ao longo do comprimento,
  `profundidade` atravessando o galpão (console). Grupos: `lateral` =
  todos os de pórtico incl. cantos e geminado compartilhado; `oitao` =
  intermediários do oitão; `intermediario` = apoio do mezanino.
- **Apoio sem `portico`:** só `tesoura|viga`; galpão pequeno (nave até
  7,20 m) com viga comum 15×60 é decisão do gerador.
- **Vão de 7,20 m vale para pórtico, baldrame e terça**
  (confirmado por Theophanes em 16/12/2026; terça não é 7,00 m).
- **Alvenaria:** solicitação simples (não/blocos/placas + telha sim/não
  e tipo); o engenheiro define alturas e faixas por lado na
  revisão/bloco técnico (`tecnico.fechamentoLados` na ficha), e a
  exportação traz o campo estruturado `lados.<lado>.alvenaria
  {tipo, altura}` + `telha {tipo, de, ate}`, sem campo depreciado.
- **Geminado:** ficha pergunta quantas naves, larguras editáveis com
  soma conferida; exportação `galpao.naves {quantidade, larguras[]}`;
  **uma obra e um orçamento**; pilar compartilhado uma vez só no motor
  e no transporte (quantitativos/conferência avisam duplicidade); duas
  calhas em cada divisa; prévia/PDF já desenham n naves (planta com
  eixos internos, corte com n tesouras/vigas e calhas internas).

Registro anterior (16/12/2026, contrato 1.1): esquerda de quem olha da
rua; pórtico até 7,20 m; caimento de uma água, seções e fundação/solo;
afastamentos opcionais; pé-direito = início do console; bloco técnico
com vãos editáveis e avisos; `tecnico.obsGerador` recusado. Tudo isso
continua valendo na 2.0.

## Como obter o JSON

- Interface: página da obra → Visão geral → **Baixar JSON (plugin Revit)**.
- API: `GET /api/v1/obras/:fichaId/exportar-json` (login com permissão
  `ficha.ver`; diretor e engenheiro sim, encarregado não). Responde
  `application/json` com download `solicitacao-<codigo>.json`.
- Exemplos prontos em `schema/fixtures/`: `galpao-simples.json`,
  `mezanino-parcial-marquise.json`, `obra-em-andamento.json`,
  `uma-agua-assimetrico.json` (uma água, platibanda/divisa só na
  esquerda, portão só na direita), `baldrame-20m-tocos.json` (nave de
  20 m, 1 oitão, k=4, tocos a 5 m e 15 m) e `geminado-2-naves.json`
  (20 + 18 m, pilar compartilhado, duas calhas na divisa) — todos 2.1.

## Unidades e convenções geométricas

- **Unidades**: metros (`"unidades": "m"`) para todo comprimento/altura;
  inclinação em **porcentagem** (`inclinacaoPct: 20` = 20%, ≈ 11,31°);
  `lat`/`lng` em graus decimais (WGS84, sul/oeste negativos);
  `distanciaKm` em quilômetros. Nenhum campo em milímetros ou centímetros.
- **Origem e eixos**: origem no canto **frente-esquerda** da projeção do
  galpão, no nível do piso acabado. Eixo X = largura (esquerda → direita,
  visto da frente), eixo Y = comprimento (frente → fundo), eixo Z = altura.
  Eixos numerados da largura são os das naves (1..n+1).
- **Eixo dos apoios frente/fundo** (`tecnico.baldrame.naves[].apoios[].x`
  e `tocos[].x`): x cresce da **esquerda para a direita** de quem olha
  da rua, a partir da origem frente-esquerda (x=0 na esquerda,
  x=largura total na direita). **Conversão no Revit:** x=0 do JSON é o
  **eixo 2** do template e x=largura é o eixo 1 — ou seja, o plugin
  espelha (xRevit a partir do eixo 2, crescendo para o eixo 1). Não
  inverter lados/platibanda/portões ao espelhar: esquerda do JSON
  continua sendo a esquerda da rua.
- **Frente/fundo/esquerda/direita**: esquerda é a de quem olha **da rua
  para o galpão**; direita é a oposta. Vale para lados, afastamentos,
  caimento, platibanda, portões e para a planta/corte da prévia: na
  planta (frente/rua à esquerda do desenho) a esquerda fica em cima; no
  corte (visto da frente) a esquerda fica à esquerda do desenho.
  `lados.frente` e `lados.fundo` são os oitões (largura total);
  `lados.esquerda` e `lados.direita` são as laterais externas
  (comprimento).
- **Largura × comprimento × naves**: `galpao.largura` é a largura total
  da frente; `galpao.naves {quantidade, larguras[]}` divide essa
  largura nas naves do geminado (esquerda→direita, soma = largura,
  tol. 0,02; cada nave até 23 m; quantidade 1 = galpão único).
  `galpao.comprimento` é a soma dos `tecnico.vaosPorticos`
  (frente → fundo, tol. 0,02). Comprimento, pé-direito, inclinação,
  apoios, vãos, seções e fundação valem para todas as naves.
- **Pé-direito** (`galpao.peDireito`): do piso acabado até o início do
  console da tesoura na lateral, **não** até a cumeeira. A cumeeira sai
  da inclinação, por nave.
- **Cobertura**: `aguas: 2` = duas águas por nave, cumeeira no centro de
  cada nave; `aguas: 1` = uma água por nave com sentido em
  `caimentoUmaAgua` (`galpao.telhado` e espelhado em
  `tecnico.cobertura`): `esquerda_para_direita` = lado alto na esquerda
  de cada nave, água cai para a direita; `direita_para_esquerda` = o
  contrário. `null` = não informado. **A inclinação que vale é
  `tecnico.cobertura.inclinacaoPct`**; `galpao.telhado.inclinacaoPct` é
  o pedido original do cliente (pode ser `null`). O pé-direito é o
  início do console no lado baixo; o lado alto de cada nave sobe
  `larguraDaNave × inclinação`.
- **Mezanino**: `adicionais.mezanino.tipo` = `nao` | `total` | `parcial`.
  No parcial, `de`/`ate` são distâncias em metros **a partir da frente**
  (eixo Y), faixa de largura cheia. `total` cobre todo o comprimento
  (`de`/`ate` vêm `null`). `altura` (2.1, opcional/`null`) é a cota do
  piso do mezanino em metros. `escada`/`esperaLaje` só valem com mezanino.
- **Portões**: por lado, lista de `{qtd, largura, altura, posicao}`.
  `posicao` (quando informada) é a distância do centro do portão até a
  origem do lado (frente/fundo: a partir da esquerda, na **largura
  total**; laterais: a partir da frente). `posicao: null` = posição
  livre, o plugin centraliza.
- **Beiral e marquise**: `lados.<lado>.beiral`/`marquise` são projeções
  horizontais em metros a partir da face externa da parede. Beiral é só a
  telha avançando; marquise é estrutura com cobertura própria, detalhada em
  `adicionais.marquise` (`projecao`, `alturaLivre` do piso à face inferior,
  `lados`). Se os dois existirem no mesmo lado, vale a marquise.
- **Adicionais**: `adicionais.{piso,baldrame,marquise,anexo,mezanino}`.
  `tem: false` = não existe, ignore os demais campos do bloco.
  Piso: `trafego` = `leve` | `medio` | `pesado`, `espessura` =
  0,10/0,12/0,15 m. Baldrame: `onde` = `perimetro` | `laterais` |
  `frente_fundo`; `desnivel` (bloco técnico, positivo sobe) e
  `cotaTopo` = −`espessuraPiso` + `desnivel`; `largura` 0,15,
  `vaoMaximo` 7,20, `regraAltura` "H = vao/12 arredondado a 0,10 m".
  Anexo: bloco encostado no `lado` indicado, com
  largura/comprimento/pé-direito próprios, alinhado à frente salvo observação.
- **Lado**: `divisa: true` = parede na divisa do terreno (sem beiral para
  fora); `alvenaria {tipo: nao|blocos|placas|null, altura}` — altura do
  engenheiro, `null` = até o pé-direito; `telha {tipo, de, ate}` =
  fechamento em telha da cota `de` até a cota `ate` (metros do piso;
  `de: null` = topo da alvenaria, `ate: null` = pé-direito/cumeeira);
  `calha` booleano por lado; **`platibanda` só existe em
  `lados.esquerda` e `lados.direita`**.
- **Afastamentos**: `obra.afastamentos.{frente,fundo,esquerda,direita}`
  em metros, da face do galpão até a divisa do terreno. Opcionais e
  puláveis na ficha: `null` = não informado, nunca zero presumido.
- **Bloco técnico** (editado pelo engenheiro na ficha):
  `vaosPorticos` (frente → fundo, **cada vão até 7,20 m**; vazio na
  ficha = divisão derivada em módulos de até 7,20 m),
  `profundidadeBasePilar`, `cobertura.espacamentoMaxTercas` (vão da
  terça também até 7,20 m), `frente.apoio`/`fundo.apoio`
  (`tesoura` | `viga`; frente = primeiro eixo, fundo = último),
  `oitao.pilaresIntermediarios` (**por nave**, igualmente espaçados;
  vários valem com viga) e `oitao.recuoViga` (0,15 põe a viga de 15 cm
  na metade interna do pilar, centro a 75 mm do eixo),
  `secoesPilares.{lateral,oitao,intermediario}` (`{largura,
  profundidade}` em metros — **largura ao longo do comprimento,
  profundidade atravessando o galpão**; `null` = padrão 0,30×0,35
  lateral/geminado e 0,30×0,30 oitão), `fundacao` (`tipo`
  `sapata|bloco|estaca|radier`, `solo`, `sapata`, `caliceAltura`; tudo
  opcional), `baldrame` derivado (ver abaixo), `calhasDivisa`
  (`quantidadePorDivisa` 2 e `divisas` = x de cada eixo interno;
  0/[] sem geminado) e `platibanda` global (resumo das laterais; o
  detalhe que manda é `lados.esquerda/direita.platibanda`). Quando a
  ficha não traz esses valores, a exportação deriva/padroniza (vãos
  iguais de até 7,20 m, inclinação técnica 20%, apoio `tesoura`, base
  1,75 m, terças 1,85 m, 1 pilar de oitão por nave, recuo 0,15 m) e
  marca `tecnico.origemValores`: `ficha` | `derivado` |
  `padrao_tecnico`. O plugin pode ajustar no modelo; o ajuste não volta
  automaticamente para a ficha.
- **Baldrame derivado** (`tecnico.baldrame`): `tem`, `desnivel`,
  `cotaTopo`, `espessuraPiso`, `largura` 0,15, `vaoMaximo` 7,20,
  `fundacaoToco: "igual_oitao"`, `naves[]` com `{nave, largura, k,
  vao, altura, apoios[{x, tipo}]}` (x na largura total; tipo
  `canto|geminado|oitao|toco`) e `tocos[]` identificados
  (`{rotulo, lado, nave, x}`, T1..Tn únicos na obra, frente primeiro). Regra: frente/fundo
  um baldrame por nave, espaçamento igual, `k` menor múltiplo de
  `nº de oitões + 1` com vão ≤ 7,20 m, H = vão/12 arredondado a
  0,10 m. Toco só reduz o vão; fundação igual à do oitão. Laterais
  externas e divisa: baldrame entre pórticos, sem toco. Topo do pilar
  de oitão: tesoura → 15 cm acima do fundo da tesoura no centro;
  platibanda → nível PLATIBANDA; viga → topo da viga.

## Ausente × null × zero × false

- **Campo ausente**: só acontece em campo que não se aplica àquele lado
  (ex.: `platibanda` na frente/fundo) ou em campo novo de versão futura.
  O plugin **ignora campo desconhecido** e trata ausente como
  "não informado/não se aplica".
- **`null`**: campo conhecido, ainda não informado/não se aplica. O plugin
  usa seu padrão ou pergunta — nunca inventa medida silenciosamente em
  campo estrutural.
- **`0`**: zero de verdade (ex.: `beiral: 0` = sem beiral). Não é
  "não informado".
- **`false`**: não existe/não quer (ex.: `piso.tem: false`,
  `platibanda: false` na lateral). Diferente de `null` (não perguntado).
- Texto vazio `""` só em `observacoes`; demais textos não informados vêm
  `null`. Telefone do cliente pode vir `null` (não é obrigatório).

## Enums fechados

Valores fora destas listas são erro de contrato (o teste de fixtures falha):
`versao: "2.1"`; `unidades: "m"`; `telhado.aguas`/`cobertura.aguas`: 1|2;
`caimentoUmaAgua`: `esquerda_para_direita|direita_para_esquerda`;
`fundacao.tipo`: `sapata|bloco|estaca|radier`;
`fundacao.solo.tipo`: `arenoso|argiloso|rochoso|aterro|desconhecido`;
`telha`: `galvanizada|galvalume|termoacustica|fibrocimento|translucida`;
`alvenaria.tipo`: `nao|blocos|placas`;
`mezanino.tipo`: `nao|total|parcial`; `piso.trafego`: `leve|medio|pesado`;
`baldrame.onde`: `perimetro|laterais|frente_fundo`;
`anexo.lado`/`marquise.lados[]`: `frente|fundo|esquerda|direita`;
`apoio`: `tesoura|viga`;
`apoios[].tipo`: `canto|geminado|oitao|toco`;
`fundacaoToco`: `igual_oitao`;
`tecnico.origemValores`: `ficha|derivado|padrao_tecnico`.
Enum novo só entra com versão menor nova e os dois lados avisados; o plugin
deve tratar valor desconhecido como `null` (não quebrar).

## Identificação

`identificacao`: `obraCodigo` (código da obra, ex. `2026-010`), `fichaId`,
`solicitacaoId`/`solicitacaoStatus` (podem ser `null` em cadastro manual),
`variante {id, nome}` e `revisao {id, numero, rotulo}` da última revisão
publicada (ou `null` se ainda não há orçamento publicado). Nome de arquivo
gerado pelo plugin deve carregar obra + variante + revisão, ex.:
`2026-010_anteprojeto_Rev00.pdf`.

Adicionais (mezanino, baldrame, marquise, anexo, piso) já viajam no JSON
mesmo estando fora da primeira versão do gerador (`docs/revit.md` §1): o
plugin ignora o que ainda não gera, sem erro.

## O que o plugin devolve

O anteprojeto (PDF/DWG) sobe pela interface na pasta `Arquitetonico` ou como
anteprojeto da revisão do orçamento — não há upload automático nesta versão.
Junto, quando possível, um JSON de metadados com o mesmo `obraCodigo`,
`variante.id`, `revisao.numero`, `versao` do contrato lida ("2.1") e os
valores técnicos efetivamente usados (vãos, inclinação, apoios, naves,
tocos), para conferência. Quantitativos para o motor de orçamento usam
`pecas[].tipo` em `pilar_lateral`, `pilar_geminado`, `pilar_oitao`,
`toco_baldrame`, `calice`, `calice_toco`, `sapata`, `tesoura`,
`viga_oitao`, `terca`, `baldrame`, `viga_mezanino`, `pilar_mezanino` e
`escada`, com o pilar geminado **uma vez só** e as duas calhas de cada
divisa no comprimento de calha. `pecas[].secao` conhecida é honrada,
mas as regras de composição mandam: vigas/laje/escada do mezanino vão
para `MEZANINO`; baldrame/tocos/cálices dos tocos vão para
`FECHAMENTOS` quando há fechamento em alvenaria de blocos/placas e para
`ADICIONAIS` sem ele; peças já incluídas nos índices não repetem.

**Interligação modelo × ficha (2.1, caso Ivan Moura 17/12/2026):** o JSON
de quantitativos pode trazer bloco opcional `modelo` com o que foi
efetivamente modelado — `largura_m`, `comprimento_m`, `pe_direito_m`,
`aguas`, `inclinacao_pct`, `naves {quantidade, larguras_m}`,
`mezanino {tem, tipo, de_m, ate_m, altura_m, escada}`,
`adicionais {piso, baldrame, marquise, anexo, mezanino}`,
`baldrame_onde`, `fechamento {area_m2, tipo, lados}` e `calha_lados`.
Na importação o sistema compara com a ficha e gera **sugestões
revisáveis campo a campo + Aceitar tudo** (só engenheiro, no motor):
importar nunca sobrescreve a solicitação. Aceitar atualiza ficha,
prévia e histórico/auditoria e recalcula o orçamento em cálculo
rascunho novo; revisão publicada continua congelada. Ausência no JSON
não desmarca adicional/mezanino (pode ainda não estar modelado, como
escada/telha); só `false` explícito sugere desmarcar. Área sozinha sem
dimensões/lados vira conferência, sem inventar medida.

**Peso de transporte:** mandar `peso_transportavel_t` (só peças
pré-moldadas que viajam), `peso_fundacao_local_t` (sapatas e cálices
moldados no local, fora do transporte), `peso_total_t` (bruto) e
`peso_telha_incluido` (true/false). Sem transportável explícito, o
motor usa `peso_total_t - peso_fundacao_local_t`; `peso_total_t`
sozinho é o formato legado e já deve vir sem fundação local. Telha não
modelada entra por estimativa editável só quando
`peso_telha_incluido` não é `true`. Mudança de item pedida pelo cliente
não edita revisão publicada: gera revisão nova no sistema e uma
exportação nova.

## Evolução do contrato

1. Campo **nunca** renomeia nem muda de significado/unidade dentro da
   mesma versão maior.
2. Campo novo entra **opcional** (ausente/`null` em exportações antigas) e
   sobe a versão menor (`2.1`, `2.2`…).
3. Versão maior (`3.0`) só com os dois lados prontos e combinados — foi
   assim na 2.0, que removeu campos sem depreciação porque ninguém usava
   a 1.x ainda.
4. O plugin ignora campo desconhecido e enum desconhecido vira `null`.
5. Toda mudança atualiza este doc, o schema e as fixtures no mesmo PR;
   o teste `app/test/contrato.test.ts` valida fixtures e exportação.

## Briefing para o agente do plugin (copiar/colar)

> Você desenvolve o plugin do Revit da Renovar. O contrato de entrada
> mudou para a **versão 2.1** (2.0 de 16/12/2026 + interligação
> modelo × ficha e peso transportável de 17/12/2026; decisões de
> Theophanes de 16/12/2026,
> capítulos 8 e 9 das suas sugestões). É **quebra limpa, sem
> depreciação**: ninguém usa a 1.x ainda, então campo removido some de
> vez — não trate 1.0/1.1 como formato válido novo, só o gabarito
> plano 0.1 de teste se ainda precisar dele. Documentação:
> `docs/contrato-solicitacao-plugin.md` do repositório
> `TheophanesCampos/renovar-sistema`, schema em
> `schema/solicitacao.schema.json`, exemplos em `schema/fixtures/`
> (inclui `baldrame-20m-tocos.json` e `geminado-2-naves.json`).
> Baixe o JSON pela obra em "Baixar JSON (plugin Revit)" ou
> `GET /api/v1/obras/:fichaId/exportar-json`.
>
> **O que mudou e o que você deve fazer diferente:**
>
> 1. **Platibanda só nas laterais.** `lados.frente.platibanda` e
>    `lados.fundo.platibanda` **não existem mais** (frente/fundo são
>    oitões). Quem manda é `lados.esquerda.platibanda` /
>    `lados.direita.platibanda`; `tecnico.platibanda` é só o resumo
>    (verdadeiro se esquerda **ou** direita). Pilar de canto segue a
>    lateral dele; pilar de oitão morre no nível PLATIBANDA quando a
>    lateral tem platibanda. Na divisa do geminado nunca há
>    platibanda.
> 2. **Apoio sem `portico`.** `tecnico.frente.apoio` /
>    `tecnico.fundo.apoio` só aceitam `tesoura` ou `viga`. Galpão
>    pequeno (nave até 7,20 m) sem tesoura Delta, com viga comum
>    15×60, continua **decisão do gerador**, não da ficha.
> 3. **Viga inclinada com vários pilares de oitão.** Acabou a trava
>    de exatamente 1: `tecnico.oitao.pilaresIntermediarios` é a
>    quantidade **por nave**, igualmente espaçados na nave, e vale
>    qualquer número com viga (duas águas com número par é
>    barrado na ficha técnica e o plugin recusa: sem apoio na cumeeira). Gere os trechos de viga entre
>    canto/oitões.
> 4. **Seção do pilar corrigida no texto** (valores não mudam):
>    `tecnico.secoesPilares.<grupo>.largura` é **ao longo do
>    comprimento** do galpão e `.profundidade` **atravessa o galpão**
>    (direção do console), igual `PC_Largura`/`PC_Profundidade` da
>    família. Grupos: `lateral` = todos os pilares de pórtico,
>    inclusive cantos e o pilar geminado compartilhado (padrão
>    0,30×0,35); `oitao` = intermediários do oitão (padrão
>    0,30×0,30); `intermediario` = apoio do mezanino (futuro).
>    `null` = usar o padrão.
> 5. **Inclinação que vale é a técnica:**
>    `tecnico.cobertura.inclinacaoPct`. `galpao.telhado.inclinacaoPct`
>    é só o pedido original do cliente (pode vir `null`) — ignore
>    para gerar.
> 6. **Alvenaria estruturada.** `lados.<lado>.alvenaria` não é mais
>    texto: é `{tipo: nao|blocos|placas|null, altura}`. A altura vem
>    do bloco técnico do engenheiro; `altura: null` = até o
>    pé-direito. `lados.<lado>.telha` continua `{tipo, de, ate}` com
>    a faixa do engenheiro: `de: null` = topo da alvenaria,
>    `ate: null` = pé-direito/cumeeira.
> 7. **Baldrame com tocos (regra completa em `tecnico.baldrame`).**
>    Vão máximo **7,20 m eixo a eixo** (vale para pórtico, baldrame
>    **e terça**), altura **H = vão/12 arredondada ao múltiplo de
>    10 cm**, largura **15 cm**. Na frente/fundo, **um baldrame por
>    nave**, apoiado em canto + pilar(es) de oitão + **tocos**, com
>    espaçamento igual: `k` é o menor inteiro múltiplo de
>    `(nº de oitões + 1)` com `larguraDaNave/k ≤ 7,20`; apoios em
>    `larguraDaNave·i/k`. Exemplo: nave de 20 m com 1 oitão → k=4,
>    vãos de 5 m, tocos a 5 m e 15 m, H=0,40 m. A exportação já traz
>    isso derivado em `tecnico.baldrame.naves[].apoios`
>    (`tipo: canto|geminado|oitao|toco`, `x` na largura total) e
>    `tecnico.baldrame.tocos` identificados T1..Tn únicos na obra (frente primeiro, fundo continua a sequência) —
>    confira com a sua conta, não redigite. **Toco só reduz o vão do
>    baldrame**: não recebe tesoura/viga nem vira pilar de pórtico;
>    a fundação dele é **igual à do pilar de oitão** (cálice
>    150×150 e sapata reta padrão) e entra no quantitativo/transporte.
>    Laterais externas e divisa do geminado **não levam toco**:
>    baldrame entre pórticos (vão já ≤ 7,20 m). Topo do baldrame =
>    **térreo − espessura do piso** (leve 10 cm, médio 12 cm, pesado
>    15 cm; sem piso 10 cm), mais `tecnico.baldrame.desnivel` quando
>    o engenheiro definir (positivo sobe). A cota pronta vem em
>    `tecnico.baldrame.cotaTopo` (fonte única; não existe em `adicionais.baldrame`).
>    `adicionais.baldrame.nivel` **não existe mais**.
> 8. **Topo do pilar de oitão:** com tesoura, 15 cm acima do fundo da
>    tesoura no centro dela; com platibanda na lateral, nível
>    PLATIBANDA; com viga inclinada, topo da viga.
> 9. **Galpões geminados (`galpao.naves {quantidade, larguras[]}`).**
>    Uma ficha, **uma obra e um orçamento**. `larguras` são editáveis
>    (esquerda→direita visto da frente) e a soma é
>    `galpao.largura` (tol. 0,02); cada nave até 23 m; quantidade 1 =
>    galpão único. Comprimento, pé-direito, inclinação, apoios,
>    vãos, seções e fundação valem para todas as naves nesta versão.
>    O **pilar da divisa é compartilhado** (seção `lateral` 30×35,
>    tesouras/vigas dos dois lados) e entra **uma vez só** no modelo,
>    no quantitativo e no peso de transporte — o motor de orçamento
>    confere e avisa se vier em dobro. Na divisa vão **duas calhas**
>    (uma por nave, `tecnico.calhasDivisa`), sem platibanda, com
>    terças e telhado dos dois lados. Eixos numerados são os das
>    naves (1..n+1). Frente/fundo são inteiros: portão e alvenaria
>    por `posicao` na largura total; `lados.esquerda/direita` são as
>    laterais externas. Baldrame frente/fundo um por nave, com o
>    pilar geminado como apoio; baldrame longitudinal na divisa
>    entre pilares compartilhados, sem toco.
> 10. **Piso:** `adicionais.piso.trafego` é `leve|medio|pesado` e
>     `adicionais.piso.espessura` já traz 0,10/0,12/0,15 m.
>
> **O que continua igual:** unidades em metros (inclinação em %);
> origem no canto frente-esquerda, X = largura, Y = frente→fundo
> (você converte para os eixos do Revit; esquerda de quem olha da
> rua = eixo 2, direita = eixo 1); pé-direito do piso acabado até o
> **início do console** na lateral, não até a cumeeira; uma água
> traz `caimentoUmaAgua` (`esquerda_para_direita` = lado alto na
> esquerda; `null` = não informado); afastamentos, seções e
> fundação/solo opcionais, `null` = não informado (use padrão ou
> pergunte, não invente medida estrutural); `0` e `false` são
> respostas de verdade; **não existe `tecnico.obsGerador`**;
> mezanino parcial usa `de`/`ate` a partir da frente; ignore campo
> desconhecido e trate enum desconhecido como `null`.
>
> **Quantitativos que você devolve** (para o motor de orçamento
> conferir por peça): use `pecas[].tipo` nestes nomes —
> `pilar_lateral`, `pilar_geminado`, `pilar_oitao`, `toco_baldrame`,
> `calice`, `sapata`, `tesoura`, `viga_oitao`, `terca`, `baldrame` —
> com `quantidade`, `comprimento_m` e `volume_m3` total das peças;
> `comprimentos.calha_m` incluindo as duas calhas de cada divisa;
> `volumes.baldrame_m3` pela regra H=vao/12; `viga_mezanino`/
> `pilar_mezanino`/`escada` para o mezanino; bloco `modelo` com
> dimensões, pé-direito, naves, mezanino (tipo/altura/escada),
> adicionais, baldrame_onde, fechamento e calha_lados efetivamente
> modelados; e pesos `peso_transportavel_t` (só pré-moldadas que
> viajam), `peso_fundacao_local_t` (sapatas/cálices moldados no
> local, fora do transporte), `peso_total_t` bruto e
> `peso_telha_incluido`, com o pilar geminado uma vez só. Divergência
> modelo × ficha vira sugestão revisável no sistema, nunca
> sobrescreve direto. Junto do anteprojeto (PDF/DWG na pasta
> da obra), devolva quando possível o JSON de metadados com
> `obraCodigo`, `variante.id`, `revisao.numero`, `versao` lida
> ("2.1") e os valores técnicos efetivamente usados.
>
> **Ordem sugerida no plugin:** ler a 2.1 e os fixtures novos →
> platibanda por lateral e oitão com tesoura → vários oitões com
> viga → baldrame/tocos → naves do geminado (eixos internos, pilar
> compartilhado, duas calhas) → terças com vão até 7,20 m →
> quantitativos nos tipos acima. Para pedir campo novo: proponha
> nome, tipo, unidade, significado geométrico e um exemplo; campo
> novo entra opcional em versão menor nova, com doc + schema +
> fixture atualizados antes de você depender dele. Renomear ou mudar
> significado de campo existente só em versão maior combinada —
> como foi esta 2.0.
