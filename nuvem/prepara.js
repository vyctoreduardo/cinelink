// Copia só a interface do VMSLink para nuvem/publico, que o Cloudflare serve em https
const fs = require('fs'), path = require('path');
const de = path.join(__dirname, '..'), para = path.join(__dirname, 'publico');
fs.rmSync(para, { recursive: true, force: true }); fs.mkdirSync(para);
const fixos = ['index.html', 'manifest.webmanifest', 'fonts', 'davinci'];
for (const f of [...fixos, ...fs.readdirSync(de).filter((f) => /\.(js|svg|png)$/.test(f))]) if (fs.existsSync(path.join(de, f))) fs.cpSync(path.join(de, f), path.join(para, f), { recursive: true });
