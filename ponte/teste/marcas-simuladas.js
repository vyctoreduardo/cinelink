// Câmeras de mentira para testar ponte/marcas sem ter o aparelho. Cada uma fala o protocolo da marca e guarda o próprio estado.
// Uso sozinho (abre todas e mostra os endereços):  node ponte/teste/marcas-simuladas.js
const http = require('http'), net = require('net'), dgram = require('dgram'), crypto = require('crypto');
const { WebSocketServer } = require('ws');
const abre = (s, porta = 0) => new Promise((ok) => s.listen(porta, '127.0.0.1', () => ok(s.address().port)));
const tc = () => new Date().toISOString().slice(11, 19) + ':' + String(Math.floor((Date.now() % 1000) / 1000 * 24)).padStart(2, '0');

async function red() {
  const e = { ISO: 800, COLOR_TEMPERATURE: 5600, TINT: 0, EXPOSURE_ANGLE: 180000, APERTURE: 28, SENSOR_FRAME_RATE: 24000, RECORD_STATE: 0, cdl: null }, div = { EXPOSURE_ANGLE: 1000, APERTURE: 10, SENSOR_FRAME_RATE: 1000, TINT: 1000 };
  const listas = { ISO: [250, 400, 800, 1600, 3200].map((n) => ({ num: n, str: String(n) })), APERTURE: [20, 28, 40, 56, 80].map((n) => ({ num: n, str: 'f/' + (n / 10).toFixed(1) })) };
  const s = http.createServer(), w = new WebSocketServer({ server: s }), porta = await abre(s), todos = (m) => w.clients.forEach((c) => c.send(JSON.stringify(m)));
  const cur = (id) => (id === 'TIMECODE' ? { type: 'rcp_cur_str', id, cur: { val: tc() }, display: { str: tc() } } : id === 'CDL_1' ? { type: 'rcp_cur_cdl', id, slope: { r: 1000, g: 1000, b: 1000 }, offset: { r: 0, g: 0, b: 0 }, power: { r: 1000, g: 1000, b: 1000 }, saturation: 1000 } : { type: 'rcp_cur_int', id, cur: { val: e[id] }, edit_info: { min: id === 'TINT' ? -100000 : 0, max: 9999999, divider: div[id] || 1, step: 1, digits: 0 } });
  w.on('connection', (c) => c.on('message', (d) => {
    const m = JSON.parse(d), r = (x) => c.send(JSON.stringify(x));
    if (m.type === 'rcp_config') r({ type: 'rcp_config', rcp_version: '2.0' }); if (m.type === 'rcp_get_parameters') r({ type: 'rcp_cur_parameters', parameters: [...Object.keys(e).filter((k) => k !== 'cdl'), 'TIMECODE', 'CDL_1'] });
    if (m.type === 'rcp_get_types') r({ type: 'rcp_cur_types', record: { SET_RECORD_STATE_START: 1, SET_RECORD_STATE_STOP: 0, RECORD_STATE_RECORDING: 1 } });
    if (m.type === 'rcp_get') r(cur(m.id)); if (m.type === 'rcp_get_list' && listas[m.id]) r({ type: 'rcp_cur_list', id: m.id, list: { cur: 0, data: listas[m.id] } });
    if (m.type === 'rcp_set') { if (m.id === 'CDL_1') e.cdl = m; else { e[m.id] = m.value; todos(cur(m.id)); } }
  }));
  const t = setInterval(() => todos(cur('TIMECODE')), 100); return { marca: 'red', porta, e, corta: () => w.clients.forEach((c) => c.terminate()), fecha: () => { clearInterval(t); w.clients.forEach((c) => c.terminate()); s.close(); } };
}

