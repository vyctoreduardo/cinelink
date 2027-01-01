// Arquivo .cube (LUT 3D): lê, confere e passa para 33 pontos, que é o tamanho do conversor da Blackmagic e do ColorBox.
const LADO = 33, MAX = 24e6;

function le(texto) {
  if (typeof texto !== 'string' || !texto.length) throw new Error('arquivo vazio'); if (texto.length > MAX) throw new Error('arquivo grande demais');
  let n = 0, titulo = '', min = [0, 0, 0], max = [1, 1, 1]; const p = [];
  for (const bruta of texto.replace(/^\ufeff/, '').split(/\r\n|\r|\n/)) {
    const l = bruta.trim(); if (!l || l[0] === '#') continue; const c = l.split(/\s+/), num = c.slice(1).map(Number);
    if (/^TITLE$/i.test(c[0])) { titulo = l.slice(5).trim().replace(/^"|"$/g, ''); continue; }
    if (/^LUT_1D/i.test(c[0])) throw new Error('esta LUT é 1D ou tem uma parte 1D. Exporte uma LUT 3D de 33 pontos.');
    if (/^LUT_3D_SIZE$/i.test(c[0])) { n = num[0]; if (!Number.isInteger(n) || n < 2 || n > 129) throw new Error('tamanho de LUT inválido'); continue; }
    if (/^LUT_3D_INPUT_RANGE$/i.test(c[0])) { min = Array(3).fill(num[0]); max = Array(3).fill(num[1]); continue; }
    if (/^DOMAIN_MIN$/i.test(c[0])) { min = num.slice(0, 3); continue; } if (/^DOMAIN_MAX$/i.test(c[0])) { max = num.slice(0, 3); continue; }
    if (/^[a-z_]/i.test(c[0]) && !/^(nan|inf)/i.test(c[0])) continue; // cabeçalho que não muda a imagem
    const v = c.map(Number); if (v.length !== 3 || !v.every(Number.isFinite)) throw new Error('linha de cor inválida no arquivo'); p.push(v[0], v[1], v[2]);
  }
  if (!n) throw new Error('não é uma LUT 3D no formato .cube'); if (p.length !== n ** 3 * 3) throw new Error(`arquivo incompleto: esperava ${n ** 3} cores e tem ${Math.floor(p.length / 3)}`);
  if (![...min, ...max].every(Number.isFinite) || min.length !== 3 || max.length !== 3 || min.some((x, i) => x >= max[i])) throw new Error('faixa de entrada inválida na LUT');
  return { n, titulo, min, max, p };
}

// "antes" muda a cor de entrada de cada ponto antes de passar pela LUT (Proc Amp). Mesma ordem do .cube: o vermelho anda primeiro. LUT de outro tamanho ou de outra faixa de entrada é recalculada em 33 pontos.
function para33(l, antes) {
  if (!antes && l.n === LADO && l.min.every((x) => x === 0) && l.max.every((x) => x === 1)) return l;
  const { n, min, max, p } = l, f = [], eixo = (i, c) => { const x = Math.max(0, Math.min(n - 1, (Math.max(0, Math.min(1, i)) - min[c]) / (max[c] - min[c]) * (n - 1))), a = Math.min(n - 2, Math.floor(x)); return [a, x - a]; };
  for (let b = 0; b < LADO; b++) for (let g = 0; g < LADO; g++) for (let r = 0; r < LADO; r++) {
    const e = [r / (LADO - 1), g / (LADO - 1), b / (LADO - 1)], [er, eg, eb] = antes ? antes(...e) : e, [ra, rf] = eixo(er, 0), [ga, gf] = eixo(eg, 1), [ba, bf] = eixo(eb, 2);
    for (let c = 0; c < 3; c++) {
      let s = 0; for (let k = 0; k < 8; k++) { const w = (k & 1 ? rf : 1 - rf) * (k & 2 ? gf : 1 - gf) * (k & 4 ? bf : 1 - bf); if (w) s += w * p[((ra + (k & 1)) + (ga + (k >> 1 & 1)) * n + (ba + (k >> 2)) * n * n) * 3 + c]; }
      f.push(s);
    }
  }
  return { n: LADO, titulo: l.titulo, min: [0, 0, 0], max: [1, 1, 1], p: f };
}

const escreve = (l) => { const o = [`LUT_3D_SIZE ${l.n}`]; for (let i = 0; i < l.p.length; i += 3) o.push(`${l.p[i].toFixed(6)} ${l.p[i + 1].toFixed(6)} ${l.p[i + 2].toFixed(6)}`); return o.join('\n') + '\n'; };

// Conversor: 10 bits por canal num inteiro de 32 bits (vermelho nos bits de baixo)
function empacota(l) {
  const b = Buffer.alloc(l.p.length / 3 * 4), q = (x) => Math.floor(Math.max(0, Math.min(1, x)) * 1023);
  for (let i = 0; i < l.p.length / 3; i++) b.writeUInt32LE((q(l.p[i * 3]) | q(l.p[i * 3 + 1]) << 10 | q(l.p[i * 3 + 2]) << 20) >>> 0, i * 4);
  return b;
}

// LUT dinâmica do ColorBox: "3DL1" e depois 16 bits por canal, com o valor em 12 bits deslocado 4 (como no exemplo dynamic_lut_load da AJA). Mesma ordem do .cube.
function dinamica(l) {
  const b = Buffer.alloc(4 + l.p.length * 2); b.write('3DL1', 0, 'latin1');
  for (let i = 0; i < l.p.length; i++) b.writeUInt16LE(Math.round(Math.max(0, Math.min(1, l.p[i])) * 4095) << 4, 4 + i * 2);
  return b;
}
module.exports = { le, para33, escreve, empacota, dinamica, LADO };
