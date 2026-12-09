# 🐎 Banco Tchê (Rede Local)

Jogo de banco imobiliário **gaúcho e tradicionalista**, 100% digital: no lugar das avenidas de São Paulo e do Rio, o tabuleiro tem ruas e lugares do Rio Grande do Sul (Rua da Praia, Parque Farroupilha, Acampamento Farroupilha, Rua Coberta de Gramado, Ruínas de São Miguel, Praia do Cassino…), ações de empresas gaúchas (Banrisul, Gerdau, Rissul, RBS, Vinícola Aurora e o próprio Banco Tchê) e cartas de **Notícias RBS / TVE** com tema tradicionalista (ENART, rodeio crioulo, Gre-Nal, geada, chimarrão derramado…). Roda no computador ligado ao Wi-Fi de casa, sem precisar de internet.

O tabuleiro fica em `edicoes/banco-tche.json` e é o padrão. As edições antigas (Super Banco Imobiliário e clássico) continuam em **📚 Inventário → Tabuleiros**.

> **Foto da rua na TV:** quando um jogador para numa casa, a TV mostra a casa em tela cheia (nome, cidade, descrição, preço ou dono). As 22 casas de rua/lugar já têm foto em `public/img/casas/` (campo `imagem`), baixadas do Wikimedia Commons com licença livre; a foto aparece com zoom lento e o crédito do autor no canto (lista completa em `public/img/casas/CREDITOS.md`). Para trocar uma foto, substitua o `.jpg` mantendo o nome. Casa sem foto mostra um cartão ilustrado na cor do grupo.

> **Controle do banqueiro:** as fotos das casas na TV e as reações (emojis) dos jogadores podem ser desligadas. Antes da partida, nos checks de **⚙️ Regras da partida**; durante o jogo, no cartão **📺 Efeitos na TV** da aba Controle, que vale na hora. Com as reações desligadas, o botão 😀 some dos celulares.

> **Fim de jogo:** quando a partida termina (banqueiro encerra, só sobra um jogador ou acaba o limite de rodadas), a TV mostra o **pódio** em tela cheia (3º, 2º e 1º sobem, coroa no vencedor, fogos e confete) e o servidor **apaga tudo**: jogadores, jogadas, fotos, extratos, comprovantes e o Desfazer. Todas as conexões são derrubadas e as telas recarregam do zero. Ficam só as regras e o tabuleiro escolhidos pelo banqueiro. O pódio some quando alguém entra na próxima partida ou quando o banqueiro toca em **✖️ Tirar o pódio da TV**.

## Como iniciar

No terminal, dentro da pasta do projeto:

```powershell
node server.js
```

O terminal vai mostrar:
- **Endereço único:** `http://bancotche.local` — abre uma tela inicial onde cada um escolhe **Jogador**, **Banqueiro** ou **TV** (o QR Code também leva para lá).
  - O servidor anuncia o nome `bancotche.local` na rede (mDNS) e usa a porta 80, então não precisa de número. Para outro nome: `$env:NOME_LOCAL="festa"; node server.js` → `http://festa.local`.
  - Se a porta 80 estiver ocupada, ele usa a 3210 (`http://bancotche.local:3210`).
  - Aparelhos antigos que não entendem `.local` (Android 11 ou anterior, algumas TVs) entram pelo QR Code, que usa sempre o IP por baixo dos panos. As telas e o terminal mostram só `bancotche.local` (o IP só aparece se o nome não puder ser anunciado na rede). Se aparecer `:3210` no endereço, é porque outro programa (geralmente um servidor do jogo esquecido aberto) está usando a porta 80: feche-o e inicie de novo.
- **PIN do Banqueiro:** 4 dígitos, sorteado a cada início (você pode fixar um PIN com `$env:PIN="4821"; node server.js`)
- Atalhos diretos, se preferir: `/jogador`, `/banco` e `/tv`.

> Todos os celulares, o computador e a Google TV precisam estar no **mesmo Wi-Fi**. Se o Firewall do Windows perguntar, clique em **Permitir acesso** em redes privadas.

## Como jogar

