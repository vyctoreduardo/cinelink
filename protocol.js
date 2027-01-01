// Protocolo de controle de câmera Blackmagic por Bluetooth LE
// (mesmo formato de pacote do "SDI Camera Control Protocol" publicado pela Blackmagic).
(function (root) {
  const UUID = {
    service: '291d567a-6d75-11e6-8b77-86f30ca893d3',
    outgoing: '5dd3465f-1aee-4299-8493-d2eca2f8e1bb', // escrever comandos
    incoming: 'b864e140-76a0-416a-bf30-5876504537d9', // notificações da câmera
    timecode: '6d8f2110-86f1-41bf-9afb-451d87e976c8',
    status: '7fe8691d-95dc-4fc5-8abd-ca74339b51b9',   // 0x01 = ligar
    deviceName: 'ffac0c52-c9fb-41a0-b063-cc76282eb89c',
  };

  const T = { void: 0, int8: 1, int16: 2, int32: 3, int64: 4, string: 5, fixed16: 128 };
  const OP = { assign: 0, offset: 1 };
  const SIZE = { 0: 0, 1: 1, 2: 2, 3: 4, 4: 8, 5: 1, 128: 2 };

  // Monta um pacote: [destino, tamanho, id do comando, reservado] + [categoria, parâmetro, tipo, operação, dados...] com padding de 4 bytes.
  function packet(category, param, type, values = [], op = OP.assign, dest = 255) {
    let data;
    if (type === T.string) {
      data = Array.from(new TextEncoder().encode(String(values)));
    } else if (type === T.void) {
      // void sem dados = gatilho; com 1 byte = booleano
      data = (Array.isArray(values) ? values : [values]).map((v) => (v ? 1 : 0));
    } else {
      const vals = Array.isArray(values) ? values : [values];
      const sz = SIZE[type];
      const buf = new DataView(new ArrayBuffer(vals.length * sz));
      vals.forEach((v, i) => {
        const o = i * sz;
        switch (type) {
          case T.int8: buf.setInt8(o, Math.round(v)); break;
          case T.int16: buf.setInt16(o, Math.round(v), true); break;
          case T.int32: buf.setInt32(o, Math.round(v), true); break;
          case T.int64: buf.setBigInt64(o, BigInt(Math.round(v)), true); break;
          case T.fixed16: buf.setInt16(o, clamp(Math.round(v * 2048), -32768, 32767), true); break;
        }
      });
      data = Array.from(new Uint8Array(buf.buffer));
    }
    const cmdLen = 4 + data.length;
    const bytes = [dest, cmdLen, 0, 0, category, param, type, op, ...data];
    while (bytes.length % 4) bytes.push(0);
    return new Uint8Array(bytes);
  }

  // Lê um pacote recebido (pode conter vários comandos em sequência).
  function parse(u8) {
    const out = [];
    let i = 0;
    while (i + 4 <= u8.length) {
      const dest = u8[i], len = u8[i + 1];
      if (len < 4 || i + 4 + len > u8.length) break;
      const c = u8.subarray(i + 4, i + 4 + len);
      const category = c[0], param = c[1], type = c[2], op = c[3];
      const raw = c.subarray(4);
      const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
      let values = [];
      const sz = SIZE[type] || 1; // void lido como bytes booleanos
      if (type === T.string) values = new TextDecoder().decode(raw);
      else for (let o = 0; o + sz <= raw.length; o += sz) {
        switch (type) {
          case T.void: values.push(raw[o]); break;
          case T.int8: values.push(dv.getInt8(o)); break;
          case T.int16: values.push(dv.getInt16(o, true)); break;
          case T.int32: values.push(dv.getInt32(o, true)); break;
          case T.int64: values.push(Number(dv.getBigInt64(o, true))); break;
          case T.fixed16: values.push(dv.getInt16(o, true) / 2048); break;
        }
      }
      out.push({ dest, category, param, type, op, values });
      i += 4 + len;
      i += (4 - (i % 4)) % 4;
    }
    return out;
  }

  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

  // Comandos de alto nível usados pela interface.
  const cmd = {
    focus: (v) => packet(0, 0, T.fixed16, v),             // 0..1
    autoFocus: () => packet(0, 1, T.void),
    irisNorm: (v) => packet(0, 3, T.fixed16, v),          // 0..1
    fstop: (f) => packet(0, 2, T.fixed16, 2 * Math.log2(f)), // 0.2: valor de abertura AV, f = sqrt(2^AV)
    autoIris: () => packet(0, 5, T.void),
    ois: (on) => packet(0, 6, T.void, [on]),
    zoomNorm: (v) => packet(0, 8, T.fixed16, v),          // 0..1
    zoomVel: (v) => packet(0, 9, T.fixed16, clamp(v, -1, 1)), // 0.9 zoom contínuo: -1 abre rápido, 0 para, 1 fecha rápido
    recordingFormat: (fps, sensorFps, w, h, flags) => packet(1, 9, T.int16, [fps, sensorFps, w, h, flags]), // 1.9
    whiteBalance: (k, tint) => packet(1, 2, T.int16, [k, tint]),
    autoWB: () => packet(1, 3, T.void),
    exposureUs: (us) => packet(1, 5, T.int32, us),
    shutterAngle: (deg) => packet(1, 11, T.int32, Math.round(deg * 100)), // 1.11
    shutterSpeed: (den) => packet(1, 12, T.int32, den),   // 1.12 — 1/den
    gainDb: (db) => packet(1, 13, T.int8, db),            // 1.13
    // 1.16 filtro ND em stops (0 = sem filtro). [1] opcional = como a câmera mostra: 0 stop, 1 densidade (0.6/1.2/1.8), 2 fração (1/4, 1/16, 1/64)
    ndFilter: (stop, mode) => packet(1, 16, T.fixed16, mode == null ? [stop] : [stop, mode]),
    iso: (iso) => packet(1, 14, T.int32, iso),            // 1.14
    dynamicRange: (v) => packet(1, 7, T.int8, v),         // 0 film, 1 video, 2 extended video
    micLevel: (v) => packet(2, 0, T.fixed16, v),
    inputLevels: (l, r) => packet(2, 5, T.fixed16, [l, r]),
    headphones: (v) => packet(2, 1, T.fixed16, v), speaker: (v) => packet(2, 3, T.fixed16, v),
    audioInput: (t) => packet(2, 4, T.int8, [t]), phantom: (on) => packet(2, 6, T.void, [on ? 1 : 0]),
    // Ferramentas de exposição/foco no monitor: bit 0x1 zebra, 0x2 foco (peaking), 0x4 false color
    // [1] = telas de destino: 0x1 LCD, 0x2 HDMI, 0x4 EVF, 0x8 SDI principal, 0x10 SDI frontal
    displayTools: (flags, displays = 0x1f) => packet(4, 1, T.int16, [flags, displays]),
    zebraLevel: (v) => packet(4, 2, T.fixed16, v),
    peakingLevel: (v) => packet(4, 3, T.fixed16, v),
    colorBars: (sec) => packet(4, 4, T.int8, sec),
    overlays: (flags, displays = 0x1f) => packet(3, 0, T.int16, [flags, displays]), // 0x1 status, 0x2 guias, 0x4 clean feed
    frameGuideStyle: (v) => packet(3, 1, T.int8, v),
    overlays33: (style, opacity, safe, grids) => packet(3, 3, T.int8, [style, opacity, safe, grids]), // 3.3 (Camera 4.0+)
    brightness: (v) => packet(4, 0, T.fixed16, v), tcSource: (v) => packet(4, 7, T.int8, [v]),
    // 7.0 relógio da câmera (UTC) em BCD: HHMMSSFF e AAAAMMDD; 7.2 fuso em minutos
    clock: (d = new Date()) => {
      const z = (n, l = 2) => String(n).padStart(l, '0');
      const t = parseInt(z(d.getUTCHours()) + z(d.getUTCMinutes()) + z(d.getUTCSeconds()) + '00', 16);
      const dt = parseInt(z(d.getUTCFullYear(), 4) + z(d.getUTCMonth() + 1) + z(d.getUTCDate()), 16);
      return packet(7, 0, T.int32, [t, dt]);
    },
    timezone: (min) => packet(7, 2, T.int32, [min]),
    lift: (r, g, b, y) => packet(8, 0, T.fixed16, [r, g, b, y]),
    gamma: (r, g, b, y) => packet(8, 1, T.fixed16, [r, g, b, y]),
    gain: (r, g, b, y) => packet(8, 2, T.fixed16, [r, g, b, y]),
    offset: (r, g, b, y) => packet(8, 3, T.fixed16, [r, g, b, y]),
    contrast: (pivot, adj) => packet(8, 4, T.fixed16, [pivot, adj]),
    lumaMix: (v) => packet(8, 5, T.fixed16, v),
    hueSat: (hue, sat) => packet(8, 6, T.fixed16, [hue, sat]),
    resetColor: () => packet(8, 7, T.void),
    codec: (basic, variant) => packet(10, 0, T.int8, [basic, variant]),
    // Transporte: modo 0 = parado/preview, 1 = play, 2 = gravar
    transport: (mode, speed = 0, flags = 0, s1 = 0, s2 = 0) => packet(10, 1, T.int8, [mode, speed, flags, s1, s2]),
    record: (on) => packet(10, 1, T.int8, [on ? 2 : 0, 0, 0, 0, 0]),
    // Metadados / claquete (grupo 12)
    metaReel: (n) => packet(12, 0, T.int16, n),
    metaSceneTags: (shot, interior, day) => packet(12, 1, T.int8, [shot, interior, day]), // plano: -1 nenhum,0 WS,1 MS,2 MCU,3 CU,4 BCU,5 ECU; 1=interior; 1=dia
    metaScene: (s) => packet(12, 2, T.string, String(s).slice(0, 5)),
    metaTake: (n, tag) => packet(12, 3, T.int8, [n, tag]),                // tag: -1 nenhum, 0 PU, 1 VFX, 2 SER
    metaGoodTake: (on) => packet(12, 4, T.void, [on]),
    metaCameraId: (s) => packet(12, 5, T.string, String(s).slice(0, 29)),
    metaOperator: (s) => packet(12, 6, T.string, String(s).slice(0, 29)),
    metaDirector: (s) => packet(12, 7, T.string, String(s).slice(0, 28)),
    metaProject: (s) => packet(12, 8, T.string, String(s).slice(0, 29)),
    metaLensType: (s) => packet(12, 9, T.string, String(s).slice(0, 56)),
    metaLensFilter: (s) => packet(12, 13, T.string, String(s).slice(0, 30)),
    tallyBrightness: (v) => packet(5, 0, T.fixed16, v),
    autoExposureMode: (m) => packet(1, 10, T.int8, m),     // 0 manual, 1 íris, 2 obturador, 3 íris+obt, 4 obt+íris
  };

  function hex(u8) { return Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join(' '); }

  const api = { UUID, T, OP, packet, parse, cmd, hex };
  if (typeof module !== 'undefined') module.exports = api; else root.BMProto = api;
})(typeof window !== 'undefined' ? window : globalThis);
