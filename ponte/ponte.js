// VMSLink Ponte — conecta na ATEM (UDP 9910), lê programa/preview e repassa ao VMSLink por WebSocket.
// Também serve o app em http://localhost:9911 (Bluetooth + rede + ATEM juntos no mesmo navegador).
// Uso: node ponte.js [ip-da-atem]
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer, WebSocket } = require('ws');
// O atem-connection usa o freetype2 só para desenhar nomes no multiview, e ele não tem versão para Android.
// Sem esta troca, a ponte nem abre no celular.
try { require('@julusian/freetype2'); } catch (e) {
  const id = require.resolve('@julusian/freetype2');
  require.cache[id] = { id, filename: id, loaded: true, exports: {} };
}
const { Atem, Commands, Enums } = require('atem-connection');

const PORT = +process.env.PORT || 9911;
const APP_DIR = path.join(__dirname, '..');
const CFG = path.join(__dirname, 'config.json');
const cfg = fs.existsSync(CFG) ? JSON.parse(fs.readFileSync(CFG, 'utf8')) : {};
if (process.argv[2]) cfg.atemIp = process.argv[2];

// Câmeras de outras marcas (RED, Sony, Canon, PTZ…): cada marca é um arquivo em ponte/marcas
const outras = require('./marcas')({ cfg, salvar: () => fs.writeFileSync(CFG, JSON.stringify(cfg, null, 2)) });
// Caixas de LUT: AJA ColorBox pela rede e conversor da Blackmagic pelo USB deste computador
const luts = require('./luts')({ cfg, dir: path.join(__dirname, 'luts-guardadas'), salvar: () => fs.writeFileSync(CFG, JSON.stringify(cfg, null, 2)), clientes: () => wss.clients });

// Aparelhos achados sozinhos na rede (câmeras, PTZ, ColorBox, ATEM), para o app mostrar antes de alguém digitar IP
const achar = require('./marcas/achar')({ clientes: () => wss.clients, hostOk: require('./marcas').hostOk, conectadas: () => outras.conectadas(), atem: () => (tally.connected ? { host: tally.atemIp, nome: tally.model } : null) });

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/api/')) return api(req, res);
  if (req.url.startsWith('/rest/')) return restProxy(req, res);
  if (req.url.split('?')[0] === '/ping') { console.log(`[TESTE] ${req.socket.remoteAddress} abriu /ping: a rede até a ponte funciona`); res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('VMSLink Ponte OK. Agora abra /relogio.html neste mesmo endereço.'); return; }
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(APP_DIR, p));
  if (!file.startsWith(APP_DIR) || file.includes(`${path.sep}ponte${path.sep}`) || file.includes(`${path.sep}wear${path.sep}`) || file.includes(`${path.sep}android-ponte${path.sep}`) || file.includes(`${path.sep}.git`) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const wss = new WebSocketServer({ noServer: true });
// Proxy da REST de câmeras e do app Blackmagic Camera no celular: evita CORS e "mixed content" no navegador
// /rest/<ip[:porta]>/control/api/v1/...  e  ws /restws/<ip[:porta]>/control/api/v1/event/websocket
const LAN = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|127\.|localhost\b|[a-z0-9-]+\.local\b)/i;
function restTarget(url, pre) {
  const m = url.match(new RegExp('^/' + pre + '/([^/]+)(/control/api/v1/.*)$'));
  if (!m) return null; const host = decodeURIComponent(m[1]);
  if (!LAN.test(host) || !/^[a-z0-9.:-]+$/i.test(host)) return null;
  return { host, path: m[2] };
}
function restProxy(req, res) {
  const t = restTarget(req.url, 'rest');
  if (!t) { res.writeHead(400); res.end('destino inválido'); return; }
  const [hn, port] = t.host.split(':');
  const up = http.request({ host: hn, port: +port || 80, path: t.path, method: req.method, headers: { 'Content-Type': req.headers['content-type'] || 'application/json' }, timeout: 8000 }, (r) => {
    res.writeHead(r.statusCode || 502, { 'Content-Type': r.headers['content-type'] || 'application/json', 'Cache-Control': 'no-store' }); r.pipe(res);
  });
  up.on('timeout', () => up.destroy(new Error('tempo esgotado')));
  up.on('error', (e) => { if (!res.headersSent) res.writeHead(502); res.end(JSON.stringify({ error: e.message })); });
  req.pipe(up);
}
const restWss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  const p = req.url.split('?')[0];
  if (p === '/atem') return wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  const t = restTarget(p, 'restws');
  if (!t) { socket.destroy(); return; }
  restWss.handleUpgrade(req, socket, head, (client) => {
    const cam = new WebSocket('ws://' + t.host + t.path); const q = [];
    cam.on('open', () => { for (const m of q.splice(0)) cam.send(m); });
    cam.on('message', (d) => { if (client.readyState === 1) client.send(d.toString()); });
    client.on('message', (d) => { if (cam.readyState === 1) cam.send(d.toString()); else q.push(d.toString()); });
    const end = () => { try { cam.close(); } catch {} try { client.close(); } catch {} };
    cam.on('close', end); cam.on('error', end); client.on('close', end); client.on('error', end);
  });
});
let atem = null;
let tally = { type: 'tally', connected: false, atemIp: cfg.atemIp || '', model: '', program: [], preview: [], inputs: {} };

