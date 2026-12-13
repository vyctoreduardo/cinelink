#!/bin/bash
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Instale o Node.js em https://nodejs.org (versão LTS) e rode de novo."; read; exit 1; }
[ -d node_modules ] || npm install
(sleep 2; open http://localhost:9922) &
node descarga.js
