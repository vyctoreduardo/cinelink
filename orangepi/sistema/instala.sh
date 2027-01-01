#!/bin/bash
# Deixa o sistema da placa do jeito que esta versão precisa. Roda ao montar o cartão e na primeira partida de cada versão.
set -e
A=$(cd "$(dirname "$0")" && pwd); V=$(sed -n 's/.*"version": "\(.*\)".*/\1/p' "$A/../package.json")
[ "$(cat /var/lib/vmslink/sistema 2>/dev/null)" = "$V" ] && exit 0
mkdir -p /var/lib/vmslink /etc/NetworkManager/conf.d /etc/systemd/resolved.conf.d; cp "$A"/*.service /etc/systemd/system/; install -m 755 "$A/liga.sh" /usr/local/bin/vmslink-liga
# Rede: Wi-Fi só quando a tela manda; cabo de rede vale quando alguém o liga; o cabo USB fica fora do NetworkManager. mdns: o Mac acha a placa por vmslink.local
printf '[keyfile]\nunmanaged-devices=interface-name:usb0\n[connection]\nwifi.powersave=2\nconnection.mdns=2\n[device]\nwifi.scan-rand-mac-address=no\n' > /etc/NetworkManager/conf.d/vmslink.conf
printf '[Resolve]\nMulticastDNS=yes\nLLMNR=no\n' > /etc/systemd/resolved.conf.d/vmslink.conf
# Bluetooth e Wi-Fi dividem o mesmo chip. De fábrica, 0,4 s sem ouvir a câmera já derruba a conexão (até no meio do código); aqui são 5 s
M=/etc/bluetooth/main.conf; mkdir -p /etc/bluetooth; touch $M; sed -i '/^ConnectionSupervisionTimeout=/d' $M; grep -q '^\[LE\]' $M || printf '\n[LE]\n' >> $M; sed -i 's/^\[LE\]$/&\nConnectionSupervisionTimeout=500/' $M
systemctl enable vmslink-usb vmslink-dhcp vmslink-placa vmslink-diagnostico
if [ -d /run/systemd/system ]; then systemctl daemon-reload; systemctl restart systemd-resolved; nmcli general reload || true; systemctl try-restart bluetooth || true; sleep 2; fi
echo "$V" > /var/lib/vmslink/sistema; sync
