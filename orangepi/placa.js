// VMSLink na placa (Orange Pi). Ela não decide nada: só faz o que a tela aberta no Mac manda, pelo cabo USB ou,
// se a pessoa liberar pelo cabo, pela rede com a chave daquele Mac.
// Sem a tela aberta, não procura, não conecta e não segura câmera nenhuma.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), zlib = require('zlib'), { execFile } = require('child_process'), { WebSocketServer } = require('ws');
const { Bluez } = require('./bluez'), wifi = require('./wifi'), { guarda } = wifi, atualiza = require('./atualiza'), versao = require('./package.json').version;
const IP = process.env.VMSLINK_IP || '10.55.0.1', PORT = +process.env.PORT || 80, PT = PORT === 80 ? '' : ':' + PORT, CABO = IP.replace(/\d+$/, ''), NOME = 'vmslink.local';
const DADOS = process.env.VMSLINK_DADOS || '/var/lib/vmslink', ARQ = path.join(DADOS, 'rede.json');
const APP = fs.existsSync(path.join(__dirname, 'app')) ? path.join(__dirname, 'app') : path.join(__dirname, '..'); // na placa, os arquivos do VMSLink ficam em app/
const TELA = { '/': [__dirname, 'tela.html', 'text/html; charset=utf-8'], '/tela.js': [__dirname, 'tela.js', 'text/javascript'], ...Object.fromEntries(['ble-android.js'].map((f) => ['/' + f, [APP, f, 'text/javascript']])), '/icone-192.png': [__dirname, 'icone-192.png', 'image/png'], '/fonts/manrope-latin.woff2': [APP, 'fonts/manrope-latin.woff2', 'font/woff2'] };
// O VMSLink completo, em /app/: os mesmos arquivos do app, com o placa-app.js no lugar do Android
const DO_APP = { 'index.html': 'text/html; charset=utf-8', 'icon.svg': 'image/svg+xml', 'manifest.webmanifest': 'application/manifest+json', 'apple-touch-icon.png': 'image/png', 'icon-192.png': 'image/png', 'fonts/manrope-latin.woff2': 'font/woff2', 'davinci/VMSLink-Marcacoes.py': 'text/plain; charset=utf-8', ...Object.fromEntries(['app', 'ui', 'luts', 'outputs', 'marcas', 'achar', 'internet', 'transports', 'protocol', 'ble-android'].map((f) => [f + '.js', 'text/javascript'])) };
for (const [f, t] of Object.entries(DO_APP)) TELA['/app/' + (f === 'index.html' ? '' : f)] = [APP, f, t];
TELA['/app/icon.svg'] = [__dirname, 'icone.svg', 'image/svg+xml']; // logo laranja: assim dá para saber que é a placa
TELA['/app/placa-app.js'] = [__dirname, 'placa-app.js', 'text/javascript'];
// O app.js e o ui.js só entram quando a placa diz quais câmeras tem: quem abre os dois é o placa-app.js
const BLE = /<script src="ble-android\.js[^>]*><\/script>/, FIM = /<script src="(?:app|ui)\.js[^>]*><\/script>/g;
const veste = (h, ip) => h.replace(FIM, '').replace(/\?v=\d+/g, '?v=' + versao).replace('</head>', ['app', 'ui', 'placa-app'].map((f) => `<link rel="preload" as="script" href="${f}.js?v=${versao}">`).join('') + '</head>').replace(BLE, (s) => `<script>window.__mac=${JSON.stringify(/^[\d.]+$/.test(ip) ? ip : '')}</script><script src="placa-app.js?v=${versao}"></script>${s}`);
// Wi-Fi fraco: a página vai comprimida, e o navegador guarda os arquivos até a placa mudar de versão
const prontos = new Map();
function pronto(u, ip) {
  const k = u === '/app/' ? u + ip : u; let p = prontos.get(k); if (p) return p;
  const f = TELA[u]; let d = fs.readFileSync(path.join(f[0], f[1])); if (u === '/app/') d = Buffer.from(veste(String(d), ip));
  p = { d, tipo: f[2], gz: /image\/png|woff2/.test(f[2]) ? null : zlib.gzipSync(d, { level: 9 }), tag: `"${crypto.createHash('sha1').update(d).digest('hex')}"` };
  if (prontos.size > 60) prontos.clear(); prontos.set(k, p); return p;
}
const roda = (c, a = [], t = 20000) => new Promise((ok, no) => execFile(c, a, { timeout: t, maxBuffer: 8e6 }, (e, o) => (e ? no(e) : ok(o))));
const TIMECODE = '6d8f2110-86f1-41bf-9afb-451d87e976c8', bt = new Bluez(); let mac = null, fila = Promise.resolve();

