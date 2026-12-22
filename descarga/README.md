# VMS Log (Mac): descarga dos cartões e logger

Descarrega os cartões das câmeras (CFast, SD, SSD, USB) para **1, 2, 3 ou mais HDs**, confere cada arquivo com **xxHash64**, grava o **ASC MHL** em cada cópia e monta o **logger do dia** cruzando os arquivos com o registro de REC do VMSLink. No fim, gera o relatório em **PDF e CSV**.

## Como abrir
1. Instale o Node.js (versão LTS) em https://nodejs.org, uma vez só.
2. Na pasta `descarga`, dê dois cliques em **Abrir VMS Log (Mac).command**. Na primeira vez o Mac pode bloquear: clique com o botão direito → **Abrir** → **Abrir**.
3. O navegador abre em http://localhost:9922. Deixe a janela do Terminal aberta enquanto usa.

Enquanto o app está aberto o Mac não dorme (usa o `caffeinate`).

## Descarregar
1. Escreva o **projeto** (o mesmo nome do VMSLink) e confira o **dia de filmagem**.
2. Toque nos **cartões** (aparecem sozinhos quando têm clips .braw/.mov). A câmera (A, B…) vem do nome do clip `A001_…`; dá para trocar.
3. Toque nos **destinos**: 1, 2, 3 ou quantos HDs estiverem ligados, ou **Escolher pasta…**.
4. **Descarregar**. Os arquivos vão para `HD/Projeto/Participante/AAAA-MM-DD/CAM_A/A001/`. O participante vem sozinho da agenda (o que mais aparece na hora dos clips do cartão); em dia sem participante (viagem) esse nível não existe.

Como funciona a conferência: cada arquivo é lido **uma vez** do cartão (calculando o xxHash64 nessa leitura), gravado em todos os destinos ao mesmo tempo, e depois **relido em cada destino**. Só fica “ok” se o hash do destino for igual ao do cartão. Nada é sobrescrito: se já existe um arquivo igual, ele só é conferido; se existe um diferente com o mesmo nome, o app avisa e não mexe.

Cada pasta de cartão ganha `ascmhl/` (ASC MHL v2 com `ascmhl_chain.xml`), que a pós e ferramentas como Silverstack, Offload Manager e o `ascmhl` da ASC conseguem verificar.

### Só 1 HD por vez (MacBook Air)
Descarregue para o HD que couber. Depois, em **Histórico**, marque as descargas, ligue o outro HD e toque em **Fazer backup**. A cópia sai do primeiro HD e é conferida com o **hash original do cartão**.

### Ver os clips antes de passar
Em cada cartão há o botão **Ver clips**: mostra miniatura, duração, TC, codec e resolução de cada clip, e marca em vermelho os clips danificados (sem cabeçalho, de gravação interrompida). Toque no clip para assistir:
- **ProRes / H.264**: toca dentro do app no **Safari** (o Chrome não toca ProRes). Abra http://localhost:9922 no Safari.
- **BRAW**: nenhum navegador toca. O botão **Abrir no Mac** abre no **Blackmagic RAW Player** (vem com o DaVinci Resolve ou o Blackmagic Camera Setup). A miniatura de BRAW aparece quando esse pacote está instalado.
- **Quick Look** abre a pré-visualização do Mac (a mesma da barra de espaço no Finder).

### Duplicados, arquivos corrompidos e HD desplugado
- **Duplicados** em todos os cartões do projeto, comparados pelo xxHash64: o mesmo conteúdo em dois lugares (mesmo com outro nome) e arquivos com o mesmo nome mas outros bits. Antes de copiar, o app avisa os nomes repetidos. Se dois cartões diferentes têm o mesmo nome (ex.: duas câmeras com ID A), o segundo vai para `A001_2`, nunca por cima.
- **Cópia corrompida**: se o xxHash do destino não bate, o app apaga a cópia e refaz sozinho (até 3 vezes).
- **HD ou cartão desplugado no meio**: o que já foi conferido fica salvo. O app avisa o que não passou e o botão **Refazer o que falta** copia só esses arquivos quando você reconectar.
- **Clip danificado no cartão** (gravação interrompida): aparece no logger e no relatório.

## Versão 3.0: tudo por clique

Nenhuma automação começa sozinha. O app avisa que o cartão chegou e espera o seu clique.

