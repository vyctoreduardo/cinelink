## CineLink

Controla as câmeras Blackmagic pelo **CineLink** e acompanha o app de **descarga**, direto do Stream Deck.

### Como ligar
1. Abra a **ponte** do CineLink (Iniciar Ponte) e o app em `http://localhost:9911`.
2. Conecte as câmeras no app (Bluetooth, rede ou ATEM), como sempre.
3. Aqui no Companion, deixe *Computador da ponte* = `127.0.0.1` e porta `9911`.
   Se o Companion roda em outro computador, use o IP do computador da ponte.
4. Para a descarga, deixe ligado *Acompanhar o app de descarga* (porta `9922`, no mesmo Mac).

Os botões vão para o app, e o app manda para a câmera pelo caminho que ela já usa. Por isso o Stream Deck controla até a Pocket por Bluetooth.

### Câmera de cada botão
- **Todas as câmeras**
- **Câmera selecionada no app** (a que está escolhida na barra de cima; os botões *Câmeras* mudam a seleção)
- **Câmera 1, 2, 3…** na ordem da barra do app
- Ou digite o nome da câmera ou a letra da claquete (A, B…)

### Ações
Gravar/parar, íris (+ fecha, − abre), ISO, ganho em dB, obturador, WB, tint, foco, zoom, automáticos (íris, foco, WB), barras de cor, zerar cor, presets do app, claquete (cena, take, bom take), marcar o último REC como bom take, projeto ativo e seleção de câmera.

Descarga: descarregar os cartões conectados (usa os destinos e o projeto da última descarga, pula os HDs de destino e os cartões já descarregados hoje), cancelar a fila e ejetar os cartões já descarregados.

### Variáveis
`$(cinelink:cam1_iris)`, `cam1_iso`, `cam1_obturador`, `cam1_wb`, `cam1_tc`, `cam1_rec`, `cam1_cena`, `cam1_take`, `cam1_tally`… (de 1 a 8) e as mesmas com `sel_` para a câmera selecionada.
Descarga: `desc_fase`, `desc_cartao`, `desc_pct`, `desc_restante`, `desc_velocidade`, `desc_fila`, `desc_erros`, `desc_status`.

### Junto com o módulo ATEM
Pode usar este módulo e o módulo ATEM ao mesmo tempo. A ATEM aceita os dois conectados.
