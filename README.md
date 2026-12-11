# CineLink

Controle remoto para câmeras Blackmagic, direto do navegador.

- **Bluetooth** (Web Bluetooth): Pocket Cinema Camera 4K/6K, Cinema Camera 6K, URSA etc. Usa o protocolo oficial "Blackmagic Bluetooth Camera Control" (mesmos pacotes do SDI Camera Control Protocol).
- **Rede** (Wi‑Fi/Ethernet): REST API das câmeras Blackmagic (firmware 8.6+), com atualização ao vivo pelo websocket de eventos.
- **Várias câmeras** ao mesmo tempo, comandando uma só ou todas.

Funções: REC e timecode, foco, auto foco, rack focus (4 pontos), íris, zoom, OIS, ISO, obturador, balanço de branco, lift/gamma/gain/offset, contraste, saturação, zebra, peaking, false color, barras, codec, faixa dinâmica e níveis de áudio.

## Como usar

- **Bluetooth**: abra o site publicado no Chrome (Android, Windows, macOS) ou no navegador Bluefy (iPhone/iPad). Na câmera, ligue o Bluetooth em Setup e digite o PIN de 6 dígitos que aparecer.
- **Rede**: o navegador bloqueia acesso `http://` a partir de uma página `https://`. Para controlar por rede, baixe o projeto e abra o `index.html` direto no Chrome do computador. Assim Bluetooth e rede funcionam juntos.
- **Demonstração**: adicione `#demo` ao endereço para testar sem câmera.

Arquivos: `protocol.js` (pacotes Bluetooth), `transports.js` (Bluetooth, REST e demo), `app.js` (interface).

## Tally da ATEM (CineLink Ponte)

O navegador não fala direto com a ATEM, então a pasta `ponte` tem um programinha que roda num computador da mesma rede da ATEM:

1. Instale o [Node.js](https://nodejs.org) (versão LTS).
2. Baixe este projeto e abra a pasta `ponte`. No Windows, dê dois cliques em `Iniciar Ponte (Windows).bat`. No Mac, use `Iniciar Ponte (Mac).command`. Também dá para rodar `npm install` e depois `node ponte.js IP-DA-ATEM`.
3. O app abre em `http://localhost:9911`. Na aba **ATEM**, informe o IP da ATEM e escolha a entrada de cada câmera.

Cada câmera mostra **NO AR** (vermelho) quando está no programa e **PREVIEW** (verde) quando está no preview.

Endereços:
- `http://localhost:9911` no computador da ponte: Bluetooth, rede e ATEM juntos.
- `http://IP-DO-COMPUTADOR:9911` em celulares e tablets da mesma rede: rede e ATEM. O Bluetooth não funciona nesse endereço, porque o navegador só libera Bluetooth em HTTPS ou localhost.

Limite: a documentação da Blackmagic não tem comando, nem por Bluetooth nem pela REST API, para acender a luz de tally da câmera. O tally aparece no CineLink. Na câmera, ele só acende pelo cabo SDI/HDMI ligado na ATEM.

## Claquete e registro de gravações

- Aba **Claquete**: cada câmera tem projeto, câmera (ID), operador, diretor, rolo, cena, take, plano, interior/exterior, dia/noite, tipo de take, lente, filtro e observação. Os dados vão para a claquete da própria câmera (Bluetooth: grupo 12 de metadados; rede: `/slates/nextClip`). O take sobe sozinho quando o REC para (dá para desligar).
- Aba **Registro REC**: cada gravação vira uma linha com data, horário, duração, timecode, dados da claquete, nome do clip (rede), ISO, obturador, WB, íris e se a câmera estava no ar na ATEM. Toque na estrela para marcar bom take.

Exportar:
- **Baixar planilha (CSV)**: abre no Excel e no Google Planilhas.
- **Copiar**: copia a tabela para colar direto numa planilha.
- **Tempo real pela ponte**: com a ponte conectada, o arquivo `ponte/registros/REC-AAAA-MM-DD.csv` é atualizado a cada gravação.
- **Tempo real no Google Planilhas**: crie uma planilha e abra Extensões → Apps Script. Cole o código abaixo e use Implantar → Nova implantação → App da Web, com acesso para "Qualquer pessoa". Depois cole a URL `/exec` no campo do app e toque em Testar.

```javascript
function doPost(e) {
  gravar(JSON.parse(e.postData.contents));
  return ContentService.createTextOutput('ok');
}
function doGet(e) {
  if (!e.parameter.d) return ContentService.createTextOutput('CineLink: o script está funcionando. Agora toque em Testar no app.');
  gravar(JSON.parse(e.parameter.d));
  return ContentService.createTextOutput('CineLink OK: linha gravada. Pode fechar esta aba.');
}
// Uma aba por projeto. Colunas casadas pelo nome do cabeçalho.
function gravar(d) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const nome = String(d.sheet || 'REC').replace(/[\[\]*?\/\\:]/g, ' ').trim().slice(0, 90) || 'REC';
    const sh = ss.getSheetByName(nome) || ss.insertSheet(nome);
    if (sh.getLastRow() === 0) {
      sh.appendRow(['id'].concat(d.columns.map((c) => c[1])));
      sh.setFrozenRows(1);
    }
    const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    d.columns.forEach((c) => { if (head.indexOf(c[1]) < 0) { head.push(c[1]); sh.getRange(1, head.length).setValue(c[1]); } });
    sh.getRange(1, 1, 1, head.length).setFontWeight('bold');
    const val = {}; d.columns.forEach((c) => { val[c[1]] = d.row[c[0]] == null ? '' : d.row[c[0]]; });
    const row = head.map((h) => h === 'id' ? d.row.id : (h in val ? val[h] : ''));
    const n = sh.getLastRow() - 1;
    const ids = n > 0 ? sh.getRange(2, 1, n, 1).getValues().map((r) => String(r[0])) : [];
    const i = ids.indexOf(String(d.row.id));
    if (i >= 0) sh.getRange(i + 2, 1, 1, row.length).setValues([row]);
    else sh.appendRow(row);
  } finally {
    lock.releaseLock();
  }
}
```
