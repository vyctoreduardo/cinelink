// PTP/IP (TCP 15740): a base usada por Sony e Nikon pela rede. Um comando por vez, com um segundo canal só para avisos da câmera.
const net = require('net'), crypto = require('crypto');
class PtpIp {
  constructor(host, porta) { this.host = host; this.porta = porta || 15740; this.tid = 0; this.vez = Promise.resolve(); this.aoCair = () => {}; this.aoEvento = () => {}; }
  // identificação fixa deste programa: a câmera pareada reconhece sempre o mesmo "computador"
  static guid(semente) { return crypto.createHash('md5').update('VMSLink ' + semente).digest(); }
  canal(aoPacote) {
    return new Promise((ok, no) => {
      const s = net.connect({ host: this.host, port: this.porta }); let buf = Buffer.alloc(0), aberto = false; s.setNoDelay(true); s.setTimeout(6000, () => { if (!aberto) s.destroy(new Error('a câmera não respondeu')); });
      s.on('connect', () => { aberto = true; ok(s); });
      s.on('data', (d) => { buf = Buffer.concat([buf, d]); while (buf.length >= 8) { const n = buf.readUInt32LE(0); if (n < 8 || n > 32e6) return s.destroy(new Error('resposta inválida')); if (buf.length < n) break; aoPacote(buf.readUInt32LE(4), buf.subarray(8, n)); buf = buf.subarray(n); } });
      s.on('error', (e) => { if (!aberto) no(e); }); s.on('close', () => { this.falha?.(new Error('a câmera fechou a conexão')); if (!this.fechado) this.aoCair(); });
    });
  }
  static pacote(tipo, ...partes) { const c = Buffer.concat(partes), h = Buffer.alloc(8); h.writeUInt32LE(c.length + 8, 0); h.writeUInt32LE(tipo, 4); return Buffer.concat([h, c]); }
  async abrir(nome, semente) {
    const u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); return b; }; let espera1; const um = () => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('a câmera não aceitou o pareamento. Confira o modo de controle remoto dela')), 30000); espera1 = (tp, p) => { clearTimeout(t); ok([tp, p]); }; this.falha = (e) => { clearTimeout(t); no(e); }; });
    this.cmd = await this.canal((t, p) => { if (espera1) { const f = espera1; espera1 = null; return f(t, p); } this.pacoteCmd?.(t, p); });
    let r = um(); this.cmd.write(PtpIp.pacote(1, PtpIp.guid(semente), Buffer.from(nome + '\0', 'utf16le'), u32(0x10000))); const [t1, ack] = await r; if (t1 !== 2) throw new Error('a câmera recusou a conexão. Aceite este aparelho na tela dela');
    this.evt = await this.canal((t, p) => { if (espera1) { const f = espera1; espera1 = null; return f(t, p); } if (t === 13) this.evt.write(PtpIp.pacote(14)); if (t === 8 && p.length >= 6) this.aoEvento(p.readUInt16LE(0), p); });
    r = um(); this.evt.write(PtpIp.pacote(3, u32(ack.readUInt32LE(0)))); if ((await r)[0] !== 4) throw new Error('a câmera recusou o canal de avisos'); this.falha = null;
  }
  // devolve { codigo, params, dados }
  op(codigo, params = [], envia = null, prazo = 8000) {
    const roda = () => new Promise((ok, no) => {
      const tid = codigo === 0x1002 ? 0 : ++this.tid, partes = []; const fim = (e, v) => { clearTimeout(t); this.pacoteCmd = null; this.falha = null; if (e) no(e); else ok(v); };
      const t = setTimeout(() => fim(new Error('a câmera demorou para responder')), prazo); this.falha = (e) => fim(e);
      this.pacoteCmd = (tp, p) => {
        if (tp === 10 || tp === 12) partes.push(Buffer.from(p.subarray(4)));
        else if (tp === 13) this.cmd.write(PtpIp.pacote(14));
        else if (tp === 7) { const c = p.readUInt16LE(0), l = []; for (let i = 6; i + 4 <= p.length; i += 4) l.push(p.readUInt32LE(i)); fim(null, { codigo: c, params: l, dados: Buffer.concat(partes) }); }
      };
      const b = Buffer.alloc(10 + params.length * 4); b.writeUInt32LE(envia ? 2 : 1, 0); b.writeUInt16LE(codigo, 4); b.writeUInt32LE(tid, 6); params.forEach((v, i) => b.writeUInt32LE(v >>> 0, 10 + i * 4)); this.cmd.write(PtpIp.pacote(6, b));
      if (envia) { const i = Buffer.alloc(12), id = Buffer.alloc(4); i.writeUInt32LE(tid, 0); i.writeBigUInt64LE(BigInt(envia.length), 4); id.writeUInt32LE(tid, 0); this.cmd.write(PtpIp.pacote(9, i)); this.cmd.write(PtpIp.pacote(12, id, envia)); }
    });
    const p = this.vez.then(roda); this.vez = p.catch(() => {}); return p;
  }
  async ok(codigo, params, envia, prazo) { const r = await this.op(codigo, params, envia, prazo); if (r.codigo !== 0x2001) throw new Error('a câmera recusou (código 0x' + r.codigo.toString(16) + ')'); return r; }
  fechar() { this.fechado = true; this.cmd?.destroy(); this.evt?.destroy(); }
}
// Leitura de valores PTP: tipo -> tamanho
const TAM = { 1: 1, 2: 1, 3: 2, 4: 2, 5: 4, 6: 4, 7: 8, 8: 8, 9: 16, 10: 16 };
class Leitor {
  constructor(b) { this.b = b; this.i = 0; }
  u(n) { if (this.i + n > this.b.length) throw new RangeError('fim'); const v = n <= 4 ? this.b.readUIntLE(this.i, n) : Number(this.b.readBigUInt64LE(this.i)); this.i += n; return v; }
  valor(t) {
    if (t === 0xffff) { const n = this.u(1); const s = this.b.toString('utf16le', this.i, this.i + n * 2).replace(/\0.*$/s, ''); this.i += n * 2; return s; }
    if (t & 0x4000) { const n = this.u(4), l = []; if (n > 65536) throw new RangeError('fim'); for (let i = 0; i < n; i++) l.push(this.valor(t & ~0x4000)); return l; }
    const n = TAM[t]; if (!n) throw new RangeError('tipo'); if (n === 16) { this.i += 16; return null; } const v = this.u(n), bits = n * 8; return t % 2 === 1 && n < 8 && v >= 2 ** (bits - 1) ? v - 2 ** bits : v;
  }
  lista(t) { const n = this.u(2), l = []; for (let i = 0; i < n; i++) l.push(this.valor(t)); return l; }
}
const cru = (t, v) => { const n = TAM[t], b = Buffer.alloc(n); if (n === 8) b.writeBigInt64LE(BigInt(v)); else if (v < 0) b.writeIntLE(v, 0, n); else b.writeUIntLE(v, 0, n); return b; };
module.exports = { PtpIp, Leitor, cru };
