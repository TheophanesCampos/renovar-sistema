# Ata

## 2026-12-14 a 2026-12-16
**Decisões**
- Sem Claude Artifact: solução definitiva em Cloudflare Workers + D1 + Google Drive, em `renovar.camposeng.com.br`.
- Login: Cloudflare Access com código por e-mail (o Google não é oferecido); sessão longa. Perfis dono, engenheiro e encarregado, checados no servidor.
- Número da obra AAAA-NNN gerado ao enviar (sem buracos). Pasta no Drive `Renovar-Sistema/AAAA-NNN Cliente - Cidade`, criada ao enviar; se o Drive falhar, a ficha é enviada e a pasta fica pendente, com botão para tentar de novo.
- Drive por OAuth da conta do engenheiro, escopo `drive.file`, app publicado sem verificação (sem logotipo).
- Dono (Ivanildo) e engenheiro veem e editam todas as fichas. Qualquer um dos dois pode excluir uma ficha: exclusão lógica, a linha fica no banco e a pasta fica no Drive.
- Fluxo da obra: solicitação (dono ou engenheiro) > orçamento > contrato e projetos. Todos os documentos entram pelo sistema (o `drive.file` só enxerga o que o app criou) e o dono baixa pelo sistema, sem acesso ao Drive. Pastas: Cliente, Arquitetonico, Comercial, Tecnico/Montagem, Tecnico/Fabricacao. Upload grande por sessão resumável direto do navegador.

**Mudanças**
- App em `app/`: API de fichas (rascunho, autosave com versão e conflito, envio), telas 2 a 8 para celular, migrações 0001 a 0003, integração com o Drive, páginas públicas `/privacidade` e `/termos`.
- Exclusão de ficha (migração 0004, `DELETE /api/fichas/:id`, botão Excluir na lista); lista completa para o dono.
- Cloudflare: Worker, D1, domínio, app do Access e app de bypass para as páginas legais. Google Cloud: projeto `renovar-517913`, cliente `renovar-web`.

**Testes**
- 14 testes automatizados (token do Access, nomes de pasta, cifra e state do OAuth). Login e `/api/me` verificados em produção. Autorização do Drive concluída. Ficha de teste 2026-001 enviada com sucesso; conferência da pasta no Drive e do botão Excluir pendente de confirmação do dono.

**Pendências ao encerrar**
- Conferir a pasta do teste, excluir a ficha de teste e zerar o contador de 2026.
- Cadastrar o e-mail do Ivanildo (Access e `usuarios`, perfil dono); o e-mail ainda não foi informado.
- Implementar as novas pastas e o envio, a lista e o download de arquivos por pasta.
- Tela para ver e restaurar fichas excluídas (por ora, só direto no banco).
- Apagar o token de API da Cloudflare (vence em 2026-12-22).

Ver `docs/proximos-passos.md`.

## 2026-12-16 a 17 (Revit: plugin do anteprojeto)
**Decisões**
- Contrato 2.0 da solicitação aceito pelos dois lados; o plugin lê a 2.0 (aninhada) e mantém o gabarito plano 0.1. Recusa 1 água, geminado (por enquanto) e número par de pilares de oitão com viga.
- Platibanda só nas laterais (esquerda = eixo 2, direita = eixo 1). Pilar de oitão: fachada com viga morre no nível PLATIBANDA (ou na viga que sai, sem platibanda); fachada com tesoura sobe até a gaveta (fundo da tesoura na face interna do pilar + 160 mm), sem depender da platibanda.
- Baldrame: `VIGA RETANGULAR COM DENTE` 15 x H, H = vão/12 arredondada a 100 mm, topo = cotaTopo do térreo, vigas de face a face; toco no topo do baldrame, com fundação igual à do oitão.
- Terças: `TERÇA GENÉRICA` única de ponta a ponta, hospedada no plano da viga/tesoura; primeira a 645 mm do eixo da lateral e centrais a 204 mm da cumeeira, espaçamento igual até 1,85 m na inclinação. Calhas a 371 mm do eixo da lateral.
- Desafio 2026-001 (Ivan Moura, 3 naves geminadas de 11 m, 33 x 30 m, mezanino total): mezanino com viga 15x50 com dente (fundo a 4,00 m, topo a 4,50 m) e laje PI (T só até 62,5 cm); 3 m livres do piso do mezanino ao console (7,50); escada na frente, lado direito da nave da direita, a 1,5 m da face externa do pilar frontal; entrega = quantitativos no formato do sistema para o orçamento.

**Mudanças** (repo `Revit-Claude`, branch `anteprojeto`, até `52b913a`, enviada ao GitHub)
- Plugin: leitura do contrato 2.0; platibanda por lateral; vários oitões com viga; regra da gaveta; tocos e baldrame (`baldrame.cs`); terças e calhas (`tercas.cs`); botão com as etapas Níveis, Eixos, Sapatas, Pilares, Tesouras, Baldrame, Terças e calhas.
- Correções: níveis ao remover a platibanda; deslocamento da tesoura cresce com o vão (geometria ancorada na cumeeira: 770 + 0,2 x (vão - 9850)/2).

