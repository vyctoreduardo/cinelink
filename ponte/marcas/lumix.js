// Panasonic Lumix (S5, S5 II, GH5, GH6, GH7…): Wi-Fi, pelo cam.cgi. Na câmera: Wi-Fi → Nova conexão → Controle remoto. Aceite "VMSLink" na tela dela.
// Íris e obturador viajam em 1/256 de stop. Balanço de branco não entrou: não achei os valores conferidos.
const { Marca, espera, limita } = require('./base');
const { createHash } = require('crypto');
const F = [1, 1.1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.5, 2.8, 3.2, 3.5, 4, 4.5, 5, 5.6, 6.3, 7.1, 8, 9, 10, 11, 13, 14, 16, 18, 20, 22], T = [2, 4, 8, 15, 25, 30, 40, 50, 60, 80, 100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000, 6400, 8000];
const terco = (stops) => Math.round(Math.round(stops * 3) * 256 / 3); // as câmeras andam em terços de stop

class Lumix extends Marca {
  cgi(q) { const p = this.vez2 = (this.vez2 || Promise.resolve()).catch(() => {}).then(async () => { const r = await this.http('GET', '/cam.cgi?' + q); await espera(80); return r.texto; }); return p; }
  async ok(q) { const t = await this.cgi(q); if (!/<result>\s*ok/i.test(t) && !/^ok/i.test(t)) throw new Error('a Lumix recusou (' + ((/<result>([^<]*)/.exec(t) || [])[1] || t.slice(0, 40)) + ')'); return t; }
  async conectar() {
    this.intervalo = 100; const h = createHash('md5').update('VMSLink lumix').digest('hex'), id = `4D454930-0100-1000-8001-${h.slice(0, 12)}`.toUpperCase(); let t = '';
    for (let i = 0; i < 25; i++) { t = await this.cgi(`mode=accctrl&type=req_acc&value=${id}&value2=VMSLink`); if (/^ok(,|$)|<result>\s*ok\s*</i.test(t.trim())) break; if (/err|reject/i.test(t) && !/research/i.test(t)) break; await espera(1000); }
    await this.ok('mode=camcmd&value=recmode'); const nome = (/^ok,([^,]+)/.exec(t.trim()) || [])[1]; this.batiza('Lumix', nome || 'câmera');
    this.acoes = ['record', 'autoFocus', 'iso', 'fstop', 'shutterSpeed', 'zoomVel', 'focoVel']; this.faixas = { fstop: F, shutterSpeed: T };
    for (const k of ['iso', 'focal', 'shtrspeed']) await this.le(k).catch(() => {}); let i = 0;
    this.cada(1000, async () => {
      const s = await this.cgi('mode=getstate'), g = (k) => (new RegExp(`<${k}>([^<]*)</${k}>`).exec(s) || [])[1]; this.vivo(); if (g('rec') != null) this.emit('recording', /^on/i.test(g('rec')));
      const b = /^(\d+)\/(\d+)/.exec(g('batt') || ''); if (b && +b[2]) this.emit('battery', { pct: Math.round(100 * b[1] / b[2]) }); const r = +g('video_remaincapacity'); if (r > 0) this.emit('cards', [{ dev: 'cartão', vol: '', rem: r }]);
      if (i++ % 3 === 0) await this.le(['iso', 'focal', 'shtrspeed'][(i / 3 | 0) % 3]).catch(() => {});
    });
  }
  async le(k) { const s = await this.cgi('mode=getsetting&type=' + k), v = (new RegExp(`${k}="([^"]+)"`).exec(s) || [])[1]; if (v) this.mostra(k, v); }
  mostra(k, v) { const a = +(/^(-?\d+)\/256/.exec(v) || [])[1]; if (k === 'iso') { if (+v > 0) this.emit('iso', +v); } else if (!Number.isFinite(a)) return; else if (k === 'focal') this.emit('fstop', F.reduce((m, f) => (Math.abs(2 * Math.log2(f) * 256 - a) < Math.abs(2 * Math.log2(m) * 256 - a) ? f : m), 1)); else if (a > 0) this.emit('shutter', '1/' + T.reduce((m, f) => (Math.abs(Math.log2(f) * 256 - a) < Math.abs(Math.log2(m) * 256 - a) ? f : m), 2)); }
  async poe(k, v) { await this.ok(`mode=setsetting&type=${k}&value=${v}`); this.mostra(k, String(v)); }
  async executar(a, x) {
    switch (a) {
      case 'record': return this.ok('mode=camcmd&value=video_rec' + (x[0] ? 'start' : 'stop')); // o estado vem do getstate
      case 'autoFocus': return this.ok('mode=camcmd&value=oneshot_af'); case 'iso': return this.poe('iso', Math.round(x[0]));
      case 'fstop': return this.poe('focal', terco(2 * Math.log2(x[0])) + '/256'); case 'shutterSpeed': return this.poe('shtrspeed', terco(Math.log2(x[0])) + '/256');
      case 'zoomVel': return this.ok('mode=camcmd&value=' + (!x[0] ? 'zoomstop' : (x[0] > 0 ? 'tele' : 'wide') + (Math.abs(x[0]) > 0.5 ? '-fast' : '-normal')));
      case 'focoVel': clearInterval(this.fv); if (!x[0]) return; { const p = () => this.cgi(`mode=camctrl&type=focus&value=${x[0] > 0 ? 'tele' : 'wide'}-${Math.abs(x[0]) > 0.5 ? 'fast' : 'normal'}`); this.fv = setInterval(() => p().catch(() => {}), 300); return p(); }
    }
  }
  desligar() { clearInterval(this.fv); }
}
module.exports = Lumix;
