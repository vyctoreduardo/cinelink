// Lê os metadados técnicos de arquivos QuickTime (.mov ProRes e .braw, que usa o mesmo contêiner):
// duração, FPS, resolução, codec e timecode de entrada/saída (trilha tmcd).
// Lê só os cabeçalhos (átomos), nunca o vídeo inteiro.
const fs = require('fs');

const CODECS = {
  apco: 'ProRes 422 Proxy', apcs: 'ProRes 422 LT', apcn: 'ProRes 422', apch: 'ProRes 422 HQ', ap4h: 'ProRes 4444', ap4x: 'ProRes 4444 XQ',
  avc1: 'H.264', hvc1: 'H.265', hev1: 'H.265', mp4v: 'MPEG-4', jpeg: 'MJPEG', dnxh: 'DNxHD', AVdh: 'DNxHR',
};
const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'dinf', 'udta']);
const VIDEO_EXT = new Set(['.braw', '.mov', '.mp4', '.mxf']);
// Gravadores de som (Zoom, Tascam, Sound Devices, lapelas): WAV/BWF na grande maioria.
const AUDIO_EXT = new Set(['.wav', '.bwf', '.aif', '.aiff', '.m4a', '.mp3']);
// Arquivos que o drone (DJI) grava junto do vídeo: legenda com telemetria e proxy de baixa resolução.
const DRONE_SIDE_EXT = new Set(['.srt', '.lrf']);
const isMedia = (file) => { const e = require('path').extname(file).toLowerCase(); return VIDEO_EXT.has(e) || AUDIO_EXT.has(e); };
const isAudio = (file) => AUDIO_EXT.has(require('path').extname(file).toLowerCase());

function readAt(fd, pos, len) {
  const b = Buffer.alloc(len);
  const n = fs.readSync(fd, b, 0, len, pos);
  return n === len ? b : b.subarray(0, n);
}

// Percorre os átomos de primeiro nível e devolve o conteúdo do moov (que pode estar no fim do arquivo).
function findMoov(fd, size) {
  let pos = 0;
  while (pos + 8 <= size) {
    const h = readAt(fd, pos, 16);
    if (h.length < 8) break;
    let len = h.readUInt32BE(0);
    const type = h.toString('latin1', 4, 8);
    let hdr = 8;
    if (len === 1) { len = Number(h.readBigUInt64BE(8)); hdr = 16; } else if (len === 0) len = size - pos;
    if (len < hdr) break;
    if (type === 'moov') return len > 64 * 1024 * 1024 ? null : readAt(fd, pos + hdr, len - hdr);
    pos += len;
  }
  return null;
}

function children(buf, start = 0, end = buf.length) {
  const out = [];
  let p = start;
  while (p + 8 <= end) {
    let len = buf.readUInt32BE(p);
    const type = buf.toString('latin1', p + 4, p + 8);
    let hdr = 8;
    if (len === 1) { len = Number(buf.readBigUInt64BE(p + 8)); hdr = 16; } else if (len === 0) len = end - p;
    if (len < hdr || p + len > end) break;
    out.push({ type, start: p + hdr, end: p + len });
    p += len;
  }
  return out;
}
const child = (buf, a, type) => a && children(buf, a.start, a.end).find((c) => c.type === type);
const path = (buf, a, ...types) => types.reduce((x, t) => child(buf, x, t), a);

function frameToTc(frame, fps, drop) {
  const nf = Math.round(fps) || 25;
  if (drop && (nf === 30 || nf === 60)) {
    const d = nf === 60 ? 4 : 2, perMin = nf * 60 - d, per10 = nf * 600 - d * 9;
    const tens = Math.floor(frame / per10), rem = frame % per10;
    frame += d * 9 * tens + (rem > d ? d * Math.floor((rem - d) / perMin) : 0);
  }
  const f = frame % nf, s = Math.floor(frame / nf) % 60, m = Math.floor(frame / nf / 60) % 60, h = Math.floor(frame / nf / 3600) % 24;
  const p = (n) => String(n).padStart(2, '0');
  return `${p(h)}:${p(m)}:${p(s)}${drop ? ';' : ':'}${p(f)}`;
}