**Testes**
- Feitos no Revit por MCP, na cópia do template: 3 cenários de oitões e platibanda, tesoura de 20 m (topo 8670), baldrame (18 trechos), tocos e fundações, terças (14) e calhas (2). Leitura do JSON testada com as fixtures do contrato 2.0.
- NÃO rodado: o botão completo com baldrame, tocos, terças e calhas (plugin ainda por instalar).

**Pendências / onde paramos**
- Instalar o plugin com o Revit fechado e rodar o botão com `baldrame-20m-tocos.json`.
- Plugin ainda sem: geminado, mezanino, escada, leitura da ficha 0.4 (o plugin lê a exportação 2.0, não a ficha). JSON 2.0 do Ivan montado à mão em `Desktop\teste-anteprojeto\ivan-moura-2.0.json`.
- Medir no `ANTEPROJETO SEU BATISTA GEMINADO 20X60.rvt` o pilar geminado, a fundação da divisa, as calhas duplas e o apoio da tesoura; depois geminado, mezanino e quantitativos (`pecas[]`, `areas.laje_m2`, `comprimentos.calha_m`, `volumes.baldrame_m3`, `peso_total_t`).
- Conferir no corte a abertura das calhas `CALHA-ESQUERDA`/`CALHA-DIREITA` (o projeto de referência usa `CALHA 1`) e se o dente do baldrame (20 mm além da ponta) fica como se quer.
- Alterações da Prancha (do dono) seguem sem commit em `Revit-Claude`.

## 2026-12-17 (Revit: geminado, mezanino e quantitativos do Ivan)
**Decisões**
- Geminado: um `PILAR GEMINADO` (30x35, topo 0 no nível da cobertura) por divisa por pórtico; uma tesoura por nave (vão = nave - 150); calha dupla na divisa (CALHA-DIREITA e CALHA-ESQUERDA por nave); baldrame com as divisas. Só naves iguais por enquanto.
- Tocos por nave com a regra `i % (k/n)` (o erro antigo excluía todos; com `pilaresIntermediarios = 0` entram tocos a 5,5/16,5/27,5 m, como na ficha).
- Mezanino total: piso 4800 = fundo da viga 4000 + viga transversal 20x60 + 200; viga longitudinal 15x40; laje PI 300 de eixo a eixo das transversais (PC_Comprimento = vão), largura por empacotamento (PI 125/120/115/100/95/93/90; T só se sobrar mais de 15 cm). Viga 20x60 em 11 m segue o projeto de referência, sujeita a cálculo estrutural.
- Pé-direito efetivo = máx(ficha, piso do mezanino + 3000) = 7,80; a ficha do sistema (7,50) precisa ser atualizada.

