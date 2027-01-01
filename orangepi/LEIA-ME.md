# VMSLink no Orange Pi Zero 3 (teste)

O Orange Pi vira um controle do Mac: empresta o Wi-Fi e o Bluetooth dele, e só faz o que a tela aberta no Mac manda. Ligado sem a tela aberta, ele só volta para o Wi-Fi escolhido; não procura, não conecta e não segura câmera nenhuma.

A versão 0.1.0 funcionou numa placa de verdade, com uma URSA Mini. Na 0.2.0, o Wi-Fi e o acesso pela rede também funcionaram numa placa de verdade. O VMSLink completo pela placa (0.3.0) e o ID das câmeras (0.4.0) só foram testados com aparelhos simulados.

## O que precisa

- Orange Pi Zero 3
- Cartão microSD de 8 GB ou mais. **Tudo que estiver nele é apagado.**
- Cabo USB-C que passe dados, não só carga

## Passo a passo

1. No Mac, instale o [balenaEtcher](https://etcher.balena.io). Escolha o arquivo `VMSLink-OrangePi-Zero3` baixado (o .zip ou o .img, sem precisar abrir), escolha o cartão e toque em Flash. Se o Mac disser que não consegue ler o disco, toque em Ejetar.
2. Ponha o cartão no Orange Pi e ligue a porta USB-C dele no Mac. Se o Mac perguntar se o acessório pode se conectar, permita.
3. Espere uns 2 minutos na primeira vez e abra **http://10.55.0.1** no Chrome. Se o Mac perguntar se o Chrome pode achar aparelhos na rede local, permita.
4. **Wi-Fi:** toque em Procurar redes, escolha uma e digite a senha.
5. **Câmera:** ligue o Bluetooth nela (Setup) e solte ela de qualquer outro aparelho. Na tela, toque em Procurar câmera, escolha, digite os 6 números que ela mostra e dê o **ID** dela (A, B2, 3…). O VMSLink completo abre com ela conectada.
6. Mude o ISO (ou o ganho em dB, na URSA) e veja se muda na câmera.

## Controlar pela rede, sem o cabo USB

1. Ligue a placa no USB e coloque ela no Wi-Fi (ou ligue o cabo de rede). O Mac do cabo já fica liberado; se alguém bloqueou, toque em **Liberar pela rede**.
2. Ainda com o USB, toque em **Abrir pela rede** e salve a página que abrir (`http://vmslink.local`) nos favoritos.
3. Deixe a placa perto da câmera, numa fonte USB-C de 5 V e 3 A. Ela volta sozinha para o Wi-Fi.
4. No Mac, na mesma rede, abra o favorito. Uma câmera já usada conecta com um toque, sem código.

Só comanda quem tem a chave, que fica salva no Mac. Bloquear e liberar de novo, pelo USB, troca a chave. O Wi-Fi e a chave passam pela rede sem criptografia própria: use só em rede com senha. Com mais de uma placa na mesma rede, use o endereço de cada uma em vez de `vmslink.local`.

## VMSLink completo

A câmera já usada fica na primeira tela com o ID: um toque abre o VMSLink com ela. O ID fica guardado na placa; trocar em Organizar, no app, também vale.

**Abrir o VMSLink** (ou o endereço da placa, pela rede) mostra o app inteiro, com a câmera pelo Bluetooth da placa. Ele já procura a ponte no Mac que abriu a página; se ela estiver em outro computador, digite o endereço em Setup. O botão **Placa** volta para as câmeras, o Wi-Fi e os ajustes, e solta a câmera enquanto estiver neles.

Depois de ligada, a placa leva uns 20 segundos para voltar ao Wi-Fi. A tela mostra isso sozinha.

## Atualizar

Toque em **Atualizar a placa** e escolha o arquivo `vmslink-placa-X.Y.Z.json`. Se a versão nova não abrir, a placa volta para a anterior. Para gerar o arquivo: `node orangepi/pacote.js`.

## Se não funcionar

- **A tela abre, mas algo falha:** toque em Salvar diagnóstico. Se for com a câmera, mande também o de Setup, em Copiar log.
- **A tela não abre:** deixe a placa ligada por 3 minutos, tire o cabo e ponha o cartão no Mac. No disco `VMSLINK` fica o arquivo `diagnostico.txt`.

O diagnóstico não tem senhas, mas mostra nomes de redes e endereços dos aparelhos.

## Por dentro

- `placa.js` serve a tela e repassa os pedidos; `bluez.js` fala com o Bluetooth do Linux e `wifi.js` com o NetworkManager.
- `placa-app.js` entra no VMSLink completo (`/app/`) e faz o papel do app Android, sem mudar o app.
- `tela.html` e `tela.js` são a primeira tela: câmeras com ID, Wi-Fi e ajustes.
- A tela só responde no cabo USB até a pessoa liberar a rede. A placa não tem SSH nem senha padrão.
- `sistema/instala.sh` ajusta o Linux da placa e roda de novo a cada versão; `sistema/liga.sh` volta à anterior se a nova falhar.
- `sistema/imagem.sh` monta o cartão a partir do Armbian oficial. O GitHub Actions roda isso em "Cartão do Orange Pi".
- Teste: `cd orangepi && npm install && node teste/placa.js` (precisa de `dbus-daemon` e Playwright). `teste/corte.sh` puxa da tomada o cartão pronto logo depois de escolher o Wi-Fi; o GitHub Actions roda.
