// Sony Alpha e linha Cinema (FX3, FX30, FX2, a7 IV, a7S III, a1…): PTP/IP com a extensão da Sony, por Wi-Fi ou cabo de rede.
// Na câmera: Rede → Controle pelo PC (PC Remote) ligado por Wi-Fi/LAN e "Autenticação de acesso" DESLIGADA.
const { Marca, espera, limita, maisPertoLog } = require('./base');
const { PtpIp, Leitor, cru } = require('./ptpip');
const P = { fstop: 0x5007, wbModo: 0x5005, foco: 0x500a, tv: 0xd20d, iso: 0xd21e, kelvin: 0xd20f, rec: 0xd21d, angulo: 0xd00e, isoAuto: 0xd01c }, B = { s1: 0xd2c1, rec: 0xd2c8, zoom: 0xd2dd, foco: 0xd2d1 };

class Sony extends Marca {
  async conectar() {
    const p = this.ptp = new PtpIp(this.ip, this.porta); p.aoCair = () => this.caiu('a Sony fechou a conexão'); this.intervalo = 60; this.p = {};
    await p.abrir('VMSLink', 'sony'); await p.ok(0x1002, [1]); await p.ok(0x9201, [1, 0, 0]); await p.ok(0x9201, [2, 0, 0]);
    this.v3 = true; let r = await p.op(0x9202, [300, 1]); if (r.codigo !== 0x2001) { this.v3 = false; r = await p.ok(0x9202, [200]); } await p.ok(0x9201, [3, 0, 0]);
    const di = await p.op(0x1001).catch(() => null); let modelo = 'Alpha', serie = ''; try { const l = new Leitor(di.dados); l.i = 8; l.valor(0xffff); l.u(2); for (let i = 0; i < 5; i++) l.valor(0x4004); l.valor(0xffff); modelo = l.valor(0xffff) || modelo; l.valor(0xffff); serie = l.valor(0xffff); } catch {}
    this.batiza('Sony', modelo, serie); await this.atualiza(); if (!Object.keys(this.p).length) { await espera(500); await this.atualiza(); }
    this.monta(); this.cada(450, () => this.atualiza());
  }
  desligar() { clearInterval(this.fv); this.ptp?.op(0x1003).catch(() => {}); setTimeout(() => this.ptp?.fechar(), 300); }
  monta() {
    const pode = (k) => this.p[P[k]] && this.p[P[k]].set, a = ['record', 'autoFocus', 'zoomVel', 'focoVel']; // botões: valem mesmo que a câmera não os liste
    if (pode('iso')) a.push('iso'); if (pode('fstop')) a.push('fstop'); if (pode('tv')) a.push('shutterSpeed'); if (pode('angulo')) a.push('shutterAngle'); if (this.p[P.kelvin]) a.push('wb'); if (this.p[P.wbModo]) a.push('autoWB'); this.acoes = a;
  }
  async atualiza() {
    const r = await this.ptp.ok(0x9209, this.v3 ? [0, 1] : []), l = new Leitor(r.dados);
    try {
      const n = l.u(8); for (let i = 0; i < n && i < 4096; i++) {
        const c = l.u(2), t = l.u(2), set = l.u(1), on = l.u(1); l.valor(t); const v = l.valor(t), f = l.u(1); let ops = null, faixa = null;
        if (f === 1) faixa = [l.valor(t), l.valor(t), l.valor(t)]; else if (f === 2) { ops = l.lista(t); if (this.v3) { const s = l.lista(t); if (!ops.length) ops = s; } }
        this.p[c] = { t, set: set === 1 && on === 1, v, ops, faixa };
      }
    } catch (e) { if (!(e instanceof RangeError)) throw e; }
    this.mostra();
  }
  mostra() {
    const v = (k) => this.p[P[k]]?.v; this.vivo(); if (v('rec') != null) this.emit('recording', v('rec') === 1);
    const iso = v('iso') & 0xffffff; if (iso && iso !== 0xffffff) this.emit('iso', iso); if (v('fstop') > 0 && v('fstop') < 0xfffd) this.emit('fstop', v('fstop') / 100); if (v('kelvin') > 0) this.emit('wb', v('kelvin'));
    const s = this.seg(v('tv')); if (v('angulo') > 0 && v('angulo') < 0xfffffffd && this.p[P.angulo].set) this.emit('shutter', v('angulo') / 1000 + '°'); else if (s) this.emit('shutter', '1/' + Math.round(1 / s));
    for (const [k, c, f] of [['iso', 'iso', (x) => x & 0xffffff], ['fstop', 'fstop', (x) => x / 100], ['shutterSpeed', 'tv', (x) => 1 / this.seg(x)]]) { const o = this.p[P[c]]?.ops; if (o) this.faixas[k] = o.map(f).filter((x) => x > 0 && x < 1e6 && x !== 0xffffff); }
  }
  seg(v) { const a = v >>> 16, b = v & 0xffff; return a && b && v !== 0xffffffff ? a / b : 0; } // 0x00010032 = 1/50
  async poe(k, v) { const d = this.p[P[k]]; if (!d?.set) throw new Error('a Sony não deixa mudar isso no modo atual'); await this.ptp.ok(0x9205, this.v3 ? [P[k], 1] : [P[k]], cru(d.t, v)); }
  async lista(k, v, real) { const o = (this.p[P[k]]?.ops || []).filter((x) => { const r = real(x); return r > 0 && r < 1e6; }); if (!o.length) return null; const alvo = maisPertoLog(o.map(real), v); await this.poe(k, o.find((x) => real(x) === alvo)); return true; }
  botao(c, v, t = 4) { return this.ptp.ok(0x9207, this.v3 ? [c, 1] : [c], cru(t, v)); }
  async gravou(alvo, ms) { const f = Date.now() + ms; while (Date.now() < f) { await this.atualiza(); if ((this.p[P.rec]?.v === 1) === alvo) return true; await espera(150); } return false; }
  async executar(a, x) {
    switch (a) {
      // corpos novos: apertar começa e soltar para. Corpos antigos: cada toque completo inverte. O estado que a câmera informa decide.
      case 'record': { const on = !!x[0]; await this.atualiza(); if ((this.p[P.rec]?.v === 1) === on) return; await this.botao(B.rec, on ? 2 : 1); if (await this.gravou(on, 1200)) return; if (on) await this.botao(B.rec, 1); else { await this.botao(B.rec, 2); await espera(150); await this.botao(B.rec, 1); } if (!await this.gravou(on, 1500)) throw new Error('a Sony não confirmou o REC'); return; }
      case 'autoFocus': await this.botao(B.s1, 2); await espera(900); return this.botao(B.s1, 1);
      case 'iso': if (this.p[P.isoAuto]?.set && this.p[P.isoAuto].v === 1) await this.poe('isoAuto', 2); if (!await this.lista('iso', x[0], (v) => (v >>> 24 ? 0 : v & 0xffffff) % 0xffffff)) await this.poe('iso', Math.round(x[0])); return;
      case 'fstop': if (!await this.lista('fstop', x[0], (v) => v / 100)) await this.poe('fstop', Math.round(x[0] * 100)); return;
      case 'shutterSpeed': if (!await this.lista('tv', x[0], (v) => { const s = this.seg(v); return s ? 1 / s : 0; })) await this.poe('tv', 65536 + Math.round(x[0])); return;
      case 'shutterAngle': if (!await this.lista('angulo', x[0], (v) => v / 1000)) await this.poe('angulo', Math.round(x[0] * 1000)); return;
      case 'wb': { if (this.p[P.wbModo] && this.p[P.wbModo].v !== 0x8012) { await this.poe('wbModo', 0x8012); await espera(250); await this.atualiza(); } const f = this.p[P.kelvin].faixa || [2500, 9900, 100]; return this.poe('kelvin', limita(Math.round(x[0] / f[2]) * f[2], f[0], f[1])); }
      case 'autoWB': return this.poe('wbModo', 2);
      case 'zoomVel': return this.botao(B.zoom, x[0] ? (x[0] > 0 ? 1 : -1) * Math.max(1, Math.round(Math.abs(x[0]) * (this.velMax || 1))) : 0, 1);
      case 'focoVel': clearInterval(this.fv); if (!x[0]) return; { const p = () => this.botao(B.foco, (x[0] > 0 ? 1 : -1) * limita(Math.round(Math.abs(x[0]) * 7), 1, 7), 3); this.fv = setInterval(() => p().catch(() => {}), 200); return p(); }
    }
  }
}
module.exports = Sony;