async function zcam() {
  const k = {
    iso: { type: 1, value: '800', opts: ['Auto', '400', '500', '800', '1600', '3200'] }, iris: { type: 1, value: '2.8', opts: ['2', '2.8', '4', '5.6'] }, wb: { type: 1, value: 'Auto', opts: ['Auto', 'Manual', 'Expert'] }, mwb: { type: 2, value: 5600, min: 2300, max: 7500, step: 100 }, tint: { type: 2, value: 0, min: -100, max: 100, step: 1 },
    sht_operation: { type: 1, value: 'Angle', opts: ['Speed', 'Angle'] }, shutter_angle: { type: 1, value: '180', opts: ['Auto', '45', '90', '180', '360'] }, shutter_time: { type: 1, value: 'Auto', opts: ['Auto', '1/25', '1/50', '1/100'] }, saturation: { type: 2, value: 50, min: 0, max: 100, step: 1 }, contrast: { type: 2, value: 50, min: 0, max: 100, step: 1 }, mwb_r_offset: { type: 2, value: 0, min: -100, max: 100, step: 1 }, mwb_b_offset: { type: 2, value: 0, min: -100, max: 100, step: 1 }, project_fps: { type: 1, value: '23.98', opts: ['23.98'] },
  }, e = { k, rec: false, lente: '', pt: '' };
  const s = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'), p = u.searchParams, out = (o) => r.end(JSON.stringify(o)), ok = (msg = '') => out({ code: 0, desc: '', msg });
    if (u.pathname === '/info') return out({ model: 'E2-F6', number: '1', sw: '1.0', sn: '329A0010009' }); if (u.pathname === '/ctrl/session') return ok(); if (u.pathname === '/ctrl/tc') return ok(tc());
    if (u.pathname === '/ctrl/rec') { if (p.get('action') === 'start') e.rec = true; if (p.get('action') === 'stop') e.rec = false; return ok(p.get('action') === 'remain' ? '95' : ''); } if (u.pathname === '/ctrl/mode') return ok(e.rec ? 'rec_ing' : 'rec');
    if (u.pathname === '/ctrl/get') return k[p.get('k')] ? out({ code: 0, desc: 'string', key: p.get('k'), ro: 0, ...k[p.get('k')] }) : out({ code: -1 });
    if (u.pathname === '/ctrl/set') { const [[a, v]] = [...p]; if (!k[a] || (k[a].opts && !k[a].opts.includes(v)) || (k[a].min != null && (+v < k[a].min || +v > k[a].max))) return out({ code: -1 }); k[a].value = k[a].min != null ? +v : v; return ok(); }
    if (u.pathname === '/ctrl/lens') { e.lente = p.get('action'); return ok(); } if (u.pathname === '/ctrl/pt') return out({ code: -1 }); r.statusCode = 404; r.end();
  }); const porta = await abre(s); return { marca: 'zcam', porta, e, fecha: () => { s.closeAllConnections?.(); s.close(); } };
}

