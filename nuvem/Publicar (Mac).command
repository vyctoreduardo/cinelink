#!/bin/bash
cd "$(dirname "$0")"
fim() { echo; read -p "Aperte Enter para fechar."; exit; }
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=19)?0:1)' 2>/dev/null || { echo "Instale o Node.js LTS (22.19 ou mais novo) em https://nodejs.org e rode de novo."; fim; }
[ -d node_modules ] || npm install --no-audit --no-fund || fim
npx wrangler whoami 2>/dev/null | grep -qi "logged in" || npx wrangler login || fim
npx wrangler deploy && echo && echo "Pronto. Abra o endereço https://vmslink....workers.dev que aparece acima."
fim
