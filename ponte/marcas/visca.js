// PTZ por VISCA na rede: Sony SRG/BRC/FR7, BirdDog, PTZOptics, AVer, Lumens, NewTek, Marshall, Z CAM, Avonic, Minrray e muitas outras.
// Três jeitos de ligar, testados nesta ordem: UDP 52381 (padrão Sony, com cabeçalho), UDP 1259 e TCP 5678 (VISCA puro).
// As tabelas de íris, ganho e obturador são as da Sony; em outra marca o valor real pode ficar um pouco diferente do número mostrado.
const dgram = require('dgram'), net = require('net');
const { Marca, espera, limita, maisPertoLog } = require('./base');
const IRIS = { 5: 14, 6: 11, 7: 9.6, 8: 8, 9: 6.8, 10: 5.6, 11: 4.8, 12: 4, 13: 3.4, 14: 2.8, 15: 2.4, 16: 2, 17: 1.6 }, TV = { 5: 30, 6: 60, 7: 90, 8: 100, 9: 125, 10: 180, 11: 250, 12: 350, 13: 500, 14: 725, 15: 1000, 16: 1500, 17: 2000, 18: 3000, 19: 4000, 20: 6000, 21: 10000 };
const nib = (v, n) => Array.from({ length: n }, (_, i) => (v >> (4 * (n - 1 - i))) & 15), junta = (b) => [...b].reduce((a, x) => a * 16 + (x & 15), 0);
const achaChave = (t, v) => +Object.entries(t).reduce((m, e) => (Math.abs(Math.log(e[1] / v)) < Math.abs(Math.log(m[1] / v)) ? e : m))[0];

