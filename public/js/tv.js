/* Tela da TV: tabuleiro em tempo real, ranking, últimas jogadas e efeitos. Página: public/tv.html (usa /common.js). */
  (() => {
    const tab = document.getElementById('tab');
    const casasEl = document.getElementById('casas');
    const centroEl = document.getElementById('centro');
    const fundoEl = document.getElementById('centroFundo');
    const painelJogadores = document.getElementById('painelJogadores');
    const painelLog = document.getElementById('painelLog');
    const ultimoHtml = { casas: null, centro: null };

    /*
     * Fundo do centro do tabuleiro: as fotos das casas (lugares do RS) passando devagar,
     * com zoom lento e a legenda do lugar. Sem fotos na edição, um fundo verde com textura.
     */
    const TROCA_FOTO_MS = 9000;
    let fotosFundo = [];
    let idxFoto = -1;
    let timerFundo = null;
    let chaveFotos = null;
    function atualizarFundo(s) {
      const fotos = s.edicao.casas.filter((c) => c.imagem).map((c) => ({ src: c.imagem, nome: c.nome, cidade: c.cidade, credito: c.fotoCredito }));
      const chave = fotos.map((f) => f.src).join('|');
      if (chave === chaveFotos) return;
      chaveFotos = chave;
      clearInterval(timerFundo);
      fundoEl.innerHTML = '<div class="cf-padrao"></div>';
      // Ordem embaralhada: cada partida começa por um lugar diferente
      fotosFundo = fotos.map((f) => [Math.random(), f]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      idxFoto = -1;
      if (!fotosFundo.length) return;
      proximaFoto();
      timerFundo = setInterval(proximaFoto, TROCA_FOTO_MS);
    }
    function proximaFoto() {
      idxFoto = (idxFoto + 1) % fotosFundo.length;
      const f = fotosFundo[idxFoto];
      const img = new Image();
      img.onload = () => {
        const camada = document.createElement('div');
        camada.className = 'cf-foto';
        // A foto (com zoom lento) e a legenda ficam separadas: a legenda não cresce nem sai da borda
        camada.innerHTML = `<div class="cf-img" style="background-image:url(&quot;${BI.esc(img.src)}&quot;)"></div><div class="cf-legenda">📍 ${BI.esc(f.nome)}${f.cidade ? ` · ${BI.esc(f.cidade)}` : ''}${f.credito ? `<span>${BI.esc(f.credito)}</span>` : ''}</div>`;
        fundoEl.appendChild(camada);
        void camada.offsetWidth; // aplica o estado inicial antes de começar a aparecer
        camada.classList.add('visivel');
        fundoEl.querySelectorAll('.cf-foto').forEach((a) => {
          if (a === camada) return;
          a.classList.remove('visivel');
          setTimeout(() => a.remove(), 2500);
        });
      };
      img.src = f.src;
    }

    /*
     * A TV mostra cada jogada em ordem cronológica: dados → peão andando → casa → ação da casa.
     * O servidor manda o estado já resolvido junto com a linha do tempo (s.jogadas). A tela continua
     * mostrando o estado anterior (exibido) e vai aplicando por cima só o que cada etapa já encenou
     * (vis: posição do peão, saldo, dono da casa...). Quando a última etapa termina, o estado novo
     * aparece inteiro: saldos, histórico e mensagens.
     */
    let exibido = null; // estado mostrado na tela
    let recebido = null; // último estado que chegou do servidor (pode estar à frente da tela)
    const vis = { pos: {}, saldo: {}, props: {}, falido: {}, andando: new Set() };

    function limparVis() {
      vis.pos = {};
      vis.saldo = {};
      vis.props = {};
      vis.falido = {};
      vis.andando.clear();
    }

    /** O estado exibido com o que as etapas já encenaram por cima. */
    function estadoVisual() {
      const s = exibido;
      if (!s) return null;
      const v = { ...s };
      v.jogadores = s.jogadores.map((j) => ({
        ...j,
        posicao: vis.pos[j.id] ?? j.posicao,
        saldo: vis.saldo[j.id] ?? j.saldo,
        falido: vis.falido[j.id] ?? j.falido,
      }));
      v.props = { ...s.props };
      for (const [i, o] of Object.entries(vis.props)) v.props[i] = { ...(v.props[i] || {}), ...o };
      return v;
    }

    const redesenhar = () => { const v = estadoVisual(); if (v) render(v); };

    /** Tamanho dos peões: quanto mais gente na mesma casa, menores (todos cabem e aparecem). */
    const classePecas = (n) => (n <= 1 ? 'q1' : n === 2 ? 'q2' : n <= 4 ? 'q4' : n <= 6 ? 'q6' : 'q8');

    function render(s) {
      const casas = s.edicao.casas;
      const vezDe = s.jogadores.find((j) => j.id === s.turno.jogadorId);
      let squares = '';

      casas.forEach((c, i) => {
        if (i >= 40) return;
        const pos = BI.posicaoGrid40(i);
        const pr = s.props[i];
        const dono = pr?.dono ? s.jogadores.find((j) => j.id === pr.dono) : null;
        // Quem está andando aparece só no peão animado (não na casa de chegada antes da hora)
        const aqui = s.jogadores.filter((j) => !j.falido && j.posicao === i && !vis.andando.has(j.id));
        const canto = i % 10 === 0;
        const esp = !pr && !canto;
        const faixa = c.tipo === 'propriedade' ? `<div class="faixa" style="background:${BI.corGrupo(s, c.grupo)}"></div>` : '';
        squares += `
          <div class="sq ${canto ? 'canto' : ''} ${esp ? 'esp' : ''}" data-i="${i}" style="grid-row:${pos.r};grid-column:${pos.c}">
            ${faixa}
            <div class="nome">${BI.esc(c.nome)}</div>
            ${c.preco ? `<div class="preco">${BI.fmt(c.preco)}</div>` : ''}
            ${pr?.casas ? `<div class="predios">${BI.prediosTexto(pr.casas)}</div>` : ''}
            ${pr?.hipotecada ? '<div class="hip"></div>' : ''}
            ${dono ? `<div class="dono" style="background:${BI.esc(dono.cor)}" title="${BI.esc(dono.nome)}"></div>` : ''}
            <div class="pecas ${classePecas(aqui.length)}">${aqui.map((j) => BI.avatarHTML(j, 'p')).join('')}</div>
          </div>
        `;
      });

      let centroHtml = `<div class="titulo">BANCO TCHÊ</div>`;
      if (s.fase === 'lobby') {
        centroHtml += `
          <div class="cv-convite">Aponte a câmera do celular para entrar:</div>
          ${s.temQr ? `<div class="qr"><img src="/api/qr.svg" alt="QR Code"></div>` : ''}
          <div class="cv-endereco">${BI.esc(s.urlNome || s.url)}</div>
          <div class="cv-rotulo">${s.jogadores.length} jogador(es) conectado(s)</div>
        `;
      } else if (s.fase === 'encerrada') {
        const venc = s.jogadores.find((j) => j.id === s.vencedor);
        centroHtml += `
          <div class="cv-jogador" style="--cor:${BI.esc(venc?.cor || '#facc15')}">
            <div class="cv-anel">${BI.avatarHTML(venc, 'g')}</div>
            <div class="cv-rotulo">🏆 Vencedor</div>
            <div class="cv-nome">${BI.esc(venc?.nome || 'Fim de jogo')}</div>
          </div>
        `;
      } else {
        // Só quem vai jogar, em destaque (dados, cartas e mensagens aparecem nas animações)
        centroHtml += `
          <div class="cv-jogador" style="--cor:${BI.esc(vezDe?.cor || '#facc15')}">
            <div class="cv-anel">${BI.avatarHTML(vezDe, 'g')}</div>
            <div class="cv-rotulo">Rodada ${s.rodada} · é a vez de</div>
            <div class="cv-nome">${BI.esc(vezDe?.nome || '—')}</div>
            ${vezDe?.preso ? '<div class="cv-tag">⛓️ Na Prisão</div>' : ''}
          </div>
          ${s.vistoria ? `<div class="cv-tag">${BI.esc(BI.textoVistoria(s))}</div>` : ''}
        `;
      }

      // Só redesenha o que mudou (evita reiniciar as animações do centro a cada atualização)
      if (squares !== ultimoHtml.casas) casasEl.innerHTML = ultimoHtml.casas = squares;
      if (centroHtml !== ultimoHtml.centro) centroEl.innerHTML = ultimoHtml.centro = centroHtml;
      atualizarFundo(s);

      const ranking = [...s.jogadores].sort((a, b) => (a.falido - b.falido) || (b.patrimonio - a.patrimonio));
      painelJogadores.innerHTML = `
        <h2>🏆 Jogadores (${s.jogadores.length})</h2>
        ${ranking.length ? ranking.map((j) => {
          const qtdProps = Object.values(s.props).filter((pr) => pr.dono === j.id).length;
          return `
            <div class="jog-tv ${s.fase === 'jogando' && s.turno.jogadorId === j.id ? 'vez' : ''} ${j.falido ? 'falido' : ''}" data-id="${BI.esc(j.id)}">
              ${BI.avatarHTML(j)}
              <div>
                <strong>${BI.esc(j.nome)}</strong> ${j.preso ? '⛓️' : ''} ${j.falido ? '(Falido)' : ''}
                <div class="mut">${qtdProps} bem(ns) · Casa ${j.posicao}</div>
              </div>
              <div class="val">
                <div class="saldo ${j.saldo <= 0 ? 'neg' : 'pos'}">${BI.fmt(j.saldo)}</div>
                <div class="mut">Patr. ${BI.fmt(j.patrimonio)}</div>
              </div>
            </div>
          `;
        }).join('') : '<p class="mut">Aguardando jogadores...</p>'}
      `;

      const recentes = [...s.log].slice(-12).reverse();
      painelLog.innerHTML = `
        <h2>📜 Últimas jogadas <span class="mut" style="font-size:.7rem;font-weight:400">· atualizado às ${new Date().toLocaleTimeString('pt-BR')}</span></h2>
        <div class="log">${recentes.map((l) => `<div class="${l.tipo}">${BI.esc(l.msg)}</div>`).join('')}</div>
      `;
    }

    /* ---------- Estado revelado (depois que a jogada termina) ---------- */
    function exibir(s) {
      cancelarAgendadas((s.jogadas || []).reduce((m, j) => Math.max(m, j.id), 0));
      exibido = s;
      limparVis();
      document.body.classList.remove('jogada');
      render(s);
      // Fim de jogo: pódio em tela cheia até alguém entrar na próxima partida
      if (s.podio && s.fase === 'lobby' && !s.jogadores.length) BI.mostrarPodio(s.podio, s.urlNome || s.url);
      else BI.esconderPodio();
    }

    /* ---------- Linha do tempo: cada etapa no seu horário ---------- */
    let agendadaAte = 0; // última jogada já agendada
    let agendadas = []; // { jogadaId, timers }

    function cancelarAgendadas(ateId) {
      // Desfazer: jogadas que não existem mais no estado recebido não são encenadas
      agendadas = agendadas.filter((a) => {
        if (a.jogadaId <= ateId) return true;
        a.timers.forEach(clearTimeout);
        return false;
      });
    }

    const nomeDe = (id) => (id === 'banco' ? 'Banco' : id === 'pote' ? 'Parada Livre' : jogadorDe(id)?.nome || '?');
    const jogadorDe = (id) => (recebido && recebido.jogadores.find((j) => j.id === id)) || (exibido && exibido.jogadores.find((j) => j.id === id));
    const casaEl = (i) => tab.querySelector(`.sq[data-i="${i}"]`);
    const corDe = (id) => jogadorDe(id)?.cor || '#fbbf24';

    function rectDe(id) {
      let el = null;
      if (id === 'banco') el = tab.querySelector('.centro .titulo');
      else if (id === 'pote') el = tab.querySelector('.centro');
      else el = painelJogadores.querySelector(`.jog-tv[data-id="${CSS.escape(id)}"] .avatar`);
      return el ? el.getBoundingClientRect() : null;
    }

    function saldoVisual(id) {
      if (id in vis.saldo) return vis.saldo[id];
      return exibido?.jogadores.find((j) => j.id === id)?.saldo;
    }

    function agendar(jogada) {
      const timers = [];
      const agora = BI.agoraServidor();
      const ini = jogada.inicio - agora;
      timers.push(setTimeout(() => document.body.classList.add('jogada'), Math.max(0, ini)));
      for (const e of jogada.etapas) {
        const quando = ini + e.ini;
        if (quando + e.dur < 0) continue; // já passou (TV ficou um tempo sem conexão)
        timers.push(setTimeout(() => {
          try { encenar(e); } catch (err) { console.error(err); }
        }, Math.max(0, quando)));
      }
      agendadas.push({ jogadaId: jogada.id, timers });
    }

    function encenar(e) {
      const s = exibido || recebido;
      const N = s.edicao.casas.length;
      const jog = e.jogadorId ? jogadorDe(e.jogadorId) : null;
      const nome = jog?.nome || '';
      const nomeCasa = e.casa != null ? s.edicao.casas[e.casa]?.nome || '' : '';
      switch (e.tipo) {
        case 'dados':
          if (e.porTotal) BI.faixaTv(`🎲 <b>${BI.esc(nome)}</b> anda <span class="fx-aviso-valor">${e.d[0] + e.d[1]} casas</span>${e.d[0] === e.d[1] ? ' · 🎯 dupla' : ''}`, e.dur);
          else BI.animarDados(e.d[0], e.d[1], nome, { paradoMs: Math.max(600, e.dur - 2700) });
          break;
        case 'mover': {
          vis.andando.add(e.jogadorId);
          redesenhar();
          BI.animarCaminhada(jog, e.de, e.passos, N, casaEl, e.passoMs);
          setTimeout(() => {
            vis.pos[e.jogadorId] = (((e.de + e.passos) % N) + N) % N;
            vis.andando.delete(e.jogadorId);
            redesenhar();
          }, Math.max(0, e.dur - 150));
          break;
        }
        case 'parada':
          BI.animarParada(estadoVisual(), { jogadorId: e.jogadorId, casa: e.casa }, e.dur);
          break;
        case 'noticia':
          BI.animarNoticia(e.carta, nome, s.edicao.nomeCartas, e.dur);
          break;
        case 'dinheiro':
          BI.animarDinheiro(e.lista, {
            ms: e.dur,
            rectDe,
            nomeDe,
            aoChegar: (item) => {
              const mudou = [];
              for (const [id, sinal] of [[item.de, -1], [item.para, 1]]) {
                if (id === 'banco' || id === 'pote') continue;
                const antes = saldoVisual(id);
                if (antes == null) continue;
                vis.saldo[id] = antes + sinal * item.valor;
                mudou.push([id, antes, vis.saldo[id], sinal * item.valor]);
              }
              redesenhar();
              for (const [id, antes, depois, delta] of mudou) {
                const el = painelJogadores.querySelector(`.jog-tv[data-id="${CSS.escape(id)}"] .saldo`);
                BI.contarValor(el, antes, depois);
                BI.deltaSaldo(el, delta);
              }
            },
          });
          break;
        case 'compra':
          vis.props[e.casa] = { ...(vis.props[e.casa] || {}), dono: e.jogadorId };
          redesenhar();
          BI.animarCompra(casaEl(e.casa), nome, nomeCasa, e.valor, corDe(e.jogadorId), e.dur);
          break;
        case 'obra':
          vis.props[e.casa] = { ...(vis.props[e.casa] || {}), casas: e.nivel };
          redesenhar();
          BI.animarObra(casaEl(e.casa), nome, nomeCasa, e.nivel, e.vendeu, e.dur);
          break;
        case 'hipoteca':
          vis.props[e.casa] = { ...(vis.props[e.casa] || {}), hipotecada: e.hipotecada };
          redesenhar();
          BI.animarHipoteca(casaEl(e.casa), nome, nomeCasa, e.hipotecada, e.dur);
          break;
        case 'leilao':
          BI.animarLeilao(nome, nomeCasa, e.valor, e.dur);
          setTimeout(() => {
            vis.props[e.casa] = { ...(vis.props[e.casa] || {}), dono: e.jogadorId };
            redesenhar();
          }, e.dur * 0.5);
          break;
        case 'prisao':
          if (e.entrou) {
            vis.pos[e.jogadorId] = e.casa;
            redesenhar();
          }
          BI.animarPrisao(jog, e.entrou, e.motivo, e.dur);
          break;
        case 'falencia':
          BI.animarFalencia(jog, e.dur);
          setTimeout(() => { vis.falido[e.jogadorId] = true; redesenhar(); }, e.dur * 0.6);
          break;
        case 'dupla':
          BI.faixaTv(`🎯 <b>DUPLA!</b> ${BI.esc(nome)} joga de novo`, e.dur, '#f472b6');
          BI.somAcao('dupla');
          break;
        default:
          break;
      }
    }

    /* ---------- Chegada de cada estado (antes da espera) ---------- */
    let reacaoVista = null; // na 1ª carga não repete as reações antigas
    function aoChegar(s, primeira) {
      recebido = s;
      // Reações aparecem na hora (não esperam a jogada)
      const ultimaR = (s.reacoes || []).reduce((m, r) => Math.max(m, r.id), 0);
      if (reacaoVista === null) reacaoVista = ultimaR;
      const agora = s.agora || Date.now();
      const novas = s.regras.reacoes === false ? [] : (s.reacoes || []).filter((x) => x.id > reacaoVista && agora - x.em < 60000);
      novas.forEach((r, k) => {
        const nome = s.jogadores.find((j) => j.id === r.jogadorId)?.nome || '';
        setTimeout(() => BI.animarReacao(r.reacao, nome, { grande: true }), k * 700);
      });
      reacaoVista = Math.max(reacaoVista, ultimaR);

      // Jogadas novas: agenda cada etapa no horário que o servidor marcou
      const jogadas = s.jogadas || [];
      const maior = jogadas.reduce((m, j) => Math.max(m, j.id), 0);
      if (primeira) {
        agendadaAte = maior;
        return;
      }
      if (maior < agendadaAte) {
        cancelarAgendadas(maior); // Desfazer voltou a partida para antes dessas jogadas
        agendadaAte = maior;
      }
      for (const j of jogadas) {
        if (j.id <= agendadaAte) continue;
        agendadaAte = j.id;
        if (j.fim > BI.agoraServidor()) agendar(j);
      }
    }

    // Som: TVs e navegadores só liberam áudio depois de um clique (botão OK do controle)
    const btnSom = document.createElement('button');
    btnSom.className = 'sec tv-som';
    btnSom.textContent = '🔇 Ativar som';
    btnSom.onclick = () => {
      if (BI.somLigado()) {
        btnSom.textContent = '🔊 Som ligado';
        setTimeout(() => btnSom.remove(), 1500);
      }
    };
    document.body.appendChild(btnSom);
    document.addEventListener('keydown', () => btnSom.isConnected && btnSom.click(), { once: true });

    // Tempo real + atualização garantida a cada 30 segundos (TVs costumam derrubar a conexão)
    BI.conectar(exibir, { segurar: 'tv', aoChegar, atualizarACada: 30000, reserva: 4000 });
  })();
