# renovar-sistema

Sistema de pedidos e orçamentos de galpões pré-moldados. A solicitação nasce como uma **ficha**, vira anteprojeto no Revit, orçamento, contrato e acompanhamento de prazos.

Situação: **esqueleto do app em `app/`** (login, banco, número da obra) e protótipo das telas em `prototipo/`. Falta publicar na Cloudflare.

| Documento | Conteúdo |
|---|---|
| [docs/plano.md](docs/plano.md) | Fluxo, acessos, arquitetura e fases |
| [docs/ficha.md](docs/ficha.md) | Perguntas, quem responde e regras |
| [docs/revit.md](docs/revit.md) | Regras do gerador de anteprojeto |
| [docs/pendencias.md](docs/pendencias.md) | O que falta decidir |
| [app/README.md](app/README.md) | Como rodar e publicar o app |
| [schema/ficha.exemplo.json](schema/ficha.exemplo.json) | Exemplo de ficha |
| [schema/galpao-gabarito.json](schema/galpao-gabarito.json) | Entrada de teste do gerador |

**Não versionar** PDFs, contratos, planilhas nem dados de clientes (nome, CPF/CNPJ, endereço). Esses ficam no Google Drive.