**Mudanças** (repo `Revit-Claude`, commits 4f117a0 a 7cd30f3, agora também na `main` por fast-forward, sem conflito)
- Plugin: geminado em eixos, sapatas, pilares, tesouras, baldrame e terças (`navesMm`); etapas "Mezanino: vigas" e "Mezanino: lajes" (`mezanino_vigas.cs`, `mezanino_lajes.cs`); carga automática da família PILAR GEMINADO; eixos só em vistas onde cabem; relatório sem ':' no nome do arquivo.
- Sistema: `main` local atualizada (motor interno de orçamento, PR #12, já na main).

**Testes**
- Botão completo no template: 12 pilares geminados, 6 tocos, 18 tesouras, 24 terças, 6 calhas, 18 vigas transversais, 20 longitudinais, 32 baldrames, 135 lajes PI (976,5 m²).
- `quantitativos-2026-001-ivan-moura.json` rodado no motor localmente: R$ 1.230.255,80 (tabela padrão Eunápolis 2025), peso 489 t. Aviso "laje sem mezanino marcado" vem do formato da ficha (`adicionais.mezanino = true` + `mezanino.tipo` separados), a verificar no motor.

**Pendências**
- Escada (modelar; abertura na laje não descontada), sapata da divisa para duas naves, naves desiguais, extrator de quantitativos no plugin (etapa 6).
- Atualizar a ficha do Ivan para pé-direito 7,80 e importar o JSON no sistema.
- Copiar `PILAR GEMINADO.rfa` para a pasta de famílias da empresa (já existe lá).
- Conferir no corte a abertura das calhas e o dente das vigas do mezanino.
- Alterações da Prancha (do dono) seguem sem commit em `Revit-Claude`.

### 2026-12-17 (madrugada): telhado, escada, quantitativos do modelo e pranchas
**Decisões**
- Telhado: uma cobertura (tipo "Telhado Galpão") de duas águas por nave, plano passando pelo topo das terças, 20%, sem beiral; a área do telhado desenhado vira `areas.cobertura_m2`.
- Escada: sólido reto pré-moldado (DirectShape categoria Escadas), 1,25 m, 26 espelhos de 18,5 cm e 25 pisos de 28 cm, pé a 1,5 m da face externa do pilar frontal, junto à lateral da nave da direita; remove as peças de laje que cruzam a escada (abertura).
- Botão "Exportar quantitativos" (separado do botão principal): lê o modelo editado, sem ficha; vãos e naves vêm dos eixos; pergunta só o código da obra e a pasta.
- Pranchas A1 do anteprojeto: AP-01 (locação, forma do térreo, forma do mezanino, cobertura, 1:150) e AP-02 (cortes longitudinal e transversal 1:100 e vista 3D).

**Mudanças** (`Revit-Claude`, `anteprojeto` e `main`, até `963e964`)
- `telhado.cs`, `escada.cs`, `quantitativos.cs`, `ExportarQuantitativos.cs`; etapas Telhado e Escada no botão principal; script de quantitativos corrigido para ler eixos do modelo.

**Testes**
- Por MCP no modelo do Ivan: 3 telhados (1009,6 m²), escada (1,38 m³), 4 lajes removidas (laje 946,5 m²), quantitativos lidos do modelo (peso 482,1 t) e rodados no motor do sistema: R$ 1.218.854,66 (tabela padrão Eunápolis 2025). PDF e folhas gerados no modelo.
- NÃO testados no plugin instalado: botão Exportar quantitativos, etapas Telhado e Escada do botão principal (DLL nova sem instalar porque o Revit ficou aberto). O script de quantitativos passa de 7 KB e estoura o limite do MCP; no plugin não há esse limite.

**Pendências**
- Instalar a DLL com o Revit fechado e testar o botão Exportar e o botão principal numa cópia nova do template.
- Carimbo A1 da RENOVAR tem o CPF da cliente anterior fixo na família; trocar na família.
- Planta do mezanino e vistas das pranchas sem as etiquetas/cotas do plugin (só o térreo as tem); corte e 3D sem acabamento.
- Aviso "laje sem mezanino marcado na ficha" do motor: formato da ficha 0.4 (`adicionais.mezanino = true` + `mezanino.tipo`).
- Ficha 2026-002 traz 2 portões (5 x 4 m) que o motor não orça sozinho.

### 2026-12-17 (manhã): carimbo A1 preenchido pela ficha
- Família `FOLHA A1-RENOVAR`: 7 parâmetros compartilhados do grupo "Carimbo" (CPF/CNPJ do cliente, responsável técnico, CREA, ART, fase, código da obra, revisão), no mesmo arquivo de parâmetros compartilhados do PC_* (que ficaram intactos). Legendas criadas na família pelo dono.
- As legendas leem de **Informações do Projeto** (ligar também a Folhas deixou a legenda vazia). Etapa "Carimbo" do botão principal liga os parâmetros e grava código da obra, fase ANTEPROJETO, revisão 00, cliente, local e data (`Carimbo.cs`, `963e964` + commit seguinte). CPF/CNPJ, responsável técnico, CREA e ART o dono digita em Informações do Projeto.
- Pendente: instalar a DLL com a etapa Carimbo (Revit aberto) e testar; plugin com Exportar quantitativos, Telhado e Escada instalado, ainda não rodado.

## 2026-12-17 (manhã): pausa do desenvolvimento para auditoria

**Decisão**
- Theophanes pediu encerrar a sessão, anotar as pendências, atualizar o
  repositório com a situação atual e **pausar o desenvolvimento para uma
  auditoria do código** antes de novas correções. Registro completo em
  `docs/estado-atual.md`; pendências em `docs/pendencias.md`; roteiro da
  auditoria em `docs/proximos-passos.md`.

**Situação ao pausar**
- Produção no ar com motor interno de orçamento (PR #12), hotfix de
  exportação contrato 2.0 (PR #14), publicar nomeando campo faltante (PR #15)
  e orçamento sem recarregar durante a edição (PR #16). Migrações 0001–0012.
- Obra 2026-002 (Ivan Moura): Rev. 00 publicada em R$ 1.168.410,00, 990 m²,
  prazo 90 dias, aguardando aprovação interna do diretor ou pedido de revisão.
- PR #13 aberto em rascunho (interligação modelo × ficha, contrato 2.1,
  migração 0013 não aplicada), sem merge e sem produção.
- Mockup de documentos da revisão entregue (PDF/Excel na pasta ao publicar,
  anteprojeto para o diretor, exclusão sincronizada), sem aprovação registrada
  para implementar.
- Ambiente de teste `renovar-teste-ivan` mantido no ar a pedido dele.

**Problema aberto**
- Regressão visual: orçamento publicado voltou à apresentação antiga (“Nova
  variante” grande, cartão REV00) em vez da tela única do mockup aprovado.
  Hipótese: dois caminhos de apresentação (edição × publicado). Não corrigido
  na pausa; entra como primeiro item da auditoria.