function broadcast() { outras.tally(tally.connected ? tally.program : [], tally.connected ? tally.preview : [], ids); const s = JSON.stringify(tally); for (const c of wss.clients) if (c.readyState === 1) c.send(s); }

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

// Mesa de cor: a ATEM repete os valores de tempos em tempos e, ao conectar, manda o estado inteiro.
// "novo" marca só o que alguém acabou de mexer na mesa ou no ATEM Software Control; o app aplica só isso na câmera.
let ccPronto = false;
const ccUltimo = new Map(), ccEnviado = new Map(); // "câmera.categoria.parâmetro" -> último valor da ATEM / valores que o app mandou
const ccChave = (src, cat, param) => `${+src}.${+cat}.${+param}`;
const ccIgual = (a, b) => a.length === b.length && [...a].every((x, i) => typeof x === 'number' ? Math.abs(x - b[i]) < 0.001 : x === b[i]);
function ccNovo(src, cat, param, data) {
  const k = ccChave(src, cat, param), antes = ccUltimo.get(k);
  ccUltimo.set(k, data);
  if (!ccPronto || (antes && ccIgual(antes, data))) return false;
  const agora = Date.now(), meus = (ccEnviado.get(k) || []).filter((e) => agora - e.t < 3000);
  ccEnviado.set(k, meus);
  return !meus.some((e) => ccIgual(e.data, data)); // eco do que o próprio app mandou pela ATEM não volta para a câmera
}

