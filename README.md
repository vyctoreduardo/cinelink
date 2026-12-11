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
