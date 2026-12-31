#!/bin/bash
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Instale o Node.js em https://nodejs.org e rode de novo."; read; exit 1; }
[ -d node_modules/usb ] || npm install  # sem internet segue com o que já tem
(sleep 2; open http://localhost:9911) &
node ponte.js