// Uma conexão só: a ATEM aceita poucas, e cada uma que sobra tira a vaga de outro aparelho. Os pedidos entram em fila,
// vale o último, e tocar de novo na ATEM que já está ligada (ou acabou de ser chamada) não abre outra.
let atemFila = Promise.resolve(), atemPedido = 0, atemEm = 0;
function connectAtem(ip) {
  const n = ++atemPedido;
  atemFila = atemFila.then(() => { if (n === atemPedido) return ligaAtem(ip); }).catch((e) => console.error('[ATEM]', e.message));
}
async function ligaAtem(ip) {
  if (atem && ip && ip === tally.atemIp && (tally.connected || Date.now() - atemEm < 5000)) return broadcast();
  ccPronto = false; ccUltimo.clear(); ccEnviado.clear();
  if (atem) { try { await atem.destroy(); } catch {} atem = null; }
  tally = { ...tally, connected: false, atemIp: ip, program: [], preview: [] };
  broadcast();
  if (!ip) return;
  cfg.atemIp = ip; fs.writeFileSync(CFG, JSON.stringify(cfg, null, 2));
  atem = new Atem(); atemEm = Date.now();
  atem.on('error', (e) => console.error('[ATEM]', e));
  atem.on('connected', () => { ccPronto = true; console.log(`[ATEM] conectada em ${ip}`); tally.connected = true; update(atem.state); });
  atem.on('disconnected', () => { ccPronto = false; console.log('[ATEM] desconectada'); tally.connected = false; broadcast(); });
  atem.on('stateChanged', (state) => update(state));
  // Respostas de controle de câmera (CCdP) vão para o app, que trata igual ao Bluetooth
  atem.on('receivedCommands', (cmds) => {
    for (const c of cmds) {
      if (!(c instanceof Commands.CameraControlUpdateCommand)) continue;
      const pr = c.properties;
      const data = pr.type === 5 ? pr.stringData : pr.type === 0 ? pr.boolData.map((b) => (b ? 1 : 0)) : pr.type === 4 ? pr.bigintData.map(Number) : pr.numberData;
      const s = JSON.stringify({ type: 'ccdp', src: c.source, cat: c.category, param: c.parameter, dtype: pr.type, data, novo: ccNovo(c.source, c.category, c.parameter, data) });
      for (const w of wss.clients) if (w.readyState === 1) w.send(s);
    }
  });
  vigiaCortes(atem);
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
  if (!m.relative) { const k = ccChave(m.dest, m.cat, m.param); ccEnviado.set(k, [...(ccEnviado.get(k) || []).slice(-60), { t: Date.now(), data: t === 5 ? props.stringData : t === 0 ? d.map((x) => (x ? 1 : 0)) : d.map(Number) }]); }
  const cmd = new Commands.CameraControlCommand(+m.dest, +m.cat, +m.param, props);
  atem.sendCommand(cmd).catch((e) => ws.send(JSON.stringify({ type: 'ccerr', msg: e.message })));
  console.log(`[CAM ${m.dest}] ${m.cat}.${m.param} ${Array.isArray(m.data) ? m.data.join(',') : m.data}`);
}

// Zoom contínuo (0.9): a lente anda até receber a parada. O app repete o pedido a cada 300 ms; a repetição só renova o prazo,
// e sem ela por 0,9 s, ou se o aparelho sair, a ponte manda parar. Se a ATEM caiu nesse meio-tempo, para quando ela voltar.
const zoomAtem = new Map(); // câmera -> { ws, v, t }
function zoomRenova(ws, m) {
  if (+m.cat !== 0 || +m.param !== 9) return false;
  const k = +m.dest, v = +m.data?.[0] || 0, antes = zoomAtem.get(k);
  if (!v) { if (atem && tally.connected) zoomAtem.delete(k); else if (antes) antes.t = 0; return false; }
  zoomAtem.set(k, { ws, v, t: Date.now() });
  return antes?.v === v && antes.t > 0;
}
function zoomParaAtem(quais) {
  if (!atem || !tally.connected) return;
  for (const [k, z] of zoomAtem) if (quais(z)) { zoomAtem.delete(k); sendCameraControl({ dest: k, cat: 0, param: 9, dtype: 128, data: [0] }, z.ws); }
}
setInterval(() => { if (zoomAtem.size) zoomParaAtem((z) => z.t < Date.now() - 900); }, 150).unref();

// Registro de gravações em tempo real: o app manda a planilha inteira a cada REC e a ponte regrava o arquivo do dia.
const REG_DIR = path.join(__dirname, 'registros');
function saveRecLog(csv, count) {
  fs.mkdirSync(REG_DIR, { recursive: true });
  const d = new Date(), f = path.join(REG_DIR, `REC-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.csv`);
  try { fs.writeFileSync(f, csv); console.log(`[REC] ${count} gravação(ões) salvas em ${f}`); }
  catch (e) { console.error('[REC] não consegui salvar (arquivo aberto no Excel?):', e.message); }
}

