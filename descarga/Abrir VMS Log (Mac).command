#!/bin/bash
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Instale o Node.js em https://nodejs.org (versão LTS) e rode de novo."; read; exit 1; }
# Instala na primeira vez e quando chega versão nova (package.json mais novo que a última instalação).
if [ ! -f node_modules/.instalado ] || [ package.json -nt node_modules/.instalado ]; then npm install && touch node_modules/.instalado; fi
(sleep 2; open http://localhost:9922) &
node descarga.js
