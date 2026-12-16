# Contrato solicitação ↔ plugin Revit

Versão atual do contrato: **1.1** (exportações 1.0 antigas continuam válidas; campo novo é opcional) (`schema/solicitacao.schema.json`).
Este documento é a fonte da verdade entre o renovar-sistema (quem produz o
JSON) e o plugin do Revit (quem consome para gerar o anteprojeto). Ele nasce
compatível com `schema/galpao-gabarito.json` (0.1) e `schema/ficha.exemplo.json`
(0.2): o bloco `tecnico` da exportação tem os mesmos nomes e significados do
gabarito, para o plugin não redigitar nada.

## Registro de decisões — sugestões do agente do plugin (16/12/2026)

Decidido por Theophanes em 16/12/2026, sobre as sugestões que o Claude
(agente do plugin Revit) inseriu no repositório. Vale para os dois lados;
o briefing copiável no fim deste documento já reflete tudo isto:

- **Esquerda = de quem olha da rua para o galpão** (validado com galpão
  assimétrico: platibanda/divisa só na esquerda, portão só na direita).
- **Pórtico até 7,20 m**: vãos dos pórticos no máximo 7,20 m.
- **Contrato v1.1** (campo novo opcional, sem quebrar a 1.0):
  `caimentoUmaAgua` (sentido do caimento em uma água),
  `tecnico.secoesPilares` e `tecnico.fundacao` (fundação/solo).
- **Afastamentos na ficha**: `obra.afastamentos` opcionais e puláveis,
  sem travar a solicitação.
- **Pé-direito = início do console**: do piso acabado até o início do
  console na lateral, não até a cumeeira.
- **Bloco técnico do engenheiro** na ficha: vãos editáveis, seções e
  fundação/solo, com avisos (vão > 7,20 m, soma ≠ comprimento, pilar
  caindo em portão).
- **`tecnico.obsGerador` recusado**: não existe; observação vai em
  `observacoes`/`tecnico.observacoes`.

## Como obter o JSON

- Interface: página da obra → Visão geral → **Baixar JSON (plugin Revit)**.
- API: `GET /api/v1/obras/:fichaId/exportar-json` (login com permissão
  `ficha.ver`; diretor e engenheiro sim, encarregado não). Responde
  `application/json` com download `solicitacao-<codigo>.json`.
- Exemplos prontos em `schema/fixtures/`: `galpao-simples.json`,
  `mezanino-parcial-marquise.json`, `obra-em-andamento.json` (1.0) e
  `uma-agua-assimetrico-v1.1.json` (1.1: uma água, platibanda/divisa só na
  esquerda, portão só na direita — caso assimétrico de referência).

## Unidades e convenções geométricas

- **Unidades**: metros (`"unidades": "m"`) para todo comprimento/altura;
  inclinação em **porcentagem** (`inclinacaoPct: 20` = 20%, ≈ 11,31°);
  `lat`/`lng` em graus decimais (WGS84, sul/oeste negativos);
  `distanciaKm` em quilômetros. Nenhum campo em milímetros ou centímetros.
- **Origem e eixos**: origem no canto **frente-esquerda** da projeção do
  galpão, no nível do piso acabado. Eixo X = largura (esquerda → direita,
  visto da frente), eixo Y = comprimento (frente → fundo), eixo Z = altura.
- **Frente/fundo/esquerda/direita**: esquerda é a de quem olha **da rua
  para o galpão** (decisão de Theophanes, 16/12/2026); direita é a oposta.
  Vale para lados, afastamentos, caimento, platibanda, portões e para a
  planta/corte da prévia: na planta (frente/rua à esquerda do desenho) a
  esquerda fica em cima; no corte (visto da frente) a esquerda fica à
  esquerda do desenho.
  `lados.frente` e `lados.fundo` são os oitões (largura); `lados.esquerda` e
  `lados.direita` são as laterais longas (comprimento).
- **Largura × comprimento**: `galpao.largura` é o vão transversal (oitão a
  oitão, direção dos pórticos); `galpao.comprimento` é a soma dos
  `tecnico.vaosPorticos` (frente → fundo). A soma dos vãos deve fechar o
  comprimento (tolerância de arredondamento de 0,02 m).
- **Pé-direito** (`galpao.peDireito`): do piso acabado até o início do
  console da tesoura na lateral (decidido em `docs/revit.md`), **não** até a
  cumeeira. A cumeeira sai da inclinação.
- **Cobertura**: `aguas: 2` = duas águas com cumeeira no centro da largura;
  `aguas: 1` = uma água com sentido em `caimentoUmaAgua` (1.1, em
  `galpao.telhado` e espelhado em `tecnico.cobertura`):
  `esquerda_para_direita` = lado alto na esquerda, água cai para a direita;
  `direita_para_esquerda` = o contrário. `null` = não informado (pergunte ou
  use o padrão avisando). Exportação **1.0 sem o campo** valia
  esquerda→direita. `inclinacaoPct` é a inclinação de cada água. O
  pé-direito é o início do console no lado baixo; o lado alto sobe
  `largura × inclinação`.
