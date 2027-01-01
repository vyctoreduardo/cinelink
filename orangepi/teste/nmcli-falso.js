#!/usr/bin/env node
// nmcli de mentira: duas redes; a senha certa é "camera123". O estado fica no arquivo NMCLI_FALSO.
const fs = require('fs'), F = process.env.NMCLI_FALSO, a = process.argv.slice(2), s = JSON.parse(fs.readFileSync(F, 'utf8')), k = a.join(' ');
const grava = () => { fs.writeFileSync(F + ".novo", JSON.stringify(s)); fs.renameSync(F + ".novo", F); }; // troca de uma vez: o teste nunca lê pela metade
const sai = (t = '') => { grava(); process.stdout.write(t); process.exit(0); }, falha = (t) => { grava(); process.stderr.write('Error: ' + t + '\n'); process.exit(4); };
if (k.includes('device status')) sai(k.includes('CONNECTION') ? `eth0:ethernet:unavailable:\nwlan0:wifi:${s.on ? 'connected' : s.entrando ? 'connecting (configuring)' : 'disconnected'}:${s.on || s.entrando || ''}\n` : 'eth0:ethernet\nwlan0:wifi\n');
if (k.includes('device show')) sai('IP4.ADDRESS[1]:192.168.10.77/24\n');
if (k.includes('FREQ')) sai(s.on ? ' :30:5180 MHz\n*:82:2437 MHz\n' : '');
if (k.includes('wifi list')) sai([['Igreja: Produção', 82, 'WPA2'], ['Visitantes', 40, ''], ['Igreja: Produção', 30, 'WPA2'], ['', 20, 'WPA2']].map(([n, g, x]) => `${s.on === n ? '*' : ' '}:${g}:${x}:${n.replace(/:/g, '\\:')}`).join('\n') + '\n');
if (k.includes('connection show')) sai(s.salvas.map((x) => `${x.id}:802-11-wireless:${x.nome.replace(/:/g, '\\:')}`).join('\n') + '\n');
if (k.includes('wifi connect')) { const n = a[a.indexOf('connect') + 1], p = a[a.indexOf('password') + 1]; s.salvas.push({ id: 'u' + Date.now(), nome: n, auto: 'yes' }); if (n !== 'Visitantes' && (p !== 'camera123' || !a.includes('password'))) falha('Connection activation failed: (7) Secrets were required, but not provided.'); s.on = n; sai('ok\n'); }
if (k.includes('connection up')) { s.on = s.salvas.find((x) => x.id === a.at(-1)).nome; sai(); }
if (k.includes('connection delete')) { s.salvas = s.salvas.filter((x) => x.id !== a.at(-1)); sai(); }
if (k.includes('autoconnect')) { s.salvas.find((x) => x.id === a[3]).auto = a[a.indexOf('connection.autoconnect') + 1]; sai(); }
if (k.includes('disconnect')) { s.on = ''; sai(); }
falha('não simulado: ' + k);