async function canon() {
  const a = { iso: { value: '800', ability: ['auto', '400', '800', '1600'] }, av: { value: 'f2.8', ability: ['f2.0', 'f2.8', 'f4.0', 'f5.6'] }, tv: { value: '1/50', ability: ['1/25', '1/50', '1/100'] }, wb: { value: 'auto', ability: ['auto', 'daylight', 'colortemp'] }, colortemperature: { value: 5200, ability: { min: 2500, max: 10000, step: 100 } } }, e = { a, rec: false, foco: [], semSenha: 0 };
  const lista = [['GET', 'deviceinformation'], ['GET', 'devicestatus/battery'], ['GET', 'shooting/settings'], ...Object.keys(a).map((k) => ['PUT', 'shooting/settings/' + k]), ['POST', 'shooting/control/recbutton'], ['POST', 'shooting/control/af'], ['POST', 'shooting/control/drivefocus'], ['GET', 'event/polling']];
  const nonce = 'abc123', md5 = (x) => crypto.createHash('md5').update(x).digest('hex'); let muda = {};
  const s = http.createServer((q, r) => { let b = ''; q.on('data', (d) => { b += d; }).on('end', () => {
    const c = (k) => (new RegExp('[ ,]' + k + '="?([^",]+)').exec(q.headers.authorization || '') || [])[1], certo = md5(`${md5('vms:CameraControlApi:1234')}:${nonce}:${c('nc')}:${c('cnonce')}:auth:${md5(`${q.method}:${q.url}`)}`);
    if (c('response') !== certo) { e.semSenha++; r.writeHead(401, { 'WWW-Authenticate': `Digest realm="CameraControlApi", nonce="${nonce}", algorithm=MD5, qop="auth"` }); return r.end(); }
    const out = (o) => { r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify(o)); }, p = q.url.replace(/\?.*/, ''), j = b ? JSON.parse(b) : {}; if (p === '/ccapi/') return out({ ver100: lista.map(([m, x]) => ({ path: '/ccapi/ver100/' + x, [m.toLowerCase()]: true })) });
    const k = p.replace('/ccapi/ver100/', ''); if (k === 'deviceinformation') return out({ productname: 'Canon EOS R5 Mark II', serialnumber: '012345678901' }); if (k === 'devicestatus/battery') return out({ level: 'half' }); if (k === 'shooting/settings') return out(a);
    if (k.startsWith('shooting/settings/')) { const n = k.split('/')[2], x = a[n]; if (Array.isArray(x.ability) ? !x.ability.includes(j.value) : j.value < x.ability.min) { r.statusCode = 400; return r.end('{"message":"Invalid parameter"}'); } x.value = j.value; muda[n] = x; return out({ value: j.value }); }
    if (k.endsWith('recbutton')) { e.rec = j.action === 'start'; return out({}); } if (k.endsWith('drivefocus')) { e.foco.push(j.value); return out({}); } if (k === 'event/polling') { const x = muda; muda = {}; return out(x); } r.statusCode = 404; r.end();
  }); }); const porta = await abre(s); return { marca: 'canon', porta, e, acesso: { usuario: 'vms', senha: '1234' }, fecha: () => { s.closeAllConnections?.(); s.close(); } };
}

