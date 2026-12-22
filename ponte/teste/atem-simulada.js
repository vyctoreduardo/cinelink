// ATEM simulada: fala o protocolo da ATEM (UDP 9910) o bastante para a ponte conectar e receber ajustes de câmera.
// Serve para testar a mesa de cor sem ter uma ATEM. Uso: node ponte/teste/atem-simulada.js
// Depois, no app, use o IP 127.0.0.1. No terminal, digite: <câmera> <ajuste> <valores>, ex.: 2 gain 1.2 1 1 1
const dgram = require('dgram');

const AJUSTES = {
  fstop: [0, 2, 128], iris: [0, 3, 128], wb: [1, 2, 2], obturador: [1, 11, 3], ganhodb: [1, 13, 1], iso: [1, 14, 3],
  lift: [8, 0, 128], gamma: [8, 1, 128], gain: [8, 2, 128], offset: [8, 3, 128], contraste: [8, 4, 128], matizsat: [8, 6, 128],
};
const cmd = (nome, corpo) => { const h = Buffer.alloc(8); h.writeUInt16BE(corpo.length + 8, 0); h.write(nome, 4, 'ascii'); return Buffer.concat([h, corpo]); };
const TAM = { 0: 1, 1: 1, 2: 2, 3: 4, 128: 2 }, CONT = { 0: 4, 1: 4, 2: 6, 128: 6, 3: 8 };
function ccdp(cam, cat, par, tipo, vals) {
  const b = Buffer.alloc(16 + Math.ceil((vals.length * TAM[tipo]) / 8) * 8);
  b[0] = cam; b[1] = cat; b[2] = par; b[3] = tipo; b.writeUInt16BE(vals.length, CONT[tipo]);
  vals.forEach((v, i) => { const o = 16 + i * TAM[tipo]; if (tipo === 128) b.writeInt16BE(Math.round(v * 2048), o); else if (tipo === 2) b.writeInt16BE(v, o); else if (tipo === 3) b.writeInt32BE(v, o); else b.writeInt8(v, o); });
  return cmd('CCdP', b);
}

function criar({ porta = 9910, ip = '127.0.0.1', inicial = [] } = {}) {
  const s = dgram.createSocket('udp4'); let cli = null, pid = 0; const recebidos = [], estado = new Map();
  for (const [cam, cat, par, tipo, vals] of inicial) estado.set([cam, cat, par].join('.'), [cam, cat, par, tipo, vals]);
  const envia = (flags, corpo = Buffer.alloc(0), ack = 0) => {
    if (!cli) return; const h = Buffer.alloc(12); h.writeUInt16BE((flags << 11) | (12 + corpo.length), 0); h.writeUInt16BE(0x8001, 2); h.writeUInt16BE(ack, 4);
    if (flags & 1) h.writeUInt16BE(++pid, 10);
    s.send(Buffer.concat([h, corpo]), cli.port, cli.address);
  };
  const manda = (...c) => { estado.set(c.slice(0, 3).join('.'), c); envia(1, ccdp(...c)); };
  s.on('message', (m, r) => {
    const f = m[0] >> 3;
    if (f & 2) { cli = r; pid = 0; envia(2, Buffer.from([2, 0, 0, 1, 0, 0, 0, 0])); return; }
    if (f & 16 && !pid) { // aperto de mão pronto: estado inicial
      const ver = Buffer.alloc(4); ver.writeUInt16BE(2, 0); ver.writeUInt16BE(30, 2);
      const pin = Buffer.alloc(44); pin.write('ATEM simulada'); pin[40] = 13;
      envia(1, Buffer.concat([cmd('_ver', ver), cmd('_pin', pin)]));
      for (const c of estado.values()) envia(1, ccdp(...c));
      envia(1, cmd('InCm', Buffer.alloc(4)));
    }
    if (f & 1) {
      envia(16, undefined, m.readUInt16BE(10));
      for (let o = 12; o + 8 <= m.length;) {
        const n = m.readUInt16BE(o), nome = m.toString('ascii', o + 4, o + 8), b = m.subarray(o + 8, o + n);
        if (nome === 'CCmd') { // a ATEM de verdade confirma repetindo o valor
          const tipo = b[4], q = b.readUInt16BE({ 0: 6, 1: 6, 2: 8, 128: 8, 3: 10 }[tipo] ?? 6), vals = [];
          for (let i = 0; i < q; i++) { const p = 16 + i * TAM[tipo]; vals.push(tipo === 128 ? b.readInt16BE(p) / 2048 : tipo === 2 ? b.readInt16BE(p) : tipo === 3 ? b.readInt32BE(p) : b.readInt8(p)); }
          recebidos.push({ cam: b[0], cat: b[1], par: b[2], vals }); manda(b[0], b[1], b[2], tipo, vals);
        }
        o += Math.max(8, n);
      }
    }
  });
  const vivo = setInterval(() => envia(1), 500);
  return new Promise((ok, erro) => { s.once('error', erro); s.bind(porta, ip, () => ok({
    recebidos, mesa: (cam, ajuste, ...vals) => { const [c, p, t] = AJUSTES[ajuste]; manda(cam, c, p, t, vals); },
    repetir: () => { for (const c of estado.values()) envia(1, ccdp(...c)); }, // a ATEM reenvia tudo de tempos em tempos
    fechar: () => { clearInterval(vivo); s.close(); },
  })); });
}
module.exports = { criar, AJUSTES };

if (require.main === module) criar().then((a) => {
  console.log('ATEM simulada em 127.0.0.1. Ajustes: ' + Object.keys(AJUSTES).join(', ') + '\nExemplo: 2 gain 1.2 1 1 1');
  require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
    const [cam, aj, ...v] = l.trim().split(/\s+/);
    if (!(+cam > 0) || !AJUSTES[aj] || !v.length || !v.every((x) => Number.isFinite(+x))) return console.log('Use: <câmera> <ajuste> <valores>');
    a.mesa(+cam, aj, ...v.map(Number)); console.log('enviado');
  });
});
