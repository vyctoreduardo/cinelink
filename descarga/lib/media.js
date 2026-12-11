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
          if (count) info.frames = count;
        }
        if (timescale && mdDur) info.durationSec = mdDur / timescale;
      }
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
          info.dropFrame = !!(flags & 1);
          info.tcStartFrame = startFrame;
        }
      }
    }
    if (info.tcStartFrame != null) {
      const fps = info.tcFps;
      info.tcIn = frameToTc(info.tcStartFrame, fps, info.dropFrame);
      const frames = info.frames || Math.round((info.durationSec || 0) * (info.fps || fps));
      info.tcOut = frameToTc(info.tcStartFrame + Math.max(0, frames), fps, info.dropFrame);
    }
    return info;
  } finally { fs.closeSync(fd); }
}

// Nome de clip das câmeras Blackmagic: A001_12111530_C001 → câmera A, rolo/cartão 001, data 11/12 15:30, clip 001.
function parseBmdName(name) {
  const base = name.replace(/\.[^.]+$/, '');
  const m = /^([A-Z])(\d{3})_(\d{2})(\d{2})(\d{2})(\d{2})_C(\d{3})/i.exec(base);
  if (!m) return { base };
  return { base, camLetter: m[1].toUpperCase(), reel: m[1].toUpperCase() + m[2], month: +m[3], day: +m[4], hour: +m[5], minute: +m[6], clipNo: +m[7] };
}

function probe(file) {
  const ext = require('path').extname(file).toLowerCase();
  if (!VIDEO_EXT.has(ext)) return null;
  try { return parseQuickTime(file); } catch { return null; }
}

const fmtDur = (s) => {
  if (s == null || !isFinite(s)) return '';
  s = Math.round(s);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
};

module.exports = { probe, parseBmdName, frameToTc, fmtDur, VIDEO_EXT };
