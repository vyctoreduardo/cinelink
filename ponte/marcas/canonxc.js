// Canon XC: PTZ CR-N, filmadoras XF605 e Cinema EOS com XC (C50, C80, C300 III, C400, C500 II…). HTTP, com usuário e senha da câmera se ela pedir.
// info.cgi devolve "chave=valor" (":=" para a lista ou o texto). Só entra no app o que a câmera listar. O REC não faz parte dos comandos que consegui conferir.
const { Marca, limita, maisPertoLog } = require('./base');
const C = '/-wvhttp-01-/';

class CanonXC extends Marca {
  async ler(q = '') { const r = await this.http('GET', C + 'info.cgi' + q); const o = {}; for (const l of r.texto.split(/\r?\n/)) { const m = /^([\w.]+)\s*(?::|=)?=\s*(.*)$/.exec(l.trim()); if (m) o[m[1]] = m[2].trim(); } return o; }
  async cmd(p) {
    const r = await this.http('GET', C + 'control.cgi?' + Object.entries(p).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')), s = r.headers['livescope-status'];
    if (s && s !== '0') throw new Error('a Canon recusou (código ' + s + ')');
  }
  async conectar() {
    this.intervalo = 40; this.i = await this.ler(); if (!Object.keys(this.i).length) throw new Error('a câmera respondeu, mas não pelo protocolo XC');
    this.batiza('Canon', this.i['s.hardware'] || this.i['c.1.type'] || 'XC', this.i['s.serial'] || ''); const h = (k) => this.i[k] !== undefined, a = ['panTilt'];
    if (!h('c.1.pan') && !h('c.1.tilt')) a.length = 0; if (h('c.1.me.iso')) a.push('iso'); if (h('c.1.me.gain')) a.push('gainDb'); if (h('c.1.me.diaphragm')) a.push('fstop'); if (h('c.1.me.shutter')) a.push('shutterSpeed'); if (h('c.1.me.angle')) a.push('shutterAngle');
    if (h('c.1.wb.kelvin')) a.push('wb'); if (h('c.1.wb')) a.push('autoWB'); if (h('c.1.nd.filter')) a.push('nd'); if (h('c.1.zoom')) a.push('zoom'); if (h('c.1.blacklevel')) a.push('lift'); if (h('c.1.wb.shift.rgain')) a.push('gain'); if (h('c.1.focus')) a.push('autoFocus'); if (h('p') || h('p.count')) a.push('presetIr');
    this.acoes = a; this.mostra(this.i); for (const [k, c] of [['iso', 'c.1.me.iso'], ['fstop', 'c.1.me.diaphragm'], ['shutterSpeed', 'c.1.me.shutter'], ['shutterAngle', 'c.1.me.angle']]) { const l = this.lista(c); if (l) this.faixas[k] = l.map((x) => x / this.esc(c)); }
    this.cada(1000, async () => { const n = await this.ler('?item=c.1'); Object.assign(this.i, n); this.mostra(n); });
  }
  lista(c) { const l = (this.i[c + '.list'] || '').split(',').map(Number).filter((x) => x > 0); return l.length ? l : null; }
  // a escala muda por ajuste: diafragma vem ×100, ângulo ×100 e ganho ×10 quando a câmera usa números inteiros grandes
  esc(c) { const m = Math.max(Math.abs(+this.i[c]) || 0, ...(this.lista(c) || [0])); return /diaphragm$/.test(c) ? (m > 64 ? 100 : 1) : /angle$/.test(c) ? (m > 720 ? 100 : 1) : /gain$/.test(c) ? (m > 48 ? 10 : 1) : 1; }
  mostra(o) {
    const v = (c) => (o[c] !== undefined && Number.isFinite(+o[c]) && o[c] !== '' ? +o[c] / this.esc(c) : null), e = (k, x) => x != null && x > -100 && this.emit(k, x);
    if (v('c.1.me.iso') > 0) e('iso', v('c.1.me.iso')); e('gainDb', v('c.1.me.gain')); if (v('c.1.me.diaphragm') > 0) e('fstop', v('c.1.me.diaphragm')); if (v('c.1.wb.kelvin') > 0) e('wb', v('c.1.wb.kelvin'));
    if (v('c.1.me.angle') > 0 && !/speed/i.test(this.i['c.1.me.shutter.mode'] || '')) this.emit('shutter', v('c.1.me.angle') + '°'); else if (v('c.1.me.shutter') > 0) this.emit('shutter', '1/' + v('c.1.me.shutter'));
    const f = +o['c.1.nd.filter']; if (o['c.1.nd.filter'] !== undefined && f >= 0) this.emit('nd', f > 1 ? Math.round(Math.log2(f)) : 0); if (v('c.1.zoom') != null && this.zf()) { const [t, w] = this.zf(); this.emit('zoom', limita((w - v('c.1.zoom')) / (w - t), 0, 1)); }
  }
  zf() { const a = +this.i['c.1.zoom.min'], b = +this.i['c.1.zoom.max']; return b > a ? [a, b] : null; } // o número é o campo de visão: menor = mais tele
  async manual() { const p = {}; if (this.i['c.1.exp'] !== undefined && this.i['c.1.exp'] !== 'manual') p['c.1.exp'] = 'manual'; if (Object.keys(p).length) { await this.cmd(p); Object.assign(this.i, p); } }
  async exp(c, v) { await this.manual(); const l = this.lista(c), n = v * this.esc(c), x = l && n > 0 ? maisPertoLog(l, n) : Math.round(n); await this.cmd({ [c]: x }); this.i[c] = String(x); this.mostra({ [c]: String(x) }); }
  async tally(pgm, pvw) { if (this.i['f.tally'] === undefined) return; await this.cmd(pgm || pvw ? { 'f.tally.mode': pgm ? 'program' : 'preview', 'f.tally': 'on' } : { 'f.tally': 'off' }); }
  async executar(a, x) {
    const vel = (v) => Math.round(10 + Math.abs(v) * 9990), pct = (v) => Math.round(limita(v, -1, 1) * 50);
    switch (a) {
      case 'iso': return this.exp('c.1.me.iso', x[0]); case 'gainDb': return this.exp('c.1.me.gain', x[0]); case 'fstop': return this.exp('c.1.me.diaphragm', x[0]); case 'shutterSpeed': return this.exp('c.1.me.shutter', x[0]); case 'shutterAngle': return this.exp('c.1.me.angle', x[0]);
      case 'wb': await this.cmd({ 'c.1.wb': 'kelvin', 'c.1.wb.kelvin': Math.round(x[0] / 100) * 100 }); return this.emit('wb', Math.round(x[0] / 100) * 100); case 'autoWB': return this.cmd({ 'c.1.wb': 'auto' });
      case 'nd': { const n = [0, 4, 16, 64][limita(Math.round(x[0] / 2), 0, 3)]; await this.cmd({ 'c.1.nd.filter': n }); return this.emit('nd', n ? Math.log2(n) : 0); }
      case 'zoom': { const z = this.zf(); if (!z) throw new Error('a câmera não informou a faixa do zoom'); return this.cmd({ 'c.1.zoom': Math.round(z[1] - x[0] * (z[1] - z[0])) }); }
      case 'autoFocus': return this.cmd({ 'c.1.focus': 'auto' });
      case 'lift': { const p = { 'c.1.blacklevel': pct(x[3] * 2) }; for (const [c, i] of [['red', 0], ['green', 1], ['blue', 2]]) if (this.i['c.1.blacklevel.' + c] !== undefined) p['c.1.blacklevel.' + c] = pct(x[i] * 2); return this.cmd(p); }
      case 'gain': return this.cmd({ 'c.1.wb.shift.rgain': pct(x[0] / (x[1] || 1) - 1), 'c.1.wb.shift.bgain': pct(x[2] / (x[1] || 1) - 1) });
      case 'panTilt': return this.cmd({ 'c.1.pan.speed.dir': vel(x[0]), 'c.1.pan': !x[0] ? 'stop' : x[0] > 0 ? 'right' : 'left', 'c.1.tilt.speed.dir': vel(x[1]), 'c.1.tilt': !x[1] ? 'stop' : x[1] > 0 ? 'up' : 'down' });
      case 'presetIr': return this.cmd({ p: x[0] });
    }
  }
}
module.exports = CanonXC;
