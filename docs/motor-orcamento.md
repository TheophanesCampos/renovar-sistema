# Motor interno de orçamento (ferramenta do engenheiro)

Primeira fatia: galpão padrão + adicionais. Secador/obras civis especiais
entram como item manual/verba com preço fechado dele.

## Fronteira

Ferramenta interna de Theophanes. Diretor, cliente, encarregado, vendedor,
financeiro e agente de IA **nunca** veem tabela de preços, faixas,
composições, custos ou memória. O servidor confere permissão
`orcamento.motor` **e** função (engenheiro/desenvolvedor): administrador
não se concede acesso pelo painel. As tabelas `motor_*` ficam fora da
exportação geral. O diretor só recebe a **planilha com valor** (XLSX/PDF)
e o resumo da revisão aplicada.

## Fluxo amarrado

```text
Solicitação (ficha) -> JSON do contrato -> plugin Revit (anteprojeto)
  -> quantitativos estruturados (obra + variante + revisão)
  -> motor: tabela versionada dele + conferências (só avisam)
  -> cálculo -> aplicar na revisão em rascunho (só resumo público atravessa)
  -> planilha com valor XLSX/PDF para diretor/cliente
```

Convenções (decisões de 16/12/2026): esquerda = de quem olha da rua;
pórtico até 7,20 m (acima, aviso); pé-direito = início do console.
Quantitativos aceitam, sem exigir, os campos do contrato v1.1: caimento,
seções de pilares, fundação/solo e afastamentos opcionais.

## Método preservado

Galpão padrão por índices R$/m² (fundação, estrutura, cobertura); o que
foge do padrão por peça/m³, m², m, un ou vb. Tabela interna por
região/ano com faixa mínima/máxima e preço padrão; editar preço gera
versão nova da tabela; o histórico de versões fica visível e consultável
na página Orçamentos (consultar, comparar com a atual e voltar a
usar uma antiga, sempre criando versão nova), e cada cálculo mostra a
tabela/região/ano/versão que usou. O multiplicador comercial específico das planilhas
antigas fica fora, por decisão dele. O transporte continua calculado
internamente e distribuído nos itens, mas a mensagem "frete embutido
no preço" não aparece em texto visível (planilha do diretor,
condições e resumo), por decisão dele em 17/12/2026; revisões antigas
gravadas com a frase são limpas na leitura.

## Planilha impressa do cliente (mockup aprovado, 17/12/2026)

PDF, Excel e prévia imprimível (`planilha-impressa`, HTML responsivo
sem rolagem lateral no celular e `@media print` A4) no desenho do
mockup `mockup-planilha-impressa-renovar`: logo oficial exata de
`app/public/logo/renovar-logo-light.svg` (vetor no PDF/prévia, PNG
rasterizado do mesmo SVG no Excel), cabeçalho cliente/CNPJ/contato e
obra/local/variante, dados do galpão (dimensões, área, pé-direito,
cobertura, prazo), seções numeradas com itens 1.1, 1.2..., resumo dos
valores com total por extenso, bloco final inteiro da biblioteca de
textos (condições, não inclui, obrigações, considerações e garantia),
data por extenso e assinaturas da Renovar/responsável técnico e do
aceite do cliente. Sem indicadores internos R$/m², sem transporte/
montagem separados, sem memorial e sem a mensagem do frete. A data é
a da emissão/revisão (fixa, não `TODAY()`), para a revisão congelada
não mudar ao reabrir. Fórmulas vivas no Excel (item, seção, resumo e
total).

## Rotas (API v1, só engenheiro)

- `GET/POST /motor/tabelas`, `GET /motor/tabelas/:id`,
  `PUT /motor/tabelas/:id/precos` (nova versão),
  `POST /motor/tabelas/:id/restaurar` (voltar a usar versão antiga cria
  versão nova copiando os preços; histórico nunca é apagado)
- `GET /motor/insumos/historico`, `POST /motor/insumos/:id/restaurar`,
  `GET /motor/textos/historico`, `POST /motor/textos/:id/restaurar`
  (mesma regra: restaurar cria versão nova)
