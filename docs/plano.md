# Plano

## Objetivo
Substituir o pedido informal e a planilha por uma ficha única, que alimenta anteprojeto, quantitativos, orçamento, contrato e prazos.

## Fluxo e status
Rascunho → Enviada → Completada → Modelada → Orçada → Aprovada (ou Recusada) → Contrato → Projetos → Fabricação → Montagem → Entregue

Uma obra pode ter vários orçamentos: revisões (R01, R02), aditivos e versões.

## Perfis de acesso
| Perfil | Pode |
|---|---|
| Dono | Criar e editar a ficha, alterar preços e descontos, aprovar, acompanhar prazos |
| Engenheiro | Tudo |
| Encarregado | Ver ficha técnica e projetos, atualizar fabricação e montagem. **Não vê valores** |

Toda alteração de preço ou desconto registra quem fez e quando. O bloqueio de valores é feito no servidor, não só na tela.

## Arquitetura
| Parte | Onde |
|---|---|
| App web (abre por link, instalável no celular) | Cloudflare Workers |
| Fichas, preços, status, prazos | Cloudflare D1 |
| PDFs, projetos, fotos, áudios | Google Drive |
| Anteprojeto e quantitativos | Plugin do Revit (repositório `revit-claude`) |

### Drive
Começa no Drive pessoal do engenheiro, com migração prevista para a conta da empresa.

- Uma pasta raiz só do sistema; o ID dela é configuração do app.
- Cada obra: `Obras/AAAA-NNN Cliente/Comercial` e `Obras/AAAA-NNN Cliente/Tecnico`.
- O encarregado recebe apenas `Tecnico`.
- Migrar = copiar os arquivos e reindexar os IDs no banco.

### Ligação com o Revit
1. O app gera o JSON da ficha.
2. O plugin lê o JSON e modela o anteprojeto no template da empresa.
3. O plugin extrai os quantitativos e devolve ao app.

Hoje o plugin arma, monta, detalha e gera pranchas, mas **não cria o galpão do zero**. O gerador é uma frente nova (painel "Anteprojeto"). Primeiro alvo: galpão térreo de duas águas, comparado com um orçamento já feito.

## Preços
- **Estimativa:** por m², na hora, pela tabela da região.
- **Orçamento final:** quantitativos do Revit.
- Tabela editável e datada, por região. Cada orçamento guarda uma cópia dos preços usados.
- **Frete:** calculado à parte (distância, número de viagens, custo por km) e diluído no preço por m². Não aparece como linha no orçamento.

## Fases
1. Protótipo clicável da tela do dono, validado com ele
2. Ficha real, login, perfis e painel de prazos
3. Tabela de preços, frete, orçamento em PDF no modelo atual
4. Gerador de anteprojeto e quantitativos no Revit
5. Contrato e parcelas a partir do orçamento aprovado
6. Tela do encarregado
