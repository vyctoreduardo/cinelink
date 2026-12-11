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
