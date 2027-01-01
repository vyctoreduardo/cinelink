#!/bin/bash
# Abre a tela da placa. Versão recém-trocada que não abre em 3 tentativas dá lugar à anterior.
D=${VMSLINK_PASTA:-/opt/vmslink}
if [ -e $D/.em-prova ]; then
  echo x >> $D/.em-prova
  if [ "$(wc -l < $D/.em-prova)" -gt 3 ] && [ -d $D.antes ]; then echo "A versão nova não abriu: voltando para a anterior"; rm -rf $D.ruim; mv $D $D.ruim; mv $D.antes $D; rm -f $D/.em-prova /var/lib/vmslink/sistema; fi
fi
$D/sistema/instala.sh || echo "A configuração do sistema falhou"
exec /usr/bin/node $D/placa.js
