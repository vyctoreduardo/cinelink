// Troca de versão da placa. O pacote vem do Mac, pela tela; a placa nunca busca versão nova sozinha.
// A versão antiga fica em <pasta>.antes: se a nova não abrir 3 vezes, o vmslink-liga volta para ela.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const AQUI = __dirname, NOVO = AQUI + '.novo', ANTES = AQUI + '.antes', PROVA = path.join(AQUI, '.em-prova');
module.exports = async function atualiza(texto) {
  let p; try { p = JSON.parse(texto); } catch { throw new Error('este arquivo não é uma versão da placa'); }
  if (p?.tipo !== 'vmslink-placa' || !/^\d+\.\d+\.\d+$/.test(p.versao) || !p.arquivos?.['placa.js'] || !p.arquivos['package.json']) throw new Error('este arquivo não é uma versão da placa');
  for (const f of Object.keys(p.arquivos)) if (!/^[\w-][\w.-]*(\/[\w-][\w.-]*)*$/.test(f)) throw new Error('arquivo com nome inválido no pacote');
  fs.rmSync(NOVO, { recursive: true, force: true });
  try {
    fs.mkdirSync(NOVO); fs.cpSync(path.join(AQUI, 'node_modules'), path.join(NOVO, 'node_modules'), { recursive: true });
    for (const [f, b] of Object.entries(p.arquivos)) { const d = path.join(NOVO, f); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.writeFileSync(d, Buffer.from(b, 'base64'), { mode: f.endsWith('.sh') ? 0o755 : 0o644 }); }
    execFileSync(process.execPath, ['--check', path.join(NOVO, 'placa.js')]); execFileSync(process.execPath, ['-e', 'for (const f of ["bluez.js", "wifi.js", "atualiza.js"]) require(process.argv[1] + "/" + f)', NOVO], { timeout: 20000 });
  } catch (e) { fs.rmSync(NOVO, { recursive: true, force: true }); throw new Error('a versão nova não passou na conferência. A placa continua na atual.'); }
  fs.writeFileSync(path.join(NOVO, '.em-prova'), ''); execFileSync('sync');
  fs.rmSync(ANTES, { recursive: true, force: true }); fs.renameSync(AQUI, ANTES); fs.renameSync(NOVO, AQUI); execFileSync('sync');
  setTimeout(() => process.exit(0), 500); // o systemd abre a versão nova
  return p.versao;
};
module.exports.deuCerto = () => fs.rmSync(PROVA, { force: true });