function parseQuickTime(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const moov = findMoov(fd, size);
    if (!moov) return null;
    const root = { start: 0, end: moov.length };
    const info = {};
    const mvhd = child(moov, root, 'mvhd');
    if (mvhd) {
      const v = moov[mvhd.start];
      const ts = v === 1 ? moov.readUInt32BE(mvhd.start + 20) : moov.readUInt32BE(mvhd.start + 12);
      const du = v === 1 ? Number(moov.readBigUInt64BE(mvhd.start + 24)) : moov.readUInt32BE(mvhd.start + 16);
      if (ts) info.durationSec = du / ts;
      // Hora em que o arquivo foi criado (UTC, segundos desde 1904). Nas Blackmagic é o INÍCIO do REC.
      const cr = v === 1 ? Number(moov.readBigUInt64BE(mvhd.start + 4)) : moov.readUInt32BE(mvhd.start + 4);
      if (cr > 2082844800 + 1.4e9) info.created = new Date((cr - 2082844800) * 1000).toISOString();
    }
    for (const trak of children(moov, 0, moov.length).filter((c) => c.type === 'trak')) {
      const hdlr = path(moov, trak, 'mdia', 'hdlr');
      const handler = hdlr ? moov.toString('latin1', hdlr.start + 8, hdlr.start + 12) : '';
      const mdhd = path(moov, trak, 'mdia', 'mdhd');
      let timescale = 0, mdDur = 0;
      if (mdhd) {
        const v = moov[mdhd.start];
        timescale = v === 1 ? moov.readUInt32BE(mdhd.start + 20) : moov.readUInt32BE(mdhd.start + 12);
        mdDur = v === 1 ? Number(moov.readBigUInt64BE(mdhd.start + 24)) : moov.readUInt32BE(mdhd.start + 16);
      }
      const stbl = path(moov, trak, 'mdia', 'minf', 'stbl');
      const stsd = child(moov, stbl, 'stsd');
      const entry = stsd && stsd.end - stsd.start >= 16 ? { start: stsd.start + 8 } : null;
      const fourcc = entry ? moov.toString('latin1', entry.start + 4, entry.start + 8) : '';
      if (handler === 'vide' && !info.codec) {
        info.fourcc = fourcc;
        info.codec = CODECS[fourcc] || (/^br/.test(fourcc) || /\.braw$/i.test(file) ? `Blackmagic RAW (${fourcc})` : fourcc);
        if (entry) { info.width = moov.readUInt16BE(entry.start + 32); info.height = moov.readUInt16BE(entry.start + 34); }
        const stts = child(moov, stbl, 'stts');
        if (stts && moov.readUInt32BE(stts.start + 4) > 0 && timescale) {
          const count = moov.readUInt32BE(stts.start + 8), delta = moov.readUInt32BE(stts.start + 12);
          if (delta) info.fps = +(timescale / delta).toFixed(3);
          const n = moov.readUInt32BE(stts.start + 4); let sum = 0;
          for (let i = 0; i < n && stts.start + 16 + i * 8 <= stts.end; i++) sum += moov.readUInt32BE(stts.start + 8 + i * 8);
          if (count) info.frames = sum || count;
        }
        if (timescale && mdDur) info.durationSec = mdDur / timescale;
      }
      if (handler === 'soun' && !info.audioSec && timescale && mdDur) { info.audioSec = +(mdDur / timescale).toFixed(3); if (entry) info.channels = moov.readUInt16BE(entry.start + 24); }
      if ((handler === 'tmcd' || fourcc === 'tmcd') && entry) {
        // Entrada tmcd: reservado(6) refIdx(2) reservado(4) flags(4) timescale(4) frameDuration(4) nFrames(1)
        const flags = moov.readUInt32BE(entry.start + 20);
        const ts = moov.readUInt32BE(entry.start + 24), fd2 = moov.readUInt32BE(entry.start + 28);
        const nFrames = moov[entry.start + 32];
        const stco = child(moov, stbl, 'stco'), co64 = child(moov, stbl, 'co64');
        let off = null;
        if (stco && moov.readUInt32BE(stco.start + 4) > 0) off = moov.readUInt32BE(stco.start + 8);
        else if (co64 && moov.readUInt32BE(co64.start + 4) > 0) off = Number(moov.readBigUInt64BE(co64.start + 8));
        if (off != null && off + 4 <= size) {
          const startFrame = readAt(fd, off, 4).readUInt32BE(0);
          info.tcFps = nFrames || (fd2 ? ts / fd2 : 25);
          info.dropFrame = info.drop = !!(flags & 1);
          info.tcStartFrame = startFrame;
        }
      }
    }
    if (!info.codec && info.audioCodec) info.codec = info.audioCodec;
    if (info.tcStartFrame != null) {
      const fps = info.tcFps;
      info.tcIn = frameToTc(info.tcStartFrame, fps, info.dropFrame);
      const frames = info.frames || Math.round((info.durationSec || 0) * (info.fps || fps));
      info.tcOut = frameToTc(info.tcStartFrame + Math.max(0, frames), fps, info.dropFrame);
    }
    return info;
  } finally { fs.closeSync(fd); }
}

