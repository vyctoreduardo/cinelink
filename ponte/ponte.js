// CineLink Ponte — conecta na ATEM (UDP 9910), lê programa/preview e repassa ao CineLink por WebSocket.
// Também serve o app em http://localhost:9911 (Bluetooth + rede + ATEM juntos no mesmo navegador).
// Uso: node ponte.js [ip-da-atem]
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { Atem, Commands } = require('atem-connection');

const PORT = +process.env.PORT || 9911;
const APP_DIR = path.join(__dirname, '..');
const CFG = path.join(__dirname, 'config.json');
const cfg = fs.existsSync(CFG) ? JSON.parse(fs.readFileSync(CFG, 'utf8')) : {};
if (process.argv[2]) cfg.atemIp = process.argv[2];

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(APP_DIR, p));
  if (!file.startsWith(APP_DIR) || file.includes(`${path.sep}ponte${path.sep}`) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const wss = new WebSocketServer({ server, path: '/atem' });
let atem = null;
let tally = { type: 'tally', connected: false, atemIp: cfg.atemIp || '', model: '', program: [], preview: [], inputs: {} };

function broadcast() { const s = JSON.stringify(tally); for (const c of wss.clients) if (c.readyState === 1) c.send(s); }

function update(state) {
  if (!state) return;
  const inputs = {};
  for (const [id, inp] of Object.entries(state.inputs || {})) if (inp && +id > 0 && +id < 1000) inputs[id] = inp.shortName || inp.longName || id;
  tally = {
    ...tally,
    model: state.info?.productIdentifier || tally.model,
    program: atem.listVisibleInputs('program', 0),
    preview: atem.listVisibleInputs('preview', 0),
    inputs,
  };
  broadcast();
}

async function connectAtem(ip) {
  if (atem) { try { await atem.destroy(); } catch {} atem = null; }
  tally = { ...tally, connected: false, atemIp: ip, program: [], preview: [] };
  broadcast();
  if (!ip) return;
  cfg.atemIp = ip; fs.writeFileSync(CFG, JSON.stringify(cfg, null, 2));
  atem = new Atem();
  atem.on('error', (e) => console.error('[ATEM]', e));
  atem.on('connected', () => { console.log(`[ATEM] conectada em ${ip}`); tally.connected = true; update(atem.state); });
  atem.on('disconnected', () => { console.log('[ATEM] desconectada'); tally.connected = false; broadcast(); });
  atem.on('stateChanged', (state) => update(state));
  // Respostas de controle de câmera (CCdP) vão para o app, que trata igual ao Bluetooth
  atem.on('receivedCommands', (cmds) => {
    for (const c of cmds) {
      if (!(c instanceof Commands.CameraControlUpdateCommand)) continue;
      const pr = c.properties;
      const data = pr.type === 5 ? pr.stringData : pr.type === 0 ? pr.boolData.map((b) => (b ? 1 : 0)) : pr.type === 4 ? pr.bigintData.map(Number) : pr.numberData;
      const s = JSON.stringify({ type: 'ccdp', src: c.source, cat: c.category, param: c.parameter, dtype: pr.type, data });
      for (const w of wss.clients) if (w.readyState === 1) w.send(s);
    }
  });
  console.log(`[ATEM] conectando em ${ip}…`);
  atem.connect(ip).catch((e) => console.error('[ATEM]', e.message));
}

// Controle de câmera pela ATEM (SDI/HDMI): o app manda categoria/parâmetro/valores do protocolo Blackmagic
function sendCameraControl(m, ws) {
  if (!atem || !tally.connected) { ws.send(JSON.stringify({ type: 'ccerr', msg: 'ATEM não conectada' })); return; }
  const t = +m.dtype, d = Array.isArray(m.data) ? m.data : [];
  const props = {
    type: t, relative: !!m.relative,
    boolData: t === 0 ? d.map((x) => !!x) : [],
    numberData: t >= 1 && t <= 3 || t === 128 ? d.map(Number) : [],
    bigintData: t === 4 ? d.map((x) => BigInt(Math.round(x))) : [],
    stringData: t === 5 ? String(m.data || '') : '',
  };
  const cmd = new Commands.CameraControlCommand(+m.dest, +m.cat, +m.param, props);
  atem.sendCommand(cmd).catch((e) => ws.send(JSON.stringify({ type: 'ccerr', msg: e.message })));
  console.log(`[CAM ${m.dest}] ${m.cat}.${m.param} ${Array.isArray(m.data) ? m.data.join(',') : m.data}`);
}

// Registro de gravações em tempo real: o app manda a planilha inteira a cada REC e a ponte regrava o arquivo do dia.
const REG_DIR = path.join(__dirname, 'registros');
function saveRecLog(csv, count) {
  fs.mkdirSync(REG_DIR, { recursive: true });
  const d = new Date(), f = path.join(REG_DIR, `REC-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.csv`);
  try { fs.writeFileSync(f, csv); console.log(`[REC] ${count} gravação(ões) salvas em ${f}`); }
  catch (e) { console.error('[REC] não consegui salvar (arquivo aberto no Excel?):', e.message); }
}

wss.on('connection', (ws) => {
  ws.send(JSON.stringify(tally));
  ws.on('message', (raw) => {
    try {
      const m = JSON.parse(raw);
      if (m.type === 'connect') connectAtem(String(m.ip || '').trim());
      if (m.type === 'recLog' && typeof m.csv === 'string') saveRecLog(m.csv, m.count);
      if (m.type === 'ccmd') sendCameraControl(m, ws);
    } catch {}
  });
});

server.listen(PORT, () => {
  const nets = Object.values(require('os').networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal);
  console.log('CineLink Ponte rodando.');
  console.log(`  Neste computador: http://localhost:${PORT}  (Bluetooth + rede + ATEM)`);
  for (const n of nets) console.log(`  Outros aparelhos:  http://${n.address}:${PORT}  (rede + ATEM, sem Bluetooth)`);
  if (cfg.atemIp) connectAtem(cfg.atemIp); else console.log('Informe o IP da ATEM no app (aba ATEM) ou rode: node ponte.js 192.168.10.240');
});