// A simulada segue as regras do protocolo: valor fora da lista é recusado, íris/ganho/obturador só mudam em exposição manual, foco perto/longe só em foco manual.
async function canonxc(modelo = 'CR-N500') {
  const i = { 's.hardware': modelo, 'c.1.pan': '0', 'c.1.tilt': '0', 'c.1.shooting': 'fullauto', 'c.1.shooting.list': 'fullauto,manual', 'c.1.exp': 'auto', 'c.1.exp.list': 'auto,manual', 'c.1.me.diaphragm.mode': 'auto', 'c.1.me.diaphragm': '280', 'c.1.me.diaphragm.list': '180,200,280,400,560,1100', 'c.1.me.gain.mode': 'auto', 'c.1.me.gain': '60', 'c.1.me.gain.list': '0,30,60,90,330', 'c.1.me.shutter.mode': 'auto', 'c.1.me.shutter.mode.list': 'auto,speed', 'c.1.me.shutter': '60', 'c.1.me.shutter.list': '30,60,120,250', 'c.1.ae.brightness': '0', 'c.1.ae.brightness.list': '-8,-4,0,4,8', 'c.1.wb': 'auto', 'c.1.wb.list': 'auto,wb_a,wb_b,daylight,tungsten,kelvin', 'c.1.wb.kelvin': '5600', 'c.1.wb.kelvin.list': '2990,3030,3200,4310,5600', 'c.1.wb.shift.rgain': '0', 'c.1.wb.shift.bgain': '0', 'c.1.blacklevel': '0', 'c.1.nd.filter': '0', 'c.1.zoom': '6340', 'c.1.zoom.min': '340', 'c.1.zoom.max': '6340', 'c.1.focus': 'auto', 'c.1.focus.speed': '1', 'c.1.focus.detect': 'off', 'c.1.focus.detect.list': 'off,faceonly,facecatch', 'c.1.gamma': 'normal1', 'c.1.gamma.list': 'normal1,wide_dr,hlg', 'c.1.ac': '10', 'c.1.ac.min': '-10', 'c.1.ac.max': '50', 'f.tally': 'off', 'f.tally.mode': 'program', p: '0', 'p.count': '100' }, e = { i, foco: 'stop', zoom: 'stop', presets: {}, recusas: [] };
  if (modelo === 'CR-N700') Object.assign(i, { 'f.rec.status': 'idle' }); if (modelo === 'CR-N300') Object.assign(i, { 'c.1.nd.mode': 'assist', 'c.1.nd.mode.list': 'assist,fixed' });
  const muda = (k, v) => {
    const me = /^c\.1\.me\.(diaphragm|gain|shutter)(\.mode)?$/.exec(k), l = i[k + '.list'];
    if (me && (i['c.1.shooting'] !== 'manual' || i['c.1.exp'] !== 'manual')) return false; if (me && !me[2] && i[k + '.mode'] === 'auto') return false; if (k === 'c.1.exp' && i['c.1.shooting'] !== 'manual') return false;
    if (k === 'c.1.focus.action') { if (i['c.1.focus'] !== 'manual') return false; e.foco = v; return true; } if (k === 'c.1.nd.filter') return !i['c.1.nd.mode'] && ['0', '400', '1600', '6400'].includes(v) && !!(i[k] = v); if (k === 'c.1.focus') return ['auto', 'manual'].includes(v) && !!(i[k] = v);
    if (k === 'c.1.zoom' && isNaN(v)) { e.zoom = v; return true; } if (k === 'f.rec') { if (!i['f.rec.status']) return false; i['f.rec.status'] = v === 'on' ? 'rec' : 'idle'; return true; }
    if (/\.speed\.dir$/.test(k)) { i[k] = v; return true; } if (i[k] === undefined || (l && !l.split(',').includes(v))) return false; i[k] = v; return true;
  };
  const s = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); r.setHeader('livescope-status', '0'); if (u.pathname.endsWith('info.cgi')) return r.end(Object.entries(i).filter(([k]) => !u.searchParams.get('item') || k.startsWith(u.searchParams.get('item'))).map(([k, v]) => `${k}${/list|hardware/.test(k) ? ':' : '='}=${v}`).join('\n')); if (u.pathname.endsWith('preset/set')) { e.presets[u.searchParams.get('p')] = Object.fromEntries(u.searchParams); return r.end(); } for (const [k, v] of u.searchParams) if (!muda(k, v)) { r.setHeader('livescope-status', '301'); e.recusas.push(`${k}=${v}`); } r.end(); });
  const porta = await abre(s); return { marca: 'canonxc', porta, e, fecha: () => { s.closeAllConnections?.(); s.close(); } };
}

