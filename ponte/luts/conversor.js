// Micro Converter BiDirectional SDI/HDMI 12G, pelo cabo USB. Ele não tem rede.
// A Blackmagic não publica esse protocolo. As informações vêm do PyATEM (docs/converters.rst, de Martijn Braam e OpenAtem) e do
// Blackmagic LUT Manager (LukaszOn), que testou num 12G com firmware 9.0.1. O código aqui é próprio.
//   Cada leitura ou gravação: pede um número (10), manda o nome do campo (11) e lê (12) ou grava (13) com esse número.
//   O nome do aparelho (DeviceName, o mesmo do Converters Setup) é do sistema: mesmo caminho, mas pedidos 1 a 4 do tipo class/interface.
const cube = require('./cube');
const VID = 0x1edb, COM_LUT = 0xbe89, PEDACO = 4096;
const OUTROS = { 0xbe0c: 'Micro Converter BiDirectional SDI/HDMI', 0xbe79: 'Micro Converter BiDirectional SDI/HDMI 3G', 0xbe77: 'Micro Converter SDI to HDMI 12G', 0xbe90: 'Micro Converter SDI to HDMI 3G', 0xbe91: 'Micro Converter HDMI to SDI 3G', 0xbdf2: 'Mini Converter SDI to HDMI 6G' };
const LUT = { requestType: 'vendor', recipient: 'device', base: 10 }, SISTEMA = { requestType: 'class', recipient: 'interface', base: 1 };
const SAIDAS = { sdi: 'LutSdiOutEnable', hdmi: 'LutHdmiOutEnable' };

let lib; function usb() { if (lib === undefined) { try { lib = require(process.env.VMSLINK_USB || 'usb').usb; } catch { lib = null; } } return lib; }

const PADRAO = 'Micro Converter BiDirectional 12G', texto = (b) => { const f = b.indexOf(0); return b.subarray(0, f < 0 ? b.length : f).toString('utf8').replace(/[\x00-\x1f\x7f]/g, '').trim(); };

// O nome que cabe no conversor. "fim" marca a LUT com Proc Amp e nunca é cortado.
function nomeCurto(nome, fim = '') { let s = nome.replace(/[/\\:\x00-\x1f]/g, ' ').trim(); while (Buffer.byteLength(s + fim) > 63) s = [...s].slice(0, -1).join('').trim(); return s + fim; }