// Quem pode mandar: o Mac no cabo USB, sempre; pela rede, só com a chave, e só se a pessoa ligou isso pelo cabo.
let rede = { on: false, chave: '' }, decidiu = false; try { rede = { ...rede, ...JSON.parse(fs.readFileSync(ARQ, 'utf8')) }; decidiu = true; } catch { /* nunca usada, ou o arquivo se perdeu num corte de energia */ }
function salvaRede(on) { decidiu = true; rede = on ? { on: true, chave: crypto.randomBytes(24).toString('hex') } : { on: false, chave: '' }; fs.mkdirSync(DADOS, { recursive: true }); fs.writeFileSync(ARQ, JSON.stringify(rede), { mode: 0o600 }); guarda(); }
// O ID que a pessoa deu a cada câmera (A, B2, 3…) fica na placa: vale em qualquer Mac e em qualquer endereço dela
const ARQ_CAMS = path.join(DADOS, 'cameras.json'); let ids = {}; try { ids = JSON.parse(fs.readFileSync(ARQ_CAMS, 'utf8')) || {}; } catch { /* nenhuma ainda */ }
const salvaIds = () => { fs.mkdirSync(DADOS, { recursive: true }); fs.writeFileSync(ARQ_CAMS, JSON.stringify(ids)); return guarda(); };
const cameras = async () => (await bt.conhecidas()).map((c) => ({ ...c, cam: ids[c.id] || (/^([A-Z]\d{0,2}):/.exec(c.name) || ['', ''])[1] }));
async function poeId(mac, id) { // ID que já é de outra: as duas trocam
  id = String(id || '').toUpperCase(); if (!/^[A-Z0-9]{1,4}$/.test(id)) throw new Error('use até 4 letras ou números no ID.');
  const l = await cameras(), c = l.find((x) => x.id === mac); if (!c) throw new Error('esta câmera não está mais na placa.');
  const outra = l.find((x) => x.id !== mac && x.cam === id); if (outra) { if (c.cam) ids[outra.id] = c.cam; else throw new Error(`o ID ${id} já é da ${outra.name}.`); }
  ids[mac] = id; await salvaIds();
}
const limpa = (ip) => String(ip).replace('::ffff:', '');
function origem(req) { // 'cabo', 'rede' ou '' (o Host confere que não é outro site no navegador fingindo ser a placa)
  const eu = limpa(req.socket.localAddress), h = req.headers.host;
  if (eu === IP && limpa(req.socket.remoteAddress).startsWith(CABO)) return h === IP + PT ? 'cabo' : '';
  return rede.on && eu !== IP && (h === eu + PT || h === NOME + PT) ? 'rede' : '';
}
// Pela rede, mas ainda fechada: em vez de um erro 403 seco, a placa diz o que falta. Não mostra nada dela e não aceita comando.
const fechada = (req) => { const eu = limpa(req.socket.localAddress), h = req.headers.host; return !rede.on && eu !== IP && (h === eu + PT || h === NOME + PT); };
const AVISO = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VMSLink na placa</title><style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;font:500 17px/1.5 system-ui,sans-serif;background:light-dark(#eeeeea,#0b0b0d);color:light-dark(#141416,#f4f4f1)}main{max-width:460px;margin:20px;padding:30px;border-radius:32px;background:light-dark(#fff,#1d1d21)}h1{margin:0 0 10px;font-size:25px;line-height:1.2}ol{padding-left:22px;margin:14px 0 0}li{margin:8px 0}</style><main><h1>A placa está na rede. Falta liberar este Mac.</h1>Isso é feito uma vez, pelo cabo USB:<ol><li>Ligue a placa no USB do Mac e espere 1 minuto.</li><li>Abra <b>http://${IP}${PT}</b></li><li>Toque em <b>Abrir pela rede</b>. Se aparecer Liberar pela rede, toque nele antes.</li><li>Salve nos favoritos a página que abrir. Depois volte a placa para a câmera.</li></ol></main></html>`;
const confere = (k) => { const a = Buffer.from(String(k || '')), b = Buffer.from(rede.chave); return rede.on && b.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b); };
const server = http.createServer((req, res) => {
  if (!origem(req)) { const f = fechada(req); res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); if (f) return res.end(AVISO); return res.end(); }
  const u = req.url.split('?')[0];
  const f = TELA[u]; if (u === '/app') { res.writeHead(302, { Location: '/app/' }); return res.end(); }
  if (!f || req.method !== 'GET') { res.writeHead(404); return res.end(); }
  let p; try { p = pronto(u, limpa(req.socket.remoteAddress)); } catch { res.writeHead(404); return res.end(); }
  const h = { 'Content-Type': p.tipo, ETag: p.tag, Vary: 'Accept-Encoding', 'Cache-Control': req.url.endsWith('?v=' + versao) ? 'max-age=31536000, immutable' : /woff2|png/.test(p.tipo) ? 'max-age=604800' : 'no-cache' };
  if (req.headers['if-none-match'] === p.tag) { res.writeHead(304, h); return res.end(); }
  const gz = p.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || ''), d = gz ? p.gz : p.d;
  res.writeHead(200, { ...h, 'Content-Length': d.length, ...(gz ? { 'Content-Encoding': 'gzip' } : {}) }); res.end(d);
});