// WAV / BWF (Broadcast Wave) dos gravadores de som: formato, duração e timecode.
// O timecode de entrada vem do bext (TimeReference = amostras desde a meia-noite); cena/take/FPS do TC vêm do iXML.
function parseWav(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const h = readAt(fd, 0, 12);
    if (h.length < 12) return null;
    const riff = h.toString('latin1', 0, 4), wave = h.toString('latin1', 8, 12);
    if (!['RIFF', 'RF64', 'BW64'].includes(riff) || wave !== 'WAVE') return null;
    const info = {};
    let pos = 12, fmt = null, dataSize = null, dataStart = null, ds64 = null, ref = null, ixml = '';
    while (pos + 8 <= size) {
      const c = readAt(fd, pos, 8);
      if (c.length < 8) break;
      const id = c.toString('latin1', 0, 4), len = c.readUInt32LE(4);
      if (id === 'ds64') { const b = readAt(fd, pos + 8, 28); if (b.length >= 24) ds64 = Number(b.readBigUInt64LE(8)); }
      else if (id === 'fmt ') { const b = readAt(fd, pos + 8, Math.min(len, 40)); fmt = { format: b.readUInt16LE(0), channels: b.readUInt16LE(2), rate: b.readUInt32LE(4), byteRate: b.readUInt32LE(8), bits: b.readUInt16LE(14) }; }
      else if (id === 'bext' && len >= 346) { const b = readAt(fd, pos + 8, 346); ref = Number(b.readUInt32LE(338)) + Number(b.readUInt32LE(342)) * 2 ** 32; info.origDate = b.toString('latin1', 320, 330).replace(/\0/g, '').trim(); info.origTime = b.toString('latin1', 330, 338).replace(/\0/g, '').trim(); }
      else if (id === 'iXML' && len < 1024 * 1024) ixml = readAt(fd, pos + 8, len).toString('utf8');
      else if (id === 'data') { dataStart = pos + 8; dataSize = len === 0xffffffff && ds64 != null ? ds64 : len; }
      if (id === 'data' && (len === 0 || len === 0xffffffff && ds64 == null)) break; // gravação interrompida: o tamanho nunca foi escrito
      const step = id === 'data' && len === 0xffffffff ? (ds64 || 0) : len;
      pos += 8 + step + (step & 1);
    }
    if (!fmt || dataStart == null) return null;
    const avail = Math.max(0, size - dataStart);
    if (!dataSize || dataSize > avail) { info.truncated = true; dataSize = avail; }
    info.durationSec = fmt.byteRate ? dataSize / fmt.byteRate : 0;
    info.sampleRate = fmt.rate; info.bits = fmt.bits; info.channels = fmt.channels;
    info.codec = `WAV ${fmt.format === 3 ? 'float ' : ''}${+(fmt.rate / 1000).toFixed(1)} kHz ${fmt.bits} bit ${fmt.channels === 1 ? 'mono' : fmt.channels === 2 ? 'estéreo' : fmt.channels + ' canais'}`;
    const tag = (t) => { const m = new RegExp(`<${t}>([^<]*)</${t}>`, 'i').exec(ixml); return m ? m[1].trim() : ''; };
    if (ixml) { info.scene = tag('SCENE'); info.take = tag('TAKE'); info.note = tag('NOTE'); info.tape = tag('TAPE'); }
    const rate = tag('TIMECODE_RATE'), [num, den] = rate.split('/').map(Number);
    const tcFps = num && den ? num / den : num || 25;
    info.dropFrame = /^DF$/i.test(tag('TIMECODE_FLAG'));
    if (ref != null && fmt.rate) {
      info.tcFps = tcFps;
      const startFrame = Math.round(ref / fmt.rate * tcFps);
      info.tcIn = frameToTc(startFrame, tcFps, info.dropFrame);
      info.tcOut = frameToTc(startFrame + Math.round(info.durationSec * tcFps), tcFps, info.dropFrame);
    }
    return info;
  } finally { fs.closeSync(fd); }
}