// Cortes ao vivo: guarda a hora em que cada entrada foi ao ar (programa da ME 1), com o timecode da ATEM quando ela informa.
// O VMS Log lê de GET /api/cortes?dia=AAAA-MM-DD e refaz o corte com os arquivos originais das câmeras.
const cortesArq = (d) => path.join(REG_DIR, `CORTES-${d}.json`);
let cortes = null; // { dia, entradas, cortes: [{ at, ini, pgm, tcSec, fps }] }
function abreCortes(d) {
  if (cortes?.dia === d) return cortes;
  cortes = { dia: d, entradas: {}, cortes: [] };
  try { const j = JSON.parse(fs.readFileSync(cortesArq(d), 'utf8')); if (Array.isArray(j.cortes)) cortes = { dia: d, entradas: j.entradas || {}, cortes: j.cortes }; } catch {}
  return cortes;
}
function vigiaCortes(a) {
  let pgm = null, ini = 0, rel = null; // rel: diferença entre o timecode da ATEM e o relógio deste computador
  const fpsDe = (st) => { const n = String(Enums.VideoMode[st?.settings?.videoMode] || ''), m = /[pi](\d{2})(\d{2})?$/.exec(n) || /[pi](\d{2})/.exec(n); return m ? +(m[1] + (m[2] ? '.' + m[2] : '')) / (/i\d+$/.test(n) ? 2 : 1) : 0; }; // entrelaçado: o timecode conta metade
  const ver = (st) => {
    const me = st?.video?.mixEffects?.[0]; if (!me) return; const agora = Date.now();
    if (me.transitionPosition?.inTransition) ini ||= agora; // fusão: o corte fica no meio dela
    if (me.programInput !== pgm) {
      pgm = me.programInput; const c = abreCortes(dia(agora)), fps = fpsDe(st);
      for (const [id, inp] of Object.entries(st.inputs || {})) if (inp) c.entradas[id] = inp.longName || inp.shortName || id;
      c.cortes.push({ at: agora, ...(ini && agora - ini < 10000 ? { ini } : {}), pgm, ...(rel != null ? { tcSec: +((agora + rel) / 1000).toFixed(3), fps } : {}) });
      try { fs.mkdirSync(REG_DIR, { recursive: true }); fs.writeFileSync(cortesArq(c.dia), JSON.stringify(c)); } catch (e) { console.error('[CORTES] não consegui salvar:', e.message); }
    }
    if (!me.transitionPosition?.inTransition) ini = 0;
  };
  const hora = () => { if (a === atem && tally.connected) a.requestTime?.().catch(() => {}); };
  a.on('connected', () => { hora(); setTimeout(() => { if (a === atem) ver(a.state); }, 700); });
  a.on('disconnected', () => { pgm = null; ini = 0; rel = null; });
  a.on('stateChanged', (st) => { if (tally.connected) ver(st); });
  a.on('receivedCommands', (l) => { for (const c of l) if (Commands.TimeCommand && c instanceof Commands.TimeCommand) { const p = c.properties, f = Math.round(fpsDe(a.state)) || 30; rel = (p.hour * 3600 + p.minute * 60 + p.second + p.frame / f) * 1000 - Date.now(); } });
  const t = setInterval(() => { if (a !== atem) return clearInterval(t); hora(); }, 10000);
}

// Marcações (DaVinci): cada aparelho manda na hora; a ponte junta, guarda no arquivo do dia e repassa para os outros.
// O script do DaVinci lê de GET /api/marcas (tempo real).
const dia = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const marcas = new Map(); // id -> marcação
const marcasArq = (d) => path.join(REG_DIR, `MARCAS-${d}.json`);
try { for (const m of JSON.parse(fs.readFileSync(marcasArq(dia()), 'utf8'))) if (m && m.id) marcas.set(m.id, m); } catch {}
let marcasT = 0;
function salvarMarcas() {
  clearTimeout(marcasT);
  marcasT = setTimeout(() => {
    try {
      fs.mkdirSync(REG_DIR, { recursive: true });
      const porDia = {}; for (const m of marcas.values()) (porDia[m.date || dia(m.at)] ||= []).push(m);
      for (const [d, l] of Object.entries(porDia)) fs.writeFileSync(marcasArq(d), JSON.stringify(l.sort((a, b) => a.at - b.at), null, 1));
    } catch (e) { console.error('[MARCAS] não consegui salvar:', e.message); }
  }, 300);
}
function onMarca(ws, m) {
  if (m.type === 'mark' && m.m && m.m.id) { marcas.set(m.m.id, m.m); console.log(`[MARCA] ${m.m.cam} ${m.m.tc} ${m.m.name || ''}`); }
  else if (m.type === 'markUpd' && m.m && marcas.has(m.m.id)) marcas.set(m.m.id, { ...marcas.get(m.m.id), ...m.m });
  else if (m.type === 'markDel') for (const id of m.ids || [m.id]) marcas.delete(id);
  else return;
  salvarMarcas(); others(ws, m);
}

