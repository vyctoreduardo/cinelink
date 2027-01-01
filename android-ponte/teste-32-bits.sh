#!/bin/bash
# Instala o APK num Android sem 64 bits e confere se a ponte (Node) responde na porta 9911.
set -e
echo "ABIs do aparelho: $(adb shell getprop ro.product.cpu.abilist)"
[ -z "$(adb shell getprop ro.product.cpu.abilist64 | tr -d '\r')" ] || { echo "este aparelho tem 64 bits; o teste não vale"; exit 1; }
curl -fsSLo /tmp/v.apk https://github.com/vyctoreduardo/cinelink/releases/download/ponte-apk/VMSLink-Android.apk
echo "== APK publicado:"; adb install /tmp/v.apk || true
echo "== APK novo:"
adb install "$1"
adb root; adb wait-for-device; sleep 2
adb shell am start -W -n com.vmslink.ponte/.MainActivity
adb shell am start-foreground-service -n com.vmslink.ponte/.PonteService
adb forward tcp:9911 tcp:9911
for i in $(seq 40); do
  if curl -fsS -m 5 http://localhost:9911/ 2>/dev/null | grep -q 'VMS<span>Link'; then echo "ponte respondeu na tentativa $i"; exit 0; fi
  sleep 3
done
echo "a ponte não respondeu"
adb shell cat /data/data/com.vmslink.ponte/files/status.txt /data/data/com.vmslink.ponte/files/ponte.log || true
adb logcat -d | grep -iE 'vmslink|linker|FATAL|DEBUG' | tail -80
exit 1
