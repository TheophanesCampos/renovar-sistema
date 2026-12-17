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
no passo 2 da aba Orçamento (consultar, comparar com a atual e voltar a
usar uma antiga, sempre criando versão nova), e cada cálculo mostra a
tabela/região/ano/versão que usou. O multiplicador comercial específico das planilhas
antigas fica fora, por decisão dele. Frete continua embutido no preço.

## Planilha com valor no estilo dele

XLSX e PDF fiéis às planilhas `ORC-*.xlsx` dele: cabeçalho de impressão
(endereço/fone/CNPJ/e-mail), título, CLIENTE/CONTRATADO/LOCAL DA
OBRA/OBRA com data, quadro MEDIDAS DO GALPÃO, seções com VALOR TOTAL,
RESUMO DOS VALORES numerado com PREÇO TOTAL e o bloco final inteiro
(condições, obrigações do contratante/contratado, considerações,
encerramento, assinatura e data por extenso). Aptos, cinza claro e
bordas finas; sem faixa escura. A data é a da emissão/revisão (fixa, não
`TODAY()`), para a revisão congelada não mudar de data ao reabrir.

## Rotas (API v1, só engenheiro)

- `GET/POST /motor/tabelas`, `GET /motor/tabelas/:id`,
  `PUT /motor/tabelas/:id/precos` (nova versão),
  `POST /motor/tabelas/:id/restaurar` (voltar a usar versão antiga cria
  versão nova copiando os preços; histórico nunca é apagado)
- `GET /motor/insumos/historico`, `POST /motor/insumos/:id/restaurar`,
  `GET /motor/textos/historico`, `POST /motor/textos/:id/restaurar`
  (mesma regra: restaurar cria versão nova)
- `POST/GET /obras/:fichaId/motor/quantitativos` (origem `revit`/`manual`)
- `POST /obras/:fichaId/motor/calcular`, `GET /obras/:fichaId/motor/orcamentos`
- `POST /motor/orcamentos/:id/aplicar-revisao`
- `GET /motor/orcamentos/:id/planilha.xlsx|pdf` (engenheiro)
- `GET /orcamento/revisoes/:id/planilha-valor.xlsx|pdf` (diretor/engenheiro,
  só itens públicos; encarregado recebe 403)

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
  acréscimo: transporte (peso das peças dos quantitativos `peso_total_t` ou
  estimativa por volume, caminhão 8 t editável, aproveitamento real da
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
