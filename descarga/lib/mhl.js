// ASC MHL v2 (padrão da Academia para listas de hash): pasta ascmhl/ com um .mhl por geração
// e o ascmhl_chain.xml que encadeia as gerações pelo hash C4 de cada .mhl.
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const isoTz = (d = new Date()) => {
  const off = -d.getTimezoneOffset(), s = off >= 0 ? '+' : '-', p = (n) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  const l = new Date(d.getTime() + off * 60000).toISOString().slice(0, 19);
  return `${l}${s}${p(off / 60)}:${p(off % 60)}`;
};

// C4 ID: SHA-512 em base58, prefixo "c4", total de 90 caracteres.
function c4(buf) {
  const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let n = BigInt('0x' + crypto.createHash('sha512').update(buf).digest('hex'));
  let s = '';
  while (n > 0n) { s = A[Number(n % 58n)] + s; n /= 58n; }
  return 'c4' + s.padStart(88, '1');
}

// files: [{ rel, size, mtime, xxh64, hashdate }]; folder = pasta do cartão no destino.
function writeMhl(folder, files, { process = 'transfer', tool = 'VMS Log', version = '1.0' } = {}) {
  const dir = path.join(folder, 'ascmhl');
  fs.mkdirSync(dir, { recursive: true });
  const chainFile = path.join(dir, 'ascmhl_chain.xml');
  let chain = fs.existsSync(chainFile) ? fs.readFileSync(chainFile, 'utf8') : '';
  const seqs = [...chain.matchAll(/sequencenr="(\d+)"/g)].map((m) => +m[1]);
  const seq = (seqs.length ? Math.max(...seqs) : 0) + 1;
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').replace('T', '_');
  const name = `${String(seq).padStart(4, '0')}_${path.basename(folder).replace(/[^\w.-]/g, '_')}_${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}_${stamp.slice(9)}.mhl`;
  const action = seq === 1 ? 'original' : 'verified';
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<hashlist version="2.0" xmlns="urn:ASC:MHL:v2.0">
  <creatorinfo>
    <creationdate>${isoTz(now)}</creationdate>
    <hostname>${esc(os.hostname())}</hostname>
    <tool version="${esc(version)}">${esc(tool)}</tool>
  </creatorinfo>
  <processinfo>
    <process>${process}</process>
    <ignore>
      <pattern>.DS_Store</pattern>
      <pattern>ascmhl</pattern>
      <pattern>._*</pattern>
      <pattern>.Spotlight-V100</pattern>
      <pattern>.fseventsd</pattern>
      <pattern>.Trashes</pattern>
      <pattern>Proxy</pattern>
    </ignore>
  </processinfo>
  <hashes>
${files.map((f) => `    <hash>
      <path size="${f.size}" lastmodificationdate="${isoTz(new Date(f.mtime))}">${esc(f.rel.split(path.sep).join('/'))}</path>
      <xxh64 action="${action}" hashdate="${isoTz(new Date(f.hashdate || now))}">${f.xxh64}</xxh64>
    </hash>`).join('\n')}
  </hashes>
</hashlist>
`;
  fs.writeFileSync(path.join(dir, name), xml);
  const entry = `  <hashlist sequencenr="${seq}">\n    <path>${esc(name)}</path>\n    <c4>${c4(Buffer.from(xml))}</c4>\n  </hashlist>\n`;
  if (!chain) chain = `<?xml version="1.0" encoding="UTF-8"?>\n<ascmhldirectory xmlns="urn:ASC:MHL:DIRECTORY:v2.0">\n</ascmhldirectory>\n`;
  chain = chain.replace('</ascmhldirectory>', entry + '</ascmhldirectory>');
  fs.writeFileSync(chainFile, chain);
  return path.join(dir, name);
}

// Lê as listas MHL de uma pasta de cartão. Vale o PRIMEIRO hash gravado de cada arquivo (o do cartão).
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
function readMhl(folder) {
  const dir = path.join(folder, 'ascmhl'), out = new Map();
  for (const f of fs.readdirSync(dir).filter((x) => /\.mhl$/i.test(x) && !x.startsWith('._')).sort()) {
    const xml = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of xml.matchAll(/<hash>([\s\S]*?)<\/hash>/g)) {
      const p = /<path([^>]*)>([^<]*)<\/path>/.exec(m[1]), h = /<(xxh64|md5|sha1)\b[^>]*>\s*([0-9a-fA-F]+)\s*<\/\1>/.exec(m[1]);
      if (!p || !h) continue;
      const rel = unesc(p[2]); if (out.has(rel)) continue;
      out.set(rel, { rel, size: +(/size="(\d+)"/.exec(p[1])?.[1] ?? -1), algo: h[1], hash: h[2].toLowerCase() });
    }
  }
  return [...out.values()];
}

module.exports = { readMhl, writeMhl, c4, isoTz };