// PTP/IP: base das duas simuladas (Sony e Nikon)
async function ptpip(op) {
  const socks = new Set(), s = net.createServer((c) => {
    socks.add(c); c.on('close', () => socks.delete(c)); c.on('error', () => {}); let buf = Buffer.alloc(0), dado = null; const pk = (t, b = Buffer.alloc(0)) => { const h = Buffer.alloc(8); h.writeUInt32LE(b.length + 8, 0); h.writeUInt32LE(t, 4); c.write(Buffer.concat([h, b])); }, u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; };
    const resp = (tid, r) => { if (r.dados) { const h = Buffer.alloc(12); h.writeUInt32LE(tid, 0); h.writeUInt32LE(r.dados.length, 4); pk(9, h); const m = r.dados.length >> 1; pk(10, Buffer.concat([u32(tid), r.dados.subarray(0, m)])); pk(12, Buffer.concat([u32(tid), r.dados.subarray(m)])); } const b = Buffer.alloc(6); b.writeUInt16LE(r.codigo || 0x2001, 0); b.writeUInt32LE(tid, 2); pk(7, b); };
    c.on('data', (d) => { buf = Buffer.concat([buf, d]); while (buf.length >= 8 && buf.length >= buf.readUInt32LE(0)) {
      const n = buf.readUInt32LE(0), t = buf.readUInt32LE(4), p = Buffer.from(buf.subarray(8, n)); buf = buf.subarray(n); if (t === 1) pk(2, Buffer.concat([u32(7), Buffer.alloc(16), Buffer.from('CAM\0', 'utf16le'), u32(0x10000)])); if (t === 3) pk(4);
      if (t === 6) { const o = { codigo: p.readUInt16LE(4), tid: p.readUInt32LE(6), par: [] }; for (let i = 10; i < p.length; i += 4) o.par.push(p.readUInt32LE(i)); if (p.readUInt32LE(0) === 2) dado = o; else resp(o.tid, op(o.codigo, o.par)); } if (t === 12 && dado) { const o = dado; dado = null; resp(o.tid, op(o.codigo, o.par, p.subarray(4))); }
    } });
  }); const porta = await abre(s); return { porta, corta: () => socks.forEach((x) => x.destroy()), fecha: () => { socks.forEach((x) => x.destroy()); s.close(); } };
}
const pstr = (x) => Buffer.concat([Buffer.from([x.length + 1]), Buffer.from(x + '\0', 'utf16le')]), info = (modelo, serie) => Buffer.concat([Buffer.alloc(8), pstr('x'), Buffer.alloc(2), Buffer.alloc(20), pstr('Marca'), pstr(modelo), pstr('1.0'), pstr(serie)]);
const val = (t, v) => { const b = Buffer.alloc({ 2: 1, 4: 2, 6: 4 }[t]); b.writeUIntLE(v, 0, b.length); return b; };
async function sony(antiga = false) {
  const P = { 0x5007: [4, 280, [200, 280, 400, 560]], 0x5005: [4, 2, [2, 4, 0x8012]], 0xd20f: [4, 5500, null, [2500, 9900, 100]], 0xd20d: [6, 65536 + 50, [65536 + 25, 65536 + 50, 65536 + 100]], 0xd21e: [6, 800, [0xffffff, 640, 800, 1600, 12800]], 0xd21d: [2, 0, null] }, e = { P, zoom: 0, foco: [], rec: () => P[0xd21d][1] === 1 };
  const s = await ptpip((c, par, d) => {
    if (c === 0x1001) return { dados: info('ILME-FX30', '000000000000000004321') };
    if (c === 0x9209) { const n = Buffer.alloc(8); n.writeUInt32LE(Object.keys(P).length); return { dados: Buffer.concat([n, ...Object.entries(P).map(([k, [t, v, l, f]]) => { const h = Buffer.alloc(6); h.writeUInt16LE(+k, 0); h.writeUInt16LE(t, 2); h[4] = 1; h[5] = +k === 0xd21d ? 2 : 1; const cnt = Buffer.alloc(2); cnt.writeUInt16LE(l?.length || 0); const lb = l ? Buffer.concat([cnt, ...l.map((x) => val(t, x))]) : null; return Buffer.concat([h, val(t, v), val(t, v), Buffer.from([l ? 2 : f ? 1 : 0]), ...(l ? [lb, lb] : f ? f.map((x) => val(t, x)) : [])]); })]) }; }
    if (c === 0x9205) { const p = P[par[0]]; if (!p) return { codigo: 0x200a }; const v = d.readUIntLE(0, d.length); if (p[2] && !p[2].includes(v)) return { codigo: 0x201c }; if (par[0] === 0xd20f && P[0x5005][1] !== 0x8012) return { codigo: 0x2005 }; p[1] = v; }
    if (c === 0x9207) { if (par[0] === 0xd2c8) { const v = d.readUInt16LE(0), r = P[0xd21d]; if (antiga) { if (v === 1) { if (e.ap) r[1] = r[1] ? 0 : 1; e.ap = false; } else e.ap = true; } else r[1] = v === 2 ? 1 : 0; } if (par[0] === 0xd2dd) e.zoom = d.readInt8(0); if (par[0] === 0xd2d1) e.foco.push(d.readInt16LE(0)); } return {};
  }); return { marca: 'sony', e, ...s };
}
async function nikon() {
  const P = { 0xd1a8: [6, 65536 + 50, [65536 + 25, 65536 + 50, 65536 + 125]], 0xd1a9: [4, 280, [280, 400, 560]], 0xd1aa: [6, 800, [800, 1600, 6400]] }, e = { P, rec: false, vivo: false };
  const s = await ptpip((c, par, d) => {
    if (c === 0x1001) return { dados: info('NIKON ZR', '9988776') }; if (c === 0x9201) e.vivo = true; if (c === 0x920a) { if (!e.vivo) return { codigo: 0xa004 }; e.rec = true; } if (c === 0x920b) e.rec = false;
    if (c === 0x1014) { const p = P[par[0]]; if (!p) return { codigo: 0x200a }; const h = Buffer.alloc(5), n = Buffer.alloc(3); h.writeUInt16LE(par[0], 0); h.writeUInt16LE(p[0], 2); h[4] = 1; n[0] = 2; n.writeUInt16LE(p[2].length, 1); return { dados: Buffer.concat([h, val(p[0], p[1]), val(p[0], p[1]), n, ...p[2].map((x) => val(p[0], x))]) }; }
    if (c === 0x1016 && P[par[0]]) P[par[0]][1] = d.readUIntLE(0, d.length); return {};
  }); return { marca: 'nikon', e, ...s };
}

