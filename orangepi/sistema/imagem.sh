#!/bin/bash
# Monta o arquivo do cartão: pega o Armbian oficial do Orange Pi Zero 3 e coloca o VMSLink dentro.
# Uso (Linux arm64, como root, com npm install já feito em orangepi/): sistema/imagem.sh armbian.img
set -euo pipefail
# Montagens só daqui: se outro programa do sistema segurasse uma cópia, o cartão sairia com o disco ainda aberto
[ -n "${ISOLADO:-}" ] || exec env ISOLADO=1 unshare -m --propagation private "$0" "$@"
IMG=$1; AQUI=$(cd "$(dirname "$0")/.." && pwd); R=$(mktemp -d)
truncate -s +1200M "$IMG"
L=$(sfdisk -d "$IMG" | sed -n 's/^label: //p'); [ "$L" = gpt ] && sfdisk --relocate gpt-bak-std "$IMG"
[ "$(sfdisk -d "$IMG" | grep -c 'start=')" = 1 ] || { echo "Esperava uma partição só"; sfdisk -d "$IMG"; exit 1; }
INI=$(sfdisk -d "$IMG" | sed -n 's/.*start= *\([0-9]*\).*/\1/p'); FAT=131072; P2=$(( ($(stat -c %s "$IMG") / 512 - FAT - 2048) / 2048 * 2048 ))
echo ",$((P2 - INI))" | sfdisk --no-reread -N1 "$IMG"
echo "start=$P2, size=$FAT, type=$([ "$L" = gpt ] && echo EBD0A0A2-B9E5-4433-87C0-68B6B72699C7 || echo c)" | sfdisk --no-reread -a "$IMG"
D=$(losetup -fP --show "$IMG"); trap 'umount -R "$R" 2>/dev/null || true; losetup -d "$D" || true' EXIT
udevadm settle; e2fsck -fy "${D}p1" || [ $? -le 1 ]; resize2fs "${D}p1"; mkfs.vfat -F 32 -n VMSLINK "${D}p2" >/dev/null
mount "${D}p1" "$R"; for m in dev proc sys; do mount --rbind /$m "$R/$m"; mount --make-rslave "$R/$m"; done
c() { chroot "$R" /usr/bin/env -i PATH=/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C DEBIAN_FRONTEND=noninteractive "$@"; }

printf '#!/bin/sh\nexit 101\n' > "$R/usr/sbin/policy-rc.d"; chmod +x "$R/usr/sbin/policy-rc.d"
mv "$R/etc/resolv.conf" "$R/etc/resolv.conf.antes"; cp -L /etc/resolv.conf "$R/etc/resolv.conf"
c apt-get update; c apt-get install -y --no-install-recommends network-manager wpasupplicant bluez rfkill iw wireless-regdb nodejs dnsmasq-base; c apt-get clean
rm "$R/usr/sbin/policy-rc.d" "$R/etc/resolv.conf"; mv "$R/etc/resolv.conf.antes" "$R/etc/resolv.conf"

V=$R/opt/vmslink; mkdir -p "$V/app/fonts"
cp -r "$AQUI"/{placa.js,bluez.js,wifi.js,tela.html,tela.js,package.json,node_modules,sistema} "$V/"; rm "$V/sistema/imagem.sh"
cp "$AQUI"/../{protocol,outputs,transports,ble-android}.js "$AQUI/../icon-192.png" "$V/app/"; cp "$AQUI/../fonts/manrope-latin.woff2" "$V/app/fonts/"
chown -R 0:0 "$V"; chmod +x "$V"/sistema/*.sh; mv "$V"/sistema/*.service "$R/etc/systemd/system/"

# Rede: só o NetworkManager, e ele não conecta em nada por conta própria. O cabo USB fica fora dele.
rm -f "$R"/etc/netplan/*.yaml "$R"/etc/systemd/network/*.network
cat > "$R/etc/NetworkManager/conf.d/vmslink.conf" <<'F'
[main]
no-auto-default=*
[keyfile]
unmanaged-devices=interface-name:usb0
[connection]
wifi.powersave=2
[device]
wifi.scan-rand-mac-address=no
F
echo 'options cfg80211 ieee80211_regdom=BR' > "$R/etc/modprobe.d/vmslink.conf"
for s in systemd-networkd.service systemd-networkd.socket systemd-networkd-wait-online.service NetworkManager-wait-online.service apt-daily.timer apt-daily-upgrade.timer unattended-upgrades.service armbian-resize-filesystem.service ssh.service ssh.socket; do c systemctl disable "$s" 2>/dev/null || true; c systemctl mask "$s"; done
c systemctl enable NetworkManager bluetooth vmslink-usb vmslink-dhcp vmslink-placa vmslink-diagnostico
# Ninguém entra na placa por fora: sem SSH, sem senha padrão e sem a configuração inicial do Armbian
rm -f "$R/root/.not_logged_in_yet" "$R"/etc/systemd/system/*getty@*.service.d/override.conf; c passwd -l root
echo vmslink > "$R/etc/hostname"; sed -i 's/^127\.0\.1\.1.*/127.0.1.1 vmslink/' "$R/etc/hosts"

echo "=== conferindo"; K=$(ls "$R/lib/modules" | head -1); echo "kernel $K"
[ "$(fdtget "$R/boot/dtb/allwinner/sun50i-h618-orangepi-zero3.dtb" /soc/usb@5100000 dr_mode)" = peripheral ] && echo 'USB-C como aparelho: ok'
for m in libcomposite usb_f_ecm sunxi; do c modinfo -k "$K" -n "$m"; done
find "$R/lib/modules/$K" -name '*.ko*' | grep -iE 'uwe|sprd' ; find "$R/lib/firmware" "$R/usr/lib/firmware" -iname '*wcn*' -o -iname '*uwe*' -o -iname 'bt_configure*' | sort -u
grep -rlisE 'hciattach|ttyBT|sprd' "$R/etc/systemd/system" "$R/usr/lib/systemd/system" "$R/etc/modules" "$R/etc/modules-load.d" "$R/etc/modprobe.d" | sort -u | while read -r f; do echo "--- ${f#"$R"}"; cat "$f"; done
c systemctl list-unit-files --state=enabled --no-pager
c node --version; c node -e 'process.chdir("/opt/vmslink");require("/opt/vmslink/bluez.js");require("/opt/vmslink/wifi.js");require("/opt/vmslink/node_modules/ws");console.log("programas ok")'
c systemd-analyze verify /etc/systemd/system/vmslink-{usb,dhcp,placa,diagnostico}.service
c dnsmasq --test --conf-file=/dev/null; c nmcli --version; cat "$R/boot/armbianEnv.txt"; sfdisk -d "$IMG"; df -h "$R"
mkdir "$R/mnt/v"; mount "${D}p2" "$R/mnt/v"; printf 'Cartão do VMSLink para o Orange Pi Zero 3.\r\nUm minuto depois de ligar, a placa grava aqui o arquivo diagnostico.txt.\r\n' > "$R/mnt/v/LEIA.txt"; umount "$R/mnt/v"; rmdir "$R/mnt/v"
dd if=/dev/zero of="$R/zero" bs=1M 2>/dev/null || true; rm "$R/zero"; sync
umount -R "$R"; e2fsck -fn "${D}p1"; losetup -d "$D"; trap - EXIT
