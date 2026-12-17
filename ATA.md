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
