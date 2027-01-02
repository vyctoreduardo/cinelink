# VMSLink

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

## Várias câmeras de uma vez

Toque em **Organizar** na barra de câmeras (ou no **+**).

- **Sem fio**: no app Android, marque todas as câmeras da lista e toque em Conectar; elas entram em fila. No Chrome, o navegador só deixa escolher uma por janela.
- **Pela ATEM**: marque os canais que têm câmera no SDI ou HDMI. Dá para montar antes de ligar a ATEM.
- **Nome**: escreva A1, B2 ou 7, ou numere todas pela ordem da lista. Vale no app, na voz, nos outros aparelhos e no Stream Deck. A letra gravada na câmera não muda.
- **Ordem e ligação**: arraste pela alça e escolha "Sem fio" ou o canal da ATEM em cada linha.

O número de câmeras Bluetooth por celular depende do aparelho. Para 7 ou 8, divida entre dois celulares ligados à mesma ponte.

## Controlar por qualquer internet (teste)

Celulares com as câmeras no Bluetooth e notebook em redes diferentes, pelo seu próprio servidor grátis no Cloudflare. Passo a passo em [`nuvem/LEIA-ME.md`](nuvem/LEIA-ME.md).

## Tally da ATEM (VMSLink Ponte)

O navegador não fala direto com a ATEM, então a pasta `ponte` tem um programinha que roda num computador da mesma rede da ATEM:

1. Instale o [Node.js](https://nodejs.org) (versão LTS).
2. Baixe este projeto e abra a pasta `ponte`. No Windows, dê dois cliques em `Iniciar Ponte (Windows).bat`. No Mac, use `Iniciar Ponte (Mac).command`. Também dá para rodar `npm install` e depois `node ponte.js IP-DA-ATEM`.
3. O app abre em `http://localhost:9911`. Na aba **ATEM**, informe o IP da ATEM e escolha a entrada de cada câmera.

Cada câmera mostra **NO AR** (vermelho) quando está no programa e **PREVIEW** (verde) quando está no preview.

Endereços:
- `http://localhost:9911` no computador da ponte: Bluetooth, rede e ATEM juntos.
- Câmeras no Bluetooth de um ou mais celulares, controle no notebook: em cada celular, app Android em "Câmeras direto", com o IP do notebook em "Ponte do notebook e ATEM". Teste com câmeras simuladas: `node ponte/teste/dois-celulares.js` (precisa do Playwright).
- `http://IP-DO-COMPUTADOR:9911` em celulares e tablets da mesma rede: rede e ATEM. O Bluetooth não funciona nesse endereço, porque o navegador só libera Bluetooth em HTTPS ou localhost.

**Celular como luz de tally** (v114): prenda um celular ou tablet na câmera e abra `http://IP-DA-PONTE:9911/tally.html`, ou o modo "Ser o tally" no app Android. A tela inteira fica vermelha no ar e verde no preview; se a ponte ou a ATEM caírem, aparece um aviso amarelo e ele religa sozinho. A câmera de cada aparelho é escolhida no computador, em Setup, "Tally nas câmeras". No Galaxy Z Flip 5 ou mais novo há um widget "Tally" para a tela de fora, que abre o tally com o celular fechado (falta conferir num aparelho real). Teste: `node ponte/teste/tally.js`.

Limite: a documentação da Blackmagic não tem comando, nem por Bluetooth nem pela REST API, para acender a luz de tally da câmera. O tally aparece no VMSLink. Na câmera, ele só acende pelo cabo SDI/HDMI ligado na ATEM.

## Relógio (Galaxy Watch)
Abra `http://IP-DA-PONTE:9911/relogio.html` no navegador do relógio (ou pelo app do relógio). O menu mostra só o que a câmera escolhida tem, em páginas; o aro é opcional, tudo funciona por toque.

- **PTZ** (v119): mover, zoom, velocidade, foco e 12 posições, e os ajustes próprios da Canon em "Câmera". A câmera só anda com o dedo na tela. O relógio repete o pedido a cada 300 ms; sem a repetição, a ponte manda parar em cerca de 1 segundo.
- **Novos na v119**: ganho em dB, ND, tint, quadros, automáticos, estabilizador, zebra, peaking, falsa cor e guias (só na tela da câmera), faixa dinâmica, nitidez e fone.

Teste com câmeras simuladas: `node ponte/teste/relogio.js` (precisa do Playwright).

### Zoom contínuo (v121)

Aba **Zoom e Foco** e tela ZOOM do relógio: a lente anda enquanto a pessoa segura **Abrir** ou **Fechar** e para ao soltar. Pelo Bluetooth e pela ATEM vai a velocidade (parâmetro 0.9 do protocolo da Blackmagic), um pedido ao começar e outro ao soltar. A API de rede só aceita posição: o app manda posições em ordem, uma por vez, e a lente ainda pode andar em degraus. A barra de posição manda um pedido só, ao soltar. Em A e B, a duração zero ("da lente") faz o mesmo.

- **Parada:** o app repete o pedido a cada 300 ms e a ponte manda parar após cerca de 1 segundo sem repetição, ou quando o aparelho sai. Se a ATEM cair, a parada vai quando ela voltar.
- **Limite do Bluetooth:** se a ligação direta com a câmera cair com o botão apertado, nada consegue avisar a câmera; a parada vai assim que ela reconecta.
- **Posição:** depois do zoom contínuo, a posição aparece como "—" até a câmera informar (pela ATEM ela não informa), e marcar A ou B pede uma posição antes.

Teste com câmeras simuladas: `node ponte/teste/zoom.js`.

## Stream Deck (Bitfocus Companion)

A pasta `companion` é um módulo do Companion. Ele controla as câmeras pelo VMSLink e acompanha o app de descarga.

1. Baixe `vmslink-1.0.0.tgz` (ou gere com `cd companion && npm install && npm run build`).
2. No Companion: **Modules → Import module package** e escolha o arquivo. Depois **Connections → VMSLink**.
3. Deixe a ponte rodando e o VMSLink aberto em `http://localhost:9911` com as câmeras conectadas.

Os botões vão do Companion para a ponte, da ponte para o VMSLink aberto, e do VMSLink para a câmera pelo caminho que ela já usa (Bluetooth, rede ou ATEM). Por isso o Stream Deck controla até a Pocket por Bluetooth. O VMSLink precisa ficar aberto.

Tem ações de REC, íris, ISO, ganho, obturador, WB, tint, foco, zoom, automáticos, barras, presets, claquete (cena, take, bom take), projeto e seleção de câmera. Os botões mostram f/, ISO, TC, REC e tally de cada câmera. Para a descarga: andamento, descarregar os cartões conectados (com os destinos e o projeto da última descarga), cancelar e ejetar.

Funciona junto com o módulo ATEM do Companion.

API da ponte (também serve para o módulo Generic HTTP ou scripts):
- `GET /api/estado`: câmeras, valores, REC, tally e projeto.
- `POST /api/comando` com `{"cam": "1", "acao": "fstop", "valor": 1, "modo": "step"}`, ou `GET /api/comando?cam=todas&acao=record&valor=toggle`.
- `cam`: `todas`, `selecionada`, número na ordem da barra, nome ou letra da claquete.
- `acao`: `record`, `fstop`, `autoIris`, `iso`, `gain`, `shutter` (com `tipo` = `angulo`/`velocidade`), `wb`, `tint`, `autoWB`, `focus`, `autoFocus`, `zoom` (0 a 1), `colorBars`, `resetColor`, `preset`, `scene`, `take`, `goodTake`, `markLast`, `projeto`, `selecionar`.
- `modo: "step"` faz `valor` virar passos (+1 / −1) em vez de valor exato.

## Claquete e registro de gravações

- Aba **Claquete**: cada câmera tem projeto, câmera (ID), operador, diretor, rolo, cena, take, plano, interior/exterior, dia/noite, tipo de take, lente, filtro e observação. Os dados vão para a claquete da própria câmera (Bluetooth: grupo 12 de metadados; rede: `/slates/nextClip`). O take sobe sozinho quando o REC para (dá para desligar).
- Aba **Registro REC**: cada gravação vira uma linha com data, horário, duração, timecode, dados da claquete, nome do clip (rede), ISO, obturador, WB, íris e se a câmera estava no ar na ATEM. Toque na estrela para marcar bom take.

Exportar:
- **Baixar planilha (CSV)**: abre no Excel e no Google Planilhas.
- **Copiar**: copia a tabela para colar direto numa planilha.
- **Tempo real pela ponte**: com a ponte conectada, o arquivo `ponte/registros/REC-AAAA-MM-DD.csv` é atualizado a cada gravação.
- **Controle pela ATEM (SDI/HDMI)**: em "+ Câmera", escolha o número e toque em "Pela ATEM". Os comandos vão pela ponte → ATEM → câmera (retorno SDI em URSA/Studio/Cinema Camera; HDMI nas ATEM Mini com Pocket 4K/6K). Na câmera, o Camera Number precisa ser igual à entrada da ATEM.
- **Tempo real no Google Planilhas**: crie uma planilha e abra Extensões → Apps Script. Cole o código abaixo e use Implantar → Nova implantação → App da Web, com acesso para "Qualquer pessoa". Depois cole a URL `/exec` no campo do app e toque em Testar.

```javascript
// VMSLink → Google Planilhas
// Uma aba por projeto. Linhas agrupadas por câmera (cor por câmera).
// O bloco "Cruzamento" (ID, Data ISO, Início ISO, Projeto, Câmera ID...) não muda: é o que une com o app de descarga.
function doPost(e) {
  gravar(JSON.parse(e.postData.contents));
  return ContentService.createTextOutput('ok');
}
// Chave de leitura (o app de descarga usa ?ler=NomeDaAba&chave=...). Gerada pelo VMSLink.
const CHAVE = '__CHAVE__';
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function doGet(e) {
  if (e.parameter.ler != null || e.parameter.abas != null) {
    if (!CHAVE || e.parameter.chave !== CHAVE) return json({ erro: 'chave inválida' });
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (e.parameter.abas != null) return json({ abas: ss.getSheets().map((s) => s.getName()) });
    const sh = ss.getSheetByName(e.parameter.ler);
    if (!sh) return json({ erro: 'aba não encontrada' });
    return json({ linhas: sh.getDataRange().getDisplayValues() });
  }
  if (!e.parameter.d) return ContentService.createTextOutput('VMSLink: o script está funcionando. Agora toque em Testar no app.');
  gravar(JSON.parse(e.parameter.d));
  return ContentService.createTextOutput('VMSLink OK: linha gravada. Pode fechar esta aba.');
}
const CORES = ['#dbeafe', '#dcfce7', '#fef3c7', '#fce7f3', '#ede9fe', '#ccfbf1', '#ffedd5', '#e2e8f0'];
function gravar(d) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const nome = String(d.sheet || 'REC').replace(/[\[\]*?\/\\:]/g, ' ').trim().slice(0, 90) || 'REC';
    const sh = ss.getSheetByName(nome) || ss.insertSheet(nome);
    // lê o que já existe (por nome de coluna)
    const old = sh.getLastRow() > 0 ? sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues() : [];
    const oldHead = old.length ? old[0].map(String) : [];
    // mantém a ordem e as colunas que já existem (inclusive as de outros apps); novas entram no fim
    const head = oldHead.filter((h) => h);
    d.columns.forEach((c) => { if (head.indexOf(c[1]) < 0) head.push(c[1]); });
    const rows = old.slice(1).map((r) => { const o = {}; oldHead.forEach((h, i) => { o[h] = r[i]; }); return o; });
    (d.rows || [d.row]).forEach((x) => {
      const novo = {}; d.columns.forEach((c) => { novo[c[1]] = x[c[0]] == null ? '' : String(x[c[0]]); });
      const i = rows.findIndex((r) => String(r['ID']) === String(novo['ID']));
      if (i >= 0) rows[i] = Object.assign(rows[i], novo); else rows.push(novo);
    });
    // agrupa por câmera, depois pela hora de início
    rows.sort((a, b) => String(a['Câmera']).localeCompare(String(b['Câmera']), 'pt', { numeric: true }) || String(a['Início ISO']).localeCompare(String(b['Início ISO'])));
    const vals = [head].concat(rows.map((r) => head.map((h) => (r[h] == null ? '' : r[h]))));
    // escreve tudo como texto (TC e datas não viram outra coisa)
    if (sh.getFilter()) sh.getFilter().remove();
    sh.clear();
    const all = sh.getRange(1, 1, vals.length, head.length);
    all.setNumberFormat('@').setValues(vals).setVerticalAlignment('middle').setFontFamily('Arial').setFontSize(10);
    const cross = head.indexOf('ID') + 1;
    sh.getRange(1, 1, 1, head.length).setBackground('#0f1d38').setFontColor('#ffffff').setFontWeight('bold').setWrap(true);
    if (cross > 0) sh.getRange(1, cross, 1, head.length - cross + 1).setBackground('#475569');
    sh.setRowHeight(1, 34);
    sh.setFrozenRows(1);
    sh.setFrozenColumns(Math.min(2, head.length));
    // cor por câmera + linha grossa entre câmeras
    const cams = [];
    let prev = null;
    rows.forEach((r, k) => {
      const c = String(r['Câmera']);
      if (cams.indexOf(c) < 0) cams.push(c);
      const line = sh.getRange(k + 2, 1, 1, head.length);
      line.setBackground(CORES[cams.indexOf(c) % CORES.length]);
      if (prev !== null && c !== prev) line.setBorder(true, null, null, null, null, null, '#0f1d38', SpreadsheetApp.BorderStyle.SOLID_THICK);
      prev = c;
    });
    if (rows.length) {
      sh.getRange(2, 1, rows.length, 1).setFontWeight('bold');
      const bom = head.indexOf('Bom take') + 1;
      if (bom) sh.getRange(2, bom, rows.length, 1).setHorizontalAlignment('center').setFontColor('#15803d').setFontWeight('bold');
      if (cross > 0) sh.getRange(2, cross, rows.length, head.length - cross + 1).setFontColor('#64748b');
    }
    sh.getRange(1, 1, vals.length, head.length).createFilter();
    sh.autoResizeColumns(1, head.length);
  } finally {
    lock.releaseLock();
  }
}
```

## Achar aparelhos na rede

A ponte procura os aparelhos da rede dela e o app mostra a lista separada em **Cor**, **Câmeras**, **PTZ** e **ATEM**: em **+ Câmera**, na aba **LUTs** e na aba **Setup**. Um toque em Conectar basta. O código está em `ponte/marcas/achar.js` (busca) e `achar.js` (lista).

A busca só roda quando alguém toca em **Procurar na rede**, porque pergunta à rede toda: prefira antes do ao vivo. Ela só faz perguntas de leitura e pula a ATEM e as câmeras que a ponte já está usando. Reconhece ColorBox, câmera Blackmagic com rede ligada, ATEM, RED, Z CAM, Canon EOS (CCAPI), Canon XC, Lumix, Panasonic e PTZ VISCA. Sony e Nikon usam a mesma porta: quando a câmera não diz a marca, a lista mostra os dois botões. Conversor por USB, GoPro e Osmo não passam pela rede.

Não aparece: aparelho em outra rede ou outra faixa de IP, ou com o controle pela rede desligado no menu. Exceção: PTZ Sony em outra faixa aparece com o IP, para acertar.

Teste com aparelhos simulados (Linux): `node ponte/teste/achar.js`.

## Caixas de LUT

Aba **LUTs**, sempre pela ponte (`ponte/luts`). Os arquivos `.cube` ficam guardados na ponte (`ponte/luts-guardadas`) e vão para qualquer caixa em 33 pontos.

| Caixa | Caminho | O que dá para fazer |
|---|---|---|
| AJA ColorBox | rede, API REST da AJA (`http://IP/api`) | mandar LUT, ativar ou desativar a LUT que já está nela, escolher entre as 16 posições, bypass, presets, Proc Amp (ganho, preto, matiz e saturação) |
| Blackmagic Micro Converter BiDirectional SDI/HDMI 12G | USB do computador da ponte | mandar LUT (guarda uma só), ligar e desligar na saída SDI e na HDMI, dar nome a cada um (gravado no aparelho, no campo `DeviceName`), Proc Amp dentro da LUT |
| Blackmagic SmartView 4K (vários) | rede, SmartView Ethernet Protocol (porta 9992) | escolher LUT 1, LUT 2 ou sem LUT, identificar com borda branca, renomear. Os `.cube` entram só pelo SmartView Setup |

**Trava No ar** (ColorBox, ligada de fábrica): a ponte só muda a imagem da caixa com a confirmação da pessoa. No Proc Amp, **Liberar ajustes** vale até 2 minutos sem mexer.

**Proc Amp** (ColorBox): fica no bloco 2 (3x3 Matrix, `m3x3_2` na API), antes da LUT. O app lê o que está na caixa e só manda quando alguém mexe. O número 1000 em `libraryEntry`, que marca o modo Proc Amp, não está no openapi da AJA: foi conferido num ColorBox com firmware 3.0.0.24 (`http://IP/v2/pipelineStages`).

**Proc Amp** (conversor 12G): ele não tem esses controles, então a ponte põe os quatro ajustes na LUT (`ponte/luts/procamp.js`), antes dela, e grava no botão **Enviar ajuste** ou, no automático, 1,2 s depois de a pessoa parar de mexer. Cada ajuste parte da LUT original, guardada em `ponte/luts-guardadas/.originais`, e a LUT ajustada fica no aparelho com `+PA` no nome. Não há leitura conhecida dos dados da LUT do conversor: sem a original na ponte, o app pede para mandá-la. Não funciona com a Cor do DaVinci ligada no mesmo conversor.

O conversor não tem rede e a Blackmagic não publica o protocolo dele. As informações vêm do PyATEM e do Blackmagic LUT Manager. Feche o Blackmagic Converters Setup antes de usar. No Windows, o driver da Blackmagic não deixa a ponte abrir o conversor: use um Mac. O BiDirectional 3G não recebe LUT.

### Cor do DaVinci ao vivo

Com a ponte no mesmo Mac do DaVinci Resolve Studio, cada caixa pode receber a cor do clip sob a agulha. A ponte roda `ponte/luts/davinci.lua` pelo `fuscript` que vem com o DaVinci, que exporta a LUT em laço (`TimelineItem:ExportLUT`) e só avisa quando ela muda. Nunca liga sozinho.

**Manual ou automático:** a escolha é por aparelho, fica guardada na ponte (`lutAuto` no `config.json`) e vale para a cor do DaVinci e para o Proc Amp. No automático eles vão sozinhos; no manual, só no botão **Enviar**. De fábrica, o ColorBox começa em automático e o conversor 12G em manual.

- **ColorBox:** LUT dinâmica pelo WebSocket da porta 5000 (formato do exemplo `dynamic_lut_load` da AJA). Não grava na memória da caixa e some se ela for desligada: use **Guardar a cor do DaVinci** e **Mandar** para ela ficar.
- **Conversor 12G:** a LUT inteira é regravada nele, por isso no automático a cor só vai depois de 0,8 s sem mudar. Com dois ou mais ligados no manual, um botão envia a todos.

Teste com aparelhos simulados: `node ponte/teste/luts.js` (a parte do DaVinci usa o `luajit`).

## Outras marcas

Em **+ Câmera → Outras marcas**. As de rede passam pela ponte (`ponte/marcas`, um arquivo por marca). GoPro e DJI Osmo usam o Bluetooth do próprio aparelho (`marcas.js`).

| Marca | Caminho | REC | Observação |
|---|---|---|---|
| RED (KOMODO, V-RAPTOR) | RCP2, porta 9998 | sim | cor da mesa vira CDL |
| Sony (FX3, FX30, Alpha) | PTP/IP, porta 15740 | sim | Autenticação de acesso desligada |
| Canon EOS R | CCAPI, porta 8080 | sim | alguns modelos pedem ativação única por USB |
| Canon XC (PTZ CR-N e CR-X, XF605, Cinema EOS) | HTTP | se gravar em cartão | foco automático ou manual, movimento, posições, exposição e imagem; a câmera lista o que tem |
| Z CAM E2 | HTTP | sim | |
| Nikon ZR, Z | PTP/IP | sim | |
| Lumix | Wi-Fi | sim | sem WB |
| PTZ VISCA | UDP 52381 ou 1259, TCP 5678 | não | movimento, posições, tally |
| Panasonic PTZ e CX | HTTP | se houver cartão | movimento, posições, tally |
| GoPro, DJI Osmo | Bluetooth | sim | |

O app esconde os controles que a câmera escolhida não tem. Testado só com câmeras simuladas: `node ponte/teste/marcas.js` (teste) e `node ponte/teste/marcas-simuladas.js` (abre as simuladas para usar no app).
