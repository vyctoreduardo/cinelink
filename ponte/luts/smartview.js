// Monitor Blackmagic SmartView pela rede: SmartView Ethernet Protocol 1.4 (manual da Blackmagic), texto na porta TCP 9992.
// Ao conectar ele conta o estado inteiro e depois avisa cada mudança. Um pedido é um bloco terminado por linha vazia; a resposta é ACK ou NAK.
// Pela rede só dá para escolher entre as LUTs guardadas nele (LUT: 0, 1 ou NONE). Os arquivos .cube entram pelo programa SmartView Setup.
const net = require('net'), limpo = (s) => String(s || '').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 60);

class SmartView {
  constructor(host) { [this.ip, this.porta] = host.split(':'); this.serie = host; this.nome = 'SmartView'; this.modelo = ''; this.blocos = {}; }
  async conectar(prazo = 4000) {
    this.fechaVivo(); this.blocos = {}; let resto = ''; const s = this.s = net.connect({ host: this.ip, port: +this.porta || 9992 }); s.setEncoding('utf8'); s.setNoDelay(true); s.setKeepAlive(true, 5000);
    s.on('error', () => {}); s.on('close', () => { if (this.s === s) this.s = null; this.espera?.(new Error('o SmartView fechou a conexão')); });
    await new Promise((ok, no) => {
      const t = setTimeout(() => { s.destroy(); no(new Error('esse aparelho não respondeu como um SmartView')); }, prazo), fim = (e) => { clearTimeout(t); e ? no(e) : ok(); };
      s.on('data', (d) => {
        resto += d; if (resto.length > 1e5) return s.destroy(); let m;
        while ((m = /\r?\n\r?\n/.exec(resto))) { this.bloco(resto.slice(0, m.index)); resto = resto.slice(m.index + m[0].length); }
        if (this.blocos['SMARTVIEW DEVICE'] && this.blocos['MONITOR A']) fim();
      });
      s.on('close', () => fim(new Error('não achei nenhum SmartView nesse IP')));
    });
    this.sabeLut = 'lut' in this.blocos['MONITOR A'];
  }
  bloco(txt) {
    const [cab, ...linhas] = txt.split(/\r?\n/).map((x) => x.trim()).filter(Boolean); if (!cab) return;
    if (/^ACK$/i.test(cab)) return this.espera?.(); if (/^NAK$/i.test(cab)) return this.espera?.(new Error('o SmartView recusou o comando'));
    const b = this.blocos[cab.replace(/:$/, '').toUpperCase()] ||= {}; for (const l of linhas) { const i = l.indexOf(':'); if (i > 0) b[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); }
    const d = this.blocos['SMARTVIEW DEVICE']; if (d) { this.modelo = limpo(d.model) || 'SmartView'; this.nome = limpo(d.name) || this.modelo; }
  }
  manda(cab, campo, valor) {
    if (!this.s) throw new Error('o SmartView está desconectado');
    return new Promise((ok, no) => { const s = this.s, t = setTimeout(() => { this.espera = null; s.destroy(); no(new Error('o SmartView não respondeu')); }, 3000); this.espera = (e) => { this.espera = null; clearTimeout(t); e ? no(e) : ok(); }; s.write(`${cab}:\n${campo}: ${valor}\n\n`); });
  }
  async estadoAtual() { if (!this.s) await this.conectar(); const v = String(this.blocos['MONITOR A'].lut ?? '').toUpperCase(); return { modelo: this.modelo, semLut: !this.sabeLut, entrada: v === '0' ? 1 : v === '1' ? 2 : 0 }; }
  async escolher(n) { if (![0, 1, 2].includes(n)) throw new Error('o SmartView só guarda duas LUTs'); const v = n ? String(n - 1) : 'NONE'; await this.manda('MONITOR A', 'LUT', v); this.blocos['MONITOR A'].lut = v; /* quem pede só recebe o ACK, sem o valor novo */ }
  identificar() { return this.manda('MONITOR A', 'Identify', 'true'); }
  // Trocar o nome derruba a conexão do monitor, então confere conectando de novo.
  async renomear(nome) {
    await this.manda('SMARTVIEW DEVICE', 'Name', nome).catch((e) => { if (!/fechou/.test(e.message)) throw e; });
    for (let i = 0; ; i++) { await new Promise((r) => setTimeout(r, 600)); try { await this.conectar(); break; } catch (e) { if (i > 5) throw e; } }
    if (this.nome !== nome) throw new Error('o SmartView não confirmou o nome');
  }
  fechaVivo() { const s = this.s; this.s = null; s?.destroy(); }
}
module.exports = SmartView;