class Conversor {
  constructor(d) { this.d = d; this.nome = PADRAO; this.serie = d.serialNumber || ''; }
  // Abre só na hora de usar e solta em seguida, para o Converters Setup também poder abrir.
  async usa(fn) {
    try { await this.d.open(); } catch (e) { throw new Error(process.platform === 'win32' ? 'no Windows o driver da Blackmagic não deixa o VMSLink usar o conversor. Ligue o USB num Mac com a ponte.' : `não consegui abrir o conversor (${e.message}). Feche o Blackmagic Converters Setup e tente de novo.`); }
    try { return await fn(); } finally { await this.d.close().catch(() => {}); }
  }
  async entra(passo, value, n, g = LUT) { const r = await this.d.controlTransferIn({ requestType: g.requestType, recipient: g.recipient, request: g.base + passo, value, index: 0 }, n, 5000); if (r.status !== 'ok' || !r.data) throw new Error('o conversor não respondeu'); return Buffer.from(r.data.buffer, r.data.byteOffset, r.data.byteLength); }
  async sai(passo, value, dados, g = LUT) { const r = await this.d.controlTransferOut({ requestType: g.requestType, recipient: g.recipient, request: g.base + passo, value, index: 0 }, dados, 10000); if (r.status !== 'ok' || r.bytesWritten !== dados.length) throw new Error('o conversor não aceitou os dados'); }
  async campo(nome, g) { const t = await this.entra(0, 0, 2, g); if (t.length !== 2) throw new Error('resposta inesperada do conversor'); const n = t.readUInt16LE(0); await this.sai(1, n, Buffer.from(nome), g); return n; }
  async ler(nome, n, g) { return this.entra(2, await this.campo(nome, g), n, g); }
  async gravar(nome, dados, anda) { const t = await this.campo(nome); for (let i = 0; i < dados.length; i += PEDACO) { await this.sai(3, t, dados.subarray(i, i + PEDACO)); anda?.(Math.min(1, (i + PEDACO) / dados.length)); } }
  async saida(nome) { const b = await this.ler(SAIDAS[nome], 1); if (b.length !== 1 || ![0, 1, 0xff].includes(b[0])) throw new Error('o conversor respondeu um valor que não conheço'); return b[0] > 0; /* o PyATEM anota 0xff como ligado */ }
  async nomeLut() { return texto(await this.ler('LutName', 255)); }
  // Alguns sistemas só deixam falar com a parte de sistema do aparelho depois de reservar a interface dele.
  async sistema(fn) {
    try { return await fn(); } catch { if (!this.d.configuration) await this.d.selectConfiguration(1); await this.d.claimInterface(0); try { return await fn(); } finally { await this.d.releaseInterface(0).catch(() => {}); } }
  }
  // O nome não é essencial: se o aparelho não responder, fica o nome do modelo e a LUT segue funcionando.
  async leNome() { if (this.semNome) return; try { this.nome = await this.sistema(async () => texto(await this.ler('DeviceName', 255, SISTEMA))) || PADRAO; } catch { this.semNome = true; } }
  renomear(nome) {
    return this.usa(async () => {
      await this.sistema(async () => { const t = await this.campo('DeviceName', SISTEMA); await this.sai(3, t, Buffer.from(nome), SISTEMA); });
      this.semNome = false; await this.leNome(); if (this.nome !== nome) throw new Error('o conversor não confirmou o nome');
    });
  }
  estadoAtual() { return this.usa(async () => { const e = { lut: await this.nomeLut(), sdi: await this.saida('sdi'), hdmi: await this.saida('hdmi'), serie: this.serie }; await this.leNome(); return e; }); }
  ligarSaida(nome, on) { return this.usa(async () => { if (!Object.hasOwn(SAIDAS, nome)) throw new Error('saída desconhecida'); await this.gravar(SAIDAS[nome], Buffer.from([on ? 1 : 0])); if (await this.saida(nome) !== !!on) throw new Error('o conversor não confirmou a mudança'); }); }
  // Liga ou desliga as duas saídas de uma vez e devolve como elas estavam.
  async ativar(on, quais) { const { sdi, hdmi } = await this.estadoAtual(), antes = { sdi, hdmi }; for (const k of Object.keys(SAIDAS)) { const v = !!on && !!quais[k]; if (v !== antes[k]) await this.ligarSaida(k, v); } return antes; }
  enviar(nome, lut, anda) {
    const dados = cube.empacota(cube.para33(lut)), curto = nomeCurto(nome);
    return this.usa(async () => {
      try { await this.gravar('LutData', dados, anda); await this.gravar('LutName', Buffer.from(curto)); } catch (e) { throw new Error(`a gravação parou no meio (${e.message}). Mande a LUT de novo antes de usar o conversor.`); }
      if (await this.nomeLut() !== curto) throw new Error('o conversor não confirmou a LUT nova. Mande de novo.');
    });
  }
}

// Lista o que está no USB. Sem a biblioteca (celular Android, por exemplo) devolve null.
async function procura() {
  if (!usb()) return null;
  const vistos = new Set(), lugar = (d) => `${d.bus}-${d.address}`;
  return (await usb().getDevices()).filter((d) => d.vendorId === VID && (d.productId === COM_LUT || OUTROS[d.productId])).map((d) => {
    let id = `usb/${d.productId.toString(16)}/${d.serialNumber || lugar(d)}`; if (vistos.has(id)) id += '/' + lugar(d); vistos.add(id); // dois com a mesma série não viram um só
    return { id, d, semLut: d.productId === COM_LUT ? '' : OUTROS[d.productId] };
  });
}
module.exports = { Conversor, procura, nomeCurto };
