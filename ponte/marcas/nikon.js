// Nikon ZR, Z6III, Z8, Z9: PTP/IP em modo "Conectar ao PC". A câmera mostra um pedido de pareamento na primeira vez.
const { Marca, espera, maisPertoLog } = require('./base');
const { PtpIp, Leitor, cru } = require('./ptpip');
const P = { tv: 0xd1a8, fstop: 0xd1a9, iso: 0xd1aa, modo: 0xd1a6 };

class Nikon extends Marca {
  async conectar() {
    const p = this.ptp = new PtpIp(this.ip, this.porta); p.aoCair = () => this.caiu('a Nikon fechou a conexão'); this.intervalo = 80; this.d = {};
    p.aoEvento = (c) => { if (c === 0xc10a) this.emit('recording', true); if (c === 0xc108 || c === 0xc105) this.emit('recording', false); };
    await p.abrir('VMSLink', 'nikon'); await p.ok(0x1002, [1]); let modelo = 'Z', serie = ''; const di = await p.op(0x1001).catch(() => null);
    try { const l = new Leitor(di.dados); l.i = 8; l.valor(0xffff); l.u(2); for (let i = 0; i < 5; i++) l.valor(0x4004); l.valor(0xffff); modelo = l.valor(0xffff) || modelo; l.valor(0xffff); serie = l.valor(0xffff); } catch {}
    this.batiza('Nikon', modelo, serie); await p.op(0x90c2, [1]).catch(() => {}); await this.poe('modo', 1, 2).catch(() => {}); await this.vista();
    for (const k of ['tv', 'fstop', 'iso']) await this.desc(k); const a = ['record', 'autoFocus']; if (this.d.iso?.set) a.push('iso'); if (this.d.fstop?.set) a.push('fstop'); if (this.d.tv?.set) a.push('shutterSpeed'); this.acoes = a; this.emit('recording', false);
    let i = 0; this.cada(500, async () => { await this.desc(['tv', 'fstop', 'iso'][i++ % 3]); });
  }
  desligar() { this.ptp?.op(0x9202).catch(() => {}); this.ptp?.op(0x1003).catch(() => {}); setTimeout(() => this.ptp?.fechar(), 400); }
  async vista() { await this.ptp.op(0x9201); for (let i = 0; i < 15; i++) { if ((await this.ptp.op(0x90c8)).codigo !== 0x2019) return; await espera(100); } } // a Nikon só grava com a imagem ao vivo ligada
  async desc(k) {
    const r = await this.ptp.op(0x1014, [P[k]]); this.vivo(); if (r.codigo !== 0x2001) return;
    const l = new Leitor(r.dados); l.u(2); const t = l.u(2), set = l.u(1) === 1; l.valor(t); const v = l.valor(t); let ops = null; try { if (l.u(1) === 2) ops = l.lista(t); } catch {}
    this.d[k] = { t, set, v, ops }; const x = this.real(k, v); if (!(x > 0)) return; if (k === 'tv') this.emit('shutter', '1/' + Math.round(x)); else this.emit(k, x);
    if (ops) this.faixas[k === 'tv' ? 'shutterSpeed' : k] = ops.map((y) => this.real(k, y)).filter((y) => y > 0);
  }
  real(k, v) { if (k === 'iso') return v; if (k === 'fstop') return v / 100; const a = v >>> 16, b = v & 0xffff; return a && b && v < 0xfffffff0 ? b / a : 0; }
  poe(k, v, t) { return this.ptp.ok(0x1016, [P[k]], cru(t || this.d[k].t, v)); }
  async ajusta(k, v) { const o = (this.d[k].ops || []).filter((x) => this.real(k, x) > 0); await this.poe(k, o.length ? o.find((x) => this.real(k, x) === maisPertoLog(o.map((y) => this.real(k, y)), v)) : k === 'fstop' ? Math.round(v * 100) : k === 'tv' ? 65536 + Math.round(v) : Math.round(v)); await this.desc(k); }
  async executar(a, x) {
    if (a === 'record') { if (x[0]) await this.vista(); await this.ptp.ok(x[0] ? 0x920a : 0x920b, []); return this.emit('recording', !!x[0]); }
    if (a === 'autoFocus') return this.ptp.ok(0x90c1, []); return this.ajusta(a === 'shutterSpeed' ? 'tv' : a, x[0]);
  }
}
module.exports = Nikon;
