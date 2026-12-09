/* Tela da TV: tabuleiro em tempo real, ranking, últimas jogadas e efeitos. Página: public/tv.html (usa /common.js). */
  (() => {
    const tab = document.getElementById('tab');
    const painelJogadores = document.getElementById('painelJogadores');
    const painelLog = document.getElementById('painelLog');

    function render(s) {
      const casas = s.edicao.casas;
      const vezDe = s.jogadores.find((j) => j.id === s.turno.jogadorId);
      const ultimo = s.log[s.log.length - 1];
      let squares = '';

      casas.forEach((c, i) => {
        if (i >= 40) return;
        const pos = BI.posicaoGrid40(i);
        const pr = s.props[i];
        const dono = pr?.dono ? s.jogadores.find((j) => j.id === pr.dono) : null;
        // Quem está andando aparece só no peão animado (não na casa de chegada antes da hora)
        const aqui = s.jogadores.filter((j) => !j.falido && j.posicao === i && !andando.has(j.id));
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
            <div class="pecas">${aqui.map((j) => BI.avatarHTML(j, 'p')).join('')}</div>
          </div>
        `;
      });

      let centroHtml = `<div class="titulo">BANCO TCHÊ</div>`;
      if (s.fase === 'lobby') {
        centroHtml += `
          <p class="mut" style="color:#e2e8f0">Aponte a câmera do celular para entrar:</p>
          ${s.temQr ? `<div class="qr"><img src="/api/qr.svg" alt="QR Code"></div>` : ''}
          ${BI.enderecoHTML(s, '1.4rem')}
          <div class="mut" style="color:#cbd5e1;margin-top:4px">${s.jogadores.length} jogador(es) conectado(s)</div>
        `;
      } else if (s.fase === 'encerrada') {
        const venc = s.jogadores.find((j) => j.id === s.vencedor);
        centroHtml += `
          <div style="margin:12px 0">${BI.avatarHTML(venc, 'g')}</div>
          <div style="font-size:1.8rem;font-weight:900;color:var(--gold)">🏆 ${BI.esc(venc?.nome || 'Fim de jogo')}</div>
          <div class="evento">${BI.fmt(venc?.patrimonio || 0)} em patrimônio</div>
        `;
      } else {
        const dados = s.turno.dados;
        centroHtml += `
          <div style="margin-top:8px;display:flex;align-items:center;gap:10px">
            ${BI.avatarHTML(vezDe, 'g')}
            <div style="text-align:left">
              <div style="font-size:.9rem;color:#cbd5e1">Rodada ${s.rodada} · Vez de</div>
              <div style="font-size:1.5rem;font-weight:800">${BI.esc(vezDe?.nome || '—')}</div>
            </div>
          </div>
          <div class="dadosTv">${!dados ? '🎲 🎲' : s.turno.porTotal ? `➡️ ${dados[0] + dados[1]}${dados[0] === dados[1] ? ' 🎯' : ''}` : `${BI.DADOS_EMOJI[dados[0]]} ${BI.DADOS_EMOJI[dados[1]]}`}</div>
          ${s.ultimaNoticia && Date.now() - s.ultimaNoticia.em < 25000 ? `<div class="tv-noticia"><div style="font-weight:800;margin-bottom:6px">📰 ${BI.esc(s.jogadores.find((j) => j.id === s.ultimaNoticia.jogadorId)?.nome || '')} tirou:</div>${BI.cartaSorteHTML(s.ultimaNoticia.carta, s.edicao.nomeCartas)}</div>` : ''}
          ${s.vistoria ? `<div class="tag vez" style="margin-bottom:8px;font-size:1rem">${BI.esc(BI.textoVistoria(s))}</div>` : ''}
          ${s.regras.estacionamentoAcumula && s.pote > 0 ? `<div class="tag vez" style="margin-bottom:8px">Parada Livre: ${BI.fmt(s.pote)}</div>` : ''}
          <div class="evento">${BI.esc(ultimo?.msg || '')}</div>
        `;
      }

      tab.innerHTML = squares + `<div class="centro">${centroHtml}</div>`;

      const ranking = [...s.jogadores].sort((a, b) => (a.falido - b.falido) || (b.patrimonio - a.patrimonio));
      painelJogadores.innerHTML = `
        <h2>🏆 Jogadores (${s.jogadores.length})</h2>
        ${ranking.length ? ranking.map((j) => {
          const qtdProps = Object.values(s.props).filter((pr) => pr.dono === j.id).length;
          return `
            <div class="jog-tv ${s.fase === 'jogando' && s.turno.jogadorId === j.id ? 'vez' : ''} ${j.falido ? 'falido' : ''}">
              ${BI.avatarHTML(j)}
              <div>
                <strong>${BI.esc(j.nome)}</strong> ${j.preso ? '⛓️' : ''} ${j.falido ? '(Falido)' : ''}
                <div class="mut">${qtdProps} bem(ns) · Casa ${j.posicao}</div>
              </div>
              <div class="val">
                <div class="${j.saldo <= 0 ? 'neg' : 'pos'}">${BI.fmt(j.saldo)}</div>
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

    /* ---------- Animações: reações dos jogadores e dados rolando ---------- */
    let reacaoVista = null; // na 1ª carga não repete as reações antigas
    let dadosVistos = null;
    function animar(s) {
      const ultimaR = (s.reacoes || []).reduce((m, r) => Math.max(m, r.id), 0);
      if (reacaoVista === null) reacaoVista = ultimaR;
      // Idade medida no relógio do servidor (o relógio da TV pode estar adiantado/atrasado)
      const agora = s.agora || Date.now();
      const novas = s.regras.reacoes === false ? [] : (s.reacoes || []).filter((x) => x.id > reacaoVista && agora - x.em < 60000);
      novas.forEach((r, k) => {
        const nome = s.jogadores.find((j) => j.id === r.jogadorId)?.nome || '';
        setTimeout(() => BI.animarReacao(r.reacao, nome, { grande: true }), k * 700);
      });
      reacaoVista = Math.max(reacaoVista, ultimaR);
      const seq = s.seqDados || 0;
      if (dadosVistos === null) dadosVistos = seq;
      // Linha do tempo da jogada: dados 3D → peão andando casa por casa → foto da casa
      let espera = 0;
      if (seq > dadosVistos && s.turno?.dados && !s.turno.porTotal) {
        const nome = s.jogadores.find((j) => j.id === s.turno.jogadorId)?.nome || '';
        espera = BI.animarDados(s.turno.dados[0], s.turno.dados[1], nome) + 300;
      }
      dadosVistos = Math.max(dadosVistos, seq);
      const movs = s.movimentos || [];
      if (movVisto === null) movVisto = movs.reduce((m, x) => Math.max(m, x.id), 0);
      const novosMovs = movs.filter((m) => m.id > movVisto && agora - m.em < 30000);
      movVisto = movs.reduce((m, x) => Math.max(m, x.id), movVisto);
      espera = Math.max(espera, filaAte - Date.now()); // espera a caminhada anterior terminar
      for (const m of novosMovs) {
        const jog = s.jogadores.find((j) => j.id === m.jogadorId);
        if (!jog) continue;
        andando.add(jog.id);
        const passos = m.passos;
        const inicio = espera;
        const ms = Math.max(140, Math.min(420, 5200 / Math.abs(passos || 1))) * Math.abs(passos) + 900;
        setTimeout(() => BI.animarCaminhada(jog, m.de, passos, s.edicao.casas.length, (i) => tab.querySelector(`.sq[data-i="${i}"]`)), inicio);
        espera += ms + 150;
      }
      if (novosMovs.length || espera > 0) {
        filaAte = Date.now() + espera;
        document.body.classList.add('jogada');
        clearTimeout(timerAndando);
        timerAndando = setTimeout(() => {
          andando.clear();
          document.body.classList.remove('jogada');
          if (ultimoEstado) render(ultimoEstado);
        }, espera);
        if (novosMovs.length) render(s); // tira o peão da casa de chegada até ele chegar andando
      }
      // Casa em que o jogador parou: foto da rua em tela cheia (depois que o peão chega)
      const par = s.ultimaParada;
      if (paradaVista === null) paradaVista = par?.id || 0;
      if (par && par.id > paradaVista && agora - par.em < 30000 && s.regras.fotosNaTv !== false) {
        setTimeout(() => BI.animarParada(s, par), Math.max(300, espera));
      }
      paradaVista = Math.max(paradaVista, par?.id || 0);
      // Fim de jogo: pódio em tela cheia até alguém entrar na próxima partida
      if (s.podio && s.fase === 'lobby' && !s.jogadores.length) BI.mostrarPodio(s.podio, s.urlNome || s.url);
      else BI.esconderPodio();
    }
    let paradaVista = null;
    let movVisto = null;
    let filaAte = 0; // quando termina a última caminhada já agendada
    let timerAndando = null;
    let ultimoEstado = null;
    const andando = new Set(); // jogadores cujo peão está andando na tela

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
    BI.conectar((s) => { ultimoEstado = s; render(s); animar(s); }, { atualizarACada: 30000, reserva: 4000 });
  })();