- `POST/GET /obras/:fichaId/motor/quantitativos` (origem `revit`/`manual`)
- `GET /obras/:fichaId/motor/sugestoes-modelo`,
  `POST /motor/sugestoes-modelo/:id/campos/:campo`,
  `POST /motor/sugestoes-modelo/:id/aceitar-tudo` (só engenheiro)
- `POST /obras/:fichaId/motor/calcular`, `GET /obras/:fichaId/motor/orcamentos`
- `POST /motor/orcamentos/:id/aplicar-revisao`
- `GET /motor/orcamentos/:id/planilha.xlsx|pdf` e
  `GET /motor/orcamentos/:id/planilha-impressa` (engenheiro)
- `GET /orcamento/revisoes/:id/planilha-valor.xlsx|pdf` e
  `GET /orcamento/revisoes/:id/planilha-impressa` (diretor/engenheiro,
  revisão publicada, só itens públicos; encarregado recebe 403)

## Quantitativos (JSON)

```json
{
  "identificacao": { "obraCodigo": "2026-010", "variante": "Com baldrame", "revisao": "Rev. 00" },
  "areas": { "projecao_m2": 800, "cobertura_m2": 840, "fechamento_m2": null,
             "laje_m2": null, "piso_m2": 800, "marquise_m2": null, "anexo_m2": null },
  "comprimentos": { "calha_m": 40, "baldrame_m": null },
  "volumes": { "baldrame_m3": 12 },
  "pecas": [{ "tipo": "pilar", "descricao": "Pilares", "quantidade": 14,
              "comprimento_m": 6, "volume_m3": 8.4 }],
  "itens": [{ "descricao": "Obras civis especiais", "unidade": "vb",
              "quantidade": 1, "preco": 50000 }],
  "tecnico": { "caimento": "duas águas", "vaosPorticos": [6.67, 6.67] }
}
```

Campo desconhecido é ignorado; ausente/nulo = não informado (não inventar).

## Interligação modelo × ficha + peso transportável (17/12/2026)

Caso Ivan Moura 2026-001: ficha com pé-direito 7,50 e mezanino total em
campos separados (`adicionais.mezanino=true` + `mezanino.tipo=total`),
modelo com pé-direito 7,80 e mezanino em 4,80. O motor aceita os
formatos separados/objeto/booleano do mezanino sem aviso falso de laje.
O JSON de quantitativos pode trazer bloco `modelo` (dimensões,
pé-direito, águas/inclinação, naves, mezanino tipo/faixa/altura/escada,
adicionais, `baldrame_onde`, fechamento tipo/lados, `calha_lados`).
Importar compara com a ficha e grava sugestões em
`motor_sugestoes_modelo` (migração `0013`): painel "Modelo × ficha" na
aba Orçamento, campo a campo (Recusar/Ciente à esquerda, Aceitar à
direita) + Aceitar tudo, só engenheiro. Importar nunca altera a ficha;
aceitar atualiza ficha/prévia, grava histórico/auditoria e recalcula a
variante em cálculo rascunho novo, preservando itens manuais/ajustes.
Revisão publicada e cabeçalho da planilha aplicada ficam congelados
(`cabecalho_snapshot`). Ausência no JSON não desmarca
adicional/mezanino; só `false` explícito sugere desmarcar. Área sozinha
sem dimensões/lados é conferência sem botão de aceitar.

Composição sem duplicar: fundação/estrutura/cobertura/calha em
ESTRUTURA GERAL; laje PI, vigas do mezanino, pilares/apoios do mezanino
e escada em MEZANINO; baldrame/tocos/cálices dos tocos em FECHAMENTOS
quando há fechamento em alvenaria de blocos/placas, senão em ADICIONAIS.
Pilares laterais/tesouras/terças/sapatas/cálices de pilares já estão nos
índices e não repetem; cálice combinado não repete a parte dos tocos
quando `calice_toco` vem separado.

Peso de transporte é o **transportável**: `peso_transportavel_t`
explícito; senão `peso_total_t - peso_fundacao_local_t`; senão
`peso_total_t` legado (já sem fundação local). Sapatas e cálices
moldados no local nunca viajam. Estimativa de telha só soma quando
`peso_telha_incluido` não é `true`.

## Pacote ficha → planilha + custo de distância (16/12/2026)

Decisões do Theophanes aplicadas sobre a primeira fatia:

