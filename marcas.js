// Câmeras de outras marcas no app.
//   Pela rede (RED, Z CAM, Canon, Sony, Nikon, Lumix, PTZ, Panasonic): a ponte fala com a câmera e o app manda as mesmas ações das Blackmagic.
//   Por Bluetooth (GoPro e DJI Osmo): o próprio app fala com a câmera, sem ponte.
// cam.caps = ações que a câmera tem. Sem caps (Blackmagic) o app mostra tudo.
(function (root) {
  const T = root.CamTransports, BleCam = T.BleCam;
  const MARCAS = {
    red: { nome: 'RED', ex: '192.168.0.20', dica: 'KOMODO, KOMODO-X, V-RAPTOR. Na câmera, ligue o Wi-Fi ou a rede e o controle externo (RCP2).' },
    sony: { nome: 'Sony', ex: '192.168.0.20', dica: 'FX3, FX30, FX2, a7 IV, a7S III, a1… Na câmera, ligue Controle pelo PC (PC Remote) por Wi-Fi ou LAN e desligue a Autenticação de acesso.' },
    canon: { nome: 'Canon', ex: '192.168.0.20:8080', senha: true, dica: 'EOS R1, R5, R5 II, R6, R6 II, R6 III, R8, R50 V… Usa a CCAPI. Em parte dos modelos a Canon pede uma ativação única por USB.' },
    canonxc: { nome: 'Canon XC', ex: '192.168.0.20', senha: true, dica: 'PTZ CR-N e CR-X, XF605 e Cinema EOS (C50, C80, C300 III, C400, C500 II). Ligue o protocolo XC na câmera. O REC aparece só nas que gravam em cartão.' },
    zcam: { nome: 'Z CAM', ex: '10.98.32.1', dica: 'Linha E2 e E2-F. Na câmera, ligue a rede ou o Wi-Fi.' },
    nikon: { nome: 'Nikon', ex: '192.168.0.20', dica: 'ZR, Z6III, Z8, Z9. Na câmera, use Conectar ao PC e aceite o pareamento.' },
    lumix: { nome: 'Lumix', ex: '192.168.54.1', dica: 'S5, S5 II, GH5, GH6, GH7. Na câmera: Wi-Fi, Nova conexão, Controle remoto. Aceite VMSLink na tela dela.' },
    visca: { nome: 'PTZ', ex: '192.168.0.88', dica: 'Sony SRG/BRC/FR7, BirdDog, PTZOptics, AVer, Lumens, NewTek, Marshall e outras com VISCA over IP. O REC não existe nesse protocolo.' },
    panasonic: { nome: 'Panasonic', ex: '192.168.0.10', dica: 'PTZ AW-HE e AW-UE, e filmadoras CX350 e CX4000 com o controle por IP ligado.' },
    gopro: { nome: 'GoPro', ble: true, dica: 'HERO9 ou mais nova. Na câmera: Conexões, Conectar dispositivo.' },
    osmo: { nome: 'DJI Osmo', ble: true, dica: 'Osmo Action 4, 5 Pro e 6, e Osmo 360. Deixe a câmera ligada por perto e aceite na tela dela.' },
  };

  // ---------------- Rede, pela ponte ----------------
  const marcaBus = {
    send: () => false, ready: () => false, cams: new Set(), pedidos: new Map(), n: 0,
    receber(m) {
      if (m.rid && this.pedidos.has(m.rid)) { const p = this.pedidos.get(m.rid); this.pedidos.delete(m.rid); if (m.type === 'marcaAberta') p.ok(m); else p.no(new Error(m.msg)); return; }
      for (const c of this.cams) if (c.id === m.id) c.daPonte(m);
    },
    pedir(m, ms = 45000) {
      return new Promise((ok, no) => {
        const rid = 'm' + ++this.n, t = setTimeout(() => { this.pedidos.delete(rid); no(new Error('a câmera não respondeu')); }, ms);
        this.pedidos.set(rid, { ok: (x) => { clearTimeout(t); ok(x); }, no: (e) => { clearTimeout(t); no(e); } });
        if (!this.send({ ...m, rid })) { clearTimeout(t); this.pedidos.delete(rid); no(new Error('ponte desconectada')); }
      });
    },
    caiu() { for (const [, p] of this.pedidos) p.no(new Error('ponte desconectada')); this.pedidos.clear(); for (const c of this.cams) if (!c.closed) c.onUpdate('link', 'reconectando'); },
    async voltou() { for (const c of [...this.cams]) if (!c.closed) c.reabrir(); },
  };
  class MarcaCam {
    constructor(log, marca, host, acesso) {
      this.marca = marca; this.kind = MARCAS[marca]?.nome || marca; this.log = log; this.acesso = acesso || {}; this.outputs = []; this.mon = {}; this.caps = [];
      this.host = String(host).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''); this.name = `${this.kind} ${this.host.replace(/:/g, ' ')}`; this.onUpdate = () => {}; this.onClose = () => {};
    }
    async open() {
      for (let i = 0; i < 40 && !marcaBus.ready(); i++) await new Promise((r) => setTimeout(r, 200));
      if (!marcaBus.ready()) throw new Error('para câmeras de outras marcas pela rede, abra o VMSLink pela ponte (http://localhost:9911) ou conecte a ponte na aba Setup');
      this.ficha(await marcaBus.pedir({ type: 'marcaAbrir', marca: this.marca, host: this.host, ...this.acesso })); marcaBus.cams.add(this);
      this.acesso = {}; // a senha fica guardada só na ponte
    }
    ficha(m) { this.id = m.id; this.name = m.nome; this.model = m.modelo; this.caps = m.acoes || []; this.faixas = m.faixas || {}; this.aprox = m.aprox; this.lastRx = Date.now(); }
    async reabrir() { try { this.ficha(await marcaBus.pedir({ type: 'marcaAbrir', marca: this.marca, host: this.host })); if (this.closed) return marcaBus.send({ type: 'marcaFechar', id: this.id }); this.onUpdate('link', 'ok'); } catch (e) { this.log('!', `${this.name}: ${e.message}`); if (!this.closed) setTimeout(() => { if (!this.closed && marcaBus.ready()) this.reabrir(); }, 5000); } }
    daPonte(m) {
      if (m.type === 'marcaUpd') { if (m.k !== 'link') this.lastRx = Date.now(); if (m.k === 'vivo') return; if (m.k !== 'timecode') this.log('←', `${this.name} ${m.k} ${JSON.stringify(m.v)}`); this.onUpdate(m.k, m.v); }
      else if (m.type === 'marcaAberta') { this.ficha(m); this.onUpdate('caps', this.caps); } else if (m.type === 'marcaLog') this.log(m.ic, `${this.name}: ${m.msg}`);
    }
    close() { this.closed = true; marcaBus.cams.delete(this); marcaBus.send({ type: 'marcaFechar', id: this.id }); this.onClose(); }
    async do(action, ...args) {
      if (action === 'mediaList' || action === 'recPoll') return;
      this.log('→', `${this.name} ${action}(${args.map((x) => (typeof x === 'number' ? +x.toFixed(3) : x)).join(', ')})`);
      if (!marcaBus.send({ type: 'marcaCmd', id: this.id, action, args })) this.log('!', `${this.name}: ponte desconectada, comando não enviado`);
    }
  }

  const bytes = (dv) => new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength), le = (v, n) => Array.from({ length: n }, (_, i) => Math.floor(v / 256 ** i) & 255);
  // ---------------- Bluetooth: base comum de GoPro e Osmo (a reconexão é a mesma das Blackmagic) ----------------
  class BleMarca extends BleCam {
    constructor(log, marca, device, nameHint) { super(log, device, nameHint); this.marca = marca; this.kind = MARCAS[marca].nome; this.ble = true; this.outputs = []; this.mon = {}; this.nq = Promise.resolve(); }
    async open() {
      const dev = this.device || await navigator.bluetooth.requestDevice(this.busca()); this.dev = dev; this.id = dev.id; this.name = String(dev.name || this.nameHint || this.kind).replace(/:/g, ' ');
      dev.addEventListener('gattserverdisconnected', () => { clearInterval(this.pulso); this.onDrop(); }); await this.connectGatt(dev);
    }
    async ouvir(svc, uuid, fn) { const c = await svc.getCharacteristic(uuid); await c.startNotifications(); if (!c._vms) { c._vms = true; c.addEventListener('characteristicvaluechanged', (ev) => { this.lastRx = Date.now(); fn(bytes(ev.target.value)); }); } return c; }
    escreve(c, arr) { const p = this.nq.catch(() => {}).then(() => { const v = Uint8Array.from(arr); return c.properties && !c.properties.write && c.writeValueWithoutResponse ? c.writeValueWithoutResponse(v) : c.writeValue(v); }); this.nq = p; return p; }
    close() { clearInterval(this.pulso); super.close(); }
    async do(action, ...a) {
      if (action === 'mediaList') return; if (!this.caps.includes(action)) { this.log('·', `${this.name}: "${action}" não existe nesta câmera pelo Bluetooth`); return; }
      this.log('→', `${this.name} ${action}(${a.join(', ')})`); if (!this.out) return this.log('!', `${this.name}: sem conexão, comando não enviado`);
      try { await this.manda(action, a); } catch (e) { this.log('!', `${this.name}: ${e.message}`); }
    }
  }

  // GoPro (Open GoPro, documentação pública)
  const GP = (n) => `b5f9${n}-aa8d-11e3-9046-0002a5d5c51b`, GP_FPS = { 0: 240, 1: 120, 2: 100, 5: 60, 6: 50, 8: 30, 9: 25, 10: 24, 13: 200 }, GP_RES = { 1: [3840, 2160], 4: [2704, 1520], 9: [1920, 1080], 100: [5312, 2988] };
  class GoProCam extends BleMarca {
    constructor(log, device, nameHint) { super(log, 'gopro', device, nameHint); this.caps = ['record', 'fps']; }
    busca() { return { filters: [{ services: [0xfea6] }], optionalServices: [GP('0001'), GP('0090')] }; }
    async connectGatt(dev) {
      const g = await dev.gatt.connect(); const svc = await g.getPrimaryService(0xfea6);
      try { await (await (await g.getPrimaryService(GP('0001'))).getCharacteristic(GP('0002'))).readValue(); } catch (e) { this.log('·', `${this.name}: pareamento: ${e.message}`); } // leitura protegida: faz o sistema parear
      const monta = {}; const junta = (canal, fn) => (u) => {
        const m = monta[canal] || (monta[canal] = { tam: 0, d: [] });
        if (u[0] & 0x80) m.d.push(...u.slice(1)); else { const t = (u[0] >> 5) & 3, h = t === 0 ? 1 : t === 1 ? 2 : 3; m.tam = t === 0 ? u[0] & 31 : t === 1 ? ((u[0] & 31) << 8) | u[1] : (u[1] << 8) | u[2]; m.d = [...u.slice(h)]; }
        if (m.d.length >= m.tam && m.tam) { const d = m.d.slice(0, m.tam); m.tam = 0; m.d = []; fn(d); }
      };
      await this.ouvir(svc, GP('0073'), junta('cmd', (d) => { if (d[1]) this.log('!', `${this.name}: a GoPro recusou o comando ${d[0]} (código ${d[1]})`); }));
      await this.ouvir(svc, GP('0075'), junta('set', () => {})); await this.ouvir(svc, GP('0077'), junta('q', (d) => this.resposta(d)));
      const cmd = await svc.getCharacteristic(GP('0072')), set = await svc.getCharacteristic(GP('0074')), q = await svc.getCharacteristic(GP('0076')); this.set = set;
      try { const nome = [...new TextEncoder().encode('VMSLink')], p = [3, 1, 8, 1, 18, nome.length, ...nome]; await this.escreve(await (await g.getPrimaryService(GP('0090'))).getCharacteristic(GP('0091')), [p.length, ...p]); } catch {} // modelos novos pedem o fim do pareamento
      this.out = cmd; await this.escreve(q, [3, 0x52, 2, 3]); await this.escreve(q, [5, 0x53, 10, 35, 54, 70]);
      clearInterval(this.pulso); this.pulso = setInterval(() => this.escreve(set, [3, 0x5b, 1, 0x42]).catch(() => {}), 3000);
    }
    resposta(d) {
      const id = d[0]; if (d[1]) return; const num = (v) => v.reduce((a, x) => a * 256 + x, 0), ehStatus = id === 0x53 || id === 0x93 || id === 0x13;
      for (let i = 2; i + 1 < d.length;) {
        const k = d[i], n = d[i + 1], v = num(d.slice(i + 2, i + 2 + n)); i += 2 + n; if (!n) continue;
        if (!ehStatus) { if (k === 2 && GP_RES[v]) this.onUpdate('res', GP_RES[v]); if (k === 3 && GP_FPS[v]) this.onUpdate('fps', String(GP_FPS[v])); continue; }
        if (k === 10) this.onUpdate('recording', v === 1); if (k === 70) this.onUpdate('battery', { pct: v });
        if (k === 35) this.rem = v; if (k === 54) this.free = v * 1024; if (k === 35 || k === 54) this.onUpdate('cards', this.free === 0 ? [] : [{ dev: 'cartão', vol: '', ...(this.free != null ? { free: this.free } : {}), ...(this.rem != null ? { rem: this.rem } : {}) }]);
      }
    }
    async manda(a, x) {
      if (a === 'record') return this.escreve(this.out, [3, 1, 1, x[0] ? 1 : 0]);
      const alvo = parseFloat(x[0]), k = Object.keys(GP_FPS).reduce((m, i) => (Math.abs(GP_FPS[i] - alvo) < Math.abs(GP_FPS[m] - alvo) ? i : m)); return this.escreve(this.set, [3, 3, 1, +k]);
    }
  }

  // DJI Osmo (protocolo R-SDK, publicado pela DJI)
  const crc = (d, poly) => { let c = 0x3aa3; for (const x of d) { c ^= x; for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ poly : c >>> 1; } return c >>> 0; };
  const osmoQuadro = (tipo, seq, set, id, dados) => { const n = 18 + dados.length, h = [0xaa, n & 255, n >> 8, tipo, 0, 0, 0, 0, seq & 255, (seq >> 8) & 255], b = [...h, ...le(crc(h, 0xa001), 2), set, id, ...dados]; return [...b, ...le(crc(b, 0xedb88320), 4)]; };
  class OsmoCam extends BleMarca {
    constructor(log, device, nameHint) {
      super(log, 'osmo', device, nameHint); this.caps = ['record']; this.seq = 0; this.espera = {};
      let eu = null; try { eu = JSON.parse(localStorage.getItem('osmoEu') || 'null'); } catch {} if (!eu) { eu = { id: 1 + Math.floor(Math.random() * 0x7ffffffe), mac: Array.from({ length: 6 }, (_, i) => (i ? Math.floor(Math.random() * 256) : 2)) }; try { localStorage.setItem('osmoEu', JSON.stringify(eu)); } catch {} } this.eu = eu;
    }
    busca() { return { filters: [{ services: [0xfff0] }, { namePrefix: 'Osmo' }, { namePrefix: 'OA' }, { manufacturerData: [{ companyIdentifier: 0x08aa }] }], optionalServices: [0xfff0] }; }
    async connectGatt(dev) {
      const svc = await (await dev.gatt.connect()).getPrimaryService(0xfff0); this.buf = []; await this.ouvir(svc, 0xfff4, (u) => this.chegou(u)); this.cw = await svc.getCharacteristic(0xfff5);
      const chave = 'osmoOk:' + dev.id, novo = localStorage.getItem(chave) !== '1'; if (!await this.parear(novo ? 1 : 0) && (novo || !await this.parear(1))) throw new Error('a DJI não aceitou a conexão. Aceite na tela da câmera');
      try { localStorage.setItem(chave, '1'); } catch {} this.out = this.cw; await this.envia(2, 0x1d, 0x05, [3, 20, 0, 0, 0, 0]);
      clearInterval(this.pulso); this.pulso = setInterval(() => { if (Date.now() - (this.lastRx || 0) > 3000 && this.out) this.envia(2, 0x1d, 0x05, [3, 20, 0, 0, 0, 0]).catch(() => {}); }, 3000);
    }
    envia(tipo, set, id, dados, seq) { return this.escreve(this.cw, osmoQuadro(tipo, seq ?? ++this.seq, set, id, dados)); }
    async parear(modo) {
      const ok = new Promise((r) => { this.aceite = r; setTimeout(() => r(false), modo ? 30000 : 6000); });
      await this.envia(2, 0x00, 0x19, [...le(this.eu.id, 4), 6, ...this.eu.mac, ...Array(10).fill(0), ...le(0, 4), 0, modo, ...le(Math.floor(Math.random() * 10000), 2), 0, 0, 0, 0]); return ok;
    }
    chegou(u) {
      this.buf.push(...u); for (;;) {
        const i = this.buf.indexOf(0xaa); if (i < 0) { this.buf = []; return; } if (i) this.buf.splice(0, i); if (this.buf.length < 12) return;
        const n = (this.buf[1] | (this.buf[2] << 8)) & 0x3ff; if (n < 18 || crc(this.buf.slice(0, 10), 0xa001) !== (this.buf[10] | (this.buf[11] << 8))) { this.buf.shift(); continue; } if (this.buf.length < n) return;
        const q = this.buf.splice(0, n); if (crc(q.slice(0, n - 4), 0xedb88320) !== ((q[n - 4] | (q[n - 3] << 8) | (q[n - 2] << 16) | (q[n - 1] << 24)) >>> 0)) continue; this.quadro(q[3], q[8] | (q[9] << 8), q[12], q[13], q.slice(14, n - 4));
      }
    }
    quadro(tipo, seq, set, id, d) {
      const resp = tipo & 0x20;
      if (set === 0 && id === 0x19) {
        if (resp) { if (d[4]) this.aceite?.(false); return; }
        const aceita = d[26] === 2 && !(d[27] | (d[28] << 8)); this.envia(0x20, 0, 0x19, [...le(this.eu.id, 4), 0, 0, 0, 0, 0], seq).then(() => this.aceite?.(aceita)).catch(() => {}); return;
      }
      if (set === 0x1d && id === 0x03 && resp && d[0]) this.log('!', `${this.name}: a DJI recusou o REC (código ${d[0]})`);
      if (set === 0x1d && id === 0x02 && d.length > 26) {
        this.onUpdate('recording', d[1] === 3); if (d.length > 37 && d[37] <= 100) this.onUpdate('battery', { pct: d[37] });
        const u32 = (i) => (d[i] | (d[i + 1] << 8) | (d[i + 2] << 16) | (d[i + 3] << 24)) >>> 0; this.onUpdate('cards', [{ dev: 'cartão', vol: '', free: u32(15) * 1048576, rem: u32(23) }]);
      }
    }
    manda(a, x) { return this.envia(2, 0x1d, 0x03, [...le(this.eu.id, 4), x[0] ? 0 : 1, 0, 0, 0, 0]); }
  }
  const criar = (log, marca, e = {}) => (marca === 'gopro' ? new GoProCam(log, e.device, e.name) : marca === 'osmo' ? new OsmoCam(log, e.device, e.name) : new MarcaCam(log, marca, e.host, e.acesso));
  Object.assign(T, { MARCAS, MarcaCam, GoProCam, OsmoCam, marcaBus, criarMarca: criar, osmoQuadro });
})(typeof window !== 'undefined' ? window : globalThis);
