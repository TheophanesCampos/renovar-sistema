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
