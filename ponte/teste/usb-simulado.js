// Conversor 12G de mentira, no lugar da biblioteca "usb" (VMSLINK_USB=./teste/usb-simulado.js). Guarda o que recebeu em VMSLINK_USB_ARQ.
const fs = require('fs'), arq = process.env.VMSLINK_USB_ARQ, campos = { LutName: Buffer.from('Antiga'), LutData: Buffer.alloc(0), LutSdiOutEnable: Buffer.from([0]), LutHdmiOutEnable: Buffer.from([1]) };
let t = 100, nome = '', novo = false, aberto = false;
const vale = (s) => { if (!aberto) throw new Error('fechado'); if (s.requestType !== 'vendor' || s.recipient !== 'device' || s.index !== 0) throw new Error('pedido errado'); };
const d = {
  vendorId: 0x1edb, productId: 0xbe89, serialNumber: 'SIM123', bus: '1', address: 4,
  async open() { if (aberto) throw new Error('em uso'); aberto = true; }, async close() { aberto = false; },
  async controlTransferIn(s, n) { vale(s); if (s.request === 10) { t++; return { status: 'ok', data: new DataView(Uint8Array.from([t & 255, t >> 8]).buffer) }; } if (s.request !== 12 || s.value !== t) return { status: 'stall' }; const b = new Uint8Array(n); b.set(campos[nome].subarray(0, n)); return { status: 'ok', data: new DataView(b.buffer) }; },
  async controlTransferOut(s, dados) {
    vale(s); if (s.value !== t) return { status: 'stall', bytesWritten: -1 }; const b = Buffer.from(dados);
    if (s.request === 11) { nome = b.toString(); novo = true; if (!campos[nome]) return { status: 'stall', bytesWritten: -1 }; }
    if (s.request === 13) { if (b.length > 4096) throw new Error('pedaço grande'); campos[nome] = novo ? b : Buffer.concat([campos[nome], b]); novo = false; if (arq) fs.writeFileSync(arq, JSON.stringify({ nome: campos.LutName.toString(), tam: campos.LutData.length, ini: campos.LutData.subarray(0, 12).toString('hex'), fim: campos.LutData.subarray(-4).toString('hex'), sdi: campos.LutSdiOutEnable[0], hdmi: campos.LutHdmiOutEnable[0] })); }
    return { status: 'ok', bytesWritten: b.length };
  },
};
module.exports = { usb: { getDevices: async () => [d, { vendorId: 0x1edb, productId: 0xbe79, serialNumber: 'SIM3G' }, { vendorId: 0x05ac, productId: 1 }] } };
