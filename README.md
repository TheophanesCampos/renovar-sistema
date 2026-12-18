# renovar-sistema

Sistema de pedidos e orçamentos de galpões pré-moldados. A solicitação nasce como uma **ficha**, vira anteprojeto no Revit, orçamento, contrato e acompanhamento de prazos.

Situação em 17/12/2026: **app no ar em `renovar.camposeng.com.br`** (ficha, solicitação, orçamento com motor interno do engenheiro e revisão publicada para o diretor), com o **desenvolvimento pausado para auditoria do código**. Estado completo em [docs/estado-atual.md](docs/estado-atual.md); próximos passos em [docs/proximos-passos.md](docs/proximos-passos.md); histórico em [ATA.md](ATA.md).

| Documento | Conteúdo |
|---|---|
| [docs/plano.md](docs/plano.md) | Fluxo, acessos, arquitetura e fases |
| [docs/ficha.md](docs/ficha.md) | Perguntas, quem responde e regras |
| [docs/revit.md](docs/revit.md) | Regras do gerador de anteprojeto |
| [docs/estado-atual.md](docs/estado-atual.md) | Situação ao pausar para auditoria (17/12/2026) |
| [docs/proximos-passos.md](docs/proximos-passos.md) | Auditoria e ordem de retomada |
| [ATA.md](ATA.md) | Registro do que foi feito |
| [docs/pendencias.md](docs/pendencias.md) | O que falta decidir |
| [app/README.md](app/README.md) | Como rodar e publicar o app |
| [schema/ficha.exemplo.json](schema/ficha.exemplo.json) | Exemplo de ficha |
| [schema/galpao-gabarito.json](schema/galpao-gabarito.json) | Entrada de teste do gerador |

**Não versionar** PDFs, contratos, planilhas nem dados de clientes (nome, CPF/CNPJ, endereço). Esses ficam no Google Drive.