- **Mezanino**: `adicionais.mezanino.tipo` = `nao` | `total` | `parcial`.
  No parcial, `de`/`ate` são distâncias em metros **a partir da frente**
  (eixo Y), faixa de largura cheia. `total` cobre todo o comprimento
  (`de`/`ate` vêm `null`). `escada`/`esperaLaje` só valem com mezanino.
- **Portões**: por lado, lista de `{qtd, largura, altura, posicao}`.
  `posicao` (quando informada) é a distância do centro do portão até a
  origem do lado (frente: a partir da esquerda; laterais: a partir da
  frente). `posicao: null` = posição livre, o plugin centraliza.
- **Beiral e marquise**: `lados.<lado>.beiral`/`marquise` são projeções
  horizontais em metros a partir da face externa da parede. Beiral é só a
  telha avançando; marquise é estrutura com cobertura própria, detalhada em
  `adicionais.marquise` (`projecao`, `alturaLivre` do piso à face inferior,
  `lados`). Se os dois existirem no mesmo lado, vale a marquise.
- **Adicionais**: `adicionais.{piso,baldrame,marquise,anexo,mezanino}`.
  `tem: false` = não existe, ignore os demais campos do bloco (vêm `null`).
  Baldrame: `onde` = `perimetro` | `laterais` | `frente_fundo`; `nivel` =
  `mesmo_piso` | `acima_piso` | `abaixo_piso` (topo da viga em relação ao
  piso acabado). Anexo: bloco encostado no `lado` indicado, com
  largura/comprimento/pé-direito próprios, alinhado à frente salvo observação.
  Piso: `trafego` = `leve` | `medio` | `pesado` (orienta espessura/armadura).
- **Lado**: `divisa: true` = parede na divisa do terreno (sem beiral para
  fora); `alvenaria` = altura/material livre em texto quando preenchido;
  `telha: {tipo, de, ate}` = fechamento em telha da cota `de` até a cota
  `ate` (metros a partir do piso); `platibanda`/`calha` booleanos por lado.
- **Afastamentos** (1.1): `obra.afastamentos.{frente,fundo,esquerda,direita}`
  em metros, da face do galpão até a divisa do terreno. Opcionais e
  puláveis na ficha: `null` = não informado, nunca zero presumido.
- **Bloco técnico** (compatível com o gabarito 0.1; editado pelo engenheiro
  na ficha, vãos editáveis): `vaosPorticos` (lista de vãos frente → fundo,
  **cada vão até 7,20 m**; vazio na ficha = divisão derivada em módulos de
  até 7,20 m), `secoesPilares.{lateral,oitao,intermediario}` (1.1:
  `{largura, profundidade}` em metros — largura paralela à largura do
  galpão (X), profundidade paralela ao comprimento (Y); `null` = a
  dimensionar), `fundacao` (1.1: `tipo` `sapata|bloco|estaca|radier`,
  `solo {tipo, descricao, resistenciaAdmissivelKpa, nivelAguaProfundidade}`,
  `sapata {largura, comprimento, altura}`, `caliceAltura`; tudo opcional,
  `null` = não informado), `profundidadeBasePilar` (cota da base do pilar abaixo
  do piso), `cobertura.espacamentoMaxTercas`, `frente.apoio`/`fundo.apoio`
  (`tesoura` | `viga` | `portico`; `viga` = viga inclinada de oitão, frente =
  primeiro eixo, fundo = último), `oitao.pilaresIntermediarios` (quantidade
  por oitão; com viga, hoje só vale 1) e `oitao.recuoViga` (distância da face
  externa do pilar de oitão até a face externa da viga; 0,15 põe a viga de
  15 cm na metade interna do pilar, centro a 75 mm do eixo — ver a fórmula em
  `docs/revit.md` §4.1), `platibanda` global (true se algum lado tem; o
  detalhe por lado vai em `lados.<lado>.platibanda`, para o caso de um lado
  com e outro sem). Quando a ficha não traz esses
  valores, a exportação deriva/padroniza (vãos iguais de até 7,20 m,
  inclinação 20%, apoio `tesoura`, base 1,75 m, terças 1,85 m, 1 pilar
  intermediário, recuo 0,15 m — os mesmos do gabarito) e marca
  `tecnico.origemValores`: `ficha` | `derivado` | `padrao_tecnico`. O plugin
  pode ajustar no modelo; o ajuste não volta automaticamente para a ficha.

## Ausente × null × zero × false

- **Campo ausente**: só acontece em campo novo de versão futura. O plugin
  **ignora campo desconhecido** e trata ausente como "não informado".
- **`null`**: campo conhecido, ainda não informado/não se aplica. O plugin
  usa seu padrão ou pergunta — nunca inventa medida silenciosamente em
  campo estrutural.
