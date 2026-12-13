// Procura duplicados entre todos os cartões descarregados:
//  - "idêntico": o mesmo conteúdo (mesmo xxHash64 e tamanho) em mais de um lugar, com o mesmo nome ou não;
//  - "mesmo nome, conteúdo diferente": arquivos com o mesmo nome cujos bits não batem (tamanho ou xxHash diferentes).
// Descarregar o mesmo cartão de novo (mesmo projeto/câmera/cartão e mesmo caminho) não conta como duplicado.
const path = require('path');

const IGNORE_NAMES = /^(\.|ascmhl|thumbs\.db$|desktop\.ini$)/i;

// items: [{ key (lugar único: cartão + caminho), card, rel, name, size, xxh64 }]
function findDuplicates(items) {
  const uniq = new Map();
  for (const it of items) if (it.size > 0 && !IGNORE_NAMES.test(it.name)) uniq.set(it.key, it);
  const list = [...uniq.values()];
  const groups = [];
  const byHash = new Map();
  for (const it of list) if (it.xxh64) { const k = `${it.xxh64}:${it.size}`; byHash.set(k, [...(byHash.get(k) || []), it]); }
  for (const g of byHash.values()) if (g.length > 1) groups.push({ kind: 'idêntico', sameName: new Set(g.map((x) => x.name.toUpperCase())).size === 1, xxh64: g[0].xxh64, size: g[0].size, items: g });
  const byName = new Map();
  for (const it of list) { const k = it.name.toUpperCase(); byName.set(k, [...(byName.get(k) || []), it]); }
  for (const g of byName.values()) {
    if (g.length < 2) continue;
    const versions = new Set(g.map((x) => x.xxh64 ? `${x.xxh64}:${x.size}` : `?:${x.size}`));
    // Só é "conteúdo diferente" se houver pelo menos duas versões confirmadas (tamanho diferente ou hash diferente).
    const sizes = new Set(g.map((x) => x.size));
    const hashes = new Set(g.filter((x) => x.xxh64).map((x) => x.xxh64));
    if (versions.size > 1 && (sizes.size > 1 || hashes.size > 1)) groups.push({ kind: 'mesmo nome, conteúdo diferente', name: g[0].name, items: g });
  }
  return groups;
}

// Itens a partir das descargas salvas (uma entrada por cartão + caminho; a descarga mais recente vale).
function itemsFromOffloads(offloads) {
  const out = [];
  for (const o of offloads) {
    if (o.status === 'copiando') continue;
    const slot = o.mediaKind === 'drone' ? 'DRONE' : o.mediaKind === 'audio' ? 'AUDIO' : `CAM_${o.camLetter || 'X'}`;
    for (const f of o.files) out.push({ key: `${o.project}|${slot}|${o.card}|${f.rel}`, card: `${o.date} ${slot}/${o.card}`, project: o.project, rel: f.rel, name: path.basename(f.rel), size: f.size, xxh64: f.xxh64 });
  }
  return out;
}

module.exports = { findDuplicates, itemsFromOffloads };