// Que tipo de cartão é: 'camera' (Blackmagic e outras câmeras), 'drone' (DJI) ou 'audio' (gravador de som).
function mediaKindOf(rels, volumeName = '') {
  const P = require('path');
  const names = rels.map((r) => P.basename(r));
  if (names.some((n) => /\.braw$/i.test(n) || parseBmdName(n).camLetter)) return 'camera';
  if (names.some((n) => /^DJI_/i.test(n) || DRONE_SIDE_EXT.has(P.extname(n).toLowerCase())) || /DJI|DRONE|MAVIC|AVATA/i.test(volumeName)) return 'drone';
  const video = names.filter((n) => VIDEO_EXT.has(P.extname(n).toLowerCase())).length, audio = names.filter((n) => AUDIO_EXT.has(P.extname(n).toLowerCase())).length;
  if (audio && !video) return 'audio';
  return 'camera';
}
const KIND_LABEL = { camera: 'Câmera', drone: 'Drone', audio: 'Som' };

// Nome de clip das câmeras Blackmagic: A001_12111530_C001 → câmera A, rolo/cartão 001, data 11/12 15:30, clip 001.
function parseBmdName(name) {
  const base = name.replace(/\.[^.]+$/, '');
  const m = /^([A-Z])(\d{3})_(\d{2})(\d{2})(\d{2})(\d{2})_C(\d{3})/i.exec(base);
  if (!m) return { base };
  return { base, camLetter: m[1].toUpperCase(), reel: m[1].toUpperCase() + m[2], month: +m[3], day: +m[4], hour: +m[5], minute: +m[6], clipNo: +m[7] };
}

// null = não deu para ler (arquivo danificado). { unknown: true } = formato que o app não analisa (MP3).
function probe(file) {
  const ext = require('path').extname(file).toLowerCase();
  try {
    if (ext === '.wav' || ext === '.bwf') return parseWav(file);
    if (ext === '.mp3' || ext === '.aif' || ext === '.aiff') return { unknown: true, codec: ext.slice(1).toUpperCase() };
    if (VIDEO_EXT.has(ext) || ext === '.m4a') return parseQuickTime(file);
  } catch { return null; }
  return null;
}
// Motivo de um clip estar danificado (ou '' se está bom).
function damagedWhy(m, file) {
  const audio = isAudio(file);
  if (!m) return audio ? 'cabeçalho de áudio ilegível (gravação interrompida ou arquivo danificado)' : 'sem cabeçalho de vídeo (gravação interrompida ou arquivo danificado no cartão)';
  if (m.unknown) return '';
  if (m.truncated) return 'gravação interrompida: o cabeçalho não tem o tamanho final (o som existe, mas pode faltar o fim)';
  if (!(m.durationSec > 0)) return 'duração zero';
  return '';
}

// Quando o clip começou (ms). A hora do arquivo no cartão muda de câmera para câmera: a Pocket 6K Pro guarda o INÍCIO do REC
// (conferido em cartão real, firmware 8.1); gravadores e outras câmeras guardam o fim. Decide pelo cabeçalho e pelo nome do clip.
function clipStartMs(name, mtime, m) {
  const end = new Date(mtime).getTime(), dur = Math.round((m?.durationSec || 0) * 1000);
  if (isNaN(end)) return null;
  const cr = m?.created ? Date.parse(m.created) : NaN;
  if (!isNaN(cr) && (Math.abs(cr - end) < 10000 || Math.abs(cr - (end - dur)) < 10000)) return Math.abs(cr - end) < 2000 ? end : cr;
  const b = parseBmdName(name);
  if (b.hour != null && dur > 90000) { // nome A001_12201343 = 13:43: se bate com a hora do arquivo, ela é o início
    const d = new Date(end), min = d.getHours() * 60 + d.getMinutes(), nm = b.hour * 60 + b.minute;
    if (d.getDate() === b.day && Math.abs(min - nm) <= 1) return end;
  }
  return end - dur;
}

const fmtDur = (s) => {
  if (s == null || !isFinite(s)) return '';
  s = Math.round(s);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
};

module.exports = { probe, clipStartMs, parseBmdName, frameToTc, fmtDur, parseWav, mediaKindOf, damagedWhy, isMedia, isAudio, KIND_LABEL, VIDEO_EXT, AUDIO_EXT, DRONE_SIDE_EXT };
