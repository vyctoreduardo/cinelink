# VMSLink pela internet (teste)

Junta os celulares (câmeras no Bluetooth) e o notebook, cada um na sua internet, por um servidor grátis na sua conta do Cloudflare.

## Publicar (uma vez, no computador)

1. Tenha o [Node.js](https://nodejs.org) LTS, 22.19 ou mais novo.
2. Abra `Publicar (Mac).command` ou `Publicar (Windows).bat` com dois cliques.
3. O navegador abre o Cloudflare: entre na sua conta e toque em **Allow**.
4. Se ele pedir um nome para o endereço `workers.dev`, escolha um e confirme com `y`.
5. No fim aparece `https://vmslink.SEU-NOME.workers.dev`.

## Usar

1. No notebook, abra o endereço no Chrome, vá em Setup, "Controlar por qualquer internet", e toque em **Ligar**.
2. Toque em **Copiar convite** e abra o link no Chrome de cada celular Android.
3. Em cada celular, conecte a câmera por Bluetooth e deixe o app aberto.

O primeiro aparelho que liga cria o código dono do servidor, então ligue logo depois de publicar. Quem tem o convite controla as câmeras. Perdeu um celular? Use **Trocar código**. Perdeu o código em todos? Mude `SALA` em `wrangler.jsonc` e publique de novo.

## Testes

`npm install` aqui e em `../ponte`, depois `npm run teste` (precisa do Playwright).
