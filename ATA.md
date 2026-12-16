# Ata

## 2026-12-14 a 2026-12-16
**Decisões**
- Sem Claude Artifact: solução definitiva em Cloudflare Workers + D1 + Google Drive, em `renovar.camposeng.com.br`.
- Login: Cloudflare Access com código por e-mail (o Google não é oferecido); sessão longa. Perfis dono, engenheiro e encarregado, checados no servidor.
- Número da obra AAAA-NNN gerado ao enviar (sem buracos). Pasta no Drive `Renovar-Sistema/AAAA-NNN Cliente - Cidade`, criada ao enviar; se o Drive falhar, a ficha é enviada e a pasta fica pendente, com botão para tentar de novo.
- Drive por OAuth da conta do engenheiro, escopo `drive.file`, app publicado sem verificação (sem logotipo).

**Mudanças**
- App em `app/`: API de fichas (rascunho, autosave com versão e conflito, envio), telas 2 a 8 para celular, migrações 0001 a 0003, integração com o Drive, páginas públicas `/privacidade` e `/termos`.
- Cloudflare: Worker, D1, domínio, app do Access e app de bypass para as páginas legais. Google Cloud: projeto `renovar-517913`, cliente `renovar-web`.

**Testes**
- 14 testes automatizados (token do Access, nomes de pasta, cifra e state do OAuth). Login e `/api/me` verificados em produção. Autorização do Drive concluída. Envio com criação de pasta: aguardando teste do dono.
