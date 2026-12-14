# App (Cloudflare Workers + D1)

Esqueleto da entrega 1. Hoje tem: login pelo Cloudflare Access validado no servidor, tabelas da ficha, gerador do número da obra e o padrão de nome da pasta do Drive. As telas ainda estão em `../prototipo/index.html` e entram aqui na etapa 3.

```text
src/access.ts      valida o token do Cloudflare Access (RS256, AUD, emissor, validade)
src/index.ts       rotas: /api/health (aberta), /api/me e o resto exige e-mail ativo em `usuarios`
src/codigo.ts      número da obra AAAA-NNN, gerado no banco sem repetir
src/drive-nome.ts  "AAAA-NNN Cliente - Cidade" e as subpastas Comercial e Tecnico
migrations/        tabelas usuarios, contadores, fichas, historico, anexos
public/            arquivos estáticos
```

## Rodar local
```text
npm install
npm test
npm run typecheck
npm run db:local
echo DEV_EMAIL=voce@exemplo.com > .dev.vars      # só local; nunca em produção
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