- **Contratante na ficha:** caixinha pessoa física/jurídica (obrigatória na
  ficha, fácil de trocar depois — orçamento PF pode virar contrato PJ, com
  histórico mascarado da troca), CPF/CNPJ opcional validado, e-mail opcional.
  O link do cliente pede os mesmos dados e tudo chega como sugestão
  revisável. Na planilha, documento/telefone/e-mail só aparecem quando
  informados (sem rótulo vazio). Documento é obrigatório só no contrato e
  **não** entra no JSON do Revit nem na tela do encarregado.
- **Local da obra em campos separados:** cidade/UF, rua/bairro, quadra/lote e
  referência; campo em branco não aparece na planilha.
- **Condições:** prazo em dias corridos contados da mais tarde entre
  assinatura e pagamento inicial; pagamento "a combinar" aceitável;
  validade de 15 dias com a data final impressa.
- **Bloco "Não inclui" automático** a partir do escopo marcado/vendido
  (piso, fechamento, baldrame, marquise, anexo, mezanino/laje, captação,
  terraplanagem, muro de arrimo/contenção, fundação especial em estacas,
  portões/instalações não listados), editável no cálculo.
- **Itens especiais depois, não na ficha:** muro de arrimo, fundação em
  estaca, secador e obras civis entram na elaboração como item
  manual/verba/quantitativo próprio no motor; quando entram, saem do
  "Não inclui" e aparecem como item na planilha.
- **Interruptores por obra** no motor: hospedagem, materiais de fundação,
  canteiro e placa de publicidade entram/saem das obrigações/considerações.
  CNO/INSS segue detalhado como nas planilhas dele; garantia resumida já na
  proposta; responsável técnico/CREA/ART aparecem na assinatura quando
  preenchidos nos insumos (nascem vazios — não inventar).
- **Biblioteca de textos versionada** (`motor_textos`): condições,
  obrigações, considerações e garantia num lugar só; cada orçamento guarda
  a versão usada e a planilha antiga continua com o texto da versão dela.
- **Custo de distância incremental:** preço padrão é Eunápolis (fabricação,
  entrega e montagem local já inclusos). Outra cidade entra só como
  acréscimo: transporte (peso transportável dos quantitativos, sem
  fundação moldada no local, caminhão 8 t editável, aproveitamento real da
  carga — peça longa pode gerar viagem extra —, viagens por teto, motorista
  R$ 250/viagem, diesel R$ 8/l, consumo ida carregado 3,5 km/l e volta vazio
  4,5 km/l editáveis, desgaste/km e pedágio), equipe (marmita/refeições,
  hospedagem × voltar todo dia, carro/combustível/aluguel, dias de
  montagem) e empresa exigente em segurança (técnico, certificados, EPI
  reforçado, exames/treinamentos). Do bruto desconta o campo **"já incluso
  no preço padrão"** para não cobrar duas vezes; o acréscimo é distribuído
  nos itens da planilha com valor, sem memória visível.
- **Insumos versionados** (`motor_insumos`), editáveis só pelo engenheiro no
  cartão interno do motor; cada cálculo guarda a foto dos insumos, dos
  interruptores, do "não inclui" e da memória de distância. Diretor,
  encarregado e agente de IA recebem 403 em todas as rotas do motor,
  incluindo `GET/PUT /motor/insumos` e `GET/PUT /motor/textos`.
- Distância é campo editável no cálculo, sugerida de `obra.distanciaKm` da
  ficha quando houver (sem cálculo automático de rota nesta fatia).
- Migração `0010_motor_distancia_textos.sql` (tabelas `motor_insumos` e
  `motor_textos` + colunas de distância/interruptores/textos no orçamento).
  Para publicar: merge, migrações `0009` e `0010` em produção, deploy,
  preencher tabela real e insumos/responsável técnico.

## Pacote orçamento: tabela oficial, conversões e página Orçamentos (16/12/2026)