// ID de cada câmera (número dela na ATEM e na mesa de cor): vale para todos os aparelhos e fica guardado na ponte
const ids = cfg.ids && typeof cfg.ids === 'object' ? cfg.ids : {};
function onIds(ws, m) {
  for (const [nome, v] of Object.entries(m.ids || {})) {
    const id = Math.trunc(+v?.id) || 0; if (!nome || id < 0 || id > 99) continue;
    if (m.novos && ids[nome]) continue; // aparelho que acabou de abrir: só completa o que a ponte ainda não sabe
    if (id && m.novos && Object.values(ids).some((x) => x.id === id)) continue;
    if (id) for (const [o, x] of Object.entries(ids)) if (o !== nome && x.id === id) ids[o] = { ...x, id: 0 };
    ids[nome] = { id, seguir: !!v.seguir };
  }
  cfg.ids = ids; fs.writeFileSync(CFG, JSON.stringify(cfg, null, 2)); outras.tally(tally.connected ? tally.program : [], tally.connected ? tally.preview : [], ids);
  const s = JSON.stringify({ type: 'ids', ids }); for (const c of wss.clients) if (c.readyState === 1) c.send(s);
}

// Celulares presos nas câmeras servindo de luz de tally (tally.html). Ninguém mexe neles: a câmera de cada um
// é escolhida no computador, fica guardada aqui e volta sozinha quando o aparelho religa.
const tallys = cfg.tallys && typeof cfg.tallys === 'object' ? cfg.tallys : {}; // id do aparelho -> { nome, cam }
const tallyId = (v) => (/^t-[a-z0-9]{8,40}$/.test(v) ? v : ''), tallyCam = (v) => (Number.isInteger(+v) && +v > 0 && +v <= 9999 ? +v : 0);
const tallyWs = (id) => [...wss.clients].filter((c) => c.tallyId === id && c.readyState === 1);
const tallyLista = () => JSON.stringify({ type: 'tallys', l: Object.entries(tallys).map(([id, t]) => ({ id, ...t, on: tallyWs(id).length > 0 })) });
function tallyAvisa() { const s = tallyLista(); for (const c of wss.clients) if (c.readyState === 1 && !c.tallyId) c.send(s); }
function onTallyAparelho(ws, m) {
  const id = tallyId(m.id); if (!id) return;
  let salva = false;
  if (m.type === 'tallyOi') {
    ws.tallyId = id;
    if (!tallys[id]) { if (Object.keys(tallys).length >= 60) return; tallys[id] = { nome: String(m.nome || 'Celular').slice(0, 40), cam: tallyCam(m.cam) }; salva = true; }
  } else if (!tallys[id]) return;
  if (m.type === 'tallySet') { if (m.cam != null) tallys[id].cam = tallyCam(m.cam); if (m.nome) tallys[id].nome = String(m.nome).slice(0, 40); salva = true; }
  if (m.type === 'tallyDel') { if (tallyWs(id).length) return; delete tallys[id]; salva = true; }
  if (salva) { cfg.tallys = tallys; fs.writeFileSync(CFG, JSON.stringify(cfg, null, 2)); }
  if (tallys[id]) for (const c of tallyWs(id)) c.send(JSON.stringify(m.type === 'tallyPisca' ? { type: 'tallyPisca' } : { type: 'tallyEu', ...tallys[id] }));
  if (m.type !== 'tallyPisca') tallyAvisa();
}

