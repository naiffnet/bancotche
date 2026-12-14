<div align="center">

# 🐎 Banco Tchê

**O banco imobiliário gaúcho, 100% digital, que roda no Wi-Fi de casa.**

Cada jogador usa o próprio celular como carteira, a TV mostra o tabuleiro ao vivo,
e um computador da casa faz o papel do banco. Não precisa de internet nem de conta em lugar nenhum.

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=nodedotjs&logoColor=white)
![Dependências](https://img.shields.io/badge/depend%C3%AAncias%20obrigat%C3%B3rias-0-brightgreen)
![Testes](https://img.shields.io/badge/testes-56%20passando-success)
![Rede local](https://img.shields.io/badge/roda%20em-rede%20local-0ea5e9)
![Idioma](https://img.shields.io/badge/idioma-pt--BR-009c3b)

<img src="docs/img/tv.jpg" alt="Tela da TV: tabuleiro com as 40 casas e peões; no centro, o jogador da vez em destaque sobre a foto da Catedral Angelopolitana; ao lado, ranking dos jogadores e últimas jogadas" width="820">

</div>

---

## Sumário

- [O que é](#o-que-é)
- [Destaques](#destaques)
- [As três telas](#as-três-telas)
- [Começando](#começando)
- [Como jogar](#como-jogar)
- [Recursos em detalhe](#recursos-em-detalhe)
- [Arquitetura](#arquitetura)
- [API HTTP](#api-http)
- [Segurança e privacidade](#segurança-e-privacidade)
- [Testes](#testes)
- [Créditos](#créditos)

---

## O que é

No lugar das avenidas de São Paulo e do Rio, o tabuleiro tem **ruas e lugares do Rio Grande do Sul**: Rua da Praia, Parque Farroupilha, Acampamento Farroupilha, Rua Coberta de Gramado, Ruínas de São Miguel, Praia do Cassino… As companhias são **empresas gaúchas** (Banrisul, Gerdau, Rissul, RBS, Vinícola Aurora e o próprio Banco Tchê), e as cartas de **Notícias RBS / TVE** têm tema tradicionalista: ENART, rodeio crioulo, Gre-Nal, geada, chimarrão derramado…

O jogo substitui a maquininha e o dinheiro de papel: o servidor aplica as regras, cobra aluguéis, paga salário, sorteia as cartas e mantém o extrato de cada jogador. Os dados e os peões podem continuar sendo os físicos, na mesa, ou ir para o app.

## Destaques

|     |     |
| --- | --- |
| 📱 **Carteira no celular** | Saldo, bens, compra, construção, hipoteca, PIX entre jogadores e extrato completo. |
| 📺 **Tabuleiro na TV** | 40 casas ao vivo, o jogador da vez em destaque sobre fotos do RS, ranking, reações e pódio com fogos. Cabe em qualquer TV, de 960×540 a 4K. |
| 🎬 **Jogada encenada** | Cada jogada aparece em ordem e com tempo: dados → peão andando casa a casa → foto da casa → ação (dinheiro voando de um jogador para outro, carimbo de compra, obra, prisão…). |
| 🏦 **Painel do banqueiro** | Regras da partida, movimento dos jogadores, cofre de títulos, aprovação de obras e **↩️ Desfazer**. |
| 🤖 **Consultor** | Recomenda comprar ou não cada imóvel, conforme o perfil do jogador (conservador, equilibrado ou agressivo), detectado pelo jeito de jogar. |
| 📸 **Vistoria pela foto** | Fotografe o tabuleiro físico: o servidor lê as casas por OCR, acha os peões pela cor e propõe a correção, que todos aprovam no celular. |
| 🗺️ **Tabuleiro novo pela foto** | Fotografe outro tabuleiro vazio e o servidor monta a edição: nomes, preços e grupos de cor. |
| 🔌 **Sem internet** | Node.js puro, tempo real por Server-Sent Events, endereço `http://bancotche.local` anunciado por mDNS próprio. |
| 💾 **À prova de queda** | A partida é salva em disco a cada jogada, com backup automático; se o computador reiniciar, o jogo continua de onde parou. |

## As três telas

<table>
  <tr>
    <th>📱 Jogador (celular)</th>
    <th>🏦 Banqueiro</th>
  </tr>
  <tr>
    <td align="center" valign="top"><img src="docs/img/celular.jpg" alt="Celular da jogadora Ana: título de posse do Parque da Guarita à venda e o Consultor recomendando comprar" width="300"></td>
    <td align="center" valign="top"><img src="docs/img/banqueiro.png" alt="Painel do banqueiro: compra pendente, movimento registrado e controle dos dados virtuais" width="420"></td>
  </tr>
  <tr>
    <td valign="top">Título de posse da casa onde o peão parou, com o Consultor dizendo se vale a compra. Abas de Vez, Bens, PIX e Perfil (extrato).</td>
    <td valign="top">Resolve pendências pelo jogador, informa o movimento dos dados físicos, liga os dados virtuais, administra cartas e jogadores.</td>
  </tr>
</table>

A **TV** (imagem do topo) é só leitura: abre no navegador da Google TV ou de qualquer tela e se atualiza sozinha.

## Começando

### Baixar em outro computador

Tudo o que o jogo precisa está neste repositório. Escolha um jeito:

- **Sem Git:** no GitHub, clique em **Code → Download ZIP** e descompacte numa pasta.
- **Com Git:**

  ```powershell
  git clone https://github.com/naiffnet/bancotche.git
  ```

  Para pegar as novidades depois, entre na pasta e rode `git pull`.

Depois, instale o **Node.js 18 ou mais novo** ([nodejs.org](https://nodejs.org), versão LTS) e dê **dois cliques em `iniciar.bat`**. Na primeira vez ele baixa os complementos (precisa de internet só nesse momento) e sobe o servidor.

Três pastas **não vão para o GitHub**, de propósito (estão no `.gitignore`):

| Pasta | O que é | Como obter no outro computador |
| --- | --- | --- |
| `node_modules\` | complementos (QR Code, leitura da foto) | o `iniciar.bat` instala sozinho na primeira vez (ou `npm install`) |
| `dist\` | o programa `Banco Tche.exe` | gere com `windows\gerar-exe.ps1` (abaixo) |
| `dados\` | partidas salvas, fotos e tabuleiros criados | copie a pasta `dados\` do computador antigo, se quiser continuar a partida |

> [!TIP]
> Para abrir com um clique, crie na Área de Trabalho um atalho para o `iniciar.bat` (botão direito no arquivo → **Enviar para → Área de trabalho**).

### Programa do Windows (sem instalar nada)

O arquivo **`Banco Tche.exe`** já traz tudo dentro: o Node, o servidor, o QR Code e a leitura da foto do tabuleiro. Basta copiar para o computador que vai ser o banco e dar dois cliques. Não precisa instalar nada nem ter internet. O computador continua sendo o servidor, e celulares e TV entram pelo navegador, como sempre.

A janela mostra o endereço, o PIN do banqueiro e o QR Code, com botões para abrir o painel do banqueiro e a tela da TV. Fechar a janela encerra o jogo e o servidor; a partida fica salva e continua de onde parou na próxima vez. As partidas ficam salvas em `%LOCALAPPDATA%\BancoTche\dados`.

Para gerar o `.exe` (em `dist\`), num computador com Node 18+ e o .NET Framework 4 que já vem no Windows:

```powershell
powershell -ExecutionPolicy Bypass -File windows\gerar-exe.ps1 -Testar
```

`-Testar` abre o programa, espera o jogo entrar no ar, salva uma foto da janela em `dist\janela.png` e fecha.

> [!NOTE]
> O `.exe` não tem assinatura digital. Em computadores com o **Controle Inteligente de Aplicativos** do Windows 11 ligado, o Windows bloqueia o programa. Nesses computadores, use o `iniciar.bat`, que faz a mesma coisa pelo Node instalado.

### Requisitos (rodando pelo Node)

- **Node.js 18 ou mais novo** ([nodejs.org](https://nodejs.org), versão LTS).
- Um computador e os celulares **no mesmo Wi-Fi**. A TV é opcional.

### Iniciar

No Windows, basta dar **dois cliques em `iniciar.bat`**. Ele confere se o Node está instalado, instala os complementos na primeira vez e sobe o servidor.

Em qualquer sistema:

```powershell
npm install   # opcional: QR Code e leitura da foto do tabuleiro
node server.js
```

O terminal mostra o endereço e o **PIN do banqueiro** (4 dígitos, sorteado a cada início):

```text
  ==============================================
   BANCO TCHÊ — servidor local
  ==============================================
   ENDEREÇO:             http://bancotche.local
   Lá cada um escolhe: Jogador, Banqueiro ou TV.

   PIN do banqueiro:     4821
  ==============================================
```

Todos abrem **`http://bancotche.local`** (ou leem o QR Code da TV) e escolhem **Jogador**, **Banqueiro** ou **TV**. Atalhos diretos: `/jogador`, `/banco` e `/tv`.

> [!TIP]
> Se o Firewall do Windows perguntar, clique em **Permitir acesso** em redes privadas.
> Aparelhos antigos que não entendem `.local` (Android 11 ou anterior, algumas TVs) entram pelo QR Code, que usa o IP do computador.

### Configuração (variáveis de ambiente)

| Variável | Padrão | Para que serve |
| --- | --- | --- |
| `PIN` | sorteado | Fixa o PIN do banqueiro (ex.: `$env:PIN="4821"; node server.js`). |
| `PORT` | `80` → `3210` | Porta HTTP. Sem ela, tenta a 80 (endereço sem `:número`) e cai para a 3210 se estiver ocupada. |
| `NOME_LOCAL` | `bancotche` | Nome na rede: `festa` vira `http://festa.local`. |
| `MDNS` | ligado | `MDNS=0` desliga o anúncio do nome `.local`. |
| `HOST_IP` | detectado | Força o IP usado no QR Code (útil com várias placas de rede). |
| `DADOS_DIR` | `./dados` | Pasta onde a partida, as fotos e os tabuleiros novos são salvos. |
| `REDE_LOCAL` | ligado | `REDE_LOCAL=0` desliga o bloqueio de aparelhos de fora da rede local. |

## Como jogar

1. **Banqueiro** abre `/banco`, digita o PIN e configura as regras: saldo inicial, salário, fiança, leilão, Parada Livre, limite de rodadas, Consultor, modo dos dados…
2. **TV** (opcional) abre `/tv` e mostra o QR Code de entrada.
3. **Jogadores** leem o QR Code, escolhem nome e cor do peão e tiram uma selfie ou escolhem um personagem (até 8 jogadores).
4. O banqueiro toca em **Iniciar partida**.
5. Na sua vez, o jogador joga os dados e **o banqueiro informa quantas casas ele anda** (2 a 12, e se foi dupla). O sistema move o peão, cobra aluguel e impostos, paga o salário ao passar pelo Início e oferece a compra no celular.

Os dados também podem ser **digitados pelo jogador** ou **rolados no app**, inclusive trocando no meio da partida.

## Recursos em detalhe

<details>
<summary><b>🎲 Dados virtuais</b></summary>

No meio da partida, o banqueiro pode tocar em **🎲 Ligar dados virtuais** (aba Controle). Cada jogador passa a rolar no celular e a TV mostra os dados rolando em 3D. Dá para voltar a "banqueiro informa" ou "físico ou virtual" no mesmo cartão.
</details>

<details>
<summary><b>📰 Notícias (cartas)</b></summary>

Quem cai numa casa de Notícias não escolhe carta: o sistema sorteia do baralho embaralhado (sem repetir até passar por todas), aplica o efeito na hora e mostra a carta no celular e na TV. A ordem do baralho fica só no servidor. Se o tabuleiro não tiver cartas cadastradas, volta o modo antigo (tirar a carta física e informar no app).
</details>

<details>
<summary><b>💸 PIX entre jogadores e extrato</b></summary>

Cada jogador transfere para outro jogador ou para o Banco, confirmando com **Senha PIX** ou **selfie**. A selfie vira comprovante, visível só para quem enviou, quem recebeu e o banqueiro.

Na aba **📜 Perfil**, o extrato mostra rodada e hora, histórico (aluguel, compra, salário, PIX, Notícias, construção, hipoteca…), de quem veio ou para quem foi, o valor e o saldo depois de cada lançamento. Guarda os últimos 200 lançamentos por jogador e volta junto com o ↩️ Desfazer.
</details>

<details>
<summary><b>🎬 Jogada encenada na TV</b></summary>

O servidor resolve a jogada inteira na hora, mas a TV mostra cada passo **em ordem, um depois do outro**, com tempo para todos acompanharem:

1. 🎲 os dados rolam;
2. 🚶 o peão anda casa a casa (com o salário ao passar pelo Início);
3. 📍 aparece a foto da casa onde ele parou (ou a carta de Notícias sorteada);
4. 💸 acontece a ação: o dinheiro do aluguel voa de um jogador para o outro e os saldos contam até o valor novo; compra ganha carimbo, obra faz a casinha cair no lugar, hipoteca mostra o cadeado, prisão fecha as grades, falência e leilão têm animação própria.

As **Últimas jogadas** só aparecem quando a ação termina na TV. Os celulares esperam a TV mostrar a jogada (com o aviso "Jogada em andamento…" e o botão **Ver agora**), para ninguém saber o resultado antes da hora. Quando vários peões dividem uma casa, eles encolhem para caber todos e voltam ao tamanho normal quando ficam sozinhos.

O banqueiro desliga as animações das ações em **✨ Animar as ações** (ficam só dados, caminhada e foto da casa). O **↩️ Desfazer** cancela na hora a encenação que estiver passando.
</details>

<details>
<summary><b>📺 Tela da TV, fotos e reações</b></summary>

O centro do tabuleiro mostra só **o jogador da vez**, grande, com um anel pulsando na cor dele. Ao fundo passam as fotos dos lugares do tabuleiro, uma a cada 9 segundos, com zoom lento, o nome do lugar, a cidade e o crédito da foto.

A tela **se ajusta ao tamanho da TV**: o tabuleiro é sempre quadrado e cabe na altura, e o painel de jogadores e o histórico ocupam o resto, com letras proporcionais à tela. Funciona de 960×540 a 4K, em 4:3, ultrawide e com a TV em pé (tabuleiro em cima, painel embaixo).

Quando um jogador para numa casa, a TV mostra a casa em tela cheia: nome, cidade, descrição, preço ou dono. As 22 casas de rua ou lugar têm foto em `public/img/casas/` (licença livre, Wikimedia Commons), com zoom lento e o crédito do autor. Casa sem foto mostra um cartão ilustrado na cor do grupo.

Cada jogador tem o botão **😀** para mandar palmas, vaia, raiva, dinheiro voando, risada, susto, festa ou "amei". A TV mostra a animação grande com o nome de quem mandou. Para ter som, toque uma vez em **🔇 Ativar som** na TV.

O banqueiro pode desligar as fotos e as reações antes ou durante a partida, no cartão **📺 Efeitos na TV**.
</details>

<details>
<summary><b>📸 Vistoria do tabuleiro (foto + correção votada)</b></summary>

Quando o tabuleiro do app ficar diferente da mesa:

1. O banqueiro escolhe um jogador e toca em **📸 Pedir foto do tabuleiro**.
2. O celular desse jogador vibra e apita; ele fotografa o tabuleiro de cima.
3. O servidor, em poucos segundos:
   - lê os nomes das casas com **OCR local (Tesseract)**, girando a foto nas 4 direções;
   - usa os nomes reconhecidos como âncoras para calcular a perspectiva da foto (homografia com RANSAC), localizando cada casa mesmo com o tabuleiro inclinado ou de ponta-cabeça;
   - procura em cada casa a **cor do peão** de cada jogador.
4. Se achou peões em outra casa, a correção vai para votação. Se está tudo certo, a vistoria termina sozinha.
5. **Todos aprovam no próprio celular.** Se alguém recusar, quem fotografou ajusta à mão e envia de novo.

Limites: o servidor precisa ler pelo menos 5 nomes de casas. Peão branco, preto ou cinza não é achado pela cor. Casinhas e hotéis são conferidos à mão.
</details>

<details>
<summary><b>🗺️ Tabuleiro novo pela foto</b></summary>

1. Em **📚 Inventário → Tabuleiros → ➕ Novo tabuleiro pela foto**, o banqueiro pede a foto a um jogador.
2. O jogador fotografa o tabuleiro **vazio e inteiro** e toca nos 4 cantos, começando pelo canto do Início.
3. O servidor recorta as 40 casas e lê nome, preço e cor da faixa (uns 20 s):
   - casas com nome e preço de uma carta já conhecida reaproveitam essa carta;
   - casas novas ganham aluguéis, hipoteca e construção proporcionais ao preço;
   - faixas da mesma cor, vizinhas, viram um grupo;
   - Notícias, Ações, Receita e Restituição são reconhecidas pelo nome.
4. O banqueiro confere cada casa ao lado do recorte da foto e salva no inventário.
</details>

<details>
<summary><b>📚 Tabuleiros incluídos</b></summary>

| Arquivo | Tabuleiro |
| --- | --- |
| `edicoes/banco-tche.json` | **Banco Tchê** (padrão): 40 casas, 8 grupos, 6 empresas gaúchas, 30 cartas de Notícias. |
| `edicoes/super-120160.json` | Super Banco Imobiliário (22 imóveis, 6 empresas). A lista `aConferir` marca os valores duvidosos. |
| `edicoes/classico-provisorio.json` | Tabuleiro clássico antigo, usado pelos testes. |

O banqueiro troca de tabuleiro em **📚 Inventário** e pode editar preços e casas em **✏️ Editar tabuleiro**. As edições ficam salvas em `dados/`.
</details>

<details>
<summary><b>🏆 Fim de jogo</b></summary>

Quando a partida termina (banqueiro encerra, sobra um só jogador ou acaba o limite de rodadas), a TV mostra o **pódio** em tela cheia: 3º, 2º e 1º sobem, coroa no vencedor, fogos e confete. O servidor então **apaga tudo** da partida (jogadores, jogadas, fotos, extratos, comprovantes e Desfazer) e as telas recarregam do zero. Ficam só as regras e o tabuleiro escolhidos.

O pódio continua nas telas até **o primeiro jogador entrar na próxima partida**. O banqueiro também pode tirá-lo antes, com **✖️ Fechar o pódio agora**.
</details>

## Arquitetura

```mermaid
flowchart LR
  subgraph Wi-Fi da casa
    direction LR
    CEL["📱 Celulares<br/>/jogador"]
    BAN["🏦 Banqueiro<br/>/banco + PIN"]
    TV["📺 TV<br/>/tv"]
    SRV["🖥️ server.js<br/>Node.js puro"]
  end
  CEL -- "POST /api/acao" --> SRV
  BAN -- "POST /api/acao" --> SRV
  SRV -- "SSE /api/eventos<br/>(estado público)" --> CEL
  SRV -- "SSE" --> BAN
  SRV -- "SSE" --> TV
  SRV <--> DISK[("💾 dados/<br/>partida.json<br/>fotos.json")]
  SRV -. "mDNS<br/>bancotche.local" .- CEL
```

**Um estado, muitas telas.** Toda a partida é um único objeto JSON no servidor. As telas nunca mudam o estado direto: enviam uma *ação* (`{ tipo: 'comprar', token }`) e recebem de volta, em tempo real, a visão pública do estado.

```mermaid
sequenceDiagram
  participant C as 📱 Celular
  participant S as server.js
  participant M as Motor (src/engine.js)
  participant T as 📺 TV e demais telas
  C->>S: POST /api/acao { tipo: "comprar", token }
  S->>S: identifica jogador (token) ou banqueiro (PIN)
  S->>M: aplicar(cópia do estado, ação, contexto)
  alt ação inválida
    M-->>S: erro público ("Saldo insuficiente…")
    S-->>C: 400 + mensagem
  else ação válida
    M-->>S: estado novo + lançamentos no extrato
    S->>S: guarda o anterior na pilha do Desfazer e salva em disco
    S-->>C: 200
    S-->>T: SSE: visão pública (sem tokens nem ordem do baralho)
  end
```

Decisões de projeto:

- **Motor puro.** `aplicar(estado, ação, contexto)` só mexe no objeto que recebe, sem rede nem disco. O servidor passa uma cópia (`structuredClone`) e só troca o estado se a ação der certo, o que torna cada ação atômica e o **Desfazer** trivial (pilha das últimas 60 versões).
- **Visão pública.** `visaoPublica()` remove tokens, hash da Senha PIX e a ordem do baralho antes de transmitir, e acrescenta dados calculados (patrimônio, aluguel atual, recomendação do Consultor).
- **Gravação segura.** Escrita atômica (arquivo temporário + `rename`), backup `partida.bak.json` e cópia de arquivo corrompido antes de recomeçar. Fotos só são regravadas quando mudam.
- **Telas sem framework.** HTML + JavaScript puro, com uma biblioteca comum (`public/common.js`) para conexão, cartas, animações e escape de texto.

### Organização do código

```text
server.js              servidor HTTP, tempo real (SSE), fotos e gravação em dados/
src/engine.js          porta de entrada do motor: aplicar() e visaoPublica()
src/motor/
  constantes.js        regras padrão, cores, avatares
  nucleo.js            criação da partida, consultas e dinheiro (extrato)
  permissoes.js        quem pode fazer cada ação
  movimento.js         andar, prisão, casa onde parou, vez, fim de jogo, cartas
  jogada.js            linha do tempo de cada jogada (etapas e tempos que a TV encena)
  acoes/               mais de 50 ações: jogadores, partida, propriedades, negocios, vistoria
src/consultor.js       Consultor (perfil do jogador e recomendação de compra)
src/ocr.js             OCR local (Tesseract) da foto do tabuleiro
src/visao.js           visão computacional: homografia com RANSAC, cores (HSV), peões
src/leitorTabuleiro.js monta um tabuleiro novo a partir das leituras
src/mdns.js            anúncio do nome .local na rede (UDP multicast)
public/*.html          telas (só a marcação)
public/js/             código de cada tela: jogador.js, banco.js, tv.js, inicio.js
public/common.js       funções compartilhadas pelas telas
edicoes/*.json         tabuleiros (casas, grupos, cartas, regras padrão)
tests/                 testes do motor e do servidor (node:test)
```

**Para criar uma ação nova**, escreva a função no arquivo certo de `src/motor/acoes/` (ela recebe `(s, a, ctx)`: estado, ação e contexto `{ isBanco, jogadorId }`) e chame da tela com `BI.acao({ tipo: 'nomeDaAcao', ... })`.

### Dependências

O servidor e o motor usam **só módulos nativos do Node** (`http`, `fs`, `crypto`, `dgram`). Os pacotes do `package.json` são **opcionais**: sem eles o jogo funciona, só sem os recursos abaixo.

| Pacote | Usado para |
| --- | --- |
| `qrcode` | QR Code de entrada na TV e na tela inicial. |
| `tesseract.js` + `jpeg-js` | Leitura da foto do tabuleiro (vistoria e tabuleiro novo). O dicionário de português fica em `ocr/por.traineddata`, então funciona sem internet. |

## API HTTP

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/api/eventos` | Server-Sent Events: estado público a cada mudança (ping a cada 20 s). |
| `GET` | `/api/estado` | Estado público atual (reserva para TVs que derrubam o SSE). |
| `POST` | `/api/acao` | Executa uma ação: `{ tipo, token?, pin?, ...parâmetros }`. |
| `GET` | `/api/edicoes` · `/api/edicoes/:id` | Lista e detalhe dos tabuleiros disponíveis. |
| `GET` | `/api/foto/:jogadorId` | Foto de perfil do jogador. |
| `GET` | `/api/comprovante/:pixId` | Selfie de um PIX. Exige `X-Pin` (banqueiro) ou `X-Token` de quem participou. |
| `GET` | `/api/vistoria/foto` · `/api/tabnovo/foto` · `/api/tabnovo/casa/:i` | Fotos e recortes da vistoria e do tabuleiro novo. |
| `GET` | `/api/qr.svg` | QR Code com o endereço do servidor. |
| `GET` | `/api/qr.png` | O mesmo QR Code em PNG (usado pelo programa do Windows). |

## Segurança e privacidade

O jogo foi feito para a rede de casa, mas não confia em quem está nela:

- **Banqueiro por PIN** de 4 dígitos, comparado em tempo constante. Depois de 5 erros vindos do mesmo aparelho, o login fica bloqueado por 30 s, tempo que dobra a cada novo erro até 15 min. A Senha PIX de cada jogador tem o mesmo limite.
- **Jogador por token** aleatório guardado no celular. Tokens e o hash da Senha PIX nunca saem do servidor.
- **Selfies de PIX** só para o banqueiro, quem enviou e quem recebeu, sem cache no navegador.
- **Textos escapados** em todas as telas: nomes, motivos de PIX e cartas aparecem como texto, nunca como HTML. Cabeçalhos `nosniff` e CSP (`object-src 'none'`).
- **Fotos validadas** (JPEG, PNG ou WebP em base64, até 2 MB; 4 MB para o tabuleiro).
- **Só a rede de casa entra**: conexões de endereços que não são da rede local (fora de 10.x, 172.16–31.x, 192.168.x, link-local e o próprio computador) são derrubadas antes de qualquer resposta, mesmo que alguém abra a porta no roteador.
- **Nada sai da rede local** e tudo da partida é apagado quando ela termina.

## Testes

```powershell
npm test
```

São **56 testes** com o executor nativo do Node (`node:test`), sem dependências:

- **`tests/engine.test.js`**: regras do jogo (aluguel, grupos, construção uniforme, hipoteca, prisão, duplas, falência, leilão, cartas, PIX, negociação, vistoria, extrato, tabuleiro novo pela foto…).
- **`tests/server.test.js`**: sobe o servidor de verdade numa pasta temporária e joga uma partida completa por HTTP, incluindo tempo real, fotos, permissões dos comprovantes e limpeza no fim do jogo.
- **`tests/redeLocal.test.js`**: quais endereços contam como rede local.

## Créditos

- Fotos das casas: Wikimedia Commons, com licenças livres. Autor e licença de cada foto em [`public/img/casas/CREDITOS.md`](public/img/casas/CREDITOS.md).
- Regras de referência: [`docs/regras_banco_imobiliario.md`](docs/regras_banco_imobiliario.md).
- *Banco Imobiliário* e *Super Banco Imobiliário* são marcas da Estrela. Este projeto não tem ligação com a fabricante.
