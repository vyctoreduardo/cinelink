#!/bin/bash
# Retrato da placa para achar defeito. Não inclui senhas.
export LC_ALL=C; t() { echo; echo "=== $1"; shift; timeout 8 "$@" 2>&1 | tail -n "${N:-60}"; }
echo "VMSLink na placa $(grep -m1 '"version"' /opt/vmslink/package.json)"; date
t placa bash -c 'tr -d "\0" < /proc/device-tree/model; echo; uname -a; free -m; df -h /; uptime'
t falhas systemctl --failed --no-pager
t usb bash -c 'grep -H . /sys/class/udc/*/state /sys/kernel/config/usb_gadget/*/UDC'
t rede ip addr
t wifi nmcli device status
t 'wifi salvo' bash -c 'ls -l /etc/NetworkManager/system-connections /run/NetworkManager/system-connections; nmcli -f NAME,TYPE,AUTOCONNECT,TIMESTAMP-REAL connection show; findmnt /; grep -v "^#" /etc/fstab'
t nome bash -c 'resolvectl mdns; resolvectl status | head -40'
t bluetooth bash -c 'ls -l /sys/class/bluetooth; bluetoothctl show; rfkill list || grep -H . /sys/class/rfkill/*/{name,soft,hard}'
t 'câmeras no Bluetooth' bash -c 'for m in $(bluetoothctl devices | cut -d" " -f2); do bluetoothctl info $m | grep -E "Device|Name|Paired|Bonded|Connected|RSSI"; done'
t 'conexão Bluetooth' bash -c 'grep -A3 "^\[LE\]" /etc/bluetooth/main.conf; cat /sys/kernel/debug/bluetooth/hci0/supervision_timeout; iw dev wlan0 link; iw dev wlan0 station dump; nmcli -f IN-USE,BSSID,SSID,CHAN,RATE,SIGNAL device wifi list --rescan no'
t modulos bash -c 'lsmod | grep -iE "sprd|uwe|wcn|musb|sunxi|libcomposite|usb_f|btusb|hci|bluetooth"'
N=150 t servicos journalctl -b --no-pager -u 'vmslink*' -u bluetooth -u NetworkManager -u '*sprd*' -u '*aw859*' -u '*uwe*'
N=150 t avisos journalctl -b -k -p warning --no-pager
N=60 t kernel bash -c 'dmesg | grep -iE "musb|udc|gadget|sprd|wcn|ttyBT|bluetooth"'
exit 0
