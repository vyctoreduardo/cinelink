# VMSLink no Orange Pi Zero 3 (teste)

O Orange Pi vira um controle do Mac: empresta o Wi-Fi e o Bluetooth dele, e só faz o que a tela aberta no Mac manda. Ligado na tomada sem a tela aberta, não procura, não conecta e não segura câmera nenhuma.

Este é o primeiro teste: cabo USB no Mac, tela para escolher o Wi-Fi e uma câmera Blackmagic por Bluetooth. Só foi testado com aparelhos simulados.

## O que precisa

- Orange Pi Zero 3
- Cartão microSD de 8 GB ou mais. **Tudo que estiver nele é apagado.**
- Cabo USB-C que passe dados, não só carga

## Passo a passo

1. No Mac, instale o [balenaEtcher](https://etcher.balena.io). Escolha o arquivo [`VMSLink-OrangePi-Zero3.img.xz`](https://github.com/vyctoreduardo/cinelink/releases/download/orangepi-teste/VMSLink-OrangePi-Zero3.img.xz), sem descompactar, escolha o cartão e toque em Flash. Se o Mac disser que não consegue ler o disco, toque em Ejetar.
2. Ponha o cartão no Orange Pi e ligue a porta USB-C dele no Mac. Se o Mac perguntar se o acessório pode se conectar, permita.
3. Espere uns 2 minutos na primeira vez e abra **http://10.55.0.1** no Chrome. Se o Mac perguntar se o Chrome pode achar aparelhos na rede local, permita.
4. **Wi-Fi:** toque em Procurar redes, escolha uma e digite a senha.
5. **Câmera:** ligue o Bluetooth nela (Setup) e solte ela de qualquer outro aparelho. Na tela, toque em Procurar câmera, escolha e digite os 6 números que ela mostra.
6. Mude o ISO e veja se muda na câmera.

A placa não volta sozinha para o Wi-Fi nem para a câmera depois de desligada: um toque na tela conecta de novo.

## Se não funcionar

- **A tela abre, mas algo falha:** toque em Salvar diagnóstico.
- **A tela não abre:** deixe a placa ligada por 3 minutos, tire o cabo e ponha o cartão no Mac. No disco `VMSLINK` fica o arquivo `diagnostico.txt`.

O diagnóstico não tem senhas, mas mostra nomes de redes e endereços dos aparelhos.

## Por dentro

- `placa.js` serve a tela e repassa os pedidos; `bluez.js` fala com o Bluetooth do Linux e `wifi.js` com o NetworkManager.
- `tela.html` e `tela.js` rodam no Mac e usam os mesmos `protocol.js`, `transports.js` e `ble-android.js` do VMSLink.
- A tela só responde no cabo USB. A placa não tem SSH nem senha padrão.
- `sistema/imagem.sh` monta o cartão a partir do Armbian oficial. O GitHub Actions roda isso em "Cartão do Orange Pi".
- Teste: `cd orangepi && npm install && node teste/placa.js` (precisa de `dbus-daemon` e Playwright).