1. **Banqueiro** abre `/banco`, digita o PIN e configura as regras da partida (saldo inicial, salário, leilão, Parada Livre, consultor IA, dados físicos ou virtuais).
2. **TV (opcional)** abre `/tv` no navegador da Google TV para exibir o tabuleiro em tempo real, o ranking e o QR Code de entrada.
3. **Jogadores** apontam a câmera do celular para o QR Code (ou digitam o endereço), escolhem nome, cor do peão e tiram uma selfie.
4. O banqueiro clica em **Iniciar partida**.
5. Na sua vez, o jogador joga os dados físicos e o **banqueiro informa quantas casas ele anda** (total de 2 a 12 + "foi dupla?") no painel `/banco`. O sistema avança o peão, cobra aluguel/impostos, paga salário ao passar pelo Início e oferece compra com dica do **Consultor IA** no celular do jogador. (Nas regras dá para trocar para "jogador digita os dados" ou "dados no app".)

> **Dados virtuais:** no meio da partida, o banqueiro pode tocar em **🎲 Ligar dados virtuais** (aba Controle). Cada jogador passa a rolar no celular e a TV mostra os dados rolando. Dá para voltar ao "banqueiro informa" ou "físico ou virtual" no mesmo cartão.

> **Reações na TV:** cada jogador tem o botão **😀** no canto da tela. Ele pode mandar palmas, vaia, raiva, dinheiro voando, risada, susto, festa ou "amei". A TV mostra a animação grande, com o nome de quem mandou, e os outros celulares mostram em tamanho pequeno. Para ter som na TV, aperte uma vez o botão **🔇 Ativar som** (os navegadores só liberam áudio depois de um clique). Cada jogador pode reagir uma vez a cada 1,5 s, e as reações não entram no histórico nem no Desfazer.

> **Extrato (livro-caixa):** na aba **📜 Perfil** do celular, cada jogador vê o próprio extrato: rodada e hora, histórico (aluguel, compra, salário, PIX, Notícias, construção, hipoteca…), de quem veio ou para quem foi, o valor (+ entrada / − saída) e o saldo depois de cada lançamento. No topo aparecem o total de entradas, de saídas e o saldo atual. Guarda os últimos 200 lançamentos por jogador e volta junto com o ↩️ Desfazer do banqueiro.

> **Notícias:** quem cai numa casa de Notícias não escolhe carta: o sistema sorteia do baralho embaralhado (sem repetir até passar por todas as cartas), aplica o efeito na hora e mostra a carta no celular do jogador e na TV. A ordem do baralho fica só no servidor. Se o tabuleiro não tiver cartas cadastradas, volta o modo antigo (tirar a carta física e informar no app).

> **Segurança:** depois de 5 PINs errados vindos do mesmo aparelho, o login do banqueiro fica bloqueado por 30 s (o tempo dobra a cada novo erro, até 15 min). A Senha PIX de cada jogador tem o mesmo limite.

## Vistoria do tabuleiro (foto + correção votada)

Quando o tabuleiro do app ficar diferente da mesa:

1. No painel `/banco` (aba Controle), o banqueiro escolhe um jogador e toca em **📸 Pedir foto do tabuleiro**.
2. O celular desse jogador mostra o pedido, vibra e apita (com a página aberta). Ele aceita e fotografa o tabuleiro de cima.
3. O servidor corrige sozinho a posição dos peões, em poucos segundos:
   - lê os nomes das casas com **OCR local (Tesseract)**, girando a foto nas 4 direções (cada lado do tabuleiro tem os nomes virados para um lado);
   - usa os nomes reconhecidos para localizar cada casa na foto, mesmo com o tabuleiro inclinado, de ponta-cabeça ou fotografado meio de lado;
   - procura em cada casa a **cor do peão** de cada jogador (a cor escolhida no app precisa ser a do peão de verdade).
4. Se achou peões em outra casa, a correção vai direto para votação. Se todos estão onde o app diz, a vistoria termina sozinha ("nada a corrigir").
5. **Todos os jogadores aprovam no próprio celular**, inclusive quem fotografou. Se alguém recusar, quem fotografou ajusta à mão (o que o servidor achou já vem marcado com 🤖) e envia de novo. Com todos de acordo, o tabuleiro é corrigido sem cobrar nada (o banqueiro ainda pode usar ↩️ Desfazer).