const b64 = (s) => Buffer.from(String(s || ''), 'base64');
const FAZ = {
  info: async () => ({ versao, nome: os.hostname(), ligada: Math.round(os.uptime()), temp: (() => { try { return Math.round(+fs.readFileSync('/sys/class/thermal/thermal_zone0/temp', 'utf8') / 1000); } catch { return null; } })(), wifi: await wifi.estado().catch((e) => ({ tem: false, erro: e.message })) }),
  wifiLista: () => wifi.lista(), wifiConecta: (s, p) => wifi.conecta(s, p), wifiDesliga: () => wifi.desliga(), wifiEsquece: (s) => wifi.esquece(String(s)), // só respondem depois de gravar no cartão
  conhecidas: cameras, poeId, scan: () => bt.procura(), stopScan: () => bt.para(), codigo: async (v) => { bt.codigo?.(String(v || '')); },
  connect: async (d, nova) => { await bt.conecta(d, nova === true); guarda(); }, disconnect: (d) => bt.solta(d), esquece: async (d) => { await bt.esquece(d); delete ids[d]; await salvaIds(); },
  hasSvc: async (d, s) => bt.temServico(d, s), hasChr: async (d, s, c) => !!bt.carac(d, c),
  read: async (d, s, c) => (await bt.le(d, c)).toString('base64'), write: (d, s, c, v, r) => bt.grava(d, c, b64(v), r), notify: (d, s, c) => bt.ouve(d, c),
  diagnostico: () => roda(path.join(__dirname, 'sistema', 'diagnostico.sh'), [], 60000), atualiza: (p) => atualiza(p),
  reinicia: () => roda('systemctl', ['reboot']), apaga: () => roda('systemctl', ['poweroff']),
};
// Só pelo cabo: liberar ou fechar o controle pela rede. Cada liberação troca a chave, e a anterior para de valer.
const SO_CABO = {
  rede: async () => ({ on: rede.on, chave: rede.chave, nome: NOME + PT, ips: Object.entries(os.networkInterfaces()).filter(([n]) => n !== 'usb0' && n !== 'lo').flatMap(([, l]) => l).filter((x) => x.family === 'IPv4').map((x) => x.address + PT) }),
  redeMuda: async (on) => { salvaRede(!!on); for (const w of wss.clients) if (w.via === 'rede') w.terminate(); return SO_CABO.rede(); },
};
const avisa = (o) => { if (mac?.readyState === 1) mac.send(JSON.stringify(o)); };
bt.on('visto', (id, nome, cam) => avisa({ ev: 'scan', a: [id, nome, cam ? 'cam' : 'outro'] }));
// rede engasgada: timecode velho não serve, e deixa a fila livre para os comandos
bt.on('valor', (id, c, v) => (c === TIMECODE && mac?.bufferedAmount > 4000) || avisa({ ev: 'val', a: [id, c, v.toString('base64')] }));
bt.on('caiu', (id) => avisa({ ev: 'disc', a: [id] }));
bt.on('codigo', (id, nome, outro) => avisa({ ev: 'codigo', nome, outro })); bt.on('codigoFim', () => avisa({ ev: 'codigoFim' }));