// Câmeras compartilhadas: um aparelho (ex.: notebook com Bluetooth) publica as câmeras dele;
// os outros (ex.: celular) recebem a lista, o estado e mandam comandos de volta.
let lastCtx = null;
const shares = new Map(); // ws -> { cams: [...], state: { id: { chave: valor } } }
function remoteListFor(ws) {
  const cams = [];
  for (const [o, s] of shares) if (o !== ws) for (const c of s.cams) cams.push({ ...c, state: s.state[c.id] || {} });
  return JSON.stringify({ type: 'remote', cams });
}
function broadcastRemote() { for (const c of wss.clients) if (c.readyState === 1) c.send(remoteListFor(c)); }
function others(ws, msg) { const s = JSON.stringify(msg); for (const c of wss.clients) if (c !== ws && c.readyState === 1) c.send(s); }

function remoto(m) { for (const [o, s] of shares) if (s.cams.some((c) => c.id === String(m.id)) && o.readyState === 1) { o.send(JSON.stringify(m)); console.log(`[REMOTO] ${m.action} → ${m.id}`); } }

// Movimento de PTZ pedido por outro aparelho (relógio, celular): a câmera para quando quem pediu sai.
// O relógio repete o pedido a cada 300 ms (viva: 1); a repetição só renova o prazo, não vai de novo para a câmera,
// e sem ela por 0,9 s (Wi-Fi que sumiu sem avisar, página fechada) a ponte manda parar.
function soRenova(ws, m) {
  if (!/^(panTilt|zoomVel|focoVel)$/.test(m.action)) return false;
  const viva = m.viva; delete m.viva; ws.mov ||= new Map();
  const k = `${m.id}|${m.action}`, a = Array.isArray(m.args) ? m.args : [], antes = ws.mov.get(k);
  if (!a[0] && !a[1]) { ws.mov.delete(k); return false; }
  ws.mov.set(k, { id: m.id, action: m.action, s: a.join(), t: viva ? Date.now() : Infinity });
  return !!viva && antes?.s === a.join();
}
function paraMov(ws, ate = Infinity) { for (const [k, v] of ws.mov || []) if (ate === Infinity || v.t < ate) { ws.mov.delete(k); remoto({ type: 'rcmd', id: v.id, action: v.action, args: [0, 0] }); } }
setInterval(() => { for (const c of wss.clients) if (c.mov?.size) paraMov(c, Date.now() - 900); }, 150).unref();

// Celular que sumiu do Wi-Fi não avisa que saiu: sem resposta em até 20 s, a ponte solta as câmeras dele
setInterval(() => { for (const c of wss.clients) { if (c.vivo === false) { c.terminate(); continue; } c.vivo = false; c.ping(); } }, 10000).unref();

