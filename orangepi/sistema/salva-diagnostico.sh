#!/bin/bash
# Um minuto depois de ligar, deixa o diagnóstico na parte do cartão que o Mac consegue abrir (VMSLINK).
sleep 60; D=$(mktemp -d); mount -L VMSLINK "$D" || exit 0
"$(dirname "$0")/diagnostico.sh" > "$D/diagnostico.txt"; sync; umount "$D"
