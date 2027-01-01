#!/bin/bash
# "Puxa da tomada" o cartão pronto: grava um Wi-Fi com o NetworkManager da placa, copia o disco como ele está naquele
# instante, sem desligar nada, e confere se o Wi-Fi continua lá. Uso (Linux arm64, root): teste/corte.sh cartao.img
set -euo pipefail
[ -n "${ISOLADO:-}" ] || exec env ISOLADO=1 unshare -mn --propagation private "$0" "$@"
T=$(mktemp -d -p "$(dirname "$1")"); D=
fim() { umount -R "$T/a" "$T/b" 2>/dev/null || true; [ -z "$D" ] || losetup -d "$D" || true; rm -rf "$T"; }; trap fim EXIT
INI=$(( $(sfdisk -d "$1" | sed -n 's/.*start= *\([0-9]*\).*/\1/p' | head -1) * 512 ))
corte() { # $1: opções do disco, $2: o que roda depois de salvar, $3: segundos até puxar
  local r="$T/a"; mkdir -p "$T/a" "$T/b"; cp --sparse=always "$IMG" "$T/c.img"
  D=$(losetup -f --show -o "$INI" "$T/c.img"); mount -o "$1" "$D" "$r"; for m in proc dev sys; do mount --rbind /$m "$r/$m"; done; mount -t tmpfs t "$r/run"; mkdir -p "$r/run/dbus"
  c() { chroot "$r" /usr/bin/env -i PATH=/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C "$@"; }; sync
  c dbus-daemon --system --fork --nopidfile; c NetworkManager --no-daemon >/dev/null 2>&1 & local nm=$!; for _ in $(seq 40); do c nmcli general >/dev/null 2>&1 && break; sleep .5; done
  c nmcli connection add type wifi con-name Igreja ssid Igreja wifi-sec.key-mgmt wpa-psk wifi-sec.psk camera123; c nmcli connection modify Igreja connection.autoconnect-retries 0
  [ -z "$2" ] || c node -e "$2"; sleep "$3"; cp --sparse=always "$T/c.img" "$T/d.img"
  kill "$nm"; wait "$nm" 2>/dev/null || true; pkill -f 'dbus-daemon --system --fork --nopidfile' || true; sleep 1; umount -R "$r"; losetup -d "$D"; D=
  mount -o "loop,offset=$INI" "$T/d.img" "$T/b"; local ok=perdido; grep -qs 'psk=camera123' "$T/b"/etc/NetworkManager/system-connections/Igreja.nmconnection && ok=guardado; umount "$T/b"; RES=$ok
}
IMG=$1
corte noatime,commit=120 '' 8; echo "como era (commit=120), 8 s depois de escolher: $RES"
corte noatime,commit=120 'require("/opt/vmslink/wifi.js").guarda()' 0; echo "gravando na hora: $RES"; [ "$RES" = guardado ]
corte noatime,commit=5 '' 8; echo "gravando a cada 5 s: $RES"; [ "$RES" = guardado ]