const wss = new WebSocketServer({ server, path: '/mac', maxPayload: 8e6, verifyClient: ({ req }) => !!origem(req) && req.headers.origin === 'http://' + req.headers.host });
const larga = () => (fila = fila.then(() => bt.larga()).catch((e) => console.error('[BT]', e.message)));
wss.on('connection', (ws, req) => {
  ws.via = origem(req); ws.falhas = 0; ws.on('pong', () => { ws.falhas = 0; }); ws.on('error', () => {}); let pronta;
  // uma tela só no comando: a última que abriu
  const assume = () => { console.log(`[tela] aberta pelo ${ws.via}`); const outra = mac; mac = ws; if (outra) { outra.send('{"ev":"outra"}'); outra.close(); larga(); } pronta = fila; ws.send(JSON.stringify({ ev: 'pode', via: ws.via })); };
  // O cabo é a prova de que o Mac é da pessoa: na primeira vez, a rede já fica liberada para ele. Se ela bloquear depois, continua bloqueada.
  if (ws.via === 'cabo' && !decidiu) try { salvaRede(true); } catch (e) { console.error('[rede]', e.message); }
  if (ws.via === 'cabo') assume(); else { ws.send('{"ev":"chave"}'); setTimeout(() => { if (!pronta) ws.terminate(); }, 5000); }
  ws.on('close', () => { if (mac === ws) { console.log('[tela] fechou: a placa solta as câmeras'); mac = null; larga(); } });
  ws.on('message', async (raw) => {
    if (!pronta && raw.length > 500) return ws.terminate(); // antes da chave, ninguém manda nada grande
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!pronta) { if (m?.chave && confere(m.chave)) assume(); else { ws.send('{"ev":"negado"}'); ws.close(); } return; }
    const f = Object.hasOwn(FAZ, m?.fn) ? FAZ[m.fn] : ws.via === 'cabo' && Object.hasOwn(SO_CABO, m?.fn) ? SO_CABO[m.fn] : null; if (!f) return;
    await pronta; if (mac !== ws) return;
    const volta = (o) => { if (ws.readyState === 1) ws.send(JSON.stringify({ id: m.id, ...o })); };
    try { volta({ ok: true, v: await f(...(Array.isArray(m.a) ? m.a : [])) }); } catch (e) { console.error(`[${m.fn}]`, e.message); volta({ ok: false, v: e.message }); }
  });
});
// Cabo puxado ou Wi-Fi que caiu não avisa: sem resposta em uns 12 s, a placa solta tudo
setInterval(() => { for (const w of wss.clients) { if (w.falhas >= 3) { w.terminate(); continue; } w.falhas++; w.ping(); } }, 4000).unref();
server.on('error', (e) => { console.error(e.message); process.exit(1); });
server.listen(PORT, '0.0.0.0', () => { console.log(`VMSLink na placa, versão ${versao}: http://${IP}${PT}`); setTimeout(() => atualiza.deuCerto(), 15000).unref(); wifi.mantem(() => !!mac); });
