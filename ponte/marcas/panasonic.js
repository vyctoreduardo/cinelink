// Panasonic PTZ (AW-HE40, UE40/50/80, UE100, UE150…) e filmadoras com o mesmo protocolo (AG-CX350, CX4000, UB10/UB50): comandos AW por HTTP.
const { Marca, limita } = require('./base');
const hex = (v, n) => Math.round(v).toString(16).toUpperCase().padStart(n, '0'), dois = (v) => String(Math.round(v)).padStart(2, '0');

class Panasonic extends Marca {
  async aw(q, tipo) { const r = await this.http('GET', `/cgi-bin/${tipo}?cmd=${encodeURIComponent(q)}&res=1`); const t = r.texto.trim(); if (/^e?R[123]:|^ER/i.test(t)) throw Object.assign(new Error('a Panasonic recusou ' + q), { recusa: true }); return t; }
  ptz(q) { return this.aw('#' + q, 'aw_ptz'); }
  cam(q) { return this.aw(q, 'aw_cam'); }
  async conectar() {
    this.intervalo = 130; const id = await this.cam('QID'), tem = async (f) => { try { return await f(); } catch (e) { if (e.recusa || e.status) return null; throw e; } };
    this.batiza('Panasonic', id.replace(/^OID:/i, '')); const a = ['zoomVel', 'focoVel', 'autoFocus', 'focoManual', 'focoUmaVez', 'fstopPos', 'iris', 'gainDb'];
    if (await tem(() => this.ptz('APC'))) a.push('panTilt', 'posInicial'); if (await tem(() => this.ptz('S'))) a.push('presetIr', 'presetSalvar'); if (await tem(() => this.ptz('GZ'))) a.push('zoom'); if (await tem(() => this.ptz('GF'))) a.push('focus');
    const k = await tem(() => this.cam('QSI:20')); if (k) { a.push('wb', 'autoWB'); this.kelvin(k); } const nd = await tem(() => this.cam('QFT')); if (nd) { a.push('nd'); this.nd(nd); }
    this.rg = await tem(() => this.cam('QSG:39')) ? 'OSG' : 'ORI'; a.push('gain'); this.mped = !!await tem(() => this.cam('QSJ:0F')); if (this.mped) a.push('lift');
    const st = await tem(() => this.http('GET', '/cgi-bin/get_state')); if (st && /rec[:=]/.test(st.texto)) { a.push('record'); this.cada(1000, async () => this.rec(await this.http('GET', '/cgi-bin/get_state'))); this.rec(st); }
    this.acoes = a.filter((x) => x !== 'fstopPos'); let i = 0;
    const giro = [() => this.ptz('D1').then((t) => { const m = /^d1([01])$/i.exec(t); if (m) this.emit('focoModo', m[1] === '1' ? 'auto' : 'manual'); }), a.includes('zoom') && (() => this.ptz('GZ').then((t) => this.pos('zoom', t))), a.includes('focus') && (() => this.ptz('GF').then((t) => this.pos('focus', t))), () => this.cam('QGU').then((t) => { const v = parseInt(t.split(':')[1], 16); if (v < 0x80) this.emit('gainDb', v - 8); }), k && (() => this.cam('QSI:20').then((t) => this.kelvin(t))), () => this.cam('QIF').then((t) => { const v = parseInt(t.split(':').pop(), 16); if (v > 0 && v < 0xff) this.emit('fstop', v / 10); })].filter(Boolean);
    this.cada(700, async () => { try { await giro[i++ % giro.length](); } catch (e) { if (!e.recusa && !e.status) throw e; } this.vivo(); });
  }
  pos(k, t) { const v = parseInt(String(t).replace(/^g[zf]/i, ''), 16); if (v >= 0x555 && v <= 0xfff) this.emit(k, Math.round((v - 0x555) / 0xaaa * 1000) / 1000); }
  kelvin(t) { const p = t.split(':'), v = parseInt(p[2], 16); if (v >= 2000 && v <= 15000) this.emit('wb', v); }
  nd(t) { const v = parseInt(t.split(':')[1], 16); if (v <= 3) this.emit('nd', v * 2); }
  rec(r) { this.emit('recording', /rec[:=]\s*on/i.test(r.texto)); }
  async tally(pgm, pvw) { await this.ptz('DA' + (pgm ? 1 : 0)).catch(() => this.cam('TLR:' + (pgm ? 1 : 0))); await this.cam('TLG:' + (pvw && !pgm ? 1 : 0)).catch(() => {}); }
  async executar(a, x) {
    const vel = (v) => dois(limita(50 + v * 49, 1, 99)), pos = (v) => hex(0x555 + limita(v, 0, 1) * 0xaaa, 3), razao = (r) => limita(r / (x[1] || 1) - 1, -1, 1) * 200;
    switch (a) {
      case 'record': await this.http('GET', '/cgi-bin/sdctrl?save=' + (x[0] ? 'start' : 'end')); return;
      case 'panTilt': return this.ptz('PTS' + vel(x[0]) + vel(x[1])); case 'posInicial': return this.ptz('APC80008000');
      case 'presetIr': return this.ptz('R' + dois(limita(x[0] - 1, 0, 99))); case 'presetSalvar': return this.ptz('M' + dois(limita(x[0] - 1, 0, 99))); // o preset 1 da tela é o 00 no protocolo
      case 'zoomVel': return this.ptz('Z' + vel(x[0])); case 'zoom': return this.ptz('AXZ' + pos(x[0]));
      case 'focoVel': if (x[0]) await this.ptz('D10'); return this.ptz('F' + vel(x[0])); case 'focus': await this.ptz('D10'); return this.ptz('AXF' + pos(x[0])); case 'autoFocus': await this.ptz('D11'); return this.emit('focoModo', 'auto'); case 'focoManual': await this.ptz('D10'); return this.emit('focoModo', 'manual'); case 'focoUmaVez': await this.ptz('D10'); return this.cam('OSE:69:1');
      case 'iris': if (!this.man) { await this.ptz('D30'); this.man = true; } return this.ptz('AXI' + pos(x[0]));
      case 'gainDb': await this.cam('OGU:' + hex(limita(Math.round(x[0]), 0, 42) + 8, 2)); return this.emit('gainDb', limita(Math.round(x[0]), 0, 42));
      case 'wb': { const k = limita(Math.round(x[0] / 100) * 100, 2000, 15000); await this.cam('OAW:3'); await this.cam(`OSI:20:${hex(k, 5)}:0`); return this.emit('wb', k); } case 'autoWB': return this.cam('OWS');
      case 'nd': { const n = limita(Math.round(x[0] / 2), 0, 3); await this.cam('OFT:' + n); return this.emit('nd', n * 2); }
      case 'gain': for (const [c, r] of [['R', x[0]], ['B', x[2]]]) await this.cam(this.rg === 'OSG' ? `OSG:${c === 'R' ? '39' : '3A'}:${hex(0x800 + razao(r), 3)}` : `O${c}I:${hex(0x96 + razao(r) * 0.75, 3)}`); return;
      case 'lift': await this.cam('OSJ:0F:' + hex(0x800 + limita(x[3] * 2, -1, 1) * 200, 3)); for (const [c, i] of [['ORP', 0], ['OSJ:10', 1], ['OBP', 2]]) await this.cam(`${c}:${hex(0x96 + limita(x[i] * 2, -1, 1) * 100, 3)}`).catch(() => {}); return;
    }
  }
}
module.exports = Panasonic;