async function lumix() {
  const e = { rec: false, iso: '800', focal: '768/256', shtrspeed: '1451/256', pedidos: 0, foco: [] };
  const s = http.createServer((q, r) => { const p = new URL(q.url, 'http://x').searchParams, ok = () => r.end('<?xml version="1.0"?><camrply><result>ok</result></camrply>'), m = p.get('mode'), v = p.get('value');
    if (m === 'accctrl') return r.end(++e.pedidos < 3 ? 'ok_under_research_no_msg' : 'ok,DC-S5M2,remote,encrypted'); if (m === 'getstate') return r.end(`<camrply><result>ok</result><state><batt>3/4</batt><rec>${e.rec ? 'on' : 'off'}</rec><video_remaincapacity>5400</video_remaincapacity></state></camrply>`);
    if (m === 'getsetting') return r.end(`<camrply><result>ok</result><settingvalue ${p.get('type')}="${e[p.get('type')]}"></settingvalue></camrply>`); if (m === 'setsetting') { e[p.get('type')] = v; return ok(); } if (m === 'camcmd') { if (/video_rec/.test(v)) e.rec = v === 'video_recstart'; return ok(); } if (m === 'camctrl') e.foco.push(v); return ok(); });
  const porta = await abre(s); return { marca: 'lumix', porta, e, fecha: () => { s.closeAllConnections?.(); s.close(); } };
}

