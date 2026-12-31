#!/bin/bash
# Faz a porta USB-C da placa aparecer no Mac como uma placa de rede (10.55.0.1). O mesmo cabo dá energia.
set -e
G=/sys/kernel/config/usb_gadget/vmslink; F=$G/functions/ecm.usb0
modprobe -a phy-sun4i-usb sunxi 2>/dev/null || true; modprobe libcomposite; mountpoint -q /sys/kernel/config || mount -t configfs none /sys/kernel/config
for _ in $(seq 60); do UDC=$(ls /sys/class/udc 2>/dev/null | head -1); [ -n "$UDC" ] && break; sleep 1; done
[ -n "$UDC" ] || { echo "A porta USB-C não apareceu como aparelho USB."; exit 1; }
if [ ! -d $G ]; then
  ID=$( (tr -d '\0' < /proc/device-tree/serial-number 2>/dev/null || cat /etc/machine-id) | md5sum | cut -c1-10); M=$(sed 's/../:&/g' <<< "$ID")
  mkdir -p $G/strings/0x409 $G/configs/c.1/strings/0x409 $F
  echo 0x1d6b > $G/idVendor; echo 0x0104 > $G/idProduct; echo 0x0200 > $G/bcdUSB; echo 2 > $G/bDeviceClass
  echo "$ID" > $G/strings/0x409/serialnumber; echo VMSLink > $G/strings/0x409/manufacturer; echo "VMSLink Orange Pi" > $G/strings/0x409/product
  echo "Rede" > $G/configs/c.1/strings/0x409/configuration; echo 500 > $G/configs/c.1/MaxPower
  echo "02$M" > $F/dev_addr; echo "06$M" > $F/host_addr; ln -s $F $G/configs/c.1/
fi
[ -n "$(cat $G/UDC)" ] || echo "$UDC" > $G/UDC
udevadm settle || true
N=$(cat $F/ifname); if [ "$N" != usb0 ]; then ip link set "$N" down; ip link set "$N" name usb0; fi
ip addr replace 10.55.0.1/24 dev usb0; ip link set usb0 up
