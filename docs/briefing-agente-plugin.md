# Briefing para o agente do plugin Revit — contrato 2.1 (17/12/2026)

Texto pronto para copiar/colar para o agente que desenvolve o plugin.
O mesmo briefing está no fim de `docs/contrato-solicitacao-plugin.md`;
o contrato completo, o schema e os exemplos são a fonte da verdade.

---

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