async function visca(modo = 'udp') {
  const e = { cmds: [], zoom: 0, iris: 14, ganho: 1, tally: false, pt: '', foco: 2 }, trata = (b, manda) => {
    if (b[1] === 9) { const h = b.subarray(2, -1).toString('hex'), n4 = (v) => [v >> 12, (v >> 8) & 15, (v >> 4) & 15, v & 15]; const r = { '0002': [0, 0x20, 0, 0x11, 1, 0, 2], '0438': [e.foco], '0447': n4(e.zoom), '0448': n4(0x5000), '044b': [0, 0, e.iris >> 4, e.iris & 15], '044c': [0, 0, 0, e.ganho], '044a': [0, 0, 0, 6] }[h]; return manda(Buffer.from(r ? [0x90, 0x50, ...r, 0xff] : [0x90, 0x60, 2, 0xff])); }
    const h = b.subarray(2, -1).toString('hex'); e.cmds.push(h); if (h.startsWith('0601')) e.pt = h; if (h.startsWith('0438')) e.foco = b[4]; if (h.startsWith('0447')) e.zoom = [...b.subarray(4, 8)].reduce((a, x) => a * 16 + x, 0); if (h.startsWith('044b')) e.iris = b[6] * 16 + b[7]; if (h.startsWith('044c')) e.ganho = b[7]; if (h.startsWith('7e010a')) e.tally = b[6] === 2; manda(Buffer.from([0x90, 0x41, 0xff])); manda(Buffer.from([0x90, 0x51, 0xff]));
  };
  if (modo === 'tcp') { const l = new Set(), s = net.createServer((c) => { l.add(c); c.on('error', () => {}); c.on('data', (d) => { let i = 0; for (let j = 0; j < d.length; j++) if (d[j] === 255) { trata(d.subarray(i, j + 1), (x) => c.write(x)); i = j + 1; } }); }), porta = await abre(s); return { marca: 'visca', porta, e, fecha: () => { l.forEach((c) => c.destroy()); s.close(); } }; }
  const s = dgram.createSocket('udp4'), porta = await new Promise((ok) => s.bind(modo === 'sony' ? 52381 : 0, '127.0.0.1', () => ok(s.address().port)));
  s.on('message', (d, r) => { if (modo !== 'sony') return trata(d, (x) => s.send(x, r.port, r.address)); if (d.readUInt16BE(0) === 0x200) return; trata(d.subarray(8), (x) => { const h = Buffer.alloc(8); h.writeUInt16BE(0x111, 0); h.writeUInt16BE(x.length, 2); d.copy(h, 4, 4, 8); s.send(Buffer.concat([h, x]), r.port, r.address); }); });
  return { marca: 'visca', porta, e, fecha: () => s.close() };
}

async function panasonic() {
  const e = { cmds: [], z: 'AAA', k: 5600, g: 8, rec: false, tally: false };
  const s = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); if (u.pathname.endsWith('get_state')) return r.end(`rec: ${e.rec ? 'on' : 'off'}`); if (u.pathname.endsWith('sdctrl')) { e.rec = u.searchParams.get('save') === 'start'; return r.end('ok'); }
    const c = u.searchParams.get('cmd'); if (!c) { r.statusCode = 404; return r.end(); } e.cmds.push(c); if (c.startsWith('#')) { const x = c.slice(1); if (x === 'APC') return r.end('aPC80008000'); if (x === 'S') return r.end('s00'); if (x === 'GZ') return r.end('gz' + e.z); if (x === 'GF') return r.end('gf800'); if (x.startsWith('AXZ')) e.z = x.slice(3); if (x.startsWith('DA')) e.tally = x === 'DA1'; return r.end(x); }
    if (c === 'QID') return r.end('OID:AW-UE150'); if (c === 'QSI:20') return r.end(`OSI:20:${e.k.toString(16).toUpperCase().padStart(5, '0')}:0`); if (c === 'QFT') return r.end('OFT:0'); if (c === 'QSG:39') return r.end('OSG:39:800'); if (c === 'QSJ:0F') return r.end('OSJ:0F:800'); if (c === 'QGU') return r.end('OGU:' + e.g.toString(16).padStart(2, '0')); if (c === 'QIF') return r.end('OIF:1C'); if (c.startsWith('OSI:20')) e.k = parseInt(c.split(':')[2], 16); if (c.startsWith('OGU:')) e.g = parseInt(c.slice(4), 16); if (c.startsWith('Q')) return r.end('ER1:' + c); r.end(c); });
  const porta = await abre(s); return { marca: 'panasonic', porta, e, fecha: () => { s.closeAllConnections?.(); s.close(); } };
}
module.exports = { red, zcam, canon, canonxc, sony, nikon, lumix, visca, panasonic };
if (require.main === module) (async () => { console.log('Câmeras simuladas. No VMSLink aberto pela ponte: + Câmera, Outras marcas, e o endereço abaixo.'); for (const f of Object.values(module.exports)) { const c = await f(); console.log(`  ${c.marca.padEnd(10)} 127.0.0.1:${c.porta}${c.acesso ? `  (usuário ${c.acesso.usuario}, senha ${c.acesso.senha})` : ''}`); } })();
