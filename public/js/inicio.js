/* Tela inicial: escolha entre Jogador, Banqueiro e TV. Página: public/inicio.html (usa /common.js). */
  (() => {
    const app = document.getElementById('app');

    /** Jogador já cadastrado neste aparelho (para oferecer "continuar como..."). */
    function jogadorDesteAparelho(estado) {
      const id = localStorage.getItem('bi_id_v1');
      if (!id || !localStorage.getItem('bi_token_v1')) return null;
      return estado.jogadores.find((j) => j.id === id) || null;
    }

    function statusPartida(estado) {
      const n = estado.jogadores.length;
      if (estado.fase === 'lobby') return `🟢 Sala aberta · ${n} jogador(es) esperando o banqueiro iniciar`;
      if (estado.fase === 'jogando') {
        const vez = estado.jogadores.find((j) => j.id === estado.turno.jogadorId);
        return `🎲 Partida em andamento · rodada ${estado.rodada} · vez de ${BI.esc(vez?.nome || '—')}`;
      }
      const venc = estado.jogadores.find((j) => j.id === estado.vencedor);
      return `🏆 Partida encerrada${venc ? ` · vencedor: ${BI.esc(venc.nome)}` : ''}`;
    }

    function render(estado) {
      const eu = jogadorDesteAparelho(estado);
      app.innerHTML = `
        <div class="card" style="text-align:center">
          <h1 style="margin:4px 0">💰 Banco Tchê</h1>
          <p class="mut" style="margin:4px 0">Tabuleiro: ${BI.esc(estado.edicao.nome)}</p>
          <p style="margin:8px 0 0">${statusPartida(estado)}</p>
        </div>

        <p class="mut" style="text-align:center;margin:4px 0 10px">Como você vai participar?</p>

        <a class="papel" href="/jogador">
          <span class="papel-icone">📱</span>
          <span>
            <strong>${eu ? `Continuar como ${BI.esc(eu.nome)}` : 'Sou jogador'}</strong>
            <span class="mut">${eu ? 'Voltar para a sua carteira, bens e PIX.' : 'Entrar na partida pelo celular: carteira, compras, PIX.'}</span>
          </span>
          ${eu ? BI.avatarHTML(eu) : ''}
        </a>

        <a class="papel" href="/banco">
          <span class="papel-icone">🏦</span>
          <span>
            <strong>Sou o banqueiro</strong>
            <span class="mut">Prepara a partida, informa o movimento e controla o banco. Pede o PIN que aparece no computador.</span>
          </span>
        </a>

        <a class="papel" href="/tv">
          <span class="papel-icone">📺</span>
          <span>
            <strong>Tela da TV</strong>
            <span class="mut">Tabuleiro, ranking e jogadas para todos verem. Abra no navegador da TV.</span>
          </span>
        </a>

        <div class="card" style="text-align:center;margin-top:14px">
          <h3 style="margin-top:0">Chamar mais gente</h3>
          ${estado.temQr ? '<div class="qr" style="margin:0 auto"><img src="/api/qr.svg" alt="QR Code de entrada"></div>' : ''}
          ${BI.enderecoHTML(estado, '1.25rem')}
          <p class="mut">Todos no mesmo Wi-Fi. Este é o único endereço: cada um escolhe o seu papel aqui.</p>
        </div>
      `;
    }

    BI.conectar(render);
  })();