- **`0`**: zero de verdade (ex.: `beiral: 0` = sem beiral; `marquise: 0` =
  sem marquise naquele lado). Não é "não informado".
- **`false`**: não existe/não quer (ex.: `piso.tem: false`,
  `platibanda: false`). Diferente de `null` (não perguntado).
- Texto vazio `""` só em `observacoes`; demais textos não informados vêm
  `null`. Telefone do cliente pode vir `null` (não é obrigatório).

## Enums fechados

Valores fora destas listas são erro de contrato (o teste de fixtures falha):
`versao: "1.0"|"1.1"`; `unidades: "m"`; `telhado.aguas`/`cobertura.aguas`: 1|2;
`caimentoUmaAgua`: `esquerda_para_direita|direita_para_esquerda`;
`fundacao.tipo`: `sapata|bloco|estaca|radier`;
`fundacao.solo.tipo`: `arenoso|argiloso|rochoso|aterro|desconhecido`;
`telha`: `galvanizada|galvalume|termoacustica|fibrocimento|translucida`;
`mezanino.tipo`: `nao|total|parcial`; `piso.trafego`: `leve|medio|pesado`;
`baldrame.onde`: `perimetro|laterais|frente_fundo`;
`baldrame.nivel`: `mesmo_piso|acima_piso|abaixo_piso`;
`anexo.lado`/`marquise.lados[]`: `frente|fundo|esquerda|direita`;
`apoio`: `tesoura|viga|portico`;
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
desde a 1.0, mesmo estando fora da primeira versão do gerador
(`docs/revit.md` §1): o plugin ignora o que ainda não gera, sem erro.

## O que o plugin devolve

O anteprojeto (PDF/DWG) sobe pela interface na pasta `Arquitetonico` ou como
anteprojeto da revisão do orçamento — não há upload automático nesta versão.
Junto, quando possível, um JSON de metadados com o mesmo `obraCodigo`,
`variante.id`, `revisao.numero`, `versao` do contrato lida e os valores
técnicos efetivamente usados (vãos, inclinação, apoios), para conferência.
Mudança de item pedida pelo cliente não edita revisão publicada: gera
revisão nova no sistema e uma exportação nova.

## Evolução do contrato

1. Campo **nunca** renomeia nem muda de significado/unidade.
2. Campo novo entra **opcional** (ausente/`null` em exportações antigas) e
   sobe a versão menor (`1.1`, `1.2`…).
3. Versão maior (`2.0`) só com os dois lados prontos e combinados.
4. O plugin ignora campo desconhecido e enum desconhecido vira `null`.
5. Toda mudança atualiza este doc, o schema e as fixtures no mesmo PR;
   o teste `app/test/contrato.test.ts` valida fixtures e exportação.

## Briefing para o agente do plugin (copiar/colar)

> Você desenvolve o plugin do Revit da Renovar. O contrato de entrada é o
> JSON exportado pelo renovar-sistema, documentado em
> `docs/contrato-solicitacao-plugin.md` do repositório
> `TheophanesCampos/renovar-sistema`, com schema em
> `schema/solicitacao.schema.json` e exemplos em `schema/fixtures/`
> (versão atual do contrato: **1.1**, exportações 1.0 continuam válidas;
> baixe pela obra em "Baixar JSON
> (plugin Revit)" ou `GET /api/v1/obras/:fichaId/exportar-json`).
> Regras que não pode quebrar: unidades sempre em metros (inclinação em %);
> origem no canto frente-esquerda, X = largura, Y = frente→fundo;
> esquerda é a de quem olha da rua para o galpão;
> pé-direito é do piso acabado até o **início do console** na lateral, não
> até a cumeeira; uma água traz `caimentoUmaAgua`
> (`esquerda_para_direita` = lado alto na esquerda; 1.0 sem o campo valia
> esquerda→direita; `null` = não informado); vãos dos pórticos até 7,20 m;
> afastamentos (`obra.afastamentos`), seções de pilares
> (`tecnico.secoesPilares`) e fundação/solo (`tecnico.fundacao`) são
> opcionais da 1.1, `null` = não informado; **não existe
> `tecnico.obsGerador`** (recusado — observação vai em `observacoes`);
> mezanino parcial usa `de`/`ate` a partir da frente; `null` = não
> informado (use padrão ou pergunte, não invente medida estrutural), `0` e
> `false` são respostas de verdade; ignore campo desconhecido e trate enum
> desconhecido como `null`; o bloco `tecnico` é compatível com o
> `schema/galpao-gabarito.json` 0.1 que você já usa (situação campo a campo em `docs/revit.md` §4.1; pé-direito até o início do console da tesoura). Para pedir campo novo:
> proponha nome, tipo, unidade, significado geométrico e um exemplo; o campo
> entra opcional numa versão menor nova do contrato (nunca renomeie nem mude
> significado de campo existente), com doc + schema + fixture atualizados
> antes de você depender dele.
