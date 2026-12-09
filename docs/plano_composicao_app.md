# Plano de Composição — Banco Tchê (Rede Local)

> **Dezembro de 2026:** o projeto virou o **Banco Tchê**, edição gaúcha e tradicionalista só digital (`edicoes/banco-tche.json`, tabuleiro padrão). O texto abaixo é o plano original, feito para a maquininha do Super Banco Imobiliário.

> **Objetivo:** Plataforma 100% local (Wi-Fi de casa, sem nuvem) para substituir a maquininha do **Super Banco Imobiliário** (Estrela, cód. `1201602800034`), mantendo cada participante no controle das próprias finanças pelo celular, com painel opcional na Google TV.

---

## 1. Arquitetura Local (Rede Wi-Fi)

```mermaid
flowchart LR
  PC["Servidor Local (Node.js)\nPC ou Notebook no Wi-Fi\nPorta 3210 + JSON local"]
  CEL1["Celular Jogador 1\nCarteira, foto, dados, bens"]
  CEL2["Celular Jogador 2..8\nCarteira, foto, dados, bens"]
  BANCO["Painel do Banqueiro\n(/banco com PIN)"]
  TV["Google TV / Navegador\n(/tv — tabuleiro e ranking)"]

  CEL1 <-->|"HTTP + SSE (tempo real)"| PC
  CEL2 <-->|"HTTP + SSE (tempo real)"| PC
  BANCO <-->|"HTTP + SSE (PIN)"| PC
  PC -->|"SSE (somente leitura)"| TV
```

- **Zero dependência de internet:** tudo roda em Node.js puro na rede local (`http://<IP-DO-PC>:3210`).
- **Tempo real sem recarregar:** Server-Sent Events (`/api/eventos`) atualiza celulares, banco e TV instantaneamente a cada jogada.
- **Persistência local:** o estado da partida e as fotos ficam salvos em `dados/` (recupera a partida se o servidor reiniciar).
- **Segurança simples na rede local:** cada jogador recebe um `token` próprio salvo no celular; o banqueiro usa um `PIN` de 4 dígitos exibido no terminal.

---

## 2. Estrutura da Pasta do Projeto (`banco-imobiliario/`)

A pasta já foi criada de forma independente (pronta para subir ao Git depois, se quiser):

```text
banco-imobiliario/
├── server.js                  # Servidor HTTP local, SSE, QR Code e persistência em dados/
├── package.json               # Metadados e scripts (npm start / npm test)
├── iniciar.bat                # Atalho de clique duplo no Windows para subir o servidor
├── .gitignore                 # Ignora dados/ e node_modules/ quando subir ao Git
├── README.md                  # Manual rápido de uso
├── edicoes/
│   └── super-120160.json      # Tabuleiro, regras base e cartas da edição 1201602800034
├── src/
│   ├── engine.js              # Motor de regras (movimento, aluguéis, prisão, hipoteca, falência)
│   └── consultor.js           # Consultor IA (perfil automático/manual + recomendação de compra)
├── public/
│   ├── index.html             # App do jogador (celular / PWA instalável)
│   ├── tv.html                # Painel da Google TV (tabuleiro 40 casas + ranking + QR)
│   ├── banco.html             # Painel do Banqueiro (regras, editor do tabuleiro, desfazer)
│   ├── common.js              # Conexão SSE, formatação, câmera/compressão de foto
│   ├── app.css                # Layout responsivo (mobile + TV 16:9)
│   └── manifest.webmanifest   # Manifesto PWA para instalar na tela inicial do celular
└── tests/
    ├── engine.test.js         # 15 testes unitários das regras do jogo
    └── server.test.js         # Teste de integração completo do servidor HTTP
```

---

## 3. Controle Individual de Cada Participante

Cada jogador entra lendo o **QR Code** (ou digitando o IP local) e controla sua própria conta:

| Área no celular | O que o participante controla |
|---|---|
| **Perfil & Foto** | Escolhe nome, cor do peão e tira selfie pela câmera do celular (identificação visual na TV e nas transações). |
| **Vez & Dados** | Digita o resultado dos dados físicos (ou rola no app). O sistema avança o peão, cobra aluguéis/impostos e credita salário automaticamente. |
| **Compras & Consultor IA** | Ao cair em propriedade livre, recebe recomendação (**Comprar / Não comprar** + motivos) baseada no perfil (Automático ou Manual: Conservador, Equilibrado, Agressivo). |
| **Bens (Imóveis & Empresas)** | Vê seus terrenos e empresas/ações, constrói ou vende casas/hotéis (respeitando construção uniforme), hipoteca, resgata hipoteca e negocia propriedades com outros jogadores. |
| **Pagamentos & Transferências** | Transfere valores diretamente para outro jogador ou para o Banco, com motivo registrado no extrato. |
| **Prisão & Dívidas** | Paga fiança, usa carta de Saída Livre, tenta dupla nos dados; se ficar sem saldo, o app guia a venda/hipoteca antes de permitir falência. |

---

## 4. Regras Adaptáveis (Configuração Inicial)

Antes de iniciar cada partida, o banqueiro (em `/banco`) configura as regras combinadas pelo grupo:

- **Valores econômicos:** saldo inicial, salário do Ponto de Partida, fiança da Prisão e juros de hipoteca (%).
- **Variações de mesa:**
  - Propriedade recusada vai a **leilão** ou fica livre.
  - Impostos e multas acumulam na **Parada Livre** ou vão ao Banco.
  - **Salário em dobro** ao parar exatamente no Ponto de Partida.
  - Dono preso continua recebendo aluguel ou não.
  - **Construção uniforme** obrigatória ou livre.
  - **Fim de jogo:** último não falido ou limite de rodadas.
  - **Dados:** somente físicos (digitados), somente no app ou ambos.
  - **Consultor IA:** ligado ou desligado.
- **Editor do tabuleiro:** permite alterar nomes, preços, aluguéis e hipotecas de qualquer casa direto no navegador (salvo em `dados/edicao-editada.json`).

---

## 5. Status Atual e Próximos Passos

- [x] Pasta do projeto criada e independente (`banco-imobiliario/`)
- [x] Servidor local, motor de regras, consultor IA e 3 interfaces (Celular, TV, Banqueiro)
- [x] 16 testes automatizados passando (`node --test tests/`)
- [x] Atalho `iniciar.bat`, `package.json` e `.gitignore` prontos para Git
- [ ] *(Opcional)* Conferir e ajustar os nomes/valores exatos da caixa `1201602800034` no editor do Banco (ou me enviar fotos dos títulos de posse para eu atualizar `edicoes/super-120160.json`)
- [ ] *(Opcional)* Adicionar outras edições históricas em `edicoes/` (ex.: 1980, Pós-Plano Real) com seletor no lobby
- [ ] *(Opcional)* Inicializar repositório Git dentro de `banco-imobiliario/` quando quiser versionar
