# Banco Imobiliário Digital — Regras como Condições do App

> Objetivo do app: **substituir a maquininha/dinheiro** do Banco Imobiliário. Tabuleiro, peões e cartas continuam físicos. Cada jogador usa o próprio celular; a Google TV (ou qualquer navegador) mostra o painel geral. Tudo roda na rede local (Wi-Fi de casa).

> [!IMPORTANT]
> Edição confirmada: **Super Banco Imobiliário — Estrela, código 120160** (cartões + máquina eletrônica, sem dinheiro de papel). O **cartão de cada jogador vira o perfil no celular** (com foto). A maquininha vira o app. Valores marcados com ⚠️ precisam ser confirmados no manual/caixa de vocês — todos ficam **configuráveis** na criação da partida.

## 1. Início da partida
| # | Condição | Valor padrão |
|---|---|---|
| I-1 | Organizador (Banco) cria a partida no app; os jogadores entram lendo um QR Code | — |
| I-2 | Número de jogadores | 2 a 6 |
| I-3 | Cada jogador cria seu perfil: **nome, cor do peão e foto tirada pela câmera do celular** (substitui o cartão) | — |
| I-4 | Saldo inicial creditado eletronicamente a todos | **$25.000** ⚠️ |
| I-5 | Todas as propriedades começam com o **Banco** | — |
| I-6 | Ordem de jogo: cada um rola os dados; maior soma começa, segue em sentido horário | — |

## 2. Dados e movimento
| # | Condição |
|---|---|
| D-1 | Na sua vez, o jogador rola **2 dados** (físicos ou pelo botão do app) e anda a soma |
| D-2 | Tirou **dupla** (números iguais) → joga de novo |
| D-3 | **3 duplas seguidas** → vai direto para a Prisão |
| D-4 | O app mostra de quem é a vez e só libera ações do jogador da vez (transferências entre jogadores ficam liberadas a qualquer momento) |

## 3. Salário (casa Início)
| # | Condição | Valor |
|---|---|---|
| S-1 | Passou ou parou no Início → recebe do Banco | **$2.000** ⚠️ (clássico: $200) |
| S-2 | Botão "Receber salário" no celular do jogador (1 vez por volta) | — |

## 4. Propriedades
| # | Condição |
|---|---|
| P-1 | Caiu em propriedade **sem dono** → pode comprar pelo preço do título (débito ao Banco) |
| P-2 | Se não comprar → opcional: **leilão** entre os jogadores (regra ativável) |
| P-3 | Caiu em propriedade **com dono** → paga aluguel ao dono (o app calcula pelo nº de casas/hotel) |
| P-4 | Propriedade **hipotecada** não cobra aluguel |
| P-5 | Negociação livre entre jogadores (venda/troca de títulos e dinheiro) |

## 5. Casas e hotéis
| # | Condição |
|---|---|
| C-1 | Só pode construir quem tem **todas as propriedades do grupo de cor** |
| C-2 | Construção **uniforme**: diferença máxima de 1 casa entre terrenos do grupo |
| C-3 | Com **4 casas** em todos do grupo → pode trocar por **hotel** |
| C-4 | Venda de casa/hotel ao Banco = **50%** do preço pago |

## 6. Prisão
| # | Condição | Valor |
|---|---|---|
| J-1 | Vai preso: casa "Vá para a Prisão", 3 duplas seguidas ou carta | — |
| J-2 | Sair: tirar dupla em até 3 tentativas | — |
| J-3 | Sair: pagar fiança ao Banco (obrigatório na 4ª vez) | **$500** ⚠️ (clássico: $50) |
| J-4 | Sair: usar carta "Saída Livre da Prisão" | — |
| J-5 | Parar na Prisão por jogada normal = apenas **visitante** | — |

## 7. Sorte/Revés e impostos
| # | Condição |
|---|---|
| R-1 | Cartas físicas; o app tem botões rápidos "Receber do Banco", "Pagar ao Banco" e "Receber de todos / Pagar a todos" |
| R-2 | Casas de imposto → débito direto ao Banco |

## 8. Hipoteca
| # | Condição | Valor |
|---|---|---|
| H-1 | Só hipoteca terreno **sem construções** (vender antes ao Banco) | — |
| H-2 | Jogador recebe do Banco o valor de hipoteca do título | — |
| H-3 | Resgate = valor da hipoteca **+ 20% de juros** | — |

## 9. Falência e fim de jogo
| # | Condição |
|---|---|
| F-1 | Sem saldo para pagar → o app obriga a vender construções/hipotecar antes |
| F-2 | Mesmo assim não paga → **falido**: bens vão para o credor (jogador ou Banco) |
| F-3 | Vence o **último jogador não falido** (ou o mais rico, se for definido limite de tempo) |

