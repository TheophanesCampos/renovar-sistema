#!/usr/bin/env bash
# Deploy enxuto do Renovar Sistema: testes -> backup -> migrações -> deploy -> verificações.
# Uso: cd app && bash scripts/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== 1/5 testes"
npm run typecheck
npm test

echo "== 2/5 backup do D1 de produção"
mkdir -p ../backup-pre-deploy
npx wrangler d1 export renovar-ficha --remote \
  --output "../backup-pre-deploy/backup-$(date +%F-%H%M).sql"

echo "== 3/5 migrações"
npx wrangler d1 migrations apply DB --remote

echo "== 4/5 deploy"
npx wrangler deploy

echo "== 5/5 verificações"
sleep 5
check() { # url esperado
  code=$(curl -s -o /dev/null -w '%{http_code}' "$1")
  echo "$1 -> $code (esperado $2)"
  [ "$code" = "$2" ]
}
check https://renovar.camposeng.com.br/ 302
check https://renovar.camposeng.com.br/cliente/token-invalido 404
check https://renovar.camposeng.com.br/privacidade 200
echo "Deploy concluído e verificado."
