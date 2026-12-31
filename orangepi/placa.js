// VMSLink na placa (Orange Pi). Ela não decide nada: só faz o que a tela aberta no Mac manda, pelo cabo USB.
// Sem a tela aberta, não procura, não conecta e não segura câmera nenhuma.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), { execFile } = require('child_process'), { WebSocketServer } = require('ws');
const { Bluez } = require('./bluez'), wifi = require('./wifi'), versao = require('./package.json').version;
const IP = process.env.VMSLINK_IP || '10.55.0.1', PORT = +process.env.PORT || 80, HOST = PORT === 80 ? IP : `${IP}:${PORT}`, REDE = IP.replace(/\d+$/, '');
const APP = fs.existsSync(path.join(__dirname, 'app')) ? path.join(__dirname, 'app') : path.join(__dirname, '..'); // na placa, os arquivos do VMSLink ficam em app/
const TELA = { '/': [__dirname, 'tela.html', 'text/html; charset=utf-8'], '/tela.js': [__dirname, 'tela.js', 'text/javascript'], ...Object.fromEntries(['protocol.js', 'outputs.js', 'transports.js', 'ble-android.js'].map((f) => ['/' + f, [APP, f, 'text/javascript']])), '/icon-192.png': [APP, 'icon-192.png', 'image/png'], '/fonts/manrope-latin.woff2': [APP, 'fonts/manrope-latin.woff2', 'font/woff2'] };
const roda = (c, a = [], t = 20000) => new Promise((ok, no) => execFile(c, a, { timeout: t, maxBuffer: 8e6 }, (e, o) => (e ? no(e) : ok(o))));
const bt = new Bluez(); let mac = null, fila = Promise.resolve();

// Só o Mac no cabo USB: endereço da rede do cabo, e página aberta daqui (outro site no navegador não consegue mandar)
const doCabo = (req) => String(req.socket.remoteAddress).replace('::ffff:', '').startsWith(REDE) && req.headers.host === HOST;
const server = http.createServer((req, res) => {
  if (!doCabo(req)) { res.writeHead(403); return res.end(); }
  const u = req.url.split('?')[0];
  if (u === '/diagnostico.txt') return roda(path.join(__dirname, 'sistema', 'diagnostico.sh')).then((t) => { res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': 'attachment; filename="diagnostico-vmslink.txt"' }); res.end(t); }, (e) => { res.writeHead(500); res.end(e.message); });
  const f = TELA[u]; if (!f || req.method !== 'GET') { res.writeHead(404); return res.end(); }
  fs.readFile(path.join(f[0], f[1]), (e, d) => { res.writeHead(e ? 404 : 200, { 'Content-Type': f[2], 'Cache-Control': 'no-store' }); res.end(e ? '' : d); });
});

const b64 = (s) => Buffer.from(String(s || ''), 'base64');
const FAZ = {
  info: async () => ({ versao, nome: os.hostname(), ligada: Math.round(os.uptime()), temp: (() => { try { return Math.round(+fs.readFileSync('/sys/class/thermal/thermal_zone0/temp', 'utf8') / 1000); } catch { return null; } })(), wifi: await wifi.estado().catch((e) => ({ tem: false, erro: e.message })) }),
  wifiLista: () => wifi.lista(), wifiConecta: (s, p) => wifi.conecta(s, p), wifiDesliga: () => wifi.desliga(), wifiEsquece: (s) => wifi.esquece(String(s)),
  conhecidas: () => bt.conhecidas(), scan: () => bt.procura(), stopScan: () => bt.para(), codigo: async (v) => { bt.codigo?.(String(v || '')); },
  connect: (d) => bt.conecta(d), disconnect: (d) => bt.solta(d), esquece: (d) => bt.esquece(d),
  hasSvc: async (d, s) => bt.temServico(d, s), hasChr: async (d, s, c) => !!bt.carac(d, c),
  read: async (d, s, c) => (await bt.le(d, c)).toString('base64'), write: (d, s, c, v, r) => bt.grava(d, c, b64(v), r), notify: (d, s, c) => bt.ouve(d, c),
  reinicia: () => roda('systemctl', ['reboot']), apaga: () => roda('systemctl', ['poweroff']),
};
const avisa = (o) => { if (mac?.readyState === 1) mac.send(JSON.stringify(o)); };
bt.on('visto', (id, nome, cam) => avisa({ ev: 'scan', a: [id, nome, cam ? 'cam' : 'outro'] }));
bt.on('valor', (id, c, v) => avisa({ ev: 'val', a: [id, c, v.toString('base64')] }));
bt.on('caiu', (id) => avisa({ ev: 'disc', a: [id] }));
bt.on('codigo', (id, nome) => avisa({ ev: 'codigo', nome })); bt.on('codigoFim', () => avisa({ ev: 'codigoFim' }));

const wss = new WebSocketServer({ server, path: '/mac', maxPayload: 65536, verifyClient: ({ req }) => doCabo(req) && req.headers.origin === 'http://' + HOST });
const larga = () => (fila = fila.then(() => bt.larga()).catch((e) => console.error('[BT]', e.message)));
wss.on('connection', (ws) => {
  // uma tela só no comando: a última que abriu
  const outra = mac; mac = ws; if (outra) { outra.send('{"ev":"outra"}'); outra.close(); larga(); }
  const pronta = fila; ws.vivo = true; ws.on('pong', () => { ws.vivo = true; }); ws.on('error', () => {});
  ws.on('close', () => { if (mac === ws) { mac = null; larga(); } });
  ws.on('message', async (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; } if (!Object.hasOwn(FAZ, m?.fn)) return;
    await pronta; if (mac !== ws) return;
    const volta = (o) => { if (ws.readyState === 1) ws.send(JSON.stringify({ id: m.id, ...o })); };
    try { volta({ ok: true, v: await FAZ[m.fn](...(Array.isArray(m.a) ? m.a : [])) }); } catch (e) { console.error(`[${m.fn}]`, e.message); volta({ ok: false, v: e.message }); }
  });
});
// Cabo puxado não avisa que saiu
setInterval(() => { if (!mac) return; if (!mac.vivo) return mac.terminate(); mac.vivo = false; mac.ping(); }, 4000).unref();
server.on('error', (e) => { console.error(e.message); process.exit(1); });
server.listen(PORT, IP, () => console.log(`VMSLink na placa, versão ${versao}: http://${HOST}`));
