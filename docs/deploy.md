# Deploy rápido — Renovar Sistema

Fluxo mantido: **branch + link de teste → aprovação do Theophanes → merge → deploy**.
O deploy em si é uma sequência única, sem passos redundantes:

```bash
cd app
bash scripts/deploy.sh
```

O script faz, nesta ordem e parando no primeiro erro:

1. **Testes** (`npm test` + typecheck) — só publica código verde.
2. **Backup lógico** do D1 de produção (`wrangler d1 export --remote`) em
   `../backup-pre-deploy/` com data/hora. O arquivo fica só local (pode conter
   dados da obra; nunca commitar).
3. **Migrações** pendentes no D1 de produção
   (`wrangler d1 migrations apply DB --remote`) — idempotente: sem migração
   nova, não faz nada.
4. **Deploy** do Worker (`wrangler deploy`) — código + arquivos estáticos,
   segredos do Worker preservados.
5. **Verificações essenciais**: domínio responde 302 para o login do Access,
   `/cliente/token-invalido` responde página amigável sem login (404) e
   `/privacidade` responde 200.

Pré-requisito único: `npx wrangler login` feito uma vez na máquina (ou
`CLOUDFLARE_API_TOKEN` no ambiente). Sem isso o script para no passo 2.

## Regras que não mudam

- Nada vai para produção sem teste no link separado e aprovação dele.
- Access: só `renovar.camposeng.com.br/cliente/*`, `/privacidade` e `/termos`
  são públicos (app `renovar-paginas-publicas`, bypass); todo o resto atrás
  do login. Não afrouxar outras regras.
- Ficha de teste e contador só mudam com pedido explícito dele.
- Depois do deploy confirmado, derrubar o ambiente de teste da etapa
  (Worker + D1 `renovar-teste-*`) e conferir que o link responde 404.

## Onde o tempo foi gasto no deploy da E1 (16/12/2026)

Não foi o deploy em si: foi reconstruir o caminho. O código aprovado estava
só no GitHub (checkout local desatualizado), então foi preciso baixar a
branch arquivo a arquivo pela API, descobrir como publicar sem login do
Wrangler na máquina (upload pela API da Cloudflare em partes, por limite de
tamanho de argumento) e conferir Access/migração passo a passo. Com este
roteiro + script, as próximas publicações são: merge, um comando, conferir
as três respostas.
