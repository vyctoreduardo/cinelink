// Transportes: cada câmera conectada é um objeto com .do(acao, ...args) e .onUpdate(chave, valor)
// Ações comuns: focus, autoFocus, iris, autoIris, zoom, ois, iso, shutterAngle, shutterSpeed,
// wb(k, tint), autoWB, record(on), lift/gamma/gain/offset(r,g,b,y), contrast(pivot,adj), hueSat(h,s),
// lumaMix, resetColor, tools(flags), zebraLevel, peakingLevel, colorBars, codec(c,v), dynamicRange, audio(l,r)
(function (root) {
  const P = root.BMProto;
  const O = root.CamOutputs;
  const outKeyByBit = (bits) => Object.entries(O.OUTPUTS).filter(([, o]) => bits & o.bit).map(([k]) => k);

  // Converte o que a câmera manda para chaves comuns da interface
  function bleToUpdates({ category: k, param: p, values: v }) {
    const m = {
      '0.0': () => [['focus', v[0]]],
      '0.2': () => [['fstop', Math.sqrt(2 ** v[0])]],
      '0.3': () => [['iris', v[0]]],
      '0.8': () => [['zoom', v[0]]],
      '1.2': () => [['wb', v[0]], ['tint', v[1]]],
      '1.11': () => [['shutter', v[0] / 100 + '°']],
      '1.12': () => [['shutter', '1/' + v[0]]],
      '1.13': () => [['gainDb', v[0]]],
      '1.14': () => [['iso', v[0]]],
      '1.16': () => [['nd', Math.round(v[0] * 10) / 10], ...(v.length > 1 ? [['ndMode', v[1]]] : [])],
      '10.1': () => [['recording', v[0] === 2], ['media', { flags: v[2] ?? 0, slots: v.slice(3) }]],
      '1.8': () => [['sharp', v[0]]],
      '3.3': () => [['ovl', v.slice(0, 4)]], '4.0': () => [['bright', v[0]]], '4.2': () => [['zebraLvl', v[0]]], '4.3': () => [['peakLvl', v[0]]],
      '4.5': () => [['fa', v.slice(0, 2)]], '4.7': () => [['tcsrc', v[0]]],
      '1.15': () => [['dlut', { sel: v[0], on: !!v[1] }]],
      '1.9': () => { const M = { 24: '23.98', 30: '29.97', 48: '47.95', 60: '59.94' }; return [['fmt', v.slice()], ['res', [v[2], v[3]]], ['fps', v[4] & 1 && M[v[0]] ? M[v[0]] : String(v[0])], ['offSpeed', v[4] & 4 ? v[1] : 0]]; },
      '10.0': () => [['codec', [v[0], v[1]]]],
      '9.0': () => [['battery', { mv: v[0], pct: v[1], flags: v[2] }]],
      '1.7': () => [['dr', v[0]]],
      '1.0': () => [['fps', v[1] ? (v[0] === 24 ? '23.98' : v[0] === 30 ? '29.97' : v[0] === 60 ? '59.94' : v[0]) : String(v[0])]],
      '12.0': () => [['slate', { reel: v[0] }]],
      '12.2': () => [['slate', { scene: v }]],
      '12.3': () => [['slate', { take: v[0] }]],
      '4.1': () => outKeyByBit(v[1] ?? 0x1f).flatMap((out) => [['mon', { out, key: 'zebra', on: !!(v[0] & 1) }], ['mon', { out, key: 'focusAssist', on: !!(v[0] & 2) }], ['mon', { out, key: 'falseColor', on: !!(v[0] & 4) }]]),
      '3.0': () => outKeyByBit(v[1] ?? 0x1f).flatMap((out) => [['mon', { out, key: 'status', on: !!(v[0] & 1) }], ['mon', { out, key: 'frameGuide', on: !!(v[0] & 2) }], ['mon', { out, key: 'cleanFeed', on: !!(v[0] & 4) }]]),
      '8.0': () => [['lift', v.slice(0, 4)]], '8.1': () => [['gamma', v.slice(0, 4)]],
      '8.2': () => [['gain', v.slice(0, 4)]], '8.3': () => [['offset', v.slice(0, 4)]],
    }[k + '.' + p];
    return m ? m() : [];
  }

  // Ajuste que veio da mesa de cor/ATEM -> ação comum, que cada tipo de câmera sabe executar.
  // REC e áudio ficam de fora de propósito: a mesa não liga nem desliga gravação.
  function atemToAction({ cat, param, data }) {
    const v = data; if (!Array.isArray(v) || !v.length || !v.every(Number.isFinite)) return null;
    const four = (a) => (v.length >= 4 ? [a, v.slice(0, 4)] : null), pos = (a, x) => (x > 0 ? [a, [x]] : null);
    const m = {
      '0.0': () => ['focus', [v[0]]], '0.2': () => ['fstop', [Math.sqrt(2 ** v[0])]], '0.3': () => ['iris', [v[0]]], '0.8': () => ['zoom', [v[0]]],
      '1.1': () => pos('iso', v[0] * 100), '1.2': () => (v[0] > 0 ? ['wb', [v[0], v[1] || 0]] : null),
      '1.5': () => pos('shutterSpeed', v[0] > 0 ? Math.round(1e6 / v[0]) : 0), '1.8': () => ['sharpening', [v[0]]],
      '1.11': () => pos('shutterAngle', v[0] / 100), '1.12': () => pos('shutterSpeed', v[0]), '1.13': () => ['gainDb', [v[0]]], '1.14': () => pos('iso', v[0]),
      '1.16': () => ['nd', v.slice(0, 2)],
      '8.0': () => four('lift'), '8.1': () => four('gamma'), '8.2': () => four('gain'), '8.3': () => four('offset'),
      '8.4': () => (v.length >= 2 ? ['contrast', [v[0], v[1]]] : null), '8.5': () => ['lumaMix', [v[0]]], '8.6': () => (v.length >= 2 ? ['hueSat', [v[0], v[1]]] : null),
    }[cat + '.' + param];
    return m ? m() : null;
  }

  // ---------------- Bluetooth ----------------
  class BleCam {
    constructor(log, device = null, nameHint = '') {
      this.kind = 'Bluetooth'; this.log = log; this.device = device; this.nameHint = nameHint;
      this.queue = []; this.busy = false; this.onUpdate = () => {}; this.onClose = () => {};
    }
    async open() {
      const filters = this.nameHint ? [{ name: this.nameHint, services: [P.UUID.service] }, { services: [P.UUID.service] }] : [{ services: [P.UUID.service] }];
      const dev = this.device || await navigator.bluetooth.requestDevice({ filters, optionalServices: [0x180a] });
      this.dev = dev; this.id = dev.id; this.name = dev.name || this.nameHint || 'Câmera BT';
      dev.addEventListener('gattserverdisconnected', () => this.onDrop());
      await this.connectGatt(dev);
    }
    // Se o Bluetooth cair (câmera longe, desligou), tenta reconectar sozinho algumas vezes
    async onDrop() {
      this.out = null;
      if (this.closed || this.retrying) return;
      this.retrying = true; this.onUpdate('link', 'reconectando');
      for (let i = 0; i < 6 && !this.closed; i++) {
        await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
        try { await this.connectGatt(this.dev); this.retrying = false; this.onUpdate('link', 'ok'); this.log('✓', this.name + ' reconectada'); return; } catch (e) { this.log('!', `${this.name}: tentativa ${i + 1} — ${e.message}`); }
      }
      this.retrying = false; if (!this.closed) this.onClose();
    }
    async connectGatt(dev) {
      const svc = await (await dev.gatt.connect()).getPrimaryService(P.UUID.service);
      this.out = await svc.getCharacteristic(P.UUID.outgoing);
      this.mon = {};
      this.outputs = O.outputsForModel('');
      // Escrever 0x01 no status liga a câmera e dispara o pareamento (PIN de 6 dígitos na tela dela)
      try { await (await svc.getCharacteristic(P.UUID.status)).writeValue(new Uint8Array([1])); } catch (e) { this.log('!', 'status: ' + e.message); }
      try { await (await svc.getCharacteristic(P.UUID.deviceName)).writeValue(new TextEncoder().encode('VMSLink')); } catch {}
      // Modelo da câmera (Device Information 0x180A / 0x2A24) define quais saídas existem
      try {
        const di = await dev.gatt.getPrimaryService(0x180a);
        this.model = new TextDecoder().decode(await (await di.getCharacteristic(0x2a24)).readValue());
        this.outputs = O.outputsForModel(this.model);
        this.log('✓', `${this.name}: modelo ${this.model}`);
      } catch (e) { this.log('!', 'modelo: ' + e.message); }
      try {
        const inc = await svc.getCharacteristic(P.UUID.incoming);
        await inc.startNotifications();
        inc.addEventListener('characteristicvaluechanged', (ev) => {
          this.lastRx = Date.now();
          const u8 = new Uint8Array(ev.target.value.buffer);
          // Bateria (9.0) chega a cada segundo: não polui o log. Guarda o primeiro estado de formato/codec para diagnóstico.
          if (!(u8[4] === 9 && u8[5] === 0)) this.log('←', this.name + ' ' + P.hex(u8));
          if (u8[4] === 1 && u8[5] === 9) this.diag = Object.assign(this.diag || {}, { fmt: P.hex(u8) });
          if (u8[4] === 10 && u8[5] === 0) this.diag = Object.assign(this.diag || {}, { codec: P.hex(u8) });
          for (const c of P.parse(u8)) for (const [key, val] of bleToUpdates(c)) { if (key === 'fmt') { this.fmt = val; this.inFmt = val; continue; } if (key === 'codec') this.inCodec = val; if (key === 'recording') this.recRep = { on: !!val, t: Date.now() }; this.onUpdate(key, val); }
        });
      } catch (e) { this.log('!', 'notificações: ' + e.message); }
      try {
        const tc = await svc.getCharacteristic(P.UUID.timecode);
        await tc.startNotifications();
        tc.addEventListener('characteristicvaluechanged', (ev) => {
          this.lastRx = Date.now();
          const dv = ev.target.value; if (dv.byteLength < 4) return;
          const n = dv.getUint32(dv.byteLength - 4, true), b = (x) => ((x >> 4) & 0xf) * 10 + (x & 0xf);
          this.onUpdate('timecode', [24, 16, 8, 0].map((s) => String(b((n >> s) & 0xff)).padStart(2, '0')).join(':'));
        });
      } catch (e) { this.log('!', 'timecode: ' + e.message); }
      if (this.zoomAnda) { this.paraN = 0; this.do('zoomVel', 0); } // caiu com o zoom andando: para assim que volta
    }
    async close() {
      this.closed = true; this.onClose();
      if (this.zoomAnda && this.out) await Promise.race([this.do('zoomVel', 0), new Promise((r) => setTimeout(r, 400))]);
      this.dev?.gatt?.disconnect();
    }
    async sendRaw(pkt, note) {
      this.log('→', `${this.name} ${P.hex(pkt)}${note ? '  (' + note + ')' : ''}`);
      if (!this.out) return;
      while (this.busy) await new Promise((r) => setTimeout(r, 20));
      this.busy = true;
      try { await (this.out.writeValueWithResponse ? this.out.writeValueWithResponse(pkt) : this.out.writeValue(pkt)); }
      catch (e) { this.log('!', 'falha ao enviar: ' + e.message); }
      this.busy = false; if (this.queue.length) this.esvazia();
    }
    // Troca BRAW <-> ProRes: a câmera às vezes ignora o comando sozinho. Tenta vários jeitos e para no primeiro que a câmera confirmar.
    async codecSwitch(c, v, w, h) {
      const ok = () => this.inCodec && this.inCodec[0] === c;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const cat = (...ps) => { const out = new Uint8Array(ps.reduce((n, x) => n + x.byteLength, 0)); let o = 0; for (const x of ps) { out.set(new Uint8Array(x.buffer || x), o); o += x.byteLength; } return out; };
      const fm = (this.inFmt || this.fmt || [24, 0, w, h, 0]).slice();
      const win = !(w === 6144 && h === 3456) && /6k/i.test(this.model || '') && !(c === 2 && (w === 3840 || w === 1920));
      const fmtTo = (ww, hh, flags) => P.cmd.recordingFormat(fm[0], fm[1], ww, hh, flags);
      const fl = (fm[4] & ~2 & ~16) | (win ? 16 : 0);
      const tries = [
        ['codec sozinho', async () => this.sendRaw(P.cmd.codec(c, v), 'tentativa 1: codec')],
        ['codec + resolução no mesmo envio', async () => this.sendRaw(cat(P.cmd.codec(c, v), fmtTo(w, h, fl)), 'tentativa 2: codec + resolução juntos')],
        ['resolução + codec no mesmo envio', async () => this.sendRaw(cat(fmtTo(w, h, fl), P.cmd.codec(c, v)), 'tentativa 3: resolução + codec juntos')],
        ['codec duas vezes', async () => { await this.sendRaw(P.cmd.codec(c, v), 'tentativa 5: codec'); await wait(150); await this.sendRaw(P.cmd.codec(c, v), 'tentativa 5: codec de novo'); }],
      ];
      for (const [name, fn] of tries) {
        if (ok()) break;
        const r = await fn(); if (r === false) continue;
        for (let i = 0; i < 15 && !ok(); i++) await wait(100);
        if (ok()) { this.log('✓', `${this.name}: codec aceito (${name})`); break; }
      }
      if (!ok()) { this.log('!', `${this.name}: a câmera não trocou entre BRAW e ProRes. No firmware 8.1 das Pocket isso só funciona pelo menu da câmera; qualidade e resolução continuam pelo app.`); return; }
      await wait(400);
      if (this.inFmt && (this.inFmt[2] !== w || this.inFmt[3] !== h)) this.do('resolution', w, h, String(fm[0]));
    }
    async do(action, ...a) {
      if (action === 'codecSwitch') return this.codecSwitch(...a);
      if (action === 'mediaList') return this.onUpdate('cards', null);
      if (action === 'formatCard') return this.onUpdate('formatResult', { ok: false, msg: `Formatar não existe no protocolo ${this.kind === 'ATEM' ? 'da ATEM' : 'Bluetooth'} da Blackmagic. Use a conexão Rede ou o menu da câmera.` });
      const map = {
        focus: () => P.cmd.focus(a[0]), autoFocus: () => P.cmd.autoFocus(), iris: () => P.cmd.irisNorm(a[0]), fstop: () => P.cmd.fstop(a[0]),
        autoIris: () => P.cmd.autoIris(), zoom: () => P.cmd.zoomNorm(a[0]), zoomVel: () => P.cmd.zoomVel(a[0]), ois: () => P.cmd.ois(a[0]),
        iso: () => P.cmd.iso(a[0]), gainDb: () => P.cmd.gainDb(a[0]), shutterAngle: () => P.cmd.shutterAngle(a[0]), shutterSpeed: () => P.cmd.shutterSpeed(a[0]), nd: () => P.cmd.ndFilter(a[0], a[1]),
        wb: () => P.cmd.whiteBalance(a[0], a[1]), autoWB: () => P.cmd.autoWB(), record: () => P.cmd.record(a[0]),
        lift: () => P.cmd.lift(...a), gamma: () => P.cmd.gamma(...a), gain: () => P.cmd.gain(...a), offset: () => P.cmd.offset(...a),
        contrast: () => P.cmd.contrast(a[0], a[1]), hueSat: () => P.cmd.hueSat(a[0], a[1]), lumaMix: () => P.cmd.lumaMix(a[0]),
        resetColor: () => P.cmd.resetColor(), tools: () => P.cmd.displayTools(a[0]), zebraLevel: () => P.cmd.zebraLevel(a[0]),
        peakingLevel: () => P.cmd.peakingLevel(a[0]), colorBars: () => P.cmd.colorBars(a[0]), codec: () => P.cmd.codec(a[0], a[1]),
        dynamicRange: () => P.cmd.dynamicRange(a[0]), sharpening: () => P.packet(1, 8, P.T.int8, [a[0]]), overlays33: () => P.cmd.overlays33(a[0], a[1], a[2], a[3]), brightness: () => P.cmd.brightness(a[0]), tcSource: () => P.cmd.tcSource(a[0]), displayLut: () => P.packet(1, 15, P.T.int8, [a[0], a[1] ? 1 : 0]), audio: () => P.cmd.inputLevels(a[0], a[1]),
        clock: () => P.cmd.clock(a[0] ? new Date(a[0]) : new Date()), timezone: () => P.cmd.timezone(a[0]),
        headphones: () => P.cmd.headphones(a[0]), speaker: () => P.cmd.speaker(a[0]), audioInput: () => P.cmd.audioInput(a[0]), phantom: () => P.cmd.phantom(a[0]),
      };
      if (action === 'monitor') {
        const [out, key, on] = a, f = O.FEATURES.find((x) => x.key === key), o = O.OUTPUTS[out];
        if (!f?.ble || !o) { if (f) this.log('·', `${this.name}: "${f.label}" só existe pela conexão de rede`); return; }
        const m = this.mon[out] || (this.mon[out] = { tools: 0, overlay: 0 });
        const [grp, bit] = f.ble;
        m[grp] = on ? m[grp] | bit : m[grp] & ~bit;
        map.monitor = () => (grp === 'tools' ? P.cmd.displayTools(m.tools, o.bit) : P.cmd.overlays(m.overlay, o.bit));
        this.onUpdate('mon', { out, key, on });
      }
      if (action === 'slate') {
        const m = a[0], SHOT = { None: -1, WS: 0, MS: 1, MCU: 2, CU: 3, BCU: 4, ECU: 5 }, TT = { None: -1, PU: 0, VFX: 1, SER: 2 };
        const pk = [
          P.cmd.metaProject(m.project || ''), P.cmd.metaCameraId(m.camera || ''), P.cmd.metaOperator(m.operator || ''),
          P.cmd.metaDirector(m.director || ''), P.cmd.metaReel(+m.reel || 1), P.cmd.metaScene(m.scene || ''),
          P.cmd.metaTake(+m.take || 1, TT[m.takeType] ?? -1), P.cmd.metaSceneTags(SHOT[m.shot] ?? -1, m.location === 'Interior' ? 1 : 0, m.time === 'Night' ? 0 : 1),
          P.cmd.metaGoodTake(!!m.goodTake),
        ];
        if (m.lens) pk.push(P.cmd.metaLensType(m.lens));
        if (m.filter) pk.push(P.cmd.metaLensFilter(m.filter));
        for (const p of pk) { this.log('→', this.name + ' ' + P.hex(p)); this.queue.push(p); }
        if (this.out && !this.busy) { this.busy = true; while (this.queue.length) { const p = this.queue.shift(); try { await this.out.writeValue(p); } catch (e) { this.log('!', e.message); } } this.busy = false; }
        return;
      }
      if (action === 'record') this.onUpdate('recording', !!a[0]);
      if (action === 'fps') {
        // a = [fpsTexto, sensorFps (0 = off-speed desligado)]. Precisa do formato atual (largura/altura) que a câmera informa no 1.9.
        const f = parseFloat(a[0]), base = Math.round(f), m = f % 1 ? 1 : 0, off = +a[1] || 0;
        if (!this.fmt && a[2] && a[3]) this.fmt = [base, 0, a[2], a[3], 0];
        if (!this.fmt) { this.log('·', `${this.name}: a câmera ainda não informou o formato, tente de novo em instantes`); return; }
        this.fmt = [base, off, this.fmt[2], this.fmt[3], ((this.fmt[4] || 0) & ~0b111) | m | (off ? 4 : 0)];
        let flags = (this.fmt[4] || 0) & ~0b111; flags |= m; if (off) flags |= 4;
        map.fps = () => P.cmd.recordingFormat(base, off || 0, this.fmt[2], this.fmt[3], flags);
      }
      if (action === 'resolution') {
        // a = [largura, altura, fpsTexto, tentativa2]
        const retry = a[3];
        const f = parseFloat(a[2] || 24), base = Math.round(f) || 24;
        if (!this.fmt) this.fmt = [base, 0, a[0], a[1], f % 1 ? 1 : 0];
        // Modo janelado/escalado (bit 16), como a câmera espera: 6K cheio = desligado; demais resoluções do sensor 6K = ligado;
        // em ProRes, Ultra HD e HD mantêm o que a câmera já usa. Na segunda tentativa, inverte.
        let fl = this.fmt[4] & ~2;
        if (!retry) {
          const full6k = a[0] === 6144 && a[1] === 3456, prores = this.inCodec?.[0] === 2, keep = prores && (a[0] === 3840 || a[0] === 1920);
          if (!keep) fl = full6k ? fl & ~16 : (/6k/i.test(this.model || '') ? fl | 16 : fl);
        }
        this.fmt = [this.fmt[0], this.fmt[1], a[0], a[1], fl];
        const fm = this.fmt.slice(); map.resolution = () => P.cmd.recordingFormat(...fm);
        // Confere se a câmera aceitou; se não, tenta de novo trocando o modo "janelado" (recorte do sensor, ex.: 2.8K e 3.7K)
        const before = this.inFmt;
        setTimeout(() => {
          const f = this.inFmt;
          if (f && f[2] === a[0] && f[3] === a[1]) { this.log('✓', `${this.name}: resolução ${a[0]}×${a[1]} aceita`); return; }
          if (!retry) { this.log('·', `${this.name}: tentando ${a[0]}×${a[1]} com o modo janelado ${fm[4] & 16 ? 'desligado' : 'ligado'}`); this.fmt = [fm[0], fm[1], a[0], a[1], fm[4] ^ 16]; this.do('resolution', a[0], a[1], a[2], true); return; }
          this.log('!', `${this.name}: a câmera não aceitou a resolução ${a[0]}×${a[1]}` + (f ? ` (continua em ${f[2]}×${f[3]})` : f === before ? ' (ela não respondeu o formato)' : ''));
        }, 1200);
      }
      if (action === 'codec') {
        setTimeout(() => {
          const k = this.inCodec;
          if (k && k[0] === a[0] && k[1] === a[1]) this.log('✓', `${this.name}: codec aceito`);
          else if (k && k[0] !== a[0]) this.log('!', `${this.name}: a câmera não trocou para ${a[0] === 2 ? 'ProRes' : 'Blackmagic RAW'}. Nas Pocket isso é um bug conhecido do firmware pelo Bluetooth: troque a família de codec no menu da câmera; depois as qualidades e resoluções mudam por aqui.`);
          else this.log('!', `${this.name}: a câmera não confirmou o codec` + (k ? ` (continua em ${k[0] === 2 ? 'ProRes' : 'BRAW'} ${k[1]})` : ''));
        }, 1200);
      }
      if (action === 'focusAssistMode') map.focusAssistMode = () => P.packet(4, 5, P.T.int8, [a[0], a[1]]);
      if (action === 'frameGuideRatio') map.frameGuideRatio = () => P.cmd.frameGuideStyle(a[0]);
      if (!map[action]) { if (['frameGrids', 'safeArea'].includes(action)) this.log('·', `${this.name}: "${action}" só existe pela conexão de rede`); return; }
      const pkt = map[action]();
      this.log('→', this.name + ' ' + P.hex(pkt));
      if (!this.out) return;
      // zoom: na fila só fica o último pedido; senão a lente segue andando atrás de posições velhas depois de soltar
      if (pkt[4] === 0 && (pkt[5] === 8 || pkt[5] === 9)) this.queue = this.queue.filter((q) => !(q[4] === 0 && q[5] === pkt[5]));
      this.queue.push(pkt);
      return this.esvazia();
    }
    async esvazia() {
      if (this.busy) return;
      this.busy = true;
      while (this.queue.length) {
        const p = this.queue.shift(), ehVel = p[4] === 0 && p[5] === 9, parar = ehVel && !p[8] && !p[9];
        if (ehVel && !parar) this.zoomAnda = true;
        try { await (this.out.writeValueWithResponse ? this.out.writeValueWithResponse(p) : this.out.writeValue(p)); if (parar) { this.zoomAnda = false; this.paraN = 0; } }
        catch (e) {
          this.log('!', 'falha ao enviar: ' + e.message);
          // a parada do zoom não pode se perder: insiste, a não ser que já haja pedido mais novo
          if (parar && this.out && (this.paraN = (this.paraN || 0) + 1) < 6) { await new Promise((r) => setTimeout(r, 120)); if (!this.queue.some((q) => q[4] === 0 && q[5] === 9)) this.queue.unshift(p); }
        }
      }
      this.busy = false;
    }
  }

  // ---------------- Rede (REST API, firmware 8.6+) ----------------
  const BRAW_REST = { 0: 'BRaw:Q0', 1: 'BRaw:Q5', 2: 'BRaw:3_1', 3: 'BRaw:5_1', 4: 'BRaw:8_1', 5: 'BRaw:12_1', 7: 'BRaw:Q1', 8: 'BRaw:Q3' };
  const PRORES_REST = { 0: 'ProRes:HQ', 1: 'ProRes:422', 2: 'ProRes:LT', 3: 'ProRes:Proxy' };
  function codecFromRest(str) {
    for (const [v, n] of Object.entries(BRAW_REST)) if (n.toLowerCase() === String(str).toLowerCase()) return [3, +v];
    for (const [v, n] of Object.entries(PRORES_REST)) if (n.toLowerCase() === String(str).toLowerCase()) return [2, +v];
    return null;
  }
  class RestCam {
    constructor(host, log) {
      this.kind = 'Rede'; this.log = log; this.onUpdate = () => {}; this.onClose = () => {};
      this.host = host.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      // aberto pela ponte (porta 9911): passa pela ponte, sem CORS nem bloqueio de http
      this.viaBridge = typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && location.port === '9911';
      this.base = this.viaBridge ? `${location.origin}/rest/${encodeURIComponent(this.host)}/control/api/v1` : 'http://' + this.host + '/control/api/v1';
      this.name = this.host.replace(/\.local$/, '').replace(/-/g, ' ');
      this.display = 'LCD';
    }
    async req(method, path, body) {
      this.log('→', `${this.name} ${method} ${path} ${body ? JSON.stringify(body) : ''}`);
      const r = await fetch(this.base + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
      if (!r.ok) throw new Error(`${r.status} em ${path}`);
      const t = await r.text(); return t ? JSON.parse(t) : null;
    }
    async open() {
      const info = await this.req('GET', '/system/product').catch(() => null);
      if (info?.deviceName || info?.productName) this.name = info.deviceName || info.productName;
      await this.req('GET', '/video/iso'); // confirma que a API responde
      const disp = await this.req('GET', '/monitoring/display').catch(() => null);
      const list = disp?.displays || disp?.display || [];
      if (Array.isArray(list) && list.length) this.display = list[0];
      // Saídas reais da câmera, como ela mesma informa
      this.restName = {};
      for (const n of Array.isArray(list) ? list : []) { const k = O.canonFromRest(n); if (k && !this.restName[k]) this.restName[k] = n; }
      this.outputs = Object.keys(this.restName).length ? Object.keys(O.OUTPUTS).filter((k) => this.restName[k]) : O.outputsForModel(this.name);
      for (const out of this.outputs) for (const f of O.FEATURES) if (f.rest && this.restName[out])
        this.req('GET', `/monitoring/${encodeURIComponent(this.restName[out])}/${f.rest}`).then((d) => d && this.onUpdate('mon', { out, key: f.key, on: !!d.enabled })).catch(() => {});
      // Valores atuais
      const pull = async (path, fn) => { try { fn(await this.req('GET', path)); } catch {} };
      await Promise.all([
        pull('/video/iso', (d) => this.handle('/video/iso', d)), pull('/system/format', (d) => this.handle('/system/format', d)), pull('/video/gain', (d) => this.handle('/video/gain', d)), pull('/video/whiteBalance', (d) => this.handle('/video/whiteBalance', d)),
        pull('/video/whiteBalanceTint', (d) => this.handle('/video/whiteBalanceTint', d)), pull('/video/shutter', (d) => this.handle('/video/shutter', d)), pull('/video/ndFilter', (d) => this.handle('/video/ndFilter', d)), pull('/video/ndFilter/displayMode', (d) => this.handle('/video/ndFilter/displayMode', d)),
        pull('/lens/iris', (d) => this.handle('/lens/iris', d)), pull('/lens/focus', (d) => this.handle('/lens/focus', d)),
        pull('/lens/zoom', (d) => this.handle('/lens/zoom', d)),
        pull('/audio/channel/0/supportedInputs', (d) => { if (Array.isArray(d)) this.onUpdate('audInputs', d.map((x) => x.input || x).filter(Boolean)); }),
        pull('/audio/channel/0/input', (d) => d?.input && this.onUpdate('audSrc', { ch: 0, input: d.input })),
        pull('/audio/channel/1/input', (d) => d?.input && this.onUpdate('audSrc', { ch: 1, input: d.input })),
        pull('/audio/channel/0/phantomPower', (d) => d && this.onUpdate('audPh', { ch: 0, on: !!d.enabled })),
        pull('/audio/channel/1/phantomPower', (d) => d && this.onUpdate('audPh', { ch: 1, on: !!d.enabled })),
        pull('/system/supportedFormats', (d) => { if (Array.isArray(d?.supportedFormats)) this.onUpdate('supported', d.supportedFormats.map((x) => ({ w: x.recordResolution?.width, h: x.recordResolution?.height, codecs: x.codecs || [] }))); }), pull('/transports/0/record', (d) => this.handle('/transports/0/record', d)),
      ]);
      this.openSocket();
    }
    openSocket() {
      try {
        const ws = new WebSocket(this.viaBridge ? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/restws/${encodeURIComponent(this.host)}/control/api/v1/event/websocket` : 'ws://' + this.host + '/control/api/v1/event/websocket');
        this.ws = ws;
        ws.onopen = () => ws.send(JSON.stringify({ type: 'request', data: { action: 'subscribe', properties: [
          '/transports/0/record', '/transports/0/timecode', '/slates/nextClip', '/lens/focus', '/lens/iris', '/lens/zoom', '/video/iso', '/video/gain', '/video/whiteBalance',
          '/video/whiteBalanceTint', '/video/shutter', '/video/ndFilter', '/video/ndFilter/displayMode', '/colorCorrection/lift', '/colorCorrection/gamma', '/colorCorrection/gain', '/colorCorrection/offset', '/system/format'] } }));
        ws.onmessage = (ev) => {
          this.lastRx = Date.now();
          try {
            const m = JSON.parse(ev.data);
            if (m.type === 'event' && m.data?.action === 'propertyValueChanged') this.handle(m.data.property, m.data.value);
            else if (m.type === 'response' && m.data?.values) for (const [k, v] of Object.entries(m.data.values)) this.handle(k, v);
          } catch {}
        };
        ws.onclose = () => { if (!this.closed) setTimeout(() => this.openSocket(), 3000); };
      } catch (e) { this.log('!', 'websocket: ' + e.message); }
    }
    handle(prop, d) {
      if (!d) return;
      const u = this.onUpdate, cc = (x) => [x.red, x.green, x.blue, x.luma];
      switch (prop) {
        case '/transports/0/record': u('recording', !!d.recording); break;
        case '/slates/nextClip': if (d.clip) u('slate', { reel: d.clip.reel, scene: d.clip.scene, take: d.clip.take }); break;
        case '/transports/0/timecode': if (d.display || d.timeline) u('timecode', d.display || d.timeline); break;
        case '/lens/focus': u('focus', d.normalised); break;
        case '/lens/iris': u('iris', d.normalised); if (d.apertureNumber) u('fstop', d.apertureNumber / 100); else if (d.apertureStop != null) u('fstop', Math.sqrt(2 ** d.apertureStop)); break;
        case '/lens/zoom': u('zoom', d.normalised); break;
        case '/video/iso': u('iso', d.iso); break;
        case '/system/format': if (d.recordResolution?.width) u('res', [d.recordResolution.width, d.recordResolution.height]); if (d.codec) { const k = codecFromRest(d.codec); if (k) u('codec', k); } if (d.frameRate) u('fps', String(d.frameRate).replace(/\.00$/, '')); u('offSpeed', d.offSpeedEnabled ? +d.offSpeedFrameRate || 0 : 0); break;
        case '/video/gain': u('gainDb', d.gain); break;
        case '/video/whiteBalance': u('wb', d.whiteBalance); break;
        case '/video/whiteBalanceTint': u('tint', d.whiteBalanceTint); break;
        case '/video/shutter': u('shutter', d.shutterAngle ? d.shutterAngle / 100 + '°' : d.shutterSpeed ? '1/' + d.shutterSpeed : '—'); break; // a API REST manda o ângulo x100 (18000 = 180°)
        case '/video/ndFilter': if (d.stop != null) u('nd', +d.stop); break;
        case '/video/ndFilter/displayMode': if (d.displayMode) u('ndMode', { Stop: 0, Density: 1, Number: 1, Fraction: 2 }[d.displayMode] ?? 0); break;
        case '/colorCorrection/lift': u('lift', cc(d)); break;
        case '/colorCorrection/gamma': u('gamma', cc(d)); break;
        case '/colorCorrection/gain': u('gain', cc(d)); break;
        case '/colorCorrection/offset': u('offset', cc(d)); break;
      }
    }
    close() { this.closed = true; this.zv = 0; this.ws?.close(); this.onClose(); }
    // Um pedido de zoom por vez, sempre o mais novo: pedidos juntos chegavam fora de ordem e a lente ia e voltava
    async zoomPara(v) {
      this.zQuer = v; if (this.zIndo) return; this.zIndo = true;
      try { while (this.zQuer != null) { const q = this.zQuer; this.zQuer = null; await this.req('PUT', '/lens/zoom', { normalised: q }); } }
      finally { this.zIndo = false; }
    }
    // A API de rede não tem velocidade de zoom, só posição: a posição anda aos poucos enquanto a pessoa segura
    async zoomAndar(v) {
      this.zv = v; if (!v || this.zAnda) return; this.zAnda = true;
      try {
        let p = (await this.req('GET', '/lens/zoom'))?.normalised, t = Date.now();
        if (!Number.isFinite(p)) throw new Error('a câmera não informou a posição do zoom');
        while (this.zv && !this.closed) {
          await new Promise((r) => setTimeout(r, 60));
          const n = Date.now(), antes = p; p = Math.max(0, Math.min(1, p + this.zv * 0.4 * Math.min(0.25, (n - t) / 1000))); t = n;
          if (this.zv && p !== antes) await this.zoomPara(Math.round(p * 1e4) / 1e4);
        }
      } finally { this.zAnda = false; }
    }
    async do(action, ...a) {
      const rgb = (x) => ({ red: x[0], green: x[1], blue: x[2], luma: x[3] });
      const d = this.display;
      const map = {
        focus: ['PUT', '/lens/focus', { normalised: a[0] }],
        autoFocus: ['PUT', '/lens/focus/doAutoFocus', { position: { x: 0.5, y: 0.5 } }],
        iris: ['PUT', '/lens/iris', { normalised: a[0] }],
        fstop: ['PUT', '/lens/iris', { apertureNumber: Math.round(a[0] * 100) }],
        autoIris: ['PUT', '/video/autoExposure', { mode: 'OneShot', type: 'Iris' }],
        iso: ['PUT', '/video/iso', { iso: a[0] }],
        gainDb: ['PUT', '/video/gain', { gain: a[0] }],
        shutterAngle: ['PUT', '/video/shutter', { shutterAngle: Math.round(a[0] * 100) }],
        nd: ['PUT', '/video/ndFilter', { stop: a[0] }],
        shutterSpeed: ['PUT', '/video/shutter', { shutterSpeed: a[0] }],
        autoWB: ['PUT', '/video/whiteBalance/doAuto'],
        record: a[0] ? ['POST', '/transports/0/record'] : ['POST', '/transports/0/stop'],
        lift: ['PUT', '/colorCorrection/lift', rgb(a)], gamma: ['PUT', '/colorCorrection/gamma', rgb(a)],
        gain: ['PUT', '/colorCorrection/gain', rgb(a)], offset: ['PUT', '/colorCorrection/offset', rgb(a)],
        contrast: ['PUT', '/colorCorrection/contrast', { pivot: a[0], adjust: a[1] }],
        hueSat: ['PUT', '/colorCorrection/color', { hue: a[0], saturation: a[1] }],
        lumaMix: ['PUT', '/colorCorrection/lumaContribution', { lumaContribution: a[0] }],
        peakingLevel: ['PUT', '/monitoring/focusAssist', { mode: 'Peak', intensity: Math.round(a[0] * 100) }],
        audio: null,
      };
      try {
        if (action === 'zoom') await this.zoomPara(a[0]);
        else if (action === 'zoomVel') await this.zoomAndar(a[0]);
        else if (action === 'wb') {
          await this.req('PUT', '/video/whiteBalance', { whiteBalance: a[0] });
          await this.req('PUT', '/video/whiteBalanceTint', { whiteBalanceTint: a[1] });
        } else if (action === 'monitor') {
          const [out, key, on] = a, f = O.FEATURES.find((x) => x.key === key), name = this.restName?.[out];
          if (!f?.rest) { this.log('·', `${this.name}: "${f?.label}" não existe na API de rede`); return; }
          if (!name) return;
          await this.req('PUT', `/monitoring/${encodeURIComponent(name)}/${f.rest}`, { enabled: !!on });
          this.onUpdate('mon', { out, key, on });
        } else if (action === 'slate') {
          const m = a[0];
          await this.req('PUT', '/slates/nextClip', {
            clip: { reel: +m.reel || 1, scene: m.scene || '', take: +m.take || 1, shotType: m.shot || 'None', takeType: m.takeType || 'None',
              sceneLocation: m.location || 'Interior', sceneTime: m.time || 'Day', goodTake: !!m.goodTake },
            lens: { lensType: m.lens || '', filter: m.filter || '' },
            project: { projectName: m.project || '', director: m.director || '', camera: m.camera || '', cameraOperator: m.operator || '' },
          });
        } else if (action === 'focusAssistMode') {
          await this.req('PUT', '/monitoring/focusAssist', { mode: a[0] ? 'ColoredLines' : 'Peak', color: ['Red', 'Green', 'Blue', 'White', 'Black'][a[1]] });
        } else if (action === 'frameGuideRatio') {
          await this.req('PUT', '/monitoring/frameGuideRatio', { ratio: a[1] });
        } else if (action === 'frameGrids') {
          await this.req('PUT', '/monitoring/frameGrids', { frameGrids: a[0] });
        } else if (action === 'safeArea') {
          await this.req('PUT', '/monitoring/safeAreaPercent', { percent: a[0] });
        } else if (action === 'fps') {
          const off = +a[1] || 0;
          await this.req('PUT', '/system/format', { frameRate: String(a[0]), offSpeedEnabled: !!off, ...(off ? { offSpeedFrameRate: off } : {}) });
          this.onUpdate('fps', String(a[0])); this.onUpdate('offSpeed', off);
        } else if (action === 'resolution') {
          await this.req('PUT', '/system/format', { recordResolution: { width: a[0], height: a[1] } });
          this.onUpdate('res', [a[0], a[1]]);
        } else if (action === 'audioSource') {
          await this.req('PUT', `/audio/channel/${a[0]}/input`, { input: a[1] }); this.onUpdate('audSrc', { ch: a[0], input: a[1] });
        } else if (action === 'phantomCh') {
          await this.req('PUT', `/audio/channel/${a[0]}/phantomPower`, { enabled: !!a[1] }); this.onUpdate('audPh', { ch: a[0], on: !!a[1] });
        } else if (action === 'audioInput' || action === 'phantom') {
          // Na rede usamos a fonte/phantom por canal
        } else if (action === 'overlays33') {
          const R = ['', '2.40:1', '2.39:1', '2.35:1', '1.85:1', '16:9', '14:9', '4:3', '2:1', '4:5', '1:1'];
          if (a[0]) await this.req('PUT', '/monitoring/frameGuideRatio', { ratio: R[a[0]] });
          await this.req('PUT', '/monitoring/safeAreaPercent', { percent: a[2] });
          await this.req('PUT', '/monitoring/frameGrids', { frameGrids: ['Thirds', 'Crosshair', 'Dot', 'Horizon'].filter((_, i) => a[3] & (1 << i)) });
        } else if (action === 'sharpening') {
          await this.req('PUT', '/video/detailSharpening', { enabled: a[0] > 0 });
          if (a[0] > 0) await this.req('PUT', '/video/detailSharpeningLevel', { level: ['', 'Low', 'Medium', 'High'][a[0]] });
          this.onUpdate('sharp', a[0]);
        } else if (action === 'displayLut') {
          for (const n of Object.values(this.restName || {})) await this.req('PUT', `/monitoring/${encodeURIComponent(n)}/displayLUT`, { enabled: !!a[1] });
          this.onUpdate('dlut', { sel: a[0], on: !!a[1] });
        } else if (action === 'codecSwitch') {
          await this.do('codec', a[0], a[1]); await this.do('resolution', a[2], a[3]);
        } else if (action === 'codec') {
          const [c, v] = a; const s = c === 3 ? BRAW_REST[v] : PRORES_REST[v];
          if (s) { await this.req('PUT', '/system/codecFormat', { codec: s }); this.onUpdate('codec', [c, v]); }
        } else if (action === 'resetColor') {
          await Promise.all([
            this.req('PUT', '/colorCorrection/lift', rgb([0, 0, 0, 0])), this.req('PUT', '/colorCorrection/gamma', rgb([0, 0, 0, 0])),
            this.req('PUT', '/colorCorrection/gain', rgb([1, 1, 1, 1])), this.req('PUT', '/colorCorrection/offset', rgb([0, 0, 0, 0])),
            this.req('PUT', '/colorCorrection/contrast', { pivot: 0.5, adjust: 1 }), this.req('PUT', '/colorCorrection/color', { hue: 0, saturation: 1 }),
          ]);
        } else if (action === 'recPoll') {
          const d = await this.req('GET', '/transports/0/record'); this.lastRx = Date.now(); this.handle('/transports/0/record', d);
        } else if (action === 'mediaList') {
          const ws = await this.req('GET', '/media/workingset');
          const list = (ws?.workingset || []).filter((x) => x && x.deviceName).map((x) => ({ dev: x.deviceName, vol: x.volume || '', free: x.remainingSpace, total: x.totalSpace, clips: x.clipCount, rem: x.remainingRecordTime }));
          this.onUpdate('cards', list);
          const fs = await this.req('GET', '/media/devices/doformatSupportedFilesystems').catch(() => null);
          const arr = Array.isArray(fs) ? fs : fs?.supportedFilesystems || fs?.filesystems;
          if (Array.isArray(arr) && arr.length) this.onUpdate('fsList', arr.map(String));
        } else if (action === 'formatCard') {
          const [dev, volume, filesystem] = a;
          try {
            const k = await this.req('GET', `/media/devices/${encodeURIComponent(dev)}/doformat`);
            if (!k?.key) throw new Error('a câmera não devolveu a chave de formatação');
            await this.req('PUT', `/media/devices/${encodeURIComponent(dev)}/doformat`, { key: k.key, volume, filesystem });
            this.log('✓', `${this.name}: ${dev} formatado (${filesystem}, "${volume}")`);
            this.onUpdate('formatResult', { ok: true, msg: `Cartão ${dev} formatado como "${volume}" (${filesystem}).` });
          } catch (e) { this.onUpdate('formatResult', { ok: false, msg: 'A câmera recusou: ' + e.message }); }
          this.do('mediaList');
        } else if (action === 'audio') {
          await this.req('PUT', '/audio/channel/0/level', { normalised: a[0] });
          await this.req('PUT', '/audio/channel/1/level', { normalised: a[1] });
        } else if (map[action]) {
          const [m, p, b] = map[action];
          if (action === 'record' && a[0]) { try { const n = await this.req('GET', '/slates/nextClip'); this.onUpdate('clipName', n?.clip?.clipName || ''); } catch {} }
          await this.req(m, p, b);
          if (action === 'record') this.onUpdate('recording', !!a[0]);
        } else {
          this.log('·', `${this.name}: "${action}" não existe na API de rede, use Bluetooth para isso`);
        }
      } catch (e) { this.log('!', `${this.name}: ${e.message}`); }
    }
  }

  // ---------------- Demonstração ----------------
  class DemoCam {
    constructor(log, n) { this.kind = 'Demo'; this.name = 'Demo ' + n; this.log = log; this.onUpdate = () => {}; this.onClose = () => {}; this.frames = 0; }
    async open() {
      this.outputs = Object.keys(O.OUTPUTS);
      setTimeout(() => { this.onUpdate('fps', '24'); this.onUpdate('shutter', '180°'); this.onUpdate('iso', 800); this.onUpdate('fstop', 2.8); this.onUpdate('wb', 5600); this.onUpdate('tint', 0); this.onUpdate('nd', 0); }, 50);
      this.timer = setInterval(() => {
        if (this.rec) this.frames++;
        const f = this.frames, s = Math.floor(f / 24);
        this.onUpdate('timecode', [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60, f % 24].map((x) => String(x).padStart(2, '0')).join(':'));
      }, 1000 / 24);
    }
    close() { clearInterval(this.timer); clearInterval(this.zT); this.onClose(); }
    async do(action, ...a) {
      this.log('→', `${this.name} ${action}(${a.map((x) => (typeof x === 'number' ? +x.toFixed(3) : x)).join(', ')})`);
      const u = this.onUpdate;
      ({
        zoom: () => u('zoom', this.z = a[0]), zoomVel: () => { clearInterval(this.zT); if (a[0]) this.zT = setInterval(() => u('zoom', this.z = Math.max(0, Math.min(1, (this.z || 0) + a[0] * 0.02))), 50); },
        record: () => { this.rec = a[0]; u('recording', a[0]); },
        monitor: () => u('mon', { out: a[0], key: a[1], on: a[2] }), focus: () => u('focus', a[0]), iris: () => u('iris', a[0]), fstop: () => u('fstop', a[0]),
        iso: () => u('iso', a[0]), gainDb: () => u('gainDb', a[0]), wb: () => { u('wb', a[0]); u('tint', a[1]); },
        fps: () => { u('fps', String(a[0])); u('offSpeed', +a[1] || 0); }, resolution: () => u('res', [a[0], a[1]]), codec: () => u('codec', [a[0], a[1]]), codecSwitch: () => { u('codec', [a[0], a[1]]); u('res', [a[2], a[3]]); }, sharpening: () => u('sharp', a[0]), displayLut: () => u('dlut', { sel: a[0], on: !!a[1] }), dynamicRange: () => u('dr', a[0]),
        shutterAngle: () => u('shutter', a[0] + '°'), shutterSpeed: () => u('shutter', '1/' + a[0]), nd: () => u('nd', a[0]),
        lift: () => u('lift', a), gamma: () => u('gamma', a), gain: () => u('gain', a), offset: () => u('offset', a),
        contrast: () => u('contrast', a), hueSat: () => u('hueSat', a), lumaMix: () => u('lumaMix', a[0]),
        mediaList: () => u('cards', [{ dev: 'sd1', vol: 'DEMO_SD', free: 40e9, total: 128e9, rem: 3725 }, { dev: 'usb1', vol: 'SSD_T7', free: 900e9, total: 1000e9 }]),
        formatCard: () => setTimeout(() => u('formatResult', { ok: true, msg: `Cartão ${a[0]} formatado como "${a[1]}" (${a[2]}). (demonstração)` }), 1200),
      }[action] || (() => {}))();
    }
  }


  // ---------------- ATEM (SDI / HDMI) ----------------
  // Comandos de câmera viajam pela ATEM: retorno SDI (URSA, Studio, Cinema Camera) ou HDMI nas ATEM Mini (Pocket 4K/6K).
  // Usa os mesmos pacotes do Bluetooth: a ponte converte para o comando CCmd da ATEM.
  const atemBus = { send: () => false, ready: () => false, cams: new Set(), deliver(m) { for (const c of this.cams) if (c.dest === m.src) c.fromAtem(m); } };
  class AtemCam extends BleCam {
    constructor(log, dest) {
      super(log); this.kind = 'ATEM'; this.dest = +dest; this.id = 'atem' + this.dest; this.name = 'ATEM câm ' + this.dest;
      this.outputs = O.outputsForModel(''); this.mon = {};
    }
    async open() {
      if (!(this.dest >= 1 && this.dest <= 99)) throw new Error('número de câmera inválido');
      atemBus.cams.add(this);
      const w = (p) => this.sendAtem(p); this.out = { writeValue: w, writeValueWithResponse: w };
      if (!atemBus.ready()) this.log('!', `${this.name}: conecte a ponte e a ATEM na aba ATEM para os comandos chegarem.`);
    }
    async onDrop() {}
    close() { if (this.zT) this.do('zoomVel', 0); this.closed = true; atemBus.cams.delete(this); this.onClose(); }
    // Enquanto o zoom anda, o pedido se repete: se este aparelho sumir, a ponte manda parar
    do(action, ...a) {
      if (action === 'zoomVel') { clearInterval(this.zT); this.zT = a[0] ? setInterval(() => this.sendAtem(P.cmd.zoomVel(a[0])), 300) : null; }
      return super.do(action, ...a);
    }
    async sendRaw(pkt, note) { this.log('→', `${this.name} ${P.hex(pkt)}${note ? '  (' + note + ')' : ''}`); return this.sendAtem(pkt); }
    async sendAtem(pkt) {
      const cs = P.parse(new Uint8Array(pkt.buffer || pkt));
      for (const c of cs) {
        const ok = atemBus.send({ type: 'ccmd', dest: this.dest, cat: c.category, param: c.param, dtype: c.type, relative: c.op === 1, data: c.values });
        if (!ok && !this.warned) { this.warned = true; this.log('!', `${this.name}: ponte/ATEM desconectada, comando não enviado.`); }
        if (ok) this.warned = false;
      }
    }
    fromAtem(m) {
      for (const [key, val] of bleToUpdates({ category: m.cat, param: m.param, values: m.data })) {
        if (key === 'fmt') { this.fmt = val; this.inFmt = val; continue; }
        if (key === 'codec') this.inCodec = val;
        this.onUpdate(key, val);
      }
    }
  }


  // ---------------- Remoto (câmera ligada em outro aparelho, via ponte) ----------------
  // Ex.: notebook com a câmera no Bluetooth; o celular na mesma rede controla por ele.
  const remoteBus = { send: () => false };
  class RemoteCam {
    constructor(log, info) {
      this.kind = 'Remoto'; this.log = log; this.rid = info.id; this.name = info.name; this.via = info.kind; this.model = info.model || ''; if (info.caps) this.caps = info.caps; this.label = info.label || '';
      this.outputs = info.outputs || Object.keys(O.OUTPUTS); this.mon = {}; this.mov = {}; this.onUpdate = () => {}; this.onClose = () => {}; this.init = info.state || {};
    }
    async open() { setTimeout(() => { for (const [k, v] of Object.entries(this.init)) this.onUpdate(k, v); }, 30); }
    close() { for (const k of Object.keys(this.mov)) clearInterval(this.mov[k]); this.closed = true; this.onClose(); }
    async do(action, ...args) {
      // movimento contínuo: repete enquanto dura (viva), para a câmera parar sozinha se este aparelho sumir
      if (/^(panTilt|zoomVel|focoVel)$/.test(action)) {
        clearInterval(this.mov[action]); delete this.mov[action];
        if (args[0] || args[1]) { const m = () => remoteBus.send({ type: 'rcmd', id: this.rid, action, args, viva: 1 }); this.mov[action] = setInterval(m, 300); if (!m()) this.log('!', `${this.name}: ponte desconectada, comando não enviado`); return; }
      }
      if (!remoteBus.send({ type: 'rcmd', id: this.rid, action, args })) this.log('!', `${this.name}: ponte desconectada, comando não enviado`);
    }
  }

  root.CamTransports = { BleCam, RestCam, DemoCam, AtemCam, atemBus, atemToAction, RemoteCam, remoteBus };
})(typeof window !== 'undefined' ? window : globalThis);
