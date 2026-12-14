# Gerador de anteprojeto no Revit

Rascunho. O gerador será um painel **Anteprojeto** no plugin do repositório `revit-claude`, usando as famílias e o template da Renovar.

**Primeiro alvo:** galpão térreo de duas águas. É um pré-dimensionamento para anteprojeto e orçamento; não substitui o cálculo estrutural.

## Fluxo (proposta, a confirmar)
1. O app salva o JSON da ficha na pasta da obra.
2. No Revit, o botão **Importar ficha** lê o arquivo, mostra um resumo para conferência e modela numa cópia do template.
3. O botão **Exportar quantitativos** grava outro JSON, que volta para o app.

## Regras definidas
### Eixos
- A distância entre pórticos é informada na ficha.
- Até 7 m entre pórticos (limite usual da terça). Acima disso, avisar; só em caso especial.

### Cobertura
- Padrão: tesoura Delta. Na zona rural, todos os pórticos costumam ser tesoura.
- Frente e fundo: **escolha na ficha, um de cada vez**, entre tesoura e viga inclinada com dente.
- A viga inclinada apoia no pilar de oitão e fica recuada, para os blocos passarem na frente sem recorte. Comum em galpão comercial na cidade.
- Tesoura atende até cerca de 23 m de largura. Acima disso, avisar e não gerar.
- Terça I H-17, do template (beiral e intermediária).
- Inclinação padrão: **20%**.
- Exceção, galpão pequeno sem tesoura Delta: viga comum 15×60 no lugar da tesoura, podendo ser de uma água; nesse caso a inclinação costuma ser **10%**.

### Pilares (seção em cm)
| Situação | Seção |
|---|---|
| Com tesoura Delta | 30×35 |
| Com platibanda | 30×35 com platibanda |
| Oitão | 30×30 |
| Mezanino | 30×30 |

### Vigas
| Viga | Largura |
|---|---|
| Baldrame | 15 |
| Mezanino de borda | 15 |
| Mezanino intermediária (apoia duas lajes) | 20 |

Altura: **H = vão / 12, arredondado para o múltiplo de 10 cm mais próximo** (vão de 6,30 m → 50 cm).

### Fundação
Cálice (família `SAPATA PARAMÉTRICA`) com `SAPATA RETA` embaixo.

## Famílias do template
Os nomes precisam ser usados exatamente como estão.

- `PILAR RETANGULAR`, `PILAR RETANFULAR PLATIBANDA` (grafia do template), `PILAR RETANGULAR TESOURA COM PLATIBANDA`
- `VIGA RETANGULAR COM DENTE`, `VIGA INCLINADA COM DENTE`
- Tesoura Delta H90
- `TERÇA I-BEIRAL RECEBE`, `TERÇA I-INTERMEDIÁRIA 1`, `TERÇA I-BEIRAL COBRE`
- `SAPATA PARAMÉTRICA`, `SAPATA RETA`
- `CALHA-DIREITA`, `LAJE PI`, `LAJE T 300`, `CONSOLE`

## Etapas de construção
1. Níveis e eixos
2. Sapatas e cálices
3. Pilares
4. Tesouras e vigas de oitão
5. Terças e calhas
6. Quantitativos
7. Depois: mezanino, baldrames, marquise, fechamentos

## Em aberto
- [ ] Espaçamento entre terças
- [ ] Até que largura o galpão é "pequeno" (viga 15×60 em vez de tesoura Delta)
- [ ] Pé-direito: medido do piso até onde?
- [ ] Profundidade da fundação abaixo do piso
- [ ] Dimensões padrão de cálice e sapata
- [ ] Pilares de oitão: quantos, ou que distância entre eles
- [ ] Recuo da viga inclinada de frente e fundo
- [ ] Família do pilar com tesoura quando não há platibanda
- [ ] Altura mínima das vigas
