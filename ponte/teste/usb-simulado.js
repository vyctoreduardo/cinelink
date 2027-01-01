// Conversores 12G de mentira, no lugar da biblioteca "usb" (VMSLINK_USB=./teste/usb-simulado.js). O primeiro guarda o que recebeu em VMSLINK_USB_ARQ.
// VMSLINK_USB_QTD liga vários. O segundo só mostra o nome com a interface reservada; o terceiro não aceita nome nenhum.
const fs = require('fs'), arq = process.env.VMSLINK_USB_ARQ, qtd = +process.env.VMSLINK_USB_QTD || 1;
function conversor(i) {
  const campos = { LutName: Buffer.from('Antiga'), LutData: Buffer.alloc(0), LutSdiOutEnable: Buffer.from([0]), LutHdmiOutEnable: Buffer.from([1]) }, sistema = { DeviceName: Buffer.from('Micro Converter 12G') };
  let vezes = 0, t = 100, nome = '', novo = false, aberto = false, reservada = false, onde = campos;
  const vale = (s) => {
    if (!aberto) throw new Error('fechado'); if (s.index !== 0) throw new Error('pedido errado');
    if (s.requestType === 'vendor' && s.recipient === 'device') { onde = campos; return s.request - 10; }
    if (s.requestType !== 'class' || s.recipient !== 'interface') throw new Error('pedido errado'); if (i === 2 || (i === 1 && !reservada)) throw new Error('interface não reservada'); onde = sistema; return s.request - 1;
  };
  return {
    vendorId: 0x1edb, productId: 0xbe89, serialNumber: i ? `SIM${123 + i}` : 'SIM123', bus: '1', address: 4 + i, configuration: {},
    async open() { if (aberto) throw new Error('em uso'); aberto = true; }, async close() { aberto = reservada = false; }, async claimInterface() { reservada = true; }, async releaseInterface() { reservada = false; },
    async controlTransferIn(s, n) { const p = vale(s); if (p === 0) { t++; return { status: 'ok', data: new DataView(Uint8Array.from([t & 255, t >> 8]).buffer) }; } if (p !== 2 || s.value !== t) return { status: 'stall' }; const b = new Uint8Array(n); b.set(onde[nome].subarray(0, n)); return { status: 'ok', data: new DataView(b.buffer) }; },
    async controlTransferOut(s, dados) {
      const p = vale(s); if (s.value !== t) return { status: 'stall', bytesWritten: -1 }; const b = Buffer.from(dados);
      if (p === 1) { nome = b.toString(); novo = true; if (!onde[nome]) return { status: 'stall', bytesWritten: -1 }; }
      if (p === 3) { if (b.length > 4096) throw new Error('pedaço grande'); onde[nome] = novo ? b : Buffer.concat([onde[nome], b]); novo = false; if (arq && !i) fs.writeFileSync(arq, JSON.stringify({ aparelho: sistema.DeviceName.toString(), nome: campos.LutName.toString(), tam: campos.LutData.length, ini: campos.LutData.subarray(0, 12).toString('hex'), fim: campos.LutData.subarray(-4).toString('hex'), meio: campos.LutData.length > 71876 ? campos.LutData.readUInt32LE(17968 * 4) : 0, vezes: vezes += nome === 'LutName' ? 1 : 0, sdi: campos.LutSdiOutEnable[0], hdmi: campos.LutHdmiOutEnable[0] })); }
      return { status: 'ok', bytesWritten: b.length };
    },
  };
}
const todos = Array.from({ length: qtd }, (_, i) => conversor(i));
module.exports = { usb: { getDevices: async () => [...todos, { vendorId: 0x1edb, productId: 0xbe79, serialNumber: 'SIM3G' }, { vendorId: 0x05ac, productId: 1 }] } };