wss.on('connection', (ws, req) => {
  ws.vivo = true; ws.on('pong', () => { ws.vivo = true; });
  { const ip = String(req?.socket?.remoteAddress || '').replace(/^::ffff:/, ''), ua = String(req?.headers['user-agent'] || ''), ref = String(req?.headers.referer || ''); console.log(`[CONECTOU] ${ip} · ${/relogio/.test(ref + String(req?.url || '')) ? 'relógio' : /Mobile|Android|iPhone/.test(ua) ? 'celular' : 'navegador'} · ${shares.size} aparelho(s) compartilhando câmera`); }
  ws.send(JSON.stringify(tally));
  ws.send(remoteListFor(ws));
  if (lastCtx) ws.send(JSON.stringify(lastCtx));
  ws.send(JSON.stringify({ type: 'ids', ids })); ws.send(tallyLista());
  luts.entrou(ws);
  achar.entrou(ws);
  if (marcas.size) ws.send(JSON.stringify({ type: 'marks', list: [...marcas.values()] }));
  ws.on('close', () => { paraMov(ws); for (const z of zoomAtem.values()) if (z.ws === ws) z.t = 0; zoomParaAtem((z) => !z.t); outras.saiu(ws); if (shares.delete(ws)) broadcastRemote(); if (appMain === ws) appMain = null; if (ws.tallyId) tallyAvisa(); });
  ws.on('message', (raw) => {
    try {
      const m = JSON.parse(raw);
      if (m.type === 'oi') { ws.send('{"type":"oi"}'); return; } // tally.html confere se a ligação ainda está viva
      if (/^tally(Oi|Set|Del|Pisca)$/.test(m.type)) return onTallyAparelho(ws, m);
      if (m.type === 'appState') onAppState(ws, m);
      if (m.type === 'companionResult' && m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      if (/^marca(Abrir|Cmd|Fechar)$/.test(m.type)) outras.msg(ws, m);
      if (m.type === 'lut') luts.msg(ws, m);
      if (m.type === 'achar') achar.msg(ws, m);
      if (m.type === 'connect') connectAtem(String(m.ip || '').trim());
      if (m.type === 'recLog' && typeof m.csv === 'string') saveRecLog(m.csv, m.count);
      if (m.type === 'ccmd' && !zoomRenova(ws, m)) sendCameraControl(m, ws);
      if (m.type === 'ids') onIds(ws, m);
      if (m.type === 'share' && Array.isArray(m.cams)) {
        const old = shares.get(ws); let state = old?.state || {};
        // o mesmo celular religou (o Wi-Fi caiu sem avisar): a ligação velha perde as câmeras, para não aparecerem repetidas
        const meus = new Set(m.cams.map((c) => String(c.id)));
        for (const [o, s] of shares) if (o !== ws && s.cams.some((c) => meus.has(c.id))) { shares.delete(o); state = { ...s.state, ...state }; o.terminate(); }
        shares.set(ws, { cams: m.cams.map((c) => ({ id: String(c.id), name: String(c.name), label: String(c.label || ''), kind: String(c.kind || ''), model: c.model || '', outputs: c.outputs || [], ...(Array.isArray(c.caps) ? { caps: c.caps.map(String), marca: String(c.marca || '') } : {}) })), state });
        broadcastRemote();
      }
      if (m.type === 'upd' && shares.has(ws)) {
        const st = shares.get(ws).state; (st[m.id] = st[m.id] || {})[m.k] = m.v;
        others(ws, { type: 'rupd', id: m.id, k: m.k, v: m.v });
      }
      if (m.type === 'rcmd' && !soRenova(ws, m)) remoto(m);
      // avisos de outros programas (ex.: VMS Log terminou a descarga): vão para todos os aparelhos e o relógio
      if (m.type === 'aviso') { const av = { type: 'aviso', origem: String(m.origem || ''), titulo: String(m.titulo || ''), texto: String(m.texto || ''), ok: m.ok !== false, voz: String(m.voz || ''), t: Date.now() }; console.log(`[AVISO] ${av.origem}: ${av.titulo} ${av.texto}`); others(ws, av); }
      if (/^mark(Upd|Del)?$/.test(m.type)) onMarca(ws, m);
      if (m.type === 'ctx') { const add = Object.fromEntries(Object.entries(m).filter(([k, v]) => v != null && !((k === 'sheetUrl' || k === 'gsKey') && !v))); lastCtx = { ...(lastCtx || {}), ...add }; others(ws, lastCtx); }
    } catch {}
  });
});

// ---------- Stream Deck (Bitfocus Companion) ----------
// O Companion fala com a ponte por HTTP. A ponte repassa ao VMSLink aberto no navegador,
// que executa na câmera pelo caminho que já usa (Bluetooth, rede ou ATEM) e devolve o estado.
//   GET  /api/estado                         estado das câmeras, do tally e dos apps conectados
//   POST /api/comando  {cam, acao, valor, modo}   (também aceita GET /api/comando?cam=1&acao=record&valor=toggle)
let appState = null, appMain = null, appSeen = 0;
const pending = new Map();
let seq = 0;
function onAppState(ws, m) {
  ws.isApp = true;
  // Principal = o app com mais câmeras próprias (Bluetooth/rede/ATEM). Celular que só vê câmeras
  // compartilhadas ("Remoto") só vale quando não há outro; em empate fica o atual.
  const own = +m.own || 0, cur = appMain?.readyState === 1 ? +appState?.own || 0 : -1;
  if (ws === appMain || own > cur || (own === cur && !(appState?.cams?.length) && m.cams?.length)) { appMain = ws; appState = m; appSeen = Date.now(); }
}
function appClients() { return [...wss.clients].filter((c) => c.readyState === 1 && c.isApp); }
function estado() {
  const apps = appClients().length;
  return {
    ponte: 'VMSLink Ponte', apps, appOk: apps > 0 && !!appState && appMain?.readyState === 1,
    atem: { connected: tally.connected, model: tally.model, ip: tally.atemIp, program: tally.program, preview: tally.preview },
    project: appState?.project || '', selected: appState?.selected ?? 'all', cams: apps ? appState?.cams || [] : [], updated: appSeen,
  };
}
function sendRemote(cmd) {
  const target = appMain?.readyState === 1 ? appMain : appClients()[0];
  if (!target) return Promise.resolve({ ok: false, erro: 'O VMSLink não está aberto e ligado à ponte (abra http://localhost:' + PORT + ').' });
  const id = String(++seq);
  target.send(JSON.stringify({ type: 'companion', id, ...cmd }));
  return new Promise((resolve) => {
    pending.set(id, resolve);
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); resolve({ ok: true, aviso: 'sem resposta do app em 1,5 s' }); } }, 1500);
  });
}
function api(req, res) {
  const url = new URL(req.url, 'http://x');
  const out = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' }); res.end(JSON.stringify(obj)); };
  if (req.method === 'OPTIONS') return out(204, {});
  if (url.pathname === '/api/estado') return out(200, estado());
  if (url.pathname === '/api/marcas') { const d = url.searchParams.get('dia'); return out(200, { ok: true, marcas: [...marcas.values()].filter((m) => !d || m.date === d).sort((a, b) => a.at - b.at) }); }
  if (url.pathname === '/api/cortes') { const d = url.searchParams.get('dia') || dia(); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return out(400, { ok: false, error: 'dia inválido' }); return out(200, { ok: true, ...(d === dia() ? abreCortes(d) : (() => { try { return JSON.parse(fs.readFileSync(cortesArq(d), 'utf8')); } catch { return { dia: d, entradas: {}, cortes: [] }; } })()) }); }
  if (url.pathname === '/api/comando') {
    const run = (b) => {
      const cmd = { cam: b.cam ?? 'todas', acao: String(b.acao || b.action || ''), valor: b.valor ?? b.value, modo: b.modo || b.mode || '', tipo: b.tipo || '' };
      if (!cmd.acao) return out(400, { ok: false, erro: 'faltou "acao"' });
      console.log(`[COMPANION] ${cmd.acao} ${cmd.modo || ''} ${cmd.valor ?? ''} → câmera ${cmd.cam}`);
      sendRemote(cmd).then((r) => out(r.ok === false ? 409 : 200, { ok: r.ok !== false, ...(r.ok === false ? { erro: r.erro || r.msg || 'falhou' } : {}), ...(r.aviso ? { aviso: r.aviso } : {}) }));
    };
    if (req.method === 'GET') return run(Object.fromEntries(url.searchParams));
    let b = ''; req.on('data', (c) => { b += c; if (b.length > 1e5) req.destroy(); });
    req.on('end', () => { try { run(b ? JSON.parse(b) : {}); } catch { out(400, { ok: false, erro: 'JSON inválido' }); } });
    return;
  }
  out(404, { ok: false, erro: 'rota desconhecida' });
}

server.listen(PORT, () => {
  // no Android (app da ponte) a lista de interfaces pode ser negada: segue sem ela
  let nets = []; try { nets = Object.values(require('os').networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal); } catch (e) { console.log('  (não consegui listar os IPs deste aparelho; veja o IP no app)'); }
  console.log('VMSLink Ponte rodando.');
  console.log(`  Stream Deck (Companion): módulo VMSLink apontando para este computador, porta ${PORT}`);
  console.log(`  Neste computador: http://localhost:${PORT}  (Bluetooth + rede + ATEM)`);
  for (const n of nets) console.log(`  Outros aparelhos:  http://${n.address}:${PORT}  (rede + ATEM, sem Bluetooth)\n  Tally no celular:  http://${n.address}:${PORT}/tally.html\n  Relógio:           http://${n.address}:${PORT}/relogio.html   (teste: http://${n.address}:${PORT}/ping)`);
  if (cfg.atemIp) connectAtem(cfg.atemIp); else console.log('Informe o IP da ATEM no app (aba ATEM) ou rode: node ponte.js 192.168.10.240');
});
