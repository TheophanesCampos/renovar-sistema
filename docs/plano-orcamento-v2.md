# Plano — Orçamento v2 (fiel ao mockup aprovado)

Baseado no mockup clicável aprovado em 18/12/2026: [orcamento-completo-renovar.html](mockups/orcamento-completo-renovar.html).  
Dividido em **3 fatias curtas e independentes**, preservando a obra `2026-002` em produção e as regras de [AGENTS.md](../AGENTS.md) (**Não à esquerda / Sim à direita**, logo oficial intocada, motor exclusivo de engenheiro/desenvolvedor).

---

## Fatia A — Nova estrutura da tela (2 abas) + Documentos limpos + Exclusão clara
**Branch:** `feat-orcamento-v2-fatia-a`

- [x] **A.1 Duas abas na obra (`app/public/index.html` + `app/public/css/app.css`)**:
  - `✏️ Editar orçamento` (`#obra/:id/editar-orcamento`) — visível apenas para `engenheiro`/`desenvolvedor` (com ferramentas do motor).
  - `Orçamento` (`#obra/:id/orcamento`) — a mesma página limpa que engenheiro e diretor veem.
- [x] **A.2 Aba `Orçamento` fiel ao mockup**:
  - Variantes em acordeão com seta explícita (`▾ Recolher` / `▸ Abrir`).
  - Cartão **Documentos da revisão** em 3 cards limpos (`.ficon.pdf`, `.ficon.xls`, `.ficon.ante` com cantinho dobrado) no topo — **removendo os botões duplicados antigos** (`Planilha com valor (XLSX)/(PDF)`).
  - Bloco **Decisão comercial** redesenhado: caixa de texto larga (`textarea`) para o motivo + botão `Pedir revisão` proporcional + `Aprovar internamente`.
  - Versões antigas recolhidas por padrão (`▸ Versões anteriores`).
- [x] **A.3 Exclusão/Arquivamento claros**:
  - Botão `Excluir` na linha da variante e no cabeçalho de Documentos: se só rascunho → exclui variante; se publicada e diretor não visualizou → modal `Sim, excluir tudo` (`DELETE /publicacao`); se diretor já visualizou → modal `Sim, arquivar` (`POST /arquivar` + abre `Rev. N+1`).
- [x] **A.4 Testes, merge na `main` e deploy.**

---

## Fatia B — Planilha soberana + R$/m² ao vivo + Notas por item + Prazo "A combinar" + Engrenagem `⚙️`
**Branch:** `feat-orcamento-v2-fatia-b`

- [ ] **B.1 Migration `app/migrations/0016_orcamento_soberano.sql`** (somente `ALTER TABLE`):
  - `prazo_a_combinar INTEGER NOT NULL DEFAULT 0` em `motor_orcamentos` e `orcamento_revisoes`.
  - `clausulas_custom TEXT` em `motor_orcamentos`.
  - Campo opcional `nota` por item no JSON `itens` de `motor_orcamentos`.
- [ ] **B.2 Backend (`motor.ts`, `orcamento.ts`, `planilha-*.ts`)**:
  - `PUT /api/v1/motor/orcamentos/:id/itens` soberano (editar, adicionar, excluir qualquer item mesmo vindo do Revit + editar `nota` exibida no PDF/Excel/Prévia, incluindo item `1.4`).
  - Suporte a **Prazo `"A combinar"`** no cálculo, publicação, tela, PDF e Excel.
  - `PUT /api/v1/motor/orcamentos/:id/clausulas` para salvar cláusulas marcadas/editadas/adicionadas por proposta.
- [ ] **B.3 Frontend na aba `✏️ Editar orçamento`**:
  - 4 cards de R$/m² ao vivo recalculando antes de publicar.
  - Planilha organizada por seções (`1. Estrutura Geral`, `2. Adicionais`, `3. Mezanino`) com edição inline de descrição, nota do PDF, qtd, un, preço, `🗑` excluir e `＋ Adicionar item`.
  - Seletor de prazo `Em dias` | `A combinar`.
  - Modal da engrenagem `⚙️ Textos e cláusulas` (caixinhas + edição + `＋ Adicionar` em *Condições*, *Obrigações do contratante*, *Obrigações do contratado* e *Considerações*).
- [ ] **B.4 Testes, merge na `main` + migration `0016` e deploy.**

---

## Fatia C — Memorial de cálculo em PDF e Excel
**Branch:** `feat-orcamento-v2-fatia-c`

- [ ] **C.1 `GET /api/v1/motor/orcamentos/:id/memorial.pdf`** (`app/src/memorial-pdf.ts`): logo oficial Renovar, desenhos de planta e corte do galpão, resumo de R$/m² e memória passo a passo.
- [ ] **C.2 `GET /api/v1/motor/orcamentos/:id/memorial.xlsx`** (`app/src/memorial-xlsx.ts`): Excel com fórmulas reais (`=SUM(...)`, multiplicações, viagens/frete e R$/m²) em abas separadas.
- [ ] **C.3 Ligar botões `📄 Memorial PDF` e `📊 Memorial Excel` na aba `✏️ Editar orçamento`.**
- [ ] **C.4 Testes (incluindo 403 para diretor/encarregado), merge na `main` e deploy.**
