// Canon EOS R (R1, R5, R5 II, R6, R6 II, R6 III, R8, R50 V…): CCAPI, a API HTTP da própria Canon. A porta aparece na tela da câmera (8080 é o normal).
// Cada ajuste vem com a lista de valores que a câmera aceita naquele momento.
const { Marca, limita, maisPertoLog } = require('./base');
const num = (s) => { s = String(s); const f = /^1\/(\d+(?:\.\d+)?)$/.exec(s); if (f) return +f[1]; const p = /^(\d+)(?:"(\d*))?$/.exec(s); if (/"/.test(s) && p) return 1 / +(p[1] + '.' + (p[2] || 0)); return parseFloat(s.replace(/^f\/?/i, '')); };

class CanonEOS extends Marca {
  async conectar() {
    this.porta ||= 8080; this.intervalo = 120;
    const idx = await this.json('GET', '/ccapi/').catch((e) => { throw e.status === 404 ? new Error('a CCAPI não está ativada nesta Canon (a ativação é feita uma vez, por USB, com o programa da Canon)') : e; });
    this.rota = {};
    for (const [ver, l] of Object.entries(idx || {})) if (Array.isArray(l)) for (const e of l) {
      const c = String(e.path || e.url || '').replace(/^https?:\/\/[^/]+/, ''), m = /^\/ccapi\/(ver\d+)\/(.+)$/.exec(c); if (!m) continue;
      const k = m[2], v = +ver.replace(/\D/g, ''); (this.vers ||= {}); (this.vers[k] ||= []).push(c); if (!this.rota[k] || v > this.rota[k].v) this.rota[k] = { v, c };
    }
    const d = await this.json('GET', this.u('deviceinformation')).catch(() => null); this.batiza('Canon', d?.productname || 'EOS', d?.serialnumber);
    this.s = {}; for (const c of this.vers['shooting/settings'] || []) this.aplica(await this.json('GET', c).catch(() => null));
    const a = [], t = (k) => this.s[k]?.ability?.length;
    if (this.rota['shooting/control/recbutton']) a.push('record'); if (this.rota['shooting/control/af']) a.push('autoFocus'); if (this.rota['shooting/control/drivefocus']) a.push('focoVel'); if (this.rota['shooting/control/powerzoom']) a.push('zoomVel');
    if (t('iso')) a.push('iso'); if (t('av')) a.push('fstop'); if (t('tv')) a.push('shutterSpeed'); if (t('wb')) { a.push('autoWB'); if (this.s.colortemperature) a.push('wb'); }
    this.acoes = a; this.listas();
    let volta = 0;
    this.cada(600, async () => { if (this.rota['event/polling']) this.aplica(await this.json('GET', this.u('event/polling'))); else for (const c of this.vers['shooting/settings'] || []) this.aplica(await this.json('GET', c)); });
    this.cada(15000, async () => {
      const b = this.rota['devicestatus/battery'] && await this.json('GET', this.u('devicestatus/battery')).catch(() => null); const p = { full: 100, high: 75, half: 50, quarter: 25, low: 10 }[b?.level] ?? (b?.level != null ? parseFloat(b.level) : NaN); if (Number.isFinite(p)) this.emit('battery', { pct: p });
      const st = volta++ % 2 ? null : this.rota['devicestatus/storage'] && await this.json('GET', this.u('devicestatus/storage')).catch(() => null);
      if (st?.storagelist) this.emit('cards', st.storagelist.filter((x) => +x.maxsize).map((x) => ({ dev: x.name, vol: '', free: +x.spacesize, total: +x.maxsize })));
    });
  }
  u(k) { const r = this.rota[k]; if (!r) throw new Error('esta Canon não tem ' + k); return r.c; }
  listas() { for (const [k, c] of [['iso', 'iso'], ['fstop', 'av'], ['shutterSpeed', 'tv']]) this.faixas[k] = (this.s[c]?.ability || []).map(num).filter((x) => x > 0); }
  aplica(o) {
    if (!o) { this.vivo(); return; } this.vivo();
    for (const k of ['iso', 'av', 'tv', 'wb', 'colortemperature']) if (o[k]?.value !== undefined) this.s[k] = { ...this.s[k], ...o[k] };
    const v = (k) => o[k]?.value, x = (k) => num(v(k));
    if (v('iso') && x('iso') > 0) this.emit('iso', x('iso')); if (v('av') && x('av') > 0) this.emit('fstop', x('av')); if (v('tv') && x('tv') > 1) this.emit('shutter', '1/' + Math.round(x('tv')));
    if (v('colortemperature') > 0) this.emit('wb', +v('colortemperature'));
    const r = o.recbutton?.status ?? o.recbutton?.value ?? o.recbutton; if (typeof r === 'string') this.emit('recording', /start|on|rec/i.test(r));
    if (o.iso || o.av || o.tv) this.listas();
  }
  async put(k, value) { await this.json('PUT', this.u('shooting/settings/' + k), { value }); this.aplica({ [k]: { value } }); }
  perto(k, v) { const l = (this.s[k]?.ability || []).filter((o) => num(o) > 0); if (!l.length) throw new Error('a Canon não deixa mudar isso no modo atual'); const p = maisPertoLog(l.map(num), v); return this.put(k, l.find((o) => num(o) === p)); }
  async executar(a, x) {
    const post = (k, b) => this.json('POST', this.u('shooting/control/' + k), b);
    switch (a) {
      case 'record': await post('recbutton', { action: x[0] ? 'start' : 'stop' }); return this.emit('recording', !!x[0]); // a câmera respondeu 200: aceitou
      case 'autoFocus': await post('af', { action: 'start' }); setTimeout(() => post('af', { action: 'stop' }).catch(() => {}), 1500); return;
      case 'iso': return this.perto('iso', x[0]); case 'fstop': return this.perto('av', x[0]); case 'shutterSpeed': return this.perto('tv', x[0]);
      case 'autoWB': return this.put('wb', this.s.wb.ability.find((o) => /^auto$/i.test(o)) || this.s.wb.ability.find((o) => /auto|awb/i.test(o)));
      case 'wb': { const m = this.s.wb.ability.find((o) => /colou?r.?temp/i.test(o)), r = this.s.colortemperature.ability || {}, st = r.step || 100; if (m && this.s.wb.value !== m) await this.put('wb', m); return this.put('colortemperature', limita(Math.round(x[0] / st) * st, r.min || 2500, r.max || 10000)); }
      case 'zoomVel': return post('powerzoom', { value: !x[0] ? 'stop' : x[0] > 0 ? 'tele' : 'wide' });
      case 'focoVel': clearInterval(this.fv); if (!x[0]) return; { const p = () => post('drivefocus', { value: (x[0] > 0 ? 'far' : 'near') + (Math.abs(x[0]) > 0.66 ? 3 : Math.abs(x[0]) > 0.33 ? 2 : 1) }); this.fv = setInterval(() => p().catch(() => {}), 350); return p(); }
    }
  }
  desligar() { clearInterval(this.fv); }
}
module.exports = CanonEOS;
