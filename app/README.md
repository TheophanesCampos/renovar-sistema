# App (Cloudflare Workers + D1)

App no ar em `renovar.camposeng.com.br`: login pelo Cloudflare Access validado no servidor, ficha com autosave e versão, número da obra ao enviar, pasta no Drive ao enviar, exclusão lógica. O plano vigente é [`../docs/plano-fluxo-completo.md`](../docs/plano-fluxo-completo.md) (etapas nas issues #1 a #7).

**E0 — fundação escalável** (branch `e0-fundacao`, aguardando revisão/merge/deploy aprovados): funções diretor (antes dono), engenheiro, encarregado, desenvolvedor e base de vendedor/financeiro, com pacotes padrão de permissões e ajustes por pessoa conferidos no servidor; pedido de permissão ao administrador; modo desenvolvedor atuando como qualquer função com aviso na tela e registro em `auditoria`; API versionada `/api/v1` (a interface e o agente de IA usam a mesma porta; chave de serviço do agente com hash no banco, exclusão/aprovação/contrato pedem confirmação humana); eventos e fila de avisos com botão de WhatsApp (número salvo no cadastro, editável na hora, sem envio automático); exportação protegida por permissão; migração `0005_fundacao.sql`; logins teste em `scripts/seed-teste.sql`.

**E1 completa** (branch `e1-completa`, PR draft + ambiente de teste separado, sem merge/deploy em produção): link do cliente por obra/etapa em `/cliente/:token` (só o hash no banco, validade, cancelamento, sugestão revisável campo a campo), arquivos por pasta com permissão no Drive existente (encarregado nunca vê `Comercial`; planilha completa só do engenheiro; arquivo grande por upload resumível em partes), orçamento com variantes lado a lado, revisões congeladas Rev. 00/01/02, aprovação interna do diretor separada do aceite do cliente, desconto como registro comercial e mudança de item gerando revisão nova, página da obra com abas (Contrato/Projetos/Fabricação/Montagem em breve), migração `0008` e testes em `test/e1.test.ts`. Detalhe, liberação da rota pública no Access e como derrubar o teste em [`../docs/e1.md`](../docs/e1.md).

**Cópia de segurança:** a exportação completa sai em `GET /api/v1/exportacao` (permissão `exportar`, sem segredos). A cópia automática diária fica desenhada para ligar depois do merge: um Cron Trigger do Worker chamando a mesma exportação e gravando o JSON no Drive do engenheiro — precisa das credenciais já existentes do Worker, por isso não foi ligada sem aprovação de deploy.

```text
src/access.ts       valida o token do Cloudflare Access (RS256, AUD, emissor, validade)
src/autenticacao.ts carrega usuário/agente, resolve permissões, modo desenvolvedor
src/permissoes.ts   funções e pacotes padrão de permissões
src/v1.ts           API /api/v1: me, permissões, pedidos, avisos, exportação
src/avisos.ts       eventos, fila de avisos e link do botão de WhatsApp
src/auditoria.ts    registro de ações (quem, atuando como quem)
src/fichas.ts       fichas (também em /api/v1/fichas); enviar gera a solicitação
src/cliente.ts      link do cliente + página pública + sugestões revisáveis
src/arquivos.ts     arquivos por pasta com permissão (Drive / simulado no teste)
src/orcamento.ts    variantes, revisões congeladas, aprovação, aceite, desconto
src/obras.ts        página da obra: visão geral e histórico único
src/index.ts        rotas e autenticação de tudo que é /api/*
src/codigo.ts       número da obra AAAA-NNN, gerado no banco sem repetir
src/drive*.ts       OAuth do Drive, pastas e nomes
migrations/         tabelas do sistema (0005 = E0, 0008 = E1)
scripts/            seed de logins teste, sem segredos
public/             telas
```

## Rodar local
```text
npm install
npm test
npm run typecheck
npm run db:local
printf 'DEV_EMAIL=voce@exemplo.com\nAMBIENTE_TESTE=1\n' > .dev.vars  # só local/teste; nunca em produção
npx wrangler d1 execute DB --local --command "INSERT INTO usuarios (email,nome,perfil) VALUES ('voce@exemplo.com','Você','engenheiro')"
npm run dev
```

## Publicar (precisa da conta Cloudflare do dono do domínio)
1. `npx wrangler login`
2. `npx wrangler d1 create renovar-ficha` e colar o `database_id` em `wrangler.jsonc`.
3. `npx wrangler d1 migrations apply DB --remote`
4. Zero Trust > Access > Applications > Self-hosted, no endereço do app (`renovar.camposeng.com.br`). Provedor Google, política só com os e-mails da lista.
5. Copiar o domínio da equipe (`xxxx.cloudflareaccess.com`) e o AUD do app para `ACCESS_TEAM_DOMAIN` e `ACCESS_AUD` em `wrangler.jsonc`.
6. Cadastrar cada pessoa em `usuarios` com `--remote`.
7. `npm run deploy` e ligar o domínio personalizado ao Worker.

Sem `ACCESS_TEAM_DOMAIN` e `ACCESS_AUD`, nenhuma rota além de `/api/health` aceita ninguém.

## Drive (etapa 5)
OAuth da conta do engenheiro, uma vez, escopo `drive.file`. O refresh token fica como segredo do Worker (`wrangler secret put`), nunca no repositório. Publicar o app OAuth antes do uso real, porque em modo "Teste" o acesso expira em poucos dias.