class Visca extends Marca {
  async conectar() {
    this.intervalo = 45; const modos = this.porta ? [[this.porta === 52381 ? 'sony' : this.porta === 5678 ? 'tcp' : 'udp', this.porta], ...(this.porta !== 5678 && this.porta !== 52381 ? [['tcp', this.porta]] : [])] : [['sony', 52381], ['udp', 1259], ['tcp', 5678]]; let ver;
    for (const [m, p] of modos) { try { await this.liga(m, p); ver = await this.pergunta([0x00, 0x02]); break; } catch { this.solta(); } }
    if (!ver) throw new Error('nenhuma PTZ respondeu ao VISCA (testei UDP 52381, UDP 1259 e TCP 5678). Ligue o "VISCA over IP" no menu da câmera');
    const f = (ver[2] << 8) | ver[3], mod = (ver[4] << 8) | ver[5]; this.batiza('PTZ', f === 1 ? 'Sony ' + mod.toString(16).padStart(4, '0') : 'VISCA');
    this.acoes = ['panTilt', 'posInicial', 'presetIr', 'presetSalvar', 'zoom', 'zoomVel', 'focus', 'focoVel', 'autoFocus', 'focoManual', 'focoUmaVez', 'iris', 'fstop', 'gainDb', 'shutterSpeed', 'wb', 'autoWB', 'gain'];
    this.faixas = { fstop: Object.values(IRIS), shutterSpeed: Object.values(TV), wb: [3200, 5600] }; this.aprox = true;
    let i = 0; const giro = [[0x38, (b) => this.emit('focoModo', b[2] === 3 ? 'manual' : 'auto')], [0x47, (b) => this.emit('zoom', limita(junta(b.subarray(2, 6)) / 0x4000, 0, 1))], [0x48, (b) => this.emit('focus', limita((0xf000 - junta(b.subarray(2, 6))) / 0xe000, 0, 1))], [0x4b, (b) => { const v = junta(b.subarray(4, 6)); if (IRIS[v]) this.emit('fstop', IRIS[v]); }], [0x4a, (b) => { const v = junta(b.subarray(4, 6)); if (TV[v]) this.emit('shutter', '1/' + TV[v]); }], [0x4c, (b) => this.emit('gainDb', (junta(b.subarray(4, 6)) - 1) * 3)]];
    let semResp = 0; this.cada(350, async () => { const [c, fn] = giro[i++ % giro.length]; try { const b = await this.pergunta([0x04, c]); semResp = 0; this.vivo(); if (b.length >= (c === 0x38 ? 3 : 6)) fn(b); } catch (e) { if (!e.recusa && ++semResp > 8) throw e; if (e.recusa) this.vivo(); } });
  }
  liga(modo, porta) {
    this.modo = modo; this.seq = 0; this.espera = null; const rx = (b) => { let r = b; if (modo === 'sony') { if (b.length < 9 || b[0] !== 1) return; r = b.subarray(8); } let i = 0; for (let j = 0; j < r.length; j++) if (r[j] === 0xff) { this.chegou(r.subarray(i, j + 1)); i = j + 1; } };
    if (modo === 'tcp') return new Promise((ok, no) => { const s = this.tcp = net.connect({ host: this.ip, port: porta }); s.setTimeout(2000, () => { if (s.connecting) s.destroy(new Error('sem resposta')); }); s.on('connect', () => { s.setNoDelay(true); this.manda = (b) => s.write(b); ok(); }); s.on('data', rx); s.on('error', no); s.on('close', () => { if (this.tcp === s && this.acoes.length) this.caiu('a PTZ fechou a conexão'); }); });
    const u = this.udp = dgram.createSocket('udp4'); u.on('error', () => {}); u.on('message', (b, r) => { if (r.address === this.ip || !net.isIP(this.ip)) rx(b); });
    this.manda = (b, tipo = 0x0100) => { if (modo !== 'sony') return u.send(b, porta, this.ip); const h = Buffer.alloc(8); h.writeUInt16BE(tipo, 0); h.writeUInt16BE(b.length, 2); h.writeUInt32BE(this.seq++ >>> 0, 4); u.send(Buffer.concat([h, b]), porta, this.ip); };
    if (modo === 'sony') { this.manda(Buffer.from([1]), 0x0200); this.seq = 0; return espera(120); } // zera o contador de mensagens da câmera
    return Promise.resolve();
  }
  solta() { try { this.udp?.close(); } catch {} const t = this.tcp; this.udp = this.tcp = null; t?.destroy(); }
  desligar() { try { this.cmd([0x06, 0x01, 1, 1, 3, 3]); this.cmd([0x04, 0x07, 0]); } catch {} setTimeout(() => this.solta(), 100); }
  chegou(b) { const e = this.espera; if (!e) return; const t = b[1] & 0xf0; if (t === 0x50 && b.length > 3) { this.espera = null; e.ok(Buffer.from(b.subarray(0, -1))); } else if (t === 0x60) { this.espera = null; e.no(Object.assign(new Error('comando recusado'), { recusa: true })); } }
  pergunta(p) { return new Promise((ok, no) => { const t = setTimeout(() => { if (this.espera === e) this.espera = null; no(new Error('sem resposta')); }, 700), e = { ok: (v) => { clearTimeout(t); ok(v); }, no: (x) => { clearTimeout(t); no(x); } }; this.espera = e; this.manda(Buffer.from([0x81, 0x09, ...p, 0xff]), 0x0110); }); }
  cmd(p) { this.manda(Buffer.from([0x81, 0x01, ...p, 0xff])); }
  async manual() { if (this.man) return; this.man = true; this.cmd([0x04, 0x39, 0x03]); await espera(80); }
  tally(pgm, pvw) { this.cmd([0x7e, 0x01, 0x0a, 0x00, pgm ? 2 : 3]); this.cmd([0x7e, 0x04, 0x1a, 0x00, pvw && !pgm ? 2 : 3]); }
  async executar(a, x) {
    const sete = (f) => Math.round(limita(Math.abs(f), 0, 1) * 7);
    switch (a) {
      case 'panTilt': return this.cmd([0x06, 0x01, Math.max(1, Math.round(Math.abs(x[0]) * 24)), Math.max(1, Math.round(Math.abs(x[1]) * 20)), !x[0] ? 3 : x[0] > 0 ? 2 : 1, !x[1] ? 3 : x[1] > 0 ? 1 : 2]);
      case 'posInicial': return this.cmd([0x06, 0x04]); case 'presetIr': return this.cmd([0x04, 0x3f, 0x02, limita(x[0], 0, 127)]); case 'presetSalvar': return this.cmd([0x04, 0x3f, 0x01, limita(x[0], 0, 127)]);
      case 'zoom': this.cmd([0x04, 0x47, ...nib(Math.round(limita(x[0], 0, 1) * 0x4000), 4)]); return this.emit('zoom', x[0]); case 'zoomVel': return this.cmd([0x04, 0x07, !x[0] ? 0 : (x[0] > 0 ? 0x20 : 0x30) + sete(x[0])]);
      case 'focus': this.cmd([0x04, 0x38, 0x03]); this.cmd([0x04, 0x48, ...nib(Math.round(0xf000 - limita(x[0], 0, 1) * 0xe000), 4)]); return this.emit('focus', x[0]);
      case 'focoVel': if (x[0]) this.cmd([0x04, 0x38, 0x03]); return this.cmd([0x04, 0x08, !x[0] ? 0 : (x[0] > 0 ? 0x20 : 0x30) + sete(x[0])]); case 'autoFocus': this.cmd([0x04, 0x38, 0x02]); return this.emit('focoModo', 'auto'); case 'focoManual': this.cmd([0x04, 0x38, 0x03]); return this.emit('focoModo', 'manual'); case 'focoUmaVez': this.cmd([0x04, 0x38, 0x03]); return this.cmd([0x04, 0x18, 0x01]);
      case 'iris': await this.manual(); return this.cmd([0x04, 0x4b, 0, 0, ...nib(5 + Math.round(limita(x[0], 0, 1) * 12), 2)]); // 1 = aberta
      case 'fstop': { await this.manual(); const k = achaChave(IRIS, x[0]); this.cmd([0x04, 0x4b, 0, 0, ...nib(k, 2)]); return this.emit('fstop', IRIS[k]); }
      case 'gainDb': { await this.manual(); const k = limita(Math.round(x[0] / 3) + 1, 0, 15); this.cmd([0x04, 0x4c, 0, 0, ...nib(k, 2)]); return this.emit('gainDb', (k - 1) * 3); }
      case 'shutterSpeed': { await this.manual(); const k = achaChave(TV, x[0]); this.cmd([0x04, 0x4a, 0, 0, ...nib(k, 2)]); return this.emit('shutter', '1/' + TV[k]); }
      case 'wb': { const k = maisPertoLog([3200, 5600], x[0]); this.cmd([0x04, 0x35, k === 3200 ? 1 : 2]); return this.emit('wb', k); } case 'autoWB': this.cmd([0x04, 0x35, 0x03]); await espera(100); return this.cmd([0x04, 0x10, 0x05]);
      case 'gain': { this.cmd([0x04, 0x35, 0x05]); const g = (r) => limita(Math.round(128 * r / (x[1] || 1)), 0, 255); this.cmd([0x04, 0x43, 0, 0, ...nib(g(x[0]), 2)]); return this.cmd([0x04, 0x44, 0, 0, ...nib(g(x[2]), 2)]); }
    }
  }
}
module.exports = Visca;
