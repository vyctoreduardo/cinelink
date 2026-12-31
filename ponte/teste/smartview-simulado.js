// SmartView de mentira, com os blocos do SmartView Ethernet Protocol do manual da Blackmagic.
const net = require('net');
module.exports = function smartview({ porta = 0, ip = '127.0.0.1', nome = 'SmartView 4K', modelo = 'SmartView 4K', lut = 'NONE', recusaNome = false } = {}) {
  const e = { nome, lut, identificou: 0, conexoes: 0 }, socks = new Set();
  const srv = net.createServer((s) => {
    socks.add(s); e.conexoes++; s.on('close', () => socks.delete(s)); s.on('error', () => {}); s.setEncoding('utf8'); let b = '';
    s.write(`PROTOCOL PREAMBLE:\nVersion: 1.4\n\nSMARTVIEW DEVICE:\nModel: ${modelo}\nHostname: sv.local\nName: ${e.nome}\nMonitors: 1\nInverted: false\n\n`); s.write(`NETWORK:\nDynamic IP: true\n\nMONITOR A:\nBrightness: 127\nContrast: 127\nSaturation: 127\nIdentify: false\nBorder: NONE\n${modelo === 'SmartView 4K' ? `LUT: ${e.lut}\n` : ''}\n`);
    s.on('data', (d) => {
      b += d; let i; while ((i = b.indexOf('\n\n')) >= 0) {
        const [cab, linha = ''] = b.slice(0, i).split('\n'), [k, v] = linha.split(': '); b = b.slice(i + 2);
        if (cab === 'MONITOR A:' && k === 'LUT' && /^(0|1|NONE)$/.test(v)) { e.lut = v; s.write('ACK\n\n'); for (const o of socks) if (o !== s) o.write(`MONITOR A:\nLUT: ${v}\n\n`); }
        else if (cab === 'MONITOR A:' && k === 'Identify' && v === 'true') { e.identificou++; s.write('ACK\n\n'); }
        else if (cab === 'SMARTVIEW DEVICE:' && k === 'Name' && !recusaNome) { e.nome = v; for (const o of socks) o.destroy(); }
        else s.write('NAK\n\n');
      }
    });
  });
  e.naMao = (v) => { e.lut = v; for (const o of socks) o.write(`MONITOR A:\nLUT: ${v}\n\n`); };
  return new Promise((ok) => srv.listen(porta, ip, () => ok({ e, porta: srv.address().port, fechar: () => { for (const s of socks) s.destroy(); srv.close(); } })));
};
if (require.main === module) module.exports({ porta: +process.argv[2] || 9992 }).then((c) => console.log(`SmartView simulado em 127.0.0.1:${c.porta}`));
