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
versão nova da tabela. O multiplicador comercial específico das planilhas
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
  `PUT /motor/tabelas/:id/precos` (nova versão)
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