- **Dia pronto** (aba Descarregar): ligue os passos que quiser e clique uma vez. Na ordem: copiar primeiro para o HD 1 e dele para os outros, ejetar o cartão conferido, fiscal, proxies, transcrição, relatório, planilha, DaVinci, nuvem e fechamento no celular. **Salvar estes passos** guarda os passos, os HDs e a organização com um nome. **Descarregar** continua só copiando e conferindo.
- **Pausar e Continuar** valem para a cópia e para as tarefas que o próprio app executa.
- **Pode formatar?**: relê a lista do cartão e só fica verde quando tudo o que está nele tem cópia conferida em 2 discos. O app nunca apaga nada do cartão.
- **Notas** (aba Logger): estrelas, Melhor / Não usar e texto. Vão para o relatório, para a busca e para o DaVinci.
- **Fechamento do dia**: cruza agenda, RECs do VMSLink e arquivos. Pode ir para o celular pelo ntfy (quem souber o nome do tópico consegue ler: use um nome difícil).
- **DaVinci** (Resolve Studio aberto, com Preferências > Sistema > Geral > script externo em **Local**): monta o projeto do dia, os destaques, o corte da ATEM com os arquivos originais e a entrevista por texto. Timelines existentes não são alteradas. O script e o FCPXML também ficam em `HD/Projeto/_DAVINCI`.
- **Corte da ATEM**: a ponte do VMSLink, na versão nova, precisa estar ligada na ATEM durante a gravação. É ela que guarda as trocas de câmera.
- **Transcrição**: feita no próprio Mac, sem enviar o áudio. Na primeira vez baixa cerca de 490 MB do GitHub.
- **Fiscal**: som mudo, canal morto, som estourado, imagem preta e congelada. Em BRAW confere só o som, porque o ffmpeg não abre a imagem BRAW.
- **Proxies**: na pasta `Proxy`, ao lado do original. Para BRAW, use o Blackmagic Proxy Generator (o app abre).
- **Buscar, reconferir e catalogar HD** (aba Ferramentas): acha o clip mesmo com o HD desligado, e relê um HD antigo comparando com o MHL.
- **Hora do clip**: nas câmeras Blackmagic a data do arquivo marca o início do REC (conferido em um cartão da Pocket 6K Pro). O logger usa essa regra.

**Atualizar de uma versão anterior:** copie a pasta `dados` da pasta antiga para dentro da nova antes de abrir. Nela ficam o histórico, as notas e a chave da planilha.

O ffmpeg vem junto na instalação (`ffmpeg-static`). Se não vier, o app usa o do Homebrew.

## Organização, checagem e relatório (v2.0)

- **Como vai ficar organizado:** escolha o modo (Projeto › Pessoa › Dia › Câmera › Cartão, Projeto › Dia › Pessoa…, sem pessoa, por câmera, ou um modelo personalizado com {projeto} {pessoa} {data} {ano} {mes} {midia} {cartao}). A árvore de pastas aparece antes de copiar, em cada HD.
- **Conferir antes de copiar:** HD só leitura (NTFS no Mac) e FAT32 com arquivo de 4 GB ou mais bloqueiam. Também avisa: falta de espaço para todos os cartões juntos, HD quase cheio, disco interno, data dos clips diferente do dia escolhido, relógio da câmera errado, cartão com vários dias, dois cartões na mesma pasta, clip de 0 byte, nomes iguais com conteúdo diferente, descarga incompleta anterior, bateria do Mac e o que você já tem.
- **Se o app fechar no meio:** ao abrir de novo, a descarga aparece como incompleta e o “Refazer o que falta” termina; sobras `.cinelink-part` são apagadas.
- **Relatório automático:** no fim de cada cartão, o PDF + CSV do dia é salvo em `HD/Projeto/_RELATORIOS/`, com a árvore de pastas, tempo e velocidade de cada etapa, arquivos pulados, cópias refeitas e erros. No Histórico, cada linha tem o botão Relatório.
- Ejetar um disco que está em uso na cópia é recusado.

## Só o que ainda não tenho

Antes de copiar, o app revisa todos os arquivos do cartão. Se um arquivo tem o mesmo nome e tamanho de um já descarregado neste projeto (em qualquer dia) e há cópia conferida em todos os HDs escolhidos, ele lê esse arquivo no cartão e no HD ao mesmo tempo e compara o xxHash64. Se bater, pula. Se não bater (outro conteúdo ou cópia estragada), copia. Arquivo sem par é novo e vai direto para a cópia. Cartão sem nada novo termina com “nada novo”.

A lista de cartões e HDs se atualiza sozinha: cartão ejetado (no Finder ou no app) some, cartão novo aparece.

## Drone e som

