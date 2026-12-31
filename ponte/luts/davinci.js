// Cor do DaVinci ao vivo: abre o fuscript (vem com o DaVinci Resolve Studio no Mac) com o davinci.lua e entrega cada LUT nova.
// O DaVinci não avisa quando a cor muda, por isso o script exporta em laço. Nunca começa sozinho: só com o botão do app.
const fs = require('fs'), path = require('path'), os = require('os'), { spawn, execFile } = require('child_process');
const FUSCRIPT = process.env.VMSLINK_FUSCRIPT || '/Applications/DaVinci Resolve/DaVinci Resolve.app/Contents/Libraries/Fusion/fuscript';
const FALHAS = {
  semresolve: 'o DaVinci não aceitou a conexão. Em Preferences, System, General, deixe “External scripting using” em Local. Precisa ser o DaVinci Studio.',
  antigo: 'esta versão do DaVinci não exporta LUT por script. Atualize o DaVinci.', fechou: 'o DaVinci fechou',
};
const AVISOS = { semclip: 'Pare a agulha em cima de um clip no DaVinci.', naoexportou: 'O DaVinci não exportou a LUT deste clip. Abra a página Color.' };
const aberto = () => process.env.VMSLINK_FUSCRIPT ? Promise.resolve(true) : new Promise((r) => execFile('pgrep', ['-x', 'Resolve'], (e, o) => r(!e && !!o.trim())));

// ouvir.lut({ texto, clip, inicio }) · ouvir.aviso(texto) · ouvir.fim(motivo)
module.exports = function davinci(ouvir) {
  let p = null;
  return {
    get ligado() { return !!p; },
    async liga() {
      if (p) return;
      if (!process.env.VMSLINK_FUSCRIPT && process.platform !== 'darwin') throw new Error('a cor ao vivo precisa da ponte rodando no Mac onde está o DaVinci');
      if (!fs.existsSync(FUSCRIPT)) throw new Error('não achei o DaVinci Resolve neste Mac');
      if (!await aberto()) throw new Error('o DaVinci está fechado. Abra o projeto e ligue de novo'); if (p) return;
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vmslink-cor-')), eu = p = { dir, n: '' }, arq = (x) => path.join(dir, x); let bate = 0;
      const vivo = () => { try { fs.writeFileSync(arq('vivo'), String(++bate)); } catch { /* pasta já apagada */ } }; vivo();
      fs.writeFileSync(arq('cor.lua'), `local D = ${JSON.stringify(dir)}\n${fs.readFileSync(path.join(__dirname, 'davinci.lua'), 'utf8')}`);
      eu.proc = spawn(FUSCRIPT, ['-l', 'lua', arq('cor.lua')], { stdio: 'ignore' });
      const olha = () => {
        let s; try { s = fs.readFileSync(arq('estado'), 'utf8').split('\n'); } catch { return; } if (s[0] === eu.n) return; eu.n = s[0];
        const [, tipo, nome, clip] = s; if (FALHAS[tipo]) return void (eu.motivo = FALHAS[tipo]); if (tipo !== 'lut') return ouvir.aviso(AVISOS[tipo] || '');
        try { ouvir.lut({ texto: fs.readFileSync(arq(nome), 'utf8'), clip, inicio: fs.statSync(arq('inicio')).mtimeMs }); } catch (e) { ouvir.aviso(`Não consegui ler a LUT do DaVinci (${e.message}).`); }
      };
      eu.relogios = [setInterval(vivo, 2000), setInterval(olha, 25)];
      const acabou = (e) => { if (p !== eu) return; olha(); this.desliga(); ouvir.fim(eu.motivo || (e instanceof Error ? `não consegui rodar o script do DaVinci (${e.message})` : 'a ligação com o DaVinci parou')); };
      eu.proc.on('error', acabou); eu.proc.on('exit', acabou);
    },
    desliga() { const eu = p; p = null; if (!eu) return; eu.relogios.forEach(clearInterval); eu.proc.kill(); setTimeout(() => fs.rmSync(eu.dir, { recursive: true, force: true }), 500).unref(); },
  };
};