- **Tabela oficial inicial** (`app/scripts/seed-tabela-oficial-eunapolis-2025.sql`,
  idempotente, sem apagar histórico): Eunápolis, bloco RENOVAR-2025 da aba
  PREÇOS PADRÃO de `MODELO_DE_ORCAMENTO-RENOVAR-REV04.xlsx`. Fundação m²
  55/70, fundação m³ 1250/1350, esqueleto m² 270/300, cobertura comum m²
  110/120, fechamento em alvenaria de blocos de concreto ou placas de concreto m² 240/260 (um código; havendo esse fechamento, vigas baldrame/tocos/cálices dos tocos entram na seção FECHAMENTOS, não em adicionais),
  peças adicionais m³ 5550/5700 (baldrame m³ usa esse preço), calha m
  350/440, laje PI m² 350/380, piso estrutural 12 cm m² 230/250, escada un
  25000/29000, porta automática 5x6 un 15000 e banheiro padrão un 20000.
  Se a tabela fictícia de teste estiver ativa, o seed a **arquiva** (fica no
  histórico) e a oficial vira a ativa; rodar de novo não duplica nem
  atropela versão nova do engenheiro.
- **Dúvidas registradas na tela e no seed (provisório até ele confirmar):**
  (1) a tabela 2025 continua vigente em 2026? (2) **padrão = máximo da
  planilha** e faixas mínimo/máximo da planilha mantidas; o **+25%/−15%**
  pedido só foi aplicado onde a planilha traz valor único sem faixa (porta
  automática: 12750/15000/18750; banheiro: 17000/20000/25000). Se o
  +25%/−15% vale para todas as linhas substituindo as faixas, gerar versão
  nova. (3) Anexo/marquise/lanternim só têm valor na coluna INCOLAJES
  (230/180/150), sem Eunápolis: nascem **zerados**, sem inventar.
- **Conversões interno → cliente:** escada calcula por volume interno
  (m³ × peças adicionais) e sai em **un**; piso por volume/espessura e sai
  em **m²**; banheiro por área × **CUB** (insumo editável, nasce vazio) e
  sai em **un**; portão por m² (preço editável nos insumos, nasce vazio) e
  sai em **valor unitário**. Sem CUB/preço do portão, cai no preço por
  unidade da tabela com aviso. A memória interna guarda a origem de cada
  conversão e nunca vai para planilha/resumo. Quantitativos aceitam
  `escada{quantidade,volume_m3}`, `piso{area_m2,volume_m3,espessura_m}`,
  `banheiro{quantidade,area_m2}`, `portoes[{descricao,quantidade,largura_m,
  altura_m,area_m2}]`, `areas.lanternim_m2/banheiro_m2` e
  `volumes.fundacao_m3/escada_m3/piso_m3`.
- **Peso obrigatório:** peso transportável explícito do Revit
  (`peso_transportavel_t`, ou bruto menos fundação local, ou legado sem
  fundação local) ou peso manual explícito dele. Sem peso transportável,
  **cálculo com distância bloqueia (422)** e **fechar/aplicar na revisão
  bloqueia (422)**. Não se estima peso por volume.
- **"Já incluso"** aparece na tela como **entrega local já no preço
  padrão**: o preço padrão já considera fabricação, entrega e
  montagem local em Eunápolis; o campo desconta essa parcela do custo de
  ir mais longe para não cobrar duas vezes.
- **Itens especiais em tabelinha** (linhas/colunas com títulos): escolher
  do **cadastro** (`motor_itens_especiais`, só engenheiro) ou item novo,
  com opção **adicionar ao cadastro**; quantidade/unidade/preço/total por
  linha. Cadastro completo na página Orçamentos.
- **Portão da ficha = vão.** O Lado a lado registra a abertura; a execução
  é decisão do orçamento (item especial ou `portoes` dos quantitativos) e
  **não entra automática** — a conferência avisa quando há vão sem decisão.
- **Página Orçamentos no menu, só engenheiro** (`#orcamentos`): preços
  padrão + histórico (consultar/comparar/voltar a usar), transporte
  (insumos versionados + simulador `POST /motor/transporte/simular`, sem
  gravar), catálogo de itens especiais e **base de composições**
  (`motor_composicoes`/`motor_composicao_itens`, migração `0011`) para o
  futuro OrçaObra — nasce vazia, cadastro manual honesto,
  `integracao_orcaobra: false`, sem fingir integração. Diretor/encarregado
  não veem o menu e recebem 403 nas rotas novas.