- **Drone (DJI)**: o cartão é reconhecido pelos arquivos `DJI_…` ou pelos `.SRT`/`.LRF`. Vai para `HD/Projeto/[Participante]/AAAA-MM-DD/DRONE/<nome do cartão>/`, com as pastas do cartão (DCIM/100MEDIA) e os SRT/LRF juntos.
- **Som (gravador)**: cartão só com `.wav`/`.bwf` (também .aif, .m4a, .mp3). Vai para `.../AAAA-MM-DD/AUDIO/<nome do cartão>/`. Do WAV/BWF o app lê formato (ex.: 48 kHz 24 bit), duração, timecode de entrada/saída (bext + iXML) e cena/take. WAV que não fechou (bateria acabou) é avisado como gravação interrompida.
- O tipo aparece no cartão (CÂMERA / DRONE / SOM) e dá para trocar em **Tipo**.
- Drone e som não precisam de REC no VMSLink: no logger aparecem como “não se aplica” e não entram em “sem registro” nem no “gerar registro”. Cópia com xxHash, MHL, duplicados, corrompidos e “Refazer o que falta” valem para todos.
- Na planilha, o “Log de cartões” tem a coluna **Mídia** (Câmera/Drone/Som). A ordem é câmeras A, B… e depois Drone e Som.

## Logger do dia
A aba **Logger do dia** lista todos os clips descarregados no dia, com TC de entrada e saída, duração, FPS, codec e resolução (lidos do próprio arquivo BRAW/MOV), tamanho, xxHash e número de cópias conferidas. Cada clip é ligado ao REC do VMSLink:

1. **nome do clip** igual (quando a câmera está por rede/REST);
2. **prefixo do arquivo** (A001) + **TC de entrada** com até 2 s de diferença (Bluetooth);
3. prefixo + **hora de início** com até 1 minuto (último recurso, aparece em amarelo).

Mostra também os RECs do VMSLink sem arquivo e os arquivos sem REC.

**Gravou sem o VMSLink?** Toque em **Criar registro dos clips sem REC**. O app cria uma linha para cada clip, do primeiro ao último do dia, com câmera, prefixo (A001), nome do clip, TC de entrada e saída, duração, FPS, codec e resolução. A hora de início sai do próprio arquivo: é a hora em que a câmera fechou o arquivo menos a duração. As linhas vão para a aba do projeto na planilha, marcadas como Conexão “Arquivo”. Cena e take ficam em branco, para você preencher. **Gerar relatório** salva PDF e CSV no Mac e em `Projeto/AAAA-MM-DD/_RELATORIOS/` de cada HD.

## Log de cartões na planilha
No **Logger do dia**, **Enviar log de cartões do projeto para a planilha** cria (ou atualiza) a aba **“Log de cartões <projeto>”**: uma linha por arquivo descarregado em todos os dias do projeto, com dia de filmagem, câmera, cartão, se o cartão ficou completo, nome do arquivo, status (OK, FALTOU, CORROMPIDO, CONFLITO), cópias conferidas e em quais HDs, cópias refeitas, quem descarregou e quando, cena/take do REC, TC, codec, tamanho e xxHash. Reenviar só atualiza as linhas. Opcional: marcar a descarga também nas linhas de REC da aba do projeto. Com o script do VMSLink v45 vai tudo numa chamada; no v44 vai linha por linha (mais lento).

O nome de **quem descarrega** fica no campo ao lado do projeto (começa com o nome do usuário do Mac).

## Agenda do projeto (roteiro de viagem)
Aba **Agenda**: importe um CSV ou JSON com **Data;Início;Fim;Participante;Local;Pessoas;Observação** (Participante é opcional: sem ele vale o primeiro nome de Pessoas, menos “Equipe”) (botão **Baixar modelo**). Também vale deixar o arquivo em `agendas/<Nome do projeto>.csv`. Cada clip ganha o **local** e as **pessoas** do dia. Se o dia tiver horários, vale o trecho em que o clip começou (hora do arquivo menos a duração). Isso aparece no logger, no relatório e no log de cartões da planilha. Mande o roteiro no chat do projeto que a agenda volta pronta para importar.

## Registro do VMSLink
O logger junta três fontes:
- **Google Planilhas**: cole o endereço do Apps Script (o mesmo do VMSLink) e a **chave** (VMSLink v44+, aba Registro REC → Copiar chave). Sem internet, usa a última cópia baixada.
- **Ponte do VMSLink** rodando neste Mac: lê `ponte/registros/` sozinho.
- **CSV** baixado do VMSLink.

## Teste
`npm test` (precisa do ffmpeg) cria cartões e HDs de mentira, descarrega, faz backup, corrompe um arquivo de propósito para ver o alerta e gera o relatório.

Windows: ainda não. Vem numa próxima versão.