## 10. Tabuleiro digital e finanças automáticas
| # | Condição |
|---|---|
| T-1 | O app tem o **mapa completo do tabuleiro** da edição de vocês (todas as casas, na ordem e no sentido do jogo) |
| T-2 | Na vez, **o jogador ou o banqueiro digita o total tirado nos dados** (com marcação de dupla) |
| T-3 | O app **avança o peão sozinho**, mostra o sentido, quantas casas andou e onde parou (no celular e na TV) |
| T-4 | Ao parar, o app **executa a finança automaticamente**: salário ao passar no Início, aluguel ao dono, imposto, prisão, oferta de compra |
| T-5 | Cartas Sorte/Revés: o jogador escolhe a carta tirada numa lista → o app aplica o efeito (inclusive "volte/avance X casas") |
| T-6 | Banqueiro pode **corrigir/desfazer** qualquer jogada |

## 11. Consultor inteligente (comprar ou não comprar)
| # | Condição |
|---|---|
| A-1 | Ao cair em propriedade livre, o app mostra uma recomendação: **Comprar / Não comprar**, com o motivo |
| A-2 | Critérios: saldo após a compra (reserva mínima), chance de completar o grupo de cor, retorno do aluguel, risco dos próximos lances, propriedades dos adversários |
| A-3 | **Perfil do jogador**: Conservador, Equilibrado ou Agressivo |
| A-4 | Modo **Automático**: o sistema identifica o perfil pelo comportamento (o que compra, quanto guarda, se constrói) e ajusta as dicas |
| A-5 | Modo **Manual**: o jogador escolhe o próprio perfil |
| A-7 | **Foto do jogador**: usada para **identificar** quem é (entrar no perfil pela câmera, mostrar na TV de quem é a vez e quem pagou a quem). O perfil de investidor vem do **comportamento no jogo**, não da aparência |
| A-6 | A decisão final é sempre do jogador (dica pode ser desligada) |

## 12. Catálogo de edições (escolha pelo ano)
| # | Condição |
|---|---|
| E-1 | Ao criar a partida, o banqueiro informa o **ano de fabricação** (ou escolhe a edição numa lista) |
| E-2 | O app carrega o **tabuleiro, valores e regras** daquela época |
| E-3 | Cada edição fica salva como um **arquivo de dados** (casas, preços, aluguéis, hipoteca, cartas) que pode ser corrigido/completado |
| E-4 | Se a edição não estiver no catálogo: **cadastro guiado** — fotografar o tabuleiro e os títulos de posse e conferir os valores |
| E-5 | Cada edição guarda também **as regras de como se jogava naquela época** (salário, fiança, hipoteca, prisão, fim de jogo) |

### Configuração inicial das regras (antes de começar)
Depois de escolher a edição, os jogadores **votam/definem as regras da partida**. O app mostra as regras oficiais daquela edição já marcadas e permite ligar/desligar variações:

| Regra | Opções |
|---|---|
| Saldo inicial e salário | Oficial da edição / valor personalizado |
| Propriedade não comprada | Fica livre / vai a **leilão** |
| Dinheiro de impostos e multas | Vai ao Banco / acumula no **Estacionamento Livre** e quem cair lá leva |
| Salário em dobro | Ao **parar exatamente** no Início: desligado / ligado |
| Prisão | Pode receber aluguel preso: sim / não |
| Construção | Uniforme obrigatória / livre |
| Fim de jogo | Último não falido / **tempo limite** (vence maior patrimônio) / nº de rodadas |
| Consultor inteligente | Ligado / desligado |
| Dados | Digitados / rolados no app |

As regras escolhidas ficam visíveis a todos (celular e TV) e **travadas** durante a partida (só o banqueiro altera, com aviso geral).

| Época | Edição | Dinheiro | Tabuleiro |
|---|---|---|---|
| 1944–1993 | Banco Imobiliário clássico (Estrela) | Notas de papel, moedas da época (Cruzeiro, Cruzado…) | Bairros e avenidas do Rio e de SP (Leblon, Av. Presidente Vargas, Interlagos, Morumbi…) e Companhias |
| 1994–2000s | Clássico pós-Plano Real | Notas de papel em Real | Mesmo conceito, valores reajustados |
| 2000s | Edições temáticas/comemorativas | Papel | Varia por tema |
| Recente | **Super Banco Imobiliário** (cartões + maquininha) | Eletrônico | Empresas e marcas reais |

> [!WARNING]
> As imagens oficiais dos tabuleiros são da Estrela (direitos autorais) e os valores exatos de cada ano não estão publicados de forma confiável na internet. O app guarda os **dados** de cada edição e desenha um tabuleiro próprio; a foto do tabuleiro de vocês pode ser usada como fundo.

## 13. Recursos do app (proposta)
- **Celular do jogador ("minhas finanças"):** foto e saldo; patrimônio total; terrenos com casas/hotéis; **empresas/ações** adquiridas; hipotecas; pagar/receber (Banco ou jogador); rolar dados; extrato completo.
- **TV (painel):** ranking de patrimônio, de quem é a vez, últimas transações, resultado dos dados.
- **Organizador/Banco:** criar partida, configurar valores, desfazer transação, encerrar.
- **Servidor local:** Node.js + WebSocket num PC/notebook do Wi-Fi; sem internet.