- **Resumo do diretor autocompletado** do cálculo ao aplicar (valor, área,
  prazo, condições e resumo por seção), sem memória/faixa/CUB.
- **Nome do Excel/PDF:** `cliente-projeto-revisão-obra-cidade` sanitizado
  (sem acento/espaço), ex.:
  `Cliente-Exemplo-LTDA-Com-baldrame-Rev-00-2026-010-Porto-Seguro.xlsx`.
  Vale para o download do engenheiro e o do diretor.
- Rotas novas (só engenheiro): `GET/POST /motor/itens-especiais`,
  `PUT/DELETE /motor/itens-especiais/:id`, `GET/POST /motor/composicoes`,
  `POST /motor/transporte/simular`. Migração `0011_motor_catalogo_composicoes.sql`.
  Para publicar: merge, migrações `0009`–`0011`, rodar o seed oficial uma
  vez e preencher CUB/preço do portão/anexo/marquise/lanternim quando ele
  confirmar os valores.
- **Tela igual ao mockup aprovado (fidelidade, 17/12/2026):** a aba
  Orçamento é uma tela só, sem passos numerados — Variantes em linhas
  enxutas (selo Ativa, total, Abrir/Aberta abaixo, Excluir), edição da
  variante com faixa de quantitativos (só **Escolher arquivo JSON**,
  importa ao escolher e já calcula), faixa única de tabela de preços,
  distância, peso e prazo com Excel/PDF (mudar a faixa recalcula,
  preservando item manual/do cadastro e ajuste manual), planilha única
  tipo Excel com preço base, transporte e montagem **unitários**, preço
  final e total, item do cadastro e item novo no rodapé da planilha,
  total grafite com R$/m² e **salvamento automático** (✓ Salvo). Abaixo,
  uma linha enxuta da revisão e uma do memorial, cada uma com Abrir;
  publicar passa pela **prévia do diretor**. Ajustes do cálculo
  (equipe, interruptores, textos, histórico) ficam recolhidos dentro do
  memorial; edição de preços/insumos é na página Orçamentos. Base e
  acréscimos são memória interna e não aparecem para diretor/cliente.
- **Pacote simplificado (decisões de Theophanes, 16/12/2026):** variantes
  explícitas no início da aba Orçamento; abrir a variante abre a edição
  dela. Um cálculo atual por variante; anteriores são histórico recolhido
  somente leitura, com **restaurar como atual** criando cópia nova
  (`POST /motor/orcamentos/:id/restaurar`), sem apagar nada. Planilha
  única tipo Excel com acréscimo de transporte e montagem **unitários** e
  preço final unitário; item do cadastro e item novo são as últimas
  linhas da tabela. **Rateio simplificado agora:** transporte+montagem só
  nos itens de estrutura/montagem, proporcional ao valor base; rateio
  completo por peso de grupo fica para etapa futura, sem mexer no
  contrato do Revit. Peso da telha estimado por insumo editável
  (`pesoTelhaKgM2`, padrão 8 kg/m²) somado ao transporte e marcado como
  estimativa. **Memorial de cálculo** didático só do engenheiro
  (`GET /motor/orcamentos/:id/memorial` e `.txt` exportável). Botão
  **“Publicar como Rev. NN para o diretor”** com prévia do que ele vê;
  pode publicar e anexar o anteprojeto depois.
- **Planilha do diretor/engenheiro (mockup aprovado, 17/12/2026):**
  depois de publicar, diretor e engenheiro veem a mesma planilha
  organizada em seções numeradas, somente leitura, com cabeçalho
  cliente/documento/local/dados do galpão/cobertura e indicadores
  internos de R$/m² por seção (fechamento também por m² de parede e
  mezanino também por m² de laje). Simulação de desconto/acréscimo em
  % ou R$ é local na tela e não altera o publicado nem registra
  desconto. Indicadores não vão para cliente, PDF nem Excel.
  `GET /orcamento/revisoes/:id/planilha-diretor` só entrega itens
  públicos da revisão publicada; motor/memorial continuam só do
  engenheiro. No celular, sem rolagem lateral: seções recolhíveis,
  itens em linhas compactas, indicadores em duas colunas e resumo
  publicado/simulado fixo acessível.