Limites: o servidor precisa ler pelo menos 5 nomes de casas para localizar o tabuleiro. Peão branco, preto ou cinza não é achado pela cor. Casinhas e hotéis continuam sendo conferidos à mão por quem fotografou.

O dicionário de português do OCR fica em `ocr/por.traineddata` (baixado uma vez; depois funciona sem internet). O OCR vem dos pacotes opcionais `tesseract.js` e `jpeg-js` (`npm install`).

## Tabuleiro novo pela foto

Para cadastrar outro tabuleiro (outra edição do jogo):

1. No `/banco`, ainda na sala, abra **📚 Inventário → Tabuleiros**. Em **➕ Novo tabuleiro pela foto**, escolha um jogador e toque em **Pedir foto**.
2. O celular do jogador mostra o pedido. Ele fotografa o tabuleiro **vazio e inteiro**, de cima.
3. Na própria foto, ele toca nos **4 cantos do tabuleiro, começando pelo canto do Início**. Os outros 3 podem ser em qualquer ordem.
4. O servidor recorta cada uma das 40 casas e lê com o OCR o nome, o preço e a cor da faixa (leva uns 20 s):
   - **Cartas do inventário:** se a casa tem o nome de uma carta que já existe em outro tabuleiro (com o mesmo preço), usa essa carta.
   - **Cartas novas:** se não existe, cria a carta no padrão do tabuleiro em uso. Aluguéis, hipoteca e construção ficam proporcionais ao preço lido na foto.
   - **Grupos:** faixas da mesma cor, perto umas das outras, viram um grupo.
   - **Casas especiais:** Notícias, Ações (empresas), Receita Federal e Restituição são reconhecidas pelo nome.
5. O banqueiro confere cada casa ao lado do recorte da foto, corrige nome/preço se precisar e toca em **💾 Salvar no inventário**. Casas que o OCR não leu bem aparecem com ⚠️.

O tabuleiro salvo fica em `dados/edicoes-novas/` e aparece na lista para **Usar este tabuleiro**. O baralho de Notícias e as regras (saldo, salário etc.) vêm do tabuleiro em uso.

## Ajustando os valores exatos da edição 1201602800034

O tabuleiro em `edicoes/super-120160.json` é o do Super Banco Imobiliário (22 imóveis + 6 empresas de Ações, casas de Notícias), montado com dados da internet: nomes confirmados na Wikipédia; ordem e valores do projeto GameBank. A lista `aConferir` no arquivo mostra os pontos duvidosos, e as cartas de Notícias ainda são genéricas. (O tabuleiro clássico antigo ficou em `edicoes/classico-provisorio.json`, usado pelos testes.) Antes de iniciar a partida, o banqueiro pode clicar em **✏️ Editar preços/casas do tabuleiro** em `/banco` para ajustar conforme os títulos de posse da sua caixa — as alterações ficam salvas automaticamente em `dados/edicao-editada.json`.

## Organização do código

```text
server.js              servidor HTTP, tempo real (SSE), fotos e gravação em dados/
src/engine.js          porta de entrada do motor de regras: aplicar() e visaoPublica()
src/motor/
  constantes.js        regras padrão, cores, avatares
  nucleo.js            criação da partida, consultas e dinheiro (extrato)
  permissoes.js        quem pode fazer cada ação
  movimento.js         andar, prisão, casa onde parou, vez, fim de jogo, cartas
  acoes/               uma função por ação: jogadores, partida, propriedades, negocios, vistoria
src/consultor.js       Consultor IA (recomendação de compra)
src/ocr.js, visao.js, leitorTabuleiro.js   leitura da foto do tabuleiro
public/*.html          telas (só o HTML)
public/js/             código de cada tela: jogador.js, banco.js, tv.js, inicio.js
public/common.js       funções compartilhadas pelas telas
```

Para criar uma ação nova: escreva a função no arquivo certo de `src/motor/acoes/` (ela recebe `(s, a, ctx)`) e chame do celular/painel com `BI.acao({ tipo: 'nomeDaAcao', ... })`.

## Testes automatizados

```powershell
node --test tests/
```
