/* Tela do jogador (celular): entrada na sala, vez, bens, PIX, perfil e vistoria. Página: public/index.html (usa /common.js). */
  (() => {
    const STORAGE_TOKEN = 'bi_token_v1';
    const STORAGE_ID = 'bi_id_v1';
    const STORAGE_RASCUNHO = 'bi_rascunho_v1';
    let estado = null;
    let meuToken = localStorage.getItem(STORAGE_TOKEN) || '';
    let meuId = localStorage.getItem(STORAGE_ID) || '';
    // Selfie de um PIX: abre com o token deste celular (o servidor só mostra para quem participou)
    document.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-comp]');
      if (b) BI.abrirComprovante(b.dataset.comp, { token: meuToken });
    });
    let aba = 'vez';
    let d1 = 0, d2 = 0;
    const rasc = (() => {
      try { return JSON.parse(sessionStorage.getItem(STORAGE_RASCUNHO) || '{}'); } catch { return {}; }
    })();
    let fotoTemp = rasc.fotoTemp || '';
    let avatarTemp = rasc.avatarTemp || '';
    let nomeTemp = rasc.nomeTemp || '';
    let senhaPixEntrada = rasc.senhaPixEntrada || '';
    let corSel = rasc.corSel || BI.CORES[0];
    let quizResp = Array.isArray(rasc.quizResp) && rasc.quizResp.length === 4 ? rasc.quizResp : [null, null, null, null];
    let quizConcluido = Boolean(rasc.quizConcluido);
    let quizPasso = 0; // 0..3 = perguntas, 4 = resultado
    let quizModalAberto = !meuToken && !quizConcluido;
    let processandoFoto = false;

    const QUIZ_PERGUNTAS = [
      {
        perg: 'Você caiu em um terreno caro e sobraria pouco dinheiro no caixa. O que faz?',
        opcoes: [
          { txt: '🛡️ Guardo o dinheiro — segurança primeiro', pts: -1 },
          { txt: '⚖️ Só compro se ajudar a fechar um grupo de cor', pts: 0 },
          { txt: '🔥 Compro na hora! Quem não arrisca não vence', pts: 1 },
        ],
      },
      {
        perg: 'Qual é o seu estilo favorito para vencer no Banco Tchê?',
        opcoes: [
          { txt: '🛡️ Manter reserva alta para nunca quebrar no aluguel', pts: -1 },
          { txt: '⚖️ Equilibrar compras e caixa até surgir boa troca', pts: 0 },
          { txt: '🔥 Comprar quase tudo e erguer hotéis bem cedo', pts: 1 },
        ],
      },
      {
        perg: 'Um adversário recusou uma propriedade e ela foi a leilão. Como você reage?',
        opcoes: [
          { txt: '🛡️ Só dou lance se estiver bem abaixo do preço', pts: -1 },
          { txt: '⚖️ Pago o preço justo, sem exagerar', pts: 0 },
          { txt: '🔥 Cubro o lance só para bloquear o adversário!', pts: 1 },
        ],
      },
      {
        perg: 'Uma carta de Notícias te deu um bônus de $ 2.000. O que faz?',
        opcoes: [
          { txt: '🛡️ Guardo tudo como fundo de emergência', pts: -1 },
          { txt: '⚖️ Guardo metade e invisto metade em casas', pts: 0 },
          { txt: '🔥 Invisto tudo imediatamente em construções!', pts: 1 },
        ],
      },
    ];

    function calcularPerfilQuiz() {
      const respondidas = quizResp.filter((v) => v !== null);
      if (!respondidas.length) return null;
      const soma = respondidas.reduce((a, b) => a + b, 0);
      if (soma <= -2) return { id: 'conservador', label: '🛡️ Conservador', desc: 'Prioriza caixa forte, reserva alta e compras seguras.' };
      if (soma >= 2) return { id: 'agressivo', label: '🔥 Agressivo', desc: 'Vai pra cima, fecha monopólios rápido e constrói cedo.' };
      return { id: 'equilibrado', label: '⚖️ Equilibrado', desc: 'Balanceia risco, oportunidades e reserva de segurança.' };
    }

    function salvarRascunho() {
      try {
        sessionStorage.setItem(STORAGE_RASCUNHO, JSON.stringify({ nomeTemp, corSel, avatarTemp, senhaPixEntrada, fotoTemp, quizResp, quizConcluido }));
      } catch {}
    }
    function limparRascunho() {
      try { sessionStorage.removeItem(STORAGE_RASCUNHO); } catch {}
    }
    let pixAuthModo = 'selfie';
    let pixSelfieTemp = '';
    let pixParaTemp = 'banco';
    let pixValorTemp = '';
    let pixMotivoTemp = '';
    let ultimoPix = null;
    let cartaSorteadaIdx = null;
    let modalCartaIdx = null;
    let enviando = false;
    let renderPendente = false;
    let editandoPerfil = false; // abre ao tocar na foto
    let pagtoCasa = null; // casa cuja tela de pagamento está aberta
    let ultimaCompra = null; // recibo da última compra feita neste celular
    let invFiltro = 'tudo'; // aba Bens: tudo | imoveis | empresas | cartas
    // Vistoria do tabuleiro (foto + correção votada)
    let vistAvisada = ''; // id do convite que já fez o celular vibrar
    let vistOculta = ''; // etapa que o jogador escolheu "ver depois"
    let vistMarc = { chave: '', posicoes: {}, construcoes: {} }; // marcações em andamento
    // Carta de Notícias sorteada pelo sistema (mostra uma vez por carta)
    let noticiaVista = Number(sessionStorage.getItem('bi_noticia_vista') || 0);
    // Tabuleiro novo pela foto
    let tnAvisado = '';
    let tnOculta = '';
    let tnCantos = { chave: '', pontos: [] }; // cantos tocados (0..1), o 1º é o Início
    let tnFotoLocal = { chave: '', url: '' }; // a própria foto, para não baixar de novo

    const app = document.getElementById('app');
    const tabs = document.getElementById('tabs');

    app.addEventListener('focusout', () => {
      if (!renderPendente) return;
      setTimeout(() => {
        if (renderPendente && !BI.estaEditando(app)) {
          renderPendente = false;
          render(true);
        }
      }, 250);
    });

    tabs.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-tab]');
      if (!btn) return;
      aba = btn.dataset.tab;
      tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('ativo', b.dataset.tab === aba));
      render(true);
    });

    async function enviar(corpo) {
      if (enviando) return;
      enviando = true;
      try {
        return await BI.acao({ ...corpo, token: meuToken });
      } finally {
        enviando = false;
      }
    }

    function eu() {
      return estado?.jogadores?.find((p) => p.id === meuId) || null;
    }

    function gradeAvataresHTML(selecionadoId) {
      const lista = estado?.avatares || [];
      if (!lista.length) return '';
      const sel = lista.find((av) => av.id === selecionadoId);
      return `
        <div class="avatares-grid" id="boxAvatares">
          ${lista.map((av) => `
            <button type="button" class="av-item ${selecionadoId === av.id ? 'sel' : ''}" data-avatar="${BI.esc(av.id)}">
              <img src="${BI.esc(av.img)}" alt="${BI.esc(av.profissao)}" loading="lazy">
              <span class="av-prof">${BI.esc(av.profissao)}</span>
              <span class="av-pers">${BI.esc(av.personalidade)}</span>
            </button>
          `).join('')}
        </div>
        ${sel ? `
          <div class="av-ficha">
            <div class="av-ficha-topo">
              <img src="${BI.esc(sel.img)}" alt="${BI.esc(sel.nome)}">
              <div>
                <strong>${BI.esc(sel.nome)}</strong> · <span class="tag">${BI.esc(sel.profissao)}</span>
                <div class="mut">Personalidade: ${BI.esc(sel.personalidade)}</div>
              </div>
            </div>
            <div><strong>Vestimenta:</strong> ${BI.esc(sel.vestimenta)}</div>
            <div style="margin-top:4px"><strong>História:</strong> ${BI.esc(sel.historia)}</div>
            <div class="av-frase">${BI.esc(sel.frase)}</div>
          </div>
        ` : ''}
      `;
    }

    function renderQuizModalHTML() {
      if (!quizModalAberto) return '';
      const total = QUIZ_PERGUNTAS.length;
      if (quizPasso < total) {
        const q = QUIZ_PERGUNTAS[quizPasso];
        const pct = Math.round(((quizPasso + 1) / total) * 100);
        return `
          <div class="quiz-modal">
            <div class="quiz-card">
              <div class="row" style="justify-content:space-between">
                <span class="tag vez">🧠 Perfil de Investidor</span>
                <span class="mut">Pergunta ${quizPasso + 1} de ${total}</span>
              </div>
              <div class="quiz-prog"><div style="width:${pct}%"></div></div>
              <div class="quiz-perg">${BI.esc(q.perg)}</div>
              <div class="quiz-opcoes">
                ${q.opcoes.map((op) => `<button type="button" data-qopt="${op.pts}" class="${quizResp[quizPasso] === op.pts ? 'sel' : ''}">${BI.esc(op.txt)}</button>`).join('')}
              </div>
              <div class="row" style="margin-top:14px;justify-content:space-between">
                ${quizPasso > 0 ? '<button type="button" id="btnQuizVoltar" class="sec peq">⬅️ Voltar</button>' : '<span></span>'}
                <button type="button" id="btnQuizPular" class="sec peq">Pular teste</button>
              </div>
            </div>
          </div>
        `;
      }
      const res = calcularPerfilQuiz() || { id: 'equilibrado', label: '⚖️ Equilibrado', desc: 'Balanceia risco, oportunidades e reserva.' };
      return `
        <div class="quiz-modal">
          <div class="quiz-card">
            <div style="text-align:center">
              <span class="tag vez">🧠 Resultado do seu Perfil</span>
            </div>
            <div class="quiz-res">
              <div class="quiz-badge">${BI.esc(res.label)}</div>
              <p class="mut" style="margin:0;color:var(--txt)">${BI.esc(res.desc)}</p>
            </div>
            <p class="mut" style="text-align:center;margin:0 0 12px">O Consultor IA do jogo já vai dar dicas personalizadas para o seu estilo!</p>
            <button type="button" id="btnQuizConcluir" class="ok" style="width:100%">Continuar para o cadastro ➡️</button>
            <button type="button" id="btnQuizRefazerModal" class="sec peq" style="width:100%;margin-top:8px">Refazer perguntas</button>
          </div>
        </div>
      `;
    }

    function renderEntrada() {
      tabs.classList.add('esconder');
      const usadas = (estado?.jogadores || []).map((p) => p.cor);
      if (usadas.includes(corSel)) corSel = BI.CORES.find((c) => !usadas.includes(c)) || BI.CORES[0];
      const perfilQuiz = calcularPerfilQuiz();

      app.innerHTML = `
        ${estado?.podio ? `<div class="card destaque">${BI.podioHTML(estado.podio, { destaque: meuId })}<p class="mut" style="margin:8px 0 0">A partida terminou e foi apagada. Para jogar de novo, entre abaixo.</p></div>` : ''}
        <div class="card">
          <h1>💰 Banco Tchê</h1>
          <p class="mut">${BI.esc(estado?.edicao?.nome || '')} · Cód. ${BI.esc(estado?.edicao?.codigoBarras || estado?.edicao?.codigo || '')}</p>
          <div class="quiz-resumo-bar">
            <span>Perfil investidor: <strong>${perfilQuiz ? BI.esc(perfilQuiz.label) : 'Automático (IA aprende jogando)'}</strong></span>
            <button type="button" id="btnAbrirQuiz" class="sec peq" style="flex:none">${perfilQuiz ? 'Refazer' : 'Fazer teste'}</button>
          </div>
          <label>Seu nome</label>
          <input id="inNome" maxlength="20" placeholder="Ex: João" autocomplete="off" value="${BI.esc(nomeTemp)}">
          <label>Cor do seu peão</label>
          <div class="cores" id="boxCores">
            ${BI.CORES.map((c) => `<button type="button" data-cor="${c}" style="background:${c}" class="${c === corSel ? 'sel' : ''}" ${usadas.includes(c) ? 'disabled' : ''}></button>`).join('')}
          </div>
          <label>Escolha um personagem (se não quiser usar foto)</label>
          ${gradeAvataresHTML(fotoTemp ? '' : avatarTemp)}
          <label>Ou use sua própria foto</label>
          <div class="row" style="margin-top:4px">
            <label class="btn sec" style="margin:0;cursor:pointer;flex:1">
              🤳 Tirar Selfie
              <input id="inFotoCam" type="file" accept="image/*" capture="user" style="display:none">
            </label>
            <label class="btn sec" style="margin:0;cursor:pointer;flex:1">
              🖼️ Galeria
              <input id="inFotoGal" type="file" accept="image/*" style="display:none">
            </label>
          </div>
          ${fotoTemp ? `
            <div class="row" style="margin-top:8px;justify-content:center">
              <img src="${fotoTemp}" class="avatar g" style="border-color:${corSel}">
              <div>
                <div class="pos" style="font-weight:700">✅ Foto pronta!</div>
                <button type="button" id="btnLimparFoto" class="sec peq" style="margin-top:4px">Remover foto</button>
              </div>
            </div>
          ` : ''}
          <label>Senha PIX (4 a 6 números — opcional, ou use Selfie na hora)</label>
          <input id="inSenhaPix" type="password" inputmode="numeric" maxlength="6" placeholder="Ex: 1234" value="${BI.esc(senhaPixEntrada)}">
          <div style="margin-top:14px">
            <button id="btnEntrar" class="ok" style="width:100%">Entrar na partida</button>
          </div>
        </div>
        <div class="card">
          <div class="row">
            <a class="btn sec" href="/">🏠 Início (escolher outro papel)</a>
          </div>
        </div>
        ${renderQuizModalHTML()}
      `;

      const inNomeEl = document.getElementById('inNome');
      inNomeEl.oninput = () => { nomeTemp = inNomeEl.value; salvarRascunho(); };
      const inSenhaEl = document.getElementById('inSenhaPix');
      inSenhaEl.oninput = () => { senhaPixEntrada = inSenhaEl.value; salvarRascunho(); };

      document.getElementById('boxCores').onclick = (e) => {
        const b = e.target.closest('button[data-cor]');
        if (!b || b.disabled) return;
        corSel = b.dataset.cor;
        salvarRascunho();
        document.querySelectorAll('#boxCores button').forEach((x) => x.classList.toggle('sel', x.dataset.cor === corSel));
      };

      const boxAv = document.getElementById('boxAvatares');
      if (boxAv) {
        boxAv.onclick = (e) => {
          const b = e.target.closest('button[data-avatar]');
          if (!b) return;
          avatarTemp = avatarTemp === b.dataset.avatar ? '' : b.dataset.avatar;
          fotoTemp = '';
          salvarRascunho();
          renderEntrada();
        };
      }

      const carregarFotoEntrada = async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        processandoFoto = true;
        BI.toast('Processando foto...');
        try {
          fotoTemp = await BI.comprimirFoto(f);
          avatarTemp = '';
          salvarRascunho();
          BI.toast('Foto pronta! Agora clique em Entrar na partida.');
        } catch (err) {
          BI.toast(err.message || 'Erro ao ler a foto.', true);
        } finally {
          processandoFoto = false;
          renderEntrada();
        }
      };
      document.getElementById('inFotoCam').onchange = carregarFotoEntrada;
      document.getElementById('inFotoGal').onchange = carregarFotoEntrada;
      const btnLimparFoto = document.getElementById('btnLimparFoto');
      if (btnLimparFoto) {
        btnLimparFoto.onclick = () => {
          fotoTemp = '';
          salvarRascunho();
          renderEntrada();
        };
      }

      const btnAbrirQuiz = document.getElementById('btnAbrirQuiz');
      if (btnAbrirQuiz) {
        btnAbrirQuiz.onclick = () => {
          quizPasso = 0;
          quizModalAberto = true;
          renderEntrada();
        };
      }
      document.querySelectorAll('[data-qopt]').forEach((b) => {
        b.onclick = () => {
          quizResp[quizPasso] = Number(b.dataset.qopt);
          quizPasso += 1;
          salvarRascunho();
          renderEntrada();
        };
      });
      const btnQuizVoltar = document.getElementById('btnQuizVoltar');
      if (btnQuizVoltar) {
        btnQuizVoltar.onclick = () => {
          quizPasso = Math.max(0, quizPasso - 1);
          renderEntrada();
        };
      }
      const btnQuizPular = document.getElementById('btnQuizPular');
      if (btnQuizPular) {
        btnQuizPular.onclick = () => {
          quizModalAberto = false;
          quizConcluido = true;
          salvarRascunho();
          renderEntrada();
        };
      }
      const btnQuizConcluir = document.getElementById('btnQuizConcluir');
      if (btnQuizConcluir) {
        btnQuizConcluir.onclick = () => {
          quizModalAberto = false;
          quizConcluido = true;
          salvarRascunho();
          renderEntrada();
        };
      }
      const btnQuizRefazerModal = document.getElementById('btnQuizRefazerModal');
      if (btnQuizRefazerModal) {
        btnQuizRefazerModal.onclick = () => {
          quizResp = [null, null, null, null];
          quizPasso = 0;
          salvarRascunho();
          renderEntrada();
        };
      }

      document.getElementById('btnEntrar').onclick = async () => {
        if (enviando) return;
        const nome = inNomeEl.value.trim();
        if (!nome) return BI.toast('Digite seu nome.', true);
        const perfilQuiz = calcularPerfilQuiz();
        enviando = true;
        try {
          const r = await BI.acao({
            tipo: 'entrar',
            nome,
            cor: corSel,
            foto: fotoTemp || undefined,
            avatar: !fotoTemp && avatarTemp ? avatarTemp : undefined,
            senhaPix: inSenhaEl.value.trim() || undefined,
            perfil: perfilQuiz ? perfilQuiz.id : undefined,
            perfilModo: perfilQuiz ? 'manual' : 'auto',
          });
          meuToken = r.token;
          meuId = r.id;
          localStorage.setItem(STORAGE_TOKEN, meuToken);
          localStorage.setItem(STORAGE_ID, meuId);
          fotoTemp = '';
          avatarTemp = '';
          nomeTemp = '';
          senhaPixEntrada = '';
          quizResp = [null, null, null, null];
          quizConcluido = false;
          quizModalAberto = false;
          limparRascunho();
          BI.toast('Bem-vindo ao jogo!');
          render(true);
        } catch {} finally {
          enviando = false;
        }
      };
    }

    const NOMES_PERFIL = { conservador: '🛡️ Conservador', equilibrado: '⚖️ Equilibrado', agressivo: '🔥 Agressivo' };

    /** Foto do jogador com lápis: tocar abre a edição do perfil. */
    function fotoPerfilHTML(p) {
      return `<button type="button" class="foto-edit" id="btnEditarPerfil" title="Editar perfil" aria-label="Editar nome, foto e personagem">
        ${BI.avatarHTML(p, 'g')}<span class="lapis">✏️</span>
      </button>`;
    }

    /** Janela de edição: personagem, selfie ou galeria. Só aparece depois de tocar na foto. */
    function perfilModalHTML(p) {
      if (!editandoPerfil) return '';
      return `
        <div class="quiz-modal perfil-modal" id="perfilModal">
          <div class="quiz-card">
            <div class="row" style="justify-content:space-between;flex-wrap:nowrap">
              <h3 style="margin:0">✏️ Editar perfil</h3>
              <button type="button" id="btnFecharPerfil" class="sec peq" style="flex:none">✖</button>
            </div>
            <div style="text-align:center;margin:10px 0">${BI.avatarHTML(p, 'g')}</div>
            <label for="inPerfilNome">✍️ Seu nome</label>
            <div class="row" style="flex-wrap:nowrap">
              <input id="inPerfilNome" maxlength="20" autocomplete="off" value="${BI.esc(p.nome)}" style="flex:1;min-width:0">
              <button type="button" id="btnSalvarNome" class="ok" style="flex:none">Salvar</button>
            </div>
            <label>📸 Usar uma foto sua</label>
            <div class="row" style="margin-top:4px">
              <label class="btn sec" style="margin:0;cursor:pointer;flex:1">
                🤳 Tirar selfie
                <input id="inPerfilCam" type="file" accept="image/*" capture="user" style="display:none">
              </label>
              <label class="btn sec" style="margin:0;cursor:pointer;flex:1">
                🖼️ Galeria
                <input id="inPerfilGal" type="file" accept="image/*" style="display:none">
              </label>
            </div>
            <label style="margin-top:12px">🎭 Ou escolher um personagem</label>
            ${gradeAvataresHTML(p.fotoV > 0 ? '' : p.avatar)}
            <button type="button" id="btnPerfilPronto" class="ok" style="width:100%;margin-top:14px">✅ Pronto</button>
          </div>
        </div>
      `;
    }

    function ligarPerfil() {
      const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
      on('btnEditarPerfil', () => { editandoPerfil = true; render(true); });
      on('btnFecharPerfil', () => { editandoPerfil = false; render(true); });
      // Salva o nome (se mudou). Usado pelo botão Salvar, pelo Enter e ao tocar em Pronto.
      const salvarNome = async () => {
        const el = document.getElementById('inPerfilNome');
        const novo = el?.value.trim() || '';
        if (!el || novo === (eu()?.nome || '')) return true;
        if (!novo) { BI.toast('Digite um nome.', true); return false; }
        try {
          await enviar({ tipo: 'renomear', nome: novo });
          BI.toast(`Nome alterado para ${novo}!`);
          return true;
        } catch {
          return false;
        }
      };
      on('btnSalvarNome', async () => { if (await salvarNome()) render(true); });
      const inNome = document.getElementById('inPerfilNome');
      if (inNome) inNome.onkeydown = async (e) => { if (e.key === 'Enter') { e.preventDefault(); inNome.blur(); if (await salvarNome()) render(true); } };
      on('btnPerfilPronto', async () => { if (await salvarNome()) { editandoPerfil = false; render(true); } });
      const modal = document.getElementById('perfilModal');
      if (!modal) return;
      modal.onclick = (e) => { if (e.target === modal) { editandoPerfil = false; render(true); } };
      const boxAv = document.getElementById('boxAvatares');
      if (boxAv) {
        boxAv.onclick = (e) => {
          const b = e.target.closest('button[data-avatar]');
          if (!b) return;
          enviar({ tipo: 'avatar', avatar: b.dataset.avatar }).then(() => BI.toast('Personagem atualizado!')).catch(() => {});
        };
      }
      const trocarFoto = async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        processandoFoto = true;
        BI.toast('Enviando foto...');
        try {
          const foto = await BI.comprimirFoto(f);
          await enviar({ tipo: 'foto', foto });
          BI.toast('Foto atualizada!');
        } catch (err) {
          BI.toast(err.message || 'Erro ao enviar foto.', true);
        } finally {
          processandoFoto = false;
          render(true);
        }
      };
      document.getElementById('inPerfilCam').onchange = trocarFoto;
      document.getElementById('inPerfilGal').onchange = trocarFoto;
    }

    function renderLobby(p) {
      tabs.classList.add('esconder');
      const r = estado.regras;
      const n = estado.jogadores.length;
      app.innerHTML = `
        <div class="card destaque">
          <div class="topo">
            ${fotoPerfilHTML(p)}
            <div style="flex:1">
              <h2 style="margin:0">${BI.esc(p.nome)}</h2>
              <span class="tag" style="background:var(--ok);color:#052e16;font-weight:700">✅ Inscrito na partida</span>
              <div class="mut" style="margin-top:4px">Perfil investidor: <strong>${BI.esc(NOMES_PERFIL[p.perfilAtual || p.perfil] || p.perfilAtual || p.perfil)}</strong></div>
              <div class="mut" style="font-size:.78rem">Toque na sua foto para mudar nome, foto ou personagem.</div>
            </div>
          </div>
          <div class="espera">
            <span class="ampulheta">⏳</span>
            <div><strong>Esperando o banqueiro começar</strong><div class="mut">Quando a partida iniciar, esta tela vira a sua carteira.</div></div>
          </div>
        </div>
        <div class="card">
          <h3>👥 Na sala (${n})</h3>
          <div class="sala-chips">
            ${estado.jogadores.map((j) => `<span class="sala-chip ${j.id === p.id ? 'eu' : ''}">${BI.avatarHTML(j, 'p')}${BI.esc(j.nome)}${j.id === p.id ? ' (você)' : ''}</span>`).join('')}
          </div>
        </div>
        <div class="card">
          <h3>📋 Regras combinadas</h3>
          ${BI.regrasHTML(r)}
        </div>
        <div class="card">
          <h3>🛒 Como comprar imóveis e empresas</h3>
          ${BI.comoComprarHTML()}
        </div>
        <div class="card">
          <button id="btnSairLobby" class="bad" style="width:100%">🚪 Sair da sala</button>
        </div>
        ${perfilModalHTML(p)}
      `;
      ligarPerfil();
      document.getElementById('btnSairLobby').onclick = async () => {
        if (!confirm('Deseja sair da sala antes da partida começar?')) return;
        try {
          await enviar({ tipo: 'sair' });
        } catch {}
        localStorage.removeItem(STORAGE_TOKEN);
        localStorage.removeItem(STORAGE_ID);
        meuToken = '';
        meuId = '';
        BI.toast('Você saiu da sala.');
        render(true);
      };
    }

    /* ---------------- Vistoria do tabuleiro ---------------- */

    /** "Push" dentro do app: vibra e toca um bipe quando o banqueiro pede a foto. */
    function avisarVistoria() {
      try { navigator.vibrate && navigator.vibrate([300, 120, 300, 120, 500]); } catch {}
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) {
          const ac = new Ctx();
          [0, 0.25].forEach((t) => {
            const o = ac.createOscillator();
            const g = ac.createGain();
            o.frequency.value = 880;
            g.gain.value = 0.15;
            o.connect(g).connect(ac.destination);
            o.start(ac.currentTime + t);
            o.stop(ac.currentTime + t + 0.15);
          });
        }
      } catch {}
    }

    const ROTULO_PREDIOS = ['Sem construções', '1 casa', '2 casas', '3 casas', '4 casas', 'Hotel'];

    function etapaVistoria(v) {
      return `${v.id}:${v.fase}:${v.fotoV}`;
    }

    /** Devolve { topo, modal } da vistoria para este jogador. */
    function vistoriaHTML(p) {
      const v = estado.vistoria;
      if (!v || estado.fase !== 'jogando') return { topo: '', modal: '' };
      const souFotografo = v.jogadorId === p.id;
      const quem = estado.jogadores.find((j) => j.id === v.jogadorId)?.nome || '?';
      const oculta = vistOculta === etapaVistoria(v);
      const precisaVotar = v.fase === 'votacao' && !p.falido && v.votos[p.id] !== true;
      const minhaEtapa = souFotografo && ['convite', 'foto', 'marcacao'].includes(v.fase);

      // Faixa no topo (sempre visível): o que está acontecendo
      let topo = `
        <div class="card vist-banner">
          <span style="font-size:1.5rem">📸</span>
          <div style="flex:1"><strong>${BI.esc(BI.textoVistoria(estado))}</strong></div>
          ${(minhaEtapa || precisaVotar) && oculta ? '<button type="button" id="btnVistReabrir" class="ok peq" style="flex:none">Abrir</button>' : ''}
        </div>`;

      if (oculta || !(minhaEtapa || precisaVotar)) return { topo, modal: '' };

      let corpo = '';
      if (v.fase === 'convite') {
        corpo = `
          <div class="vist-convite">
            <div class="grande-icone">📸</div>
            <h2 style="margin:6px 0">O banqueiro pediu sua ajuda!</h2>
            <p>Tire uma <strong>foto do tabuleiro físico</strong> para conferirmos se o jogo no app está igual ao da mesa.</p>
            <button type="button" id="btnVistAceitar" class="ok grande">Sim, vou fotografar</button>
            <button type="button" id="btnVistRecusar" class="sec" style="width:100%;margin-top:8px">Agora não posso</button>
          </div>`;
      } else if (v.fase === 'foto') {
        corpo = `
          <h2 style="margin-top:0">📷 Foto do tabuleiro</h2>
          <ol class="mut" style="padding-left:18px;margin:6px 0 12px">
            <li>Fique em pé e fotografe <strong>de cima</strong>, com o tabuleiro inteiro na foto.</li>
            <li>Boa luz e sem reflexo: os nomes das ruas precisam aparecer.</li>
            <li>Não mexa nos peões antes da foto.</li>
          </ol>
          <p class="mut" style="margin:-4px 0 12px">🤖 O servidor acha sozinho cada peão pela <strong>cor escolhida no app</strong>, então ela precisa ser a mesma do peão de verdade.</p>
          <label class="btn ok grande" style="display:block;text-align:center;cursor:pointer;margin:0">
            📷 Tirar foto do tabuleiro
            <input id="inVistFoto" type="file" accept="image/*" capture="environment" style="display:none">
          </label>
          <label class="btn sec" style="display:block;text-align:center;cursor:pointer;margin-top:8px">
            🖼️ Escolher da galeria
            <input id="inVistGaleria" type="file" accept="image/*" style="display:none">
          </label>`;
      } else if (v.fase === 'marcacao') {
        const chave = `${v.id}:${v.fotoV}`;
        if (vistMarc.chave !== chave) vistMarc = { chave, posicoes: {}, construcoes: {}, preenchido: false };
        const vivos = estado.jogadores.filter((j) => !j.falido);
        // O que o servidor detectou na foto já vem marcado (quem fotografou só confere)
        const det = v.ocr?.deteccao;
        if (det?.ok && !vistMarc.preenchido) {
          for (const j of vivos) {
            const d = det.posicoes?.[j.id];
            if (d?.achou && vistMarc.posicoes[j.id] == null) vistMarc.posicoes[j.id] = d.casa;
          }
          vistMarc.preenchido = true;
        }
        const opcoesCasas = (sel) => estado.edicao.casas.map((c, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${i} · ${BI.esc(c.nome)}</option>`).join('');
        const linhasPeoes = vivos.map((j) => {
          const sel = vistMarc.posicoes[j.id] ?? j.posicao;
          const robo = det?.ok && det.posicoes?.[j.id]?.achou && det.posicoes[j.id].casa === sel ? ' <span title="Detectado na foto">🤖</span>' : '';
          return `<div class="vist-linha ${sel !== j.posicao ? 'mudou' : ''}">${BI.avatarHTML(j, 'p')}<span class="vist-nome">${BI.esc(j.nome)}${robo}</span><select data-vist-pos="${j.id}">${opcoesCasas(sel)}</select></div>`;
        }).join('');
        const imoveis = Object.entries(estado.props)
          .map(([i, pr]) => ({ i: Number(i), pr, c: estado.edicao.casas[i] }))
          .filter((x) => x.c.tipo === 'propriedade' && x.pr.dono);
        const linhasPredios = imoveis.map(({ i, pr, c }) => {
          const sel = vistMarc.construcoes[i] ?? pr.casas;
          return `<div class="vist-linha ${sel !== pr.casas ? 'mudou' : ''}" style="border-left:4px solid ${BI.corGrupo(estado, c.grupo)};padding-left:6px"><span class="vist-nome">${BI.esc(c.nome)}</span><select data-vist-predio="${i}" ${pr.hipotecada ? 'disabled' : ''}>${ROTULO_PREDIOS.map((r, n) => `<option value="${n}" ${n === sel ? 'selected' : ''}>${r}</option>`).join('')}</select></div>`;
        }).join('');
        const nMud = vivos.filter((j) => (vistMarc.posicoes[j.id] ?? j.posicao) !== j.posicao).length
          + imoveis.filter(({ i, pr }) => (vistMarc.construcoes[i] ?? pr.casas) !== pr.casas).length;
        corpo = `
          <h2 style="margin-top:0">${v.ocr?.status === 'lendo' ? '🔎 Lendo a foto...' : '✏️ Confira o que está na mesa'}</h2>
          <a href="${BI.urlFotoVistoria(v)}" target="_blank"><img class="vist-foto" src="${BI.urlFotoVistoria(v)}" alt="Foto do tabuleiro" onerror="this.replaceWith(Object.assign(document.createElement('p'),{className:'mut',textContent:'Foto indisponível (o servidor reiniciou). Tire outra.'}))"></a>
          ${BI.ocrVistoriaHTML(v, estado)}
          ${v.recusas?.length ? `<p style="color:var(--warn)">⚠️ ${BI.esc(v.recusas[v.recusas.length - 1])} recusou a última proposta. Confira e envie de novo.</p>` : ''}
          <h3>♟️ Onde está cada peão</h3>
          ${linhasPeoes}
          ${imoveis.length ? `<h3>🏠 Casinhas e hotéis</h3>${linhasPredios}` : ''}
          <button type="button" id="btnVistPropor" class="ok grande" style="margin-top:12px" ${nMud ? '' : 'disabled'}>🗳️ Enviar para todos aprovarem${nMud ? ` (${nMud} mudança${nMud > 1 ? 's' : ''})` : ''}</button>
          ${nMud ? '' : '<p class="mut" style="text-align:center;margin:6px 0 0">Mude o que estiver diferente da foto. Se estiver tudo igual, avise o banqueiro.</p>'}
          <label class="btn sec" style="display:block;text-align:center;cursor:pointer;margin-top:8px">
            📷 Tirar outra foto
            <input id="inVistFoto" type="file" accept="image/*" capture="environment" style="display:none">
          </label>`;
      } else if (precisaVotar) {
        corpo = `
          <h2 style="margin-top:0">🗳️ Aprovar a correção?</h2>
          <p class="mut" style="margin-top:0">${v.proposta?.automatica ? `🤖 O servidor leu a foto de ${BI.esc(quem)} e achou estes peões em outra casa.` : `${BI.esc(quem)} fotografou o tabuleiro e propôs estas mudanças.`} Confira com a mesa: só vale se <strong>todos</strong> aprovarem.</p>
          ${BI.vistoriaStatusHTML(estado)}
          <div class="row" style="margin-top:10px;position:sticky;bottom:0;background:var(--card);padding:8px 0">
            <button type="button" id="btnVistAprovar" class="ok">✅ Aprovar</button>
            <button type="button" id="btnVistRecusarProposta" class="bad">❌ Recusar</button>
          </div>`;
      }
      const modal = `
        <div class="quiz-modal perfil-modal" id="vistModal">
          <div class="quiz-card">
            ${corpo}
            ${v.fase !== 'convite' ? '<button type="button" id="btnVistDepois" class="sec peq" style="width:100%;margin-top:10px">Ver depois</button>' : ''}
          </div>
        </div>`;
      return { topo, modal };
    }

    /* ---------- Reações na TV (palmas, vaia, raiva, dinheiro voando...) ---------- */
    let reacAberto = false;
    let reacVistaCel = null;
    let reacEnviando = false;

    /** Botão 😀 flutuante + painel. Fica fora do #app para não piscar a cada atualização. */
    function atualizarReacoes(p) {
      let fab = document.getElementById('reacFab');
      if (!fab) {
        fab = document.createElement('button');
        fab.id = 'reacFab';
        fab.type = 'button';
        fab.className = 'reac-fab';
        fab.title = 'Reagir na TV';
        fab.textContent = '😀';
        fab.onclick = () => { reacAberto = !reacAberto; desenharPainelReacoes(); };
        document.body.appendChild(fab);
      }
      const ligadas = estado.regras?.reacoes !== false; // o banqueiro pode desligar as reações
      fab.style.display = p && !p.falido && ligadas ? '' : 'none';
      if (!ligadas) reacAberto = false;
      desenharPainelReacoes();
      if (!ligadas) { reacVistaCel = (estado.reacoes || []).reduce((m, r) => Math.max(m, r.id), 0); return; }
      // Mostra (pequeno) as reações dos outros também no celular
      const lista = estado.reacoes || [];
      const ultima = lista.reduce((m, r) => Math.max(m, r.id), 0);
      if (reacVistaCel === null) reacVistaCel = ultima;
      const agora = estado.agora || Date.now(); // relógio do servidor
      lista.filter((x) => x.id > reacVistaCel && x.jogadorId !== p?.id && agora - x.em < 30000).forEach((r, k) => {
        const nome = estado.jogadores.find((j) => j.id === r.jogadorId)?.nome || '';
        setTimeout(() => BI.animarReacao(r.reacao, nome, { som: false }), k * 600);
      });
      reacVistaCel = Math.max(reacVistaCel, ultima);
    }

    function desenharPainelReacoes() {
      let painel = document.getElementById('reacPainel');
      if (!reacAberto) { if (painel) painel.remove(); return; }
      if (painel) return;
      painel = document.createElement('div');
      painel.id = 'reacPainel';
      painel.className = 'reac-painel';
      painel.innerHTML = `<div class="reac-titulo">Reaja na TV 📺</div>${Object.entries(BI.REACOES).map(([k, r]) => `<button type="button" data-reagir="${k}">${r.e}<small>${BI.esc(r.nome)}</small></button>`).join('')}`;
      document.body.appendChild(painel);
      painel.querySelectorAll('[data-reagir]').forEach((b) => {
        b.onclick = async () => {
          if (reacEnviando) return;
          reacEnviando = true;
          const tipo = b.dataset.reagir;
          try {
            await BI.acao({ tipo: 'reagir', reacao: tipo, token: meuToken });
            BI.animarReacao(tipo, 'Você', { som: false });
            try { navigator.vibrate && navigator.vibrate(40); } catch {}
          } catch { /* o toast de erro já aparece */ }
          reacEnviando = false;
        };
      });
    }

    /* ---------- Tabuleiro novo pela foto (só para quem o banqueiro escolheu) ---------- */
    function tabNovoHTML(p) {
      const t = estado.novoTabuleiro;
      if (!t || t.jogadorId !== p.id) return '';
      const etapa = `${t.id}:${t.fase}:${t.fotoV}`;
      if (tnOculta === etapa) {
        return `<div class="card vist-banner"><span style="font-size:1.5rem">🗺️</span><div style="flex:1"><strong>Tabuleiro novo: o banqueiro precisa da sua foto</strong></div><button type="button" id="btnTnReabrir" class="ok peq" style="flex:none">Abrir</button></div>`;
      }
      const chave = `${t.id}-${t.fotoV}`;
      const fotoInputs = (rotulo) => `
        <label class="btn ok grande" style="display:block;text-align:center;cursor:pointer;margin:0">
          ${rotulo}
          <input id="inTnFoto" type="file" accept="image/*" capture="environment" style="display:none">
        </label>
        <label class="btn sec" style="display:block;text-align:center;cursor:pointer;margin-top:8px">
          🖼️ Escolher da galeria
          <input id="inTnGaleria" type="file" accept="image/*" style="display:none">
        </label>`;
      let corpo = '';
      if (t.fase === 'convite') {
        corpo = `
          <div class="vist-convite">
            <div class="grande-icone">🗺️</div>
            <h2 style="margin:6px 0">Tabuleiro novo!</h2>
            <p>O banqueiro quer cadastrar um <strong>tabuleiro novo</strong>. Tire uma foto dele inteiro e o servidor monta as cartas de cada casa.</p>
            <button type="button" id="btnTnAceitar" class="ok grande">Sim, vou fotografar</button>
            <button type="button" id="btnTnRecusar" class="sec" style="width:100%;margin-top:8px">Agora não posso</button>
          </div>`;
      } else if (t.fase === 'foto') {
        corpo = `
          <h2 style="margin-top:0">📷 Foto do tabuleiro novo</h2>
          <ol class="mut" style="padding-left:18px;margin:6px 0 12px">
            <li>Tabuleiro <strong>vazio</strong> (sem peões nem casinhas) e <strong>inteiro</strong> na foto.</li>
            <li>Fotografe bem <strong>de cima</strong>, com boa luz e sem reflexo.</li>
            <li>Os nomes e preços das casas precisam ficar legíveis.</li>
          </ol>
          ${fotoInputs('📷 Tirar foto do tabuleiro')}`;
      } else if (t.fase === 'cantos') {
        if (tnCantos.chave !== chave) tnCantos = { chave, pontos: [] };
        const src = tnFotoLocal.chave === chave ? tnFotoLocal.url : `/api/tabnovo/foto?v=${chave}`;
        const n = tnCantos.pontos.length;
        const dica = n === 0 ? 'Toque no canto do <strong>INÍCIO</strong>' : n < 4 ? `Agora toque em outro canto (${n + 1} de 4)` : 'Pronto! Confira os 4 pontos.';
        corpo = `
          <h2 style="margin-top:0">👆 Marque os 4 cantos</h2>
          <p class="mut" style="margin-top:0">Assim o servidor sabe onde fica cada casa. Toque bem na ponta de cada canto do tabuleiro, começando pelo canto do Início.</p>
          <p style="font-weight:700;text-align:center;margin:6px 0">${dica}</p>
          <div class="tn-foto" id="tnFoto">
            <img src="${src}" alt="Foto do tabuleiro novo" draggable="false">
            ${tnCantos.pontos.map(([x, y], k) => `<span class="tn-ponto ${k === 0 ? 'inicio' : ''}" style="left:${x * 100}%;top:${y * 100}%">${k === 0 ? '🏁' : k + 1}</span>`).join('')}
          </div>
          <div class="row" style="margin-top:10px">
            <button type="button" id="btnTnDesfazer" class="sec" ${n ? '' : 'disabled'}>↩️ Desfazer</button>
            <button type="button" id="btnTnLer" class="ok" ${n === 4 ? '' : 'disabled'}>🔎 Ler o tabuleiro</button>
          </div>
          <label class="btn sec" style="display:block;text-align:center;cursor:pointer;margin-top:8px">
            📷 Tirar outra foto
            <input id="inTnFoto" type="file" accept="image/*" capture="environment" style="display:none">
          </label>`;
      } else if (t.fase === 'lendo') {
        corpo = `
          <div class="vist-convite">
            <div class="grande-icone espera">⏳</div>
            <h2 style="margin:6px 0">Lendo as casas...</h2>
            <p class="mut">O servidor está lendo o nome, o preço e a cor de cada casa. Leva uns 20 segundos.</p>
          </div>`;
      } else if (t.fase === 'erro') {
        corpo = `
          <h2 style="margin-top:0">⚠️ Não deu certo</h2>
          <p>${BI.esc(t.mensagem)}</p>
          <button type="button" id="btnTnRemarcar" class="sec" style="width:100%;margin-bottom:8px">👆 Marcar os cantos de novo</button>
          ${fotoInputs('📷 Tirar outra foto')}`;
      } else if (t.fase === 'pronto') {
        corpo = `
          <div class="vist-convite">
            <div class="grande-icone">✅</div>
            <h2 style="margin:6px 0">Tabuleiro lido!</h2>
            <p>${BI.esc(t.mensagem)}</p>
            <p class="mut">Agora o banqueiro confere e salva. Obrigado!</p>
          </div>`;
      }
      return `
        <div class="quiz-modal perfil-modal" id="tnModal">
          <div class="quiz-card">
            ${corpo}
            ${t.fase !== 'convite' ? '<button type="button" id="btnTnDepois" class="sec peq" style="width:100%;margin-top:10px">Fechar</button>' : ''}
          </div>
        </div>`;
    }

    function ligarTabNovo() {
      const t = estado.novoTabuleiro;
      if (!t) return;
      const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
      const etapa = `${t.id}:${t.fase}:${t.fotoV}`;
      on('btnTnReabrir', () => { tnOculta = ''; render(true); });
      on('btnTnDepois', () => { tnOculta = etapa; render(true); });
      on('btnTnAceitar', () => enviar({ tipo: 'tabNovoResponder', aceitar: true }).catch(() => {}));
      on('btnTnRecusar', () => enviar({ tipo: 'tabNovoResponder', aceitar: false }).catch(() => {}));
      on('btnTnRemarcar', () => { tnCantos = { chave: '', pontos: [] }; enviar({ tipo: 'tabNovoFotoMesma' }).catch(() => {}); });
      const enviarFoto = async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        processandoFoto = true;
        BI.toast('Preparando a foto do tabuleiro...');
        try {
          let foto = await BI.comprimirFoto(f, 2200, { inteira: true, qualidade: 0.88 });
          if (foto.length > 3.8 * 1024 * 1024) foto = await BI.comprimirFoto(f, 1800, { inteira: true, qualidade: 0.8 });
          const r = await enviar({ tipo: 'tabNovoFoto', foto });
          tnFotoLocal = { chave: `${r.tabId}-${r.fotoV}`, url: foto };
          BI.toast('Foto enviada! Agora marque os 4 cantos.');
        } catch (err) {
          BI.toast(err.message || 'Erro ao enviar a foto.', true);
        } finally {
          processandoFoto = false;
          render(true);
        }
      };
      ['inTnFoto', 'inTnGaleria'].forEach((id) => { const el = document.getElementById(id); if (el) el.onchange = enviarFoto; });
      const area = document.getElementById('tnFoto');
      if (area) {
        area.onclick = (ev) => {
          if (tnCantos.pontos.length >= 4) return;
          const img = area.querySelector('img');
          const r = img.getBoundingClientRect();
          const x = (ev.clientX - r.left) / r.width;
          const y = (ev.clientY - r.top) / r.height;
          if (x < 0 || y < 0 || x > 1 || y > 1) return;
          tnCantos.pontos.push([x, y]);
          try { navigator.vibrate && navigator.vibrate(30); } catch {}
          render(true);
        };
      }
      on('btnTnDesfazer', () => { tnCantos.pontos.pop(); render(true); });
      on('btnTnLer', () => {
        enviar({ tipo: 'tabNovoCantos', cantos: tnCantos.pontos })
          .then(() => BI.toast('Lendo o tabuleiro...'))
          .catch(() => {});
      });
    }

    /** Coloca o pedido de tabuleiro novo por cima de qualquer tela (sala ou partida). */
    function anexarTabNovo(p) {
      const t = estado.novoTabuleiro;
      if (t && t.fase === 'convite' && t.jogadorId === p.id && tnAvisado !== t.id) {
        tnAvisado = t.id;
        avisarVistoria();
      }
      const html = tabNovoHTML(p);
      if (!html) return;
      app.insertAdjacentHTML('beforeend', html);
      ligarTabNovo();
    }

    function ligarVistoria() {
      const v = estado.vistoria;
      if (!v) return;
      const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
      on('btnVistReabrir', () => { vistOculta = ''; render(true); });
      on('btnVistDepois', () => { vistOculta = etapaVistoria(v); render(true); });
      on('btnVistAceitar', () => enviar({ tipo: 'vistoriaResponder', aceitar: true }).catch(() => {}));
      on('btnVistRecusar', () => enviar({ tipo: 'vistoriaResponder', aceitar: false }).catch(() => {}));
      on('btnVistAprovar', () => enviar({ tipo: 'vistoriaVotar', aprovar: true }).then(() => BI.toast('Voto registrado: aprovado!')).catch(() => {}));
      on('btnVistRecusarProposta', () => {
        if (confirm('Recusar a correção? Quem fotografou vai poder ajustar e enviar de novo.')) enviar({ tipo: 'vistoriaVotar', aprovar: false }).catch(() => {});
      });
      const enviarFoto = async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        processandoFoto = true;
        BI.toast('Preparando a foto do tabuleiro...');
        try {
          // Foto inteira e grande: os nomes das casas precisam ficar legíveis para o OCR
          let foto = await BI.comprimirFoto(f, 2200, { inteira: true, qualidade: 0.85 });
          if (foto.length > 3.8 * 1024 * 1024) foto = await BI.comprimirFoto(f, 1700, { inteira: true, qualidade: 0.8 });
          await enviar({ tipo: 'vistoriaFoto', foto });
          BI.toast('Foto enviada! O OCR está lendo o tabuleiro.');
        } catch (err) {
          BI.toast(err.message || 'Erro ao enviar a foto.', true);
        } finally {
          processandoFoto = false;
          render(true);
        }
      };
      ['inVistFoto', 'inVistGaleria'].forEach((id) => { const el = document.getElementById(id); if (el) el.onchange = enviarFoto; });
      document.querySelectorAll('[data-vist-pos]').forEach((s) => {
        s.onchange = () => { vistMarc.posicoes[s.dataset.vistPos] = Number(s.value); s.blur(); render(true); };
      });
      document.querySelectorAll('[data-vist-predio]').forEach((s) => {
        s.onchange = () => { vistMarc.construcoes[s.dataset.vistPredio] = Number(s.value); s.blur(); render(true); };
      });
      on('btnVistPropor', () => {
        enviar({ tipo: 'vistoriaPropor', posicoes: vistMarc.posicoes, construcoes: vistMarc.construcoes })
          .then(() => BI.toast('Enviado! Agora todos precisam aprovar.'))
          .catch(() => {});
      });
    }

    function renderLogItem(l) {
      const linkComp = l.comp && (l.ids || []).includes(meuId) ? `<button type="button" class="pix-comp-link" data-comp="${BI.esc(l.comp)}">🤳 Ver selfie</button>` : '';
      return `<div class="${l.tipo}">${BI.esc(l.msg)}${linkComp}</div>`;
    }

    function renderCabecalho(p) {
      const c = estado.edicao.casas[p.posicao];
      const minhaVez = estado.fase === 'jogando' && estado.turno.jogadorId === p.id;
      const dividaTotal = p.dividas.reduce((a, d) => a + d.valor, 0);
      return `
        <div class="card ${minhaVez ? 'destaque' : ''}">
          <div class="topo">
            ${fotoPerfilHTML(p)}
            <div style="flex:1">
              <div class="row" style="justify-content:space-between">
                <h2>${BI.esc(p.nome)}</h2>
                ${minhaVez ? '<span class="tag vez">SUA VEZ</span>' : ''}
                ${p.preso ? '<span class="tag" style="background:#b91c1c">PRESO</span>' : ''}
                ${p.falido ? '<span class="tag" style="background:#52525b">FALIDO</span>' : ''}
              </div>
              <div class="saldo ${p.saldo <= 0 ? 'neg' : 'pos'}">${BI.fmt(p.saldo)}</div>
              <div class="mut">
                Patrimônio: ${BI.fmt(p.patrimonio)} · Casa ${p.posicao}: <strong>${BI.esc(c?.nome || '')}</strong>
                ${estado.props[p.posicao] ? ` <button type="button" class="sec peq" style="padding:2px 7px;font-size:.75rem;margin-left:4px" data-ver-carta="${p.posicao}">🃏 Carta</button>` : ''}
              </div>
              ${dividaTotal > 0 ? `<div class="neg" style="font-weight:700;margin-top:4px">⚠️ Dívida pendente: ${BI.fmt(dividaTotal)}</div>` : ''}
            </div>
          </div>
        </div>
      `;
    }

    function renderAbaVez(p) {
      const vezDe = estado.jogadores.find((j) => j.id === estado.turno.jogadorId);
      const minhaVez = estado.fase === 'jogando' && estado.turno.jogadorId === p.id;
      let html = '';

      if (estado.fase === 'encerrada') {
        const venc = estado.jogadores.find((j) => j.id === estado.vencedor);
        html += `<div class="card destaque"><h2>🏆 Partida encerrada!</h2><p>Vencedor: <strong>${BI.esc(venc?.nome || '—')}</strong> (${BI.fmt(venc?.patrimonio || 0)})</p></div>`;
      } else if (!minhaVez) {
        const decidindo = estado.pendente?.tipo === 'compra' ? estado.edicao.casas[estado.pendente.casa] : null;
        html += `<div class="card"><div class="topo">${BI.avatarHTML(vezDe)}<div><div class="mut">Rodada ${estado.rodada} · Jogando agora</div><strong>${BI.esc(vezDe?.nome || '—')}</strong>${decidindo ? `<div class="mut">🤔 Decidindo se compra <strong>${BI.esc(decidindo.nome)}</strong> (${BI.fmt(decidindo.preco)})</div>` : ''}</div></div></div>`;
      }

      if (ultimaCompra) {
        html += `
          <div class="card recibo">
            <div class="row" style="justify-content:space-between">
              <strong>🧾 Recibo de compra</strong>
              <span class="carimbo">PAGO</span>
            </div>
            <p style="margin:8px 0 4px">Você comprou <strong>${BI.esc(ultimaCompra.nome)}</strong> por <strong>${BI.fmt(ultimaCompra.valor)}</strong>.</p>
            <p class="mut" style="margin:0 0 8px">Saldo agora: ${BI.fmt(ultimaCompra.saldo)} · 🃏 Peça ao banqueiro o título de posse físico.</p>
            <button type="button" id="btnFecharRecibo" class="sec peq" style="width:100%">Ok, peguei o título</button>
          </div>
        `;
      }

      if (p.dividas.length) {
        html += `
          <div class="card" style="border:2px solid var(--bad)">
            <h3>⚠️ Você precisa quitar dívidas</h3>
            <p class="mut">Venda construções ou hipoteque propriedades na aba <strong>Bens</strong>, ou declare falência.</p>
            <button id="btnFalencia" class="bad" style="width:100%">Declarar falência</button>
          </div>
        `;
      }

      // Ofertas de negociação recebidas
      const minhasOfertas = estado.ofertas.filter((o) => o.para === p.id || o.de === p.id);
      for (const o of minhasOfertas) {
        const c = estado.edicao.casas[o.casa];
        const pr = estado.props[o.casa];
        const deJ = estado.jogadores.find((j) => j.id === o.de);
        const paraJ = estado.jogadores.find((j) => j.id === o.para);
        const souAlvo = o.para === p.id;
        html += `
          <div class="card destaque">
            <h3>🤝 Proposta de negociação ${pr?.hipotecada ? '<span class="tag" style="background:#b45309">HIPOTECADA</span>' : ''}</h3>
            <p>${BI.esc(deJ?.nome)} quer ${o.vendedor === o.de ? 'vender' : 'comprar'} <strong>${BI.esc(c?.nome)}</strong> ${o.vendedor === o.de ? 'para' : 'de'} ${BI.esc(paraJ?.nome)} por <strong>${BI.fmt(o.valor)}</strong>.</p>
            ${pr?.hipotecada ? `<p class="mut">Atenção: esta propriedade está hipotecada (resgate: ${BI.fmt(pr.custoResgate)}).</p>` : ''}
            <div class="row">
              ${souAlvo ? `<button class="ok" data-of-aceitar="${o.id}">Aceitar</button><button class="bad" data-of-recusar="${o.id}">Recusar</button>` : `<button class="sec" data-of-cancelar="${o.id}">Cancelar proposta</button>`}
            </div>
          </div>
        `;
      }

      if (minhaVez && !p.falido) {
        const pend = estado.pendente;
        if (pend && pend.tipo === 'compra') {
          const c = estado.edicao.casas[pend.casa];
          const rec = estado.recomendacao;
          const tipoBem = c.tipo === 'empresa' ? 'desta empresa' : 'deste imóvel';
          const depois = p.saldo - c.preco;
          const naoCompra = estado.regras.leilao ? '🔨 Não quero (vai a leilão)' : '🙅 Não quero comprar';
          if (pagtoCasa !== pend.casa) {
            // Etapa 1: a oferta (carta + dica do consultor)
            html += `
              <div class="card destaque">
                <h3>🏠 ${BI.esc(c.nome)} está à venda!</h3>
                <p class="mut" style="margin-top:0">Ninguém é dono ${tipoBem}. Quer comprar do Banco?</p>
                ${BI.cartaPropriedadeHTML(estado, pend.casa)}
                ${rec ? `
                  <div class="rec ${rec.acao}">
                    <strong>🤖 Consultor (${BI.esc(rec.perfil)}): ${rec.acao === 'comprar' ? 'RECOMENDA COMPRAR' : 'NÃO RECOMENDA COMPRAR'}</strong>
                    <ul>${rec.motivos.map((m) => `<li>${BI.esc(m)}</li>`).join('')}</ul>
                  </div>
                ` : ''}
                <button id="btnQueroComprar" class="ok grande" style="margin-top:10px">🛒 Quero comprar · ${BI.fmt(c.preco)}</button>
                <button id="btnRecusar" class="sec" style="width:100%;margin-top:8px">${naoCompra}</button>
              </div>
            `;
          } else {
            // Etapa 2: pagamento ao Banco (como uma maquininha)
            html += `
              <div class="card destaque">
                <h3>💳 Pagamento ao Banco</h3>
                <div class="pagto">
                  <div class="pagto-topo">🏦 Banco <span style="margin-left:auto;font-weight:400;color:#64748b;font-size:.85rem">débito na sua conta</span></div>
                  <div class="pagto-linha"><span>${c.tipo === 'empresa' ? '🏢 Empresa' : '🏠 Imóvel'}</span><strong>${BI.esc(c.nome)}</strong></div>
                  <div class="pagto-linha"><span>Seu saldo</span><span class="mais">${BI.fmt(p.saldo)}</span></div>
                  <div class="pagto-linha"><span>Preço</span><span class="menos">− ${BI.fmt(c.preco)}</span></div>
                  ${depois >= 0
                    ? `<div class="pagto-linha total"><span>Fica com</span><span>${BI.fmt(depois)}</span></div>`
                    : `<div class="pagto-linha total falta"><span>Faltam</span><span>${BI.fmt(-depois)}</span></div>`}
                </div>
                ${depois >= 0 ? `
                  <button id="btnComprar" class="ok grande">✅ Pagar <span style="white-space:nowrap">${BI.fmt(c.preco)}</span> e comprar</button>
                  ${depois < estado.regras.salario ? `<p class="mut" style="margin:8px 0 0;color:var(--warn)">⚠️ Vai sobrar pouco dinheiro. Cuidado com os aluguéis!</p>` : ''}
                ` : `
                  <p style="margin:0 0 8px">😬 Saldo insuficiente. Para conseguir o dinheiro, hipoteque um bem na aba <strong>🏠 Bens</strong> ou peça um PIX a alguém, e volte aqui.</p>
                `}
                <div class="row" style="margin-top:8px">
                  <button id="btnVoltarOferta" class="sec">⬅️ Voltar</button>
                  <button id="btnRecusar" class="sec">${naoCompra}</button>
                </div>
              </div>
            `;
          }
        } else if (pend && pend.tipo === 'sorte') {
          // Só acontece com o baralho vazio: aí vale a carta física tirada da caixa
          const cartas = estado.edicao.cartasSorte || [];
          const ctSel = cartaSorteadaIdx != null ? cartas[cartaSorteadaIdx] : null;
          html += `
            <div class="card destaque">
              <h3>🃏 ${BI.esc(estado.edicao.nomeCartas || 'Notícias')}</h3>
              ${ctSel ? `
                ${BI.cartaSorteHTML(ctSel, estado.edicao.nomeCartas)}
                <div class="row" style="margin-top:10px">
                  <button id="btnAplicarSorteada" class="ok">Aplicar esta carta ✅</button>
                  <button id="btnCancelarSorteada" class="sec">Escolher outra</button>
                </div>
              ` : `
                <button id="btnSortearCarta" class="warn" style="width:100%;margin-bottom:10px">🎴 Sortear carta do baralho (${cartas.length} cartas)</button>
                <details style="margin-bottom:8px">
                  <summary class="mut">Escolher carta física tirada da caixa (${cartas.length})</summary>
                  <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px;max-height:42vh;overflow:auto">
                    ${cartas.map((ct, idx) => `<button class="sec" style="text-align:left" data-carta="${idx}">${BI.iconeCarta(ct, estado.edicao.nomeCartas)} <strong>${BI.esc(ct.titulo || '')}</strong> — ${BI.esc(ct.texto)}${ct.valor ? ' ' + BI.fmt(ct.valor) : ''}</button>`).join('')}
                  </div>
                </details>
                <details>
                  <summary class="mut">Outra carta (digitar efeito)</summary>
                  <label>Efeito</label>
                  <select id="sEfeito">
                    <option value="receber">Receber do Banco</option>
                    <option value="pagar">Pagar ao Banco</option>
                    <option value="receberDeTodos">Receber de cada jogador</option>
                    <option value="pagarATodos">Pagar a cada jogador</option>
                    <option value="irInicio">Ir para o Início</option>
                    <option value="irPrisao">Ir para a Prisão</option>
                    <option value="cartaSaida">Guardar Saída Livre da Prisão</option>
                    <option value="avancarPara">Avançar até uma casa</option>
                    <option value="andar">Avançar / voltar casas</option>
                    <option value="nada">Sem efeito financeiro</option>
                  </select>
                  <div id="sBoxValor">
                    <label id="sLblValor">Valor</label>
                    <input id="sValor" type="number" value="500">
                  </div>
                  <div id="sBoxDestino" class="esconder">
                    <label>Casa de destino</label>
                    <select id="sDestino">${estado.edicao.casas.map((cs, idx) => `<option value="${idx}">${idx} - ${BI.esc(cs.nome)}</option>`).join('')}</select>
                  </div>
                  <label>Descrição (opcional)</label>
                  <input id="sTexto" placeholder="Ex: Prêmio especial">
                  <button id="btnSorteCustom" class="ok" style="width:100%;margin-top:8px">Aplicar carta</button>
                </details>
              `}
            </div>
          `;
        } else if (pend && pend.tipo === 'leilao') {
          html += `<div class="card destaque"><h3>🔨 Leilão em andamento</h3><p class="mut">O banqueiro registra o vencedor e o valor do lance.</p></div>`;
        } else {
          // Prisão
          if (p.preso && estado.turno.podeJogar) {
            html += `
              <div class="card">
                <h3>⛓️ Você está na Prisão (tentativa ${p.tentativasPrisao + 1} de 3)</h3>
                <div class="row">
                  <button id="btnFianca" class="warn" ${p.saldo < estado.regras.fianca ? 'disabled' : ''}>Pagar fiança (${BI.fmt(estado.regras.fianca)})</button>
                  ${p.cartasSaida > 0 ? `<button id="btnCartaSaida" class="ok">Usar Saída Livre (${p.cartasSaida})</button>` : ''}
                </div>
                <p class="mut" style="margin-top:8px">${estado.regras.dados === 'banqueiro' ? 'Ou jogue os dados físicos tentando tirar dupla — o banqueiro registra.' : 'Ou jogue os dados abaixo tentando tirar dupla:'}</p>
              </div>
            `;
          }
          // Dados
          if (estado.turno.podeJogar && estado.regras.dados === 'banqueiro') {
            html += `
              <div class="card destaque">
                <h3>🎲 Sua jogada</h3>
                <p>Jogue os dados físicos. <strong>O banqueiro vai informar quantas casas você anda.</strong></p>
                ${estado.turno.jogou ? `<p class="mut">Último movimento: ${BI.esc(BI.textoDados(estado.turno))} — você tirou dupla, jogue de novo!</p>` : ''}
              </div>
            `;
          } else if (estado.turno.podeJogar) {
            const modo = estado.regras.dados;
            html += `<div class="card destaque"><h3>🎲 Sua jogada</h3>`;
            if (modo !== 'digitados') {
              html += `<button id="btnRolarApp" class="ok" style="width:100%;margin-bottom:10px">🎲 Rolar dados no app</button>`;
            }
            if (modo !== 'app') {
              html += `
                <label>Dado 1 ${d1 ? `(${BI.DADOS_EMOJI[d1]} ${d1})` : ''}</label>
                <div class="dado-sel" id="selD1">${[1,2,3,4,5,6].map((n) => `<button type="button" data-d1="${n}" class="${d1===n?'sel':''}">${BI.DADOS_EMOJI[n]} ${n}</button>`).join('')}</div>
                <label>Dado 2 ${d2 ? `(${BI.DADOS_EMOJI[d2]} ${d2})` : ''}</label>
                <div class="dado-sel" id="selD2">${[1,2,3,4,5,6].map((n) => `<button type="button" data-d2="${n}" class="${d2===n?'sel':''}">${BI.DADOS_EMOJI[n]} ${n}</button>`).join('')}</div>
                <button id="btnConfirmarDados" class="ok" style="width:100%" ${d1 && d2 ? '' : 'disabled'}>Confirmar dados ${d1 && d2 ? `(${d1} + ${d2} = ${d1+d2})` : ''}</button>
              `;
            }
            html += `</div>`;
          } else if (estado.turno.jogou) {
            html += `
              <div class="card destaque">
                <p class="mut">Último movimento: ${BI.esc(BI.textoDados(estado.turno))}</p>
                <button id="btnEncerrarVez" class="ok" style="width:100%" ${p.dividas.length ? 'disabled' : ''}>Passar a vez ➡️</button>
              </div>
            `;
          }
        }
      }

      // Últimos eventos
      const recentes = [...estado.log].slice(-6).reverse();
      html += `<div class="card"><h3>Últimos acontecimentos</h3><div class="log">${recentes.map(renderLogItem).join('')}</div></div>`;
      return html;
    }

    function renderAbaBens(p) {
      const minhas = [];
      const outras = [];
      estado.edicao.casas.forEach((c, i) => {
        const pr = estado.props[i];
        if (!pr) return;
        if (pr.dono === p.id) minhas.push({ i, c, pr });
        else if (pr.dono) outras.push({ i, c, pr });
      });

      const outrosJog = estado.jogadores.filter((j) => j.id !== p.id && !j.falido);
      const imoveis = minhas.filter((x) => x.c.tipo === 'propriedade');
      const empresas = minhas.filter((x) => x.c.tipo === 'empresa');
      const noticias = Array.isArray(p.noticias) ? p.noticias : [];
      const nomeCartas = estado.edicao.nomeCartas || 'Notícias';
      const nCartas = p.cartasSaida + noticias.length;
      const pedidosMeus = (estado.pedidosObra || []).filter((o) => o.jogadorId === p.id);
      const minhaVez = estado.fase === 'jogando' && estado.turno.jogadorId === p.id;

      // ---- Resumo + filtros ----
      const bloco = (id, ic, n, rot) => `<button type="button" data-inv-filtro="${invFiltro === id ? 'tudo' : id}" class="${invFiltro === id ? 'sel' : ''}"><span>${ic}</span><strong>${n}</strong><small>${rot}</small></button>`;
      let html = `
        <div class="card">
          <div class="row" style="justify-content:space-between;flex-wrap:nowrap">
            <h3 style="margin:0">🎒 Meu inventário</h3>
            <span class="mut" style="flex:none;font-size:.75rem">${invFiltro === 'tudo' ? 'toque para filtrar' : 'toque de novo: ver tudo'}</span>
          </div>
          <div class="inv-resumo" style="margin-top:10px">
            ${bloco('imoveis', '🏠', imoveis.length, 'imóveis')}
            ${bloco('empresas', '🏢', empresas.length, 'empresas')}
            ${bloco('cartas', '🃏', nCartas, 'cartas')}
            <div><span>💎</span><strong>${BI.fmt(p.patrimonio)}</strong><small>patrimônio</small></div>
          </div>
        </div>`;
      const ver = (sec) => invFiltro === 'tudo' || invFiltro === sec;

      // Item (imóvel ou empresa meu) com as ações de sempre
      const itemHTML = ({ i, c, pr }) => {
        const cor = c.tipo === 'propriedade' ? BI.corGrupo(estado, c.grupo) : '#94a3b8';
        const pedidoAberto = pedidosMeus.find((o) => o.casa === i);
        const statusGrupo = c.tipo === 'propriedade' && pr.grupoCompleto && !pr.hipotecada && pr.casas < 5
          ? '<div class="mono-ok">⭐ Cor completa — liberado construir!</div>'
          : '';
        const rotuloObra = estado.regras.bancoAprovaConstrucao
          ? `🏗️ Pedir ${pr.casas === 4 ? 'Hotel' : 'Casa'} (${BI.fmt(c.precoCasa)})`
          : `+ ${pr.casas === 4 ? 'Hotel' : 'Casa'} (${BI.fmt(c.precoCasa)})`;
        return `
          <div class="prop" style="border-left-color:${cor}">
            <div class="row" style="justify-content:space-between">
              <strong>${c.tipo === 'empresa' ? BI.iconeEmpresa(c.nome) + ' ' : ''}${BI.esc(c.nome)} ${BI.prediosTexto(pr.casas)}</strong>
              ${pr.hipotecada ? '<span class="tag" style="background:#b45309">HIPOTECADA</span>' : `<span class="mut">${c.tipo === 'empresa' ? `${BI.fmt(c.multiplicador * (estado.regras.empresaPorQuantidade ? pr.empresasDoDono : 1))} × dados` : 'Aluguel ' + BI.fmt(pr.aluguelAtual)}</span>`}
            </div>
            ${statusGrupo}
            ${pedidoAberto ? `<div class="tag vez" style="margin-top:6px">⏳ Aguardando liberação do Banco (${pedidoAberto.nivel === 5 ? 'Hotel' : `${pedidoAberto.nivel}ª casa`})</div>` : ''}
            <div class="acoes">
              <button class="peq sec" data-ver-carta="${i}">🃏 Ver carta</button>
              ${c.tipo === 'propriedade' && pr.grupoCompleto && !pr.hipotecada && pr.casas < 5 && !pedidoAberto ? `<button class="peq ok" data-construir="${i}">${rotuloObra}</button>` : ''}
              ${pr.casas > 0 ? `<button class="peq warn" data-vender-casa="${i}">- Casa (+${BI.fmt(Math.floor(c.precoCasa/2))})</button>` : ''}
              ${!pr.hipotecada && pr.casas === 0 ? `<button class="peq sec" data-hipotecar="${i}">Hipotecar (+${BI.fmt(c.hipoteca)})</button>` : ''}
              ${pr.hipotecada ? `<button class="peq ok" data-resgatar="${i}">Resgatar (${BI.fmt(pr.custoResgate)})</button>` : ''}
              ${pr.casas === 0 && outrosJog.length ? `<button class="peq sec" data-vender-prop="${i}">Vender a jogador</button>` : ''}
            </div>
          </div>
        `;
      };

      // ---- Imóveis, agrupados por cor como um álbum (mostra o que falta) ----
      if (ver('imoveis')) {
        html += `<div class="card"><h3 style="margin-top:0">🏠 Imóveis (${imoveis.length})</h3>`;
        if (!imoveis.length) html += `<p class="mut">Nenhum imóvel ainda. Caia num imóvel livre e compre do Banco!</p>`;
        const grupos = [...new Set(imoveis.map((x) => x.c.grupo))];
        const ordem = Object.keys(estado.edicao.grupos || {});
        grupos.sort((a, b) => ordem.indexOf(a) - ordem.indexOf(b));
        for (const g of grupos) {
          const info = estado.edicao.grupos?.[g] || {};
          const todos = estado.edicao.casas.map((c, i) => ({ c, i })).filter((x) => x.c.tipo === 'propriedade' && x.c.grupo === g);
          const tenho = todos.filter((x) => estado.props[x.i]?.dono === p.id).length;
          html += `
            <div class="inv-grupo" style="--cor:${BI.corGrupo(estado, g)}">
              <div class="inv-grupo-topo">
                <span class="inv-bolinha"></span><strong>${BI.esc(info.nome || g)}</strong>
                <span class="inv-progresso">${'●'.repeat(tenho)}${'○'.repeat(todos.length - tenho)} ${tenho}/${todos.length}</span>
              </div>
              ${todos.map(({ c, i }) => {
                const pr = estado.props[i];
                if (pr?.dono === p.id) return itemHTML({ i, c, pr });
                const dono = pr?.dono ? estado.jogadores.find((j) => j.id === pr.dono) : null;
                return `<div class="inv-falta">🔒 <span><strong>${BI.esc(c.nome)}</strong> · ${dono ? `de ${BI.esc(dono.nome)}` : `livre no Banco (${BI.fmt(c.preco)})`}</span><button class="peq sec" data-ver-carta="${i}">🃏</button></div>`;
              }).join('')}
            </div>`;
        }
        html += `</div>`;
      }

      // ---- Empresas ----
      if (ver('empresas')) {
        html += `<div class="card"><h3 style="margin-top:0">🏢 Empresas (${empresas.length})</h3>`;
        html += empresas.length ? empresas.map(itemHTML).join('') : `<p class="mut">Nenhuma empresa ainda. Empresas cobram de quem cair nelas um valor × a soma dos dados.</p>`;
        html += `</div>`;
      }

      // ---- Cartas: guardadas e histórico de Notícias ----
      if (ver('cartas')) {
        const podeUsar = minhaVez && p.preso && estado.turno.podeJogar;
        html += `<div class="card"><h3 style="margin-top:0">🃏 Cartas guardadas (${p.cartasSaida})</h3>`;
        html += p.cartasSaida
          ? Array.from({ length: p.cartasSaida }, () => `
              <div class="inv-carta guardada">
                <div class="inv-carta-i">🗝️</div>
                <div style="flex:1"><strong>Saída Livre da Prisão</strong><div class="mut">Guarde e use quando estiver preso.</div></div>
                ${podeUsar ? '<button class="peq ok" data-usar-saida="1">Usar agora</button>' : ''}
              </div>`).join('')
          : `<p class="mut">Nenhuma carta guardada. Algumas cartas de ${BI.esc(nomeCartas)} (como a Saída Livre da Prisão) ficam com você.</p>`;
        html += `<h3>📰 ${BI.esc(nomeCartas)} que você tirou (${noticias.length})</h3>`;
        html += noticias.length
          ? [...noticias].reverse().map((n) => {
              const ganho = n.efeito === 'receber' || n.efeito === 'receberDeTodos';
              const perda = n.efeito === 'pagar' || n.efeito === 'pagarATodos';
              const icone = BI.iconeCarta({ tipo: n.tipo === 'reves' || perda ? 'reves' : 'sorte' }, nomeCartas);
              return `
                <div class="inv-carta ${n.tipo === 'reves' || perda ? 'reves' : 'sorte'}">
                  <div class="inv-carta-i">${icone}</div>
                  <div style="flex:1">
                    <strong>${BI.esc(n.titulo || 'Carta')}</strong>
                    <div class="mut">${BI.esc(n.texto)}</div>
                  </div>
                  <div style="text-align:right;flex:none">
                    ${n.valor && (ganho || perda) ? `<div class="${ganho ? 'pos' : 'neg'}" style="font-weight:800">${ganho ? '+' : '−'} ${BI.fmt(n.valor)}</div>` : ''}
                    <div class="mut" style="font-size:.72rem">rodada ${n.rodada}</div>
                  </div>
                </div>`;
            }).join('')
          : `<p class="mut">Você ainda não tirou nenhuma carta.</p>`;
        html += `</div>`;
      }

      if (invFiltro === 'tudo' && outras.length) {
        html += `<div class="card"><h3 style="margin-top:0">🔎 De outros jogadores</h3>`;
        for (const { i, c, pr } of outras) {
          const dono = estado.jogadores.find((j) => j.id === pr.dono);
          const cor = c.tipo === 'propriedade' ? BI.corGrupo(estado, c.grupo) : '#94a3b8';
          html += `
            <div class="prop" style="border-left-color:${cor}">
              <div class="row" style="justify-content:space-between">
                <span><strong>${BI.esc(c.nome)}</strong> ${BI.prediosTexto(pr.casas)} · <span class="mut">${BI.esc(dono?.nome)}</span></span>
                <div class="row" style="flex:none">
                  <button class="peq sec" data-ver-carta="${i}">🃏 Carta</button>
                  ${pr.casas === 0 ? `<button class="peq sec" data-ofertar-comprar="${i}">Proposta</button>` : ''}
                </div>
              </div>
            </div>
          `;
        }
        html += `</div>`;
      }
      return html;
    }

    function renderAbaPagar(p) {
      const outros = estado.jogadores.filter((j) => j.id !== p.id && !j.falido);
      const exigeAuth = Boolean(estado.regras.pixAuth);
      const compHtml = ultimoPix ? `
        <div class="pix-comp">
          <div class="row" style="justify-content:space-between">
            <strong>✅ Comprovante PIX</strong>
            <span class="tag">${BI.esc(ultimoPix.pixId)}</span>
          </div>
          <div style="margin-top:6px;display:flex;gap:10px;align-items:center">
            ${ultimoPix.selfie ? `<img src="${ultimoPix.selfie}" class="avatar" style="border-color:var(--ok)">` : ''}
            <div>
              <div><strong>${BI.fmt(ultimoPix.valor)}</strong> → ${BI.esc(ultimoPix.paraNome)}</div>
              <div class="mut">${BI.esc(ultimoPix.motivo)} · Autenticado por ${ultimoPix.authModo === 'selfie' ? '🤳 Selfie de confirmação' : ultimoPix.authModo === 'senha' ? '🔐 Senha PIX' : 'PIX direto'}</div>
            </div>
          </div>
        </div>
      ` : '';

      return `
        ${compHtml}
        <div class="card">
          <h3>💸 Fazer PIX</h3>
          <label>Para quem?</label>
          <select id="tPara">
            <option value="banco" ${pixParaTemp === 'banco' ? 'selected' : ''}>🏦 Banco</option>
            ${outros.map((j) => `<option value="${j.id}" ${pixParaTemp === j.id ? 'selected' : ''}>${BI.esc(j.nome)}</option>`).join('')}
          </select>
          <label>Valor</label>
          <input id="tValor" type="number" min="1" placeholder="Ex: 500" value="${BI.esc(pixValorTemp)}">
          <label>Motivo (opcional)</label>
          <input id="tMotivo" maxlength="60" placeholder="Ex: Acordo / Aluguel" value="${BI.esc(pixMotivoTemp)}">

          <label style="margin-top:12px">Autenticação do PIX ${exigeAuth ? '(obrigatória)' : '(opcional)'}</label>
          <div class="pix-metodos">
            <button type="button" id="btnModoSelfie" class="${pixAuthModo === 'selfie' ? 'sel' : ''}">🤳 Selfie</button>
            <button type="button" id="btnModoSenha" class="${pixAuthModo === 'senha' ? 'sel' : ''}">🔐 Senha PIX</button>
          </div>

          ${pixAuthModo === 'selfie' ? `
            <div class="pix-selfie-box ${pixSelfieTemp ? 'ok' : ''}">
              ${pixSelfieTemp
                ? `<img src="${pixSelfieTemp}" class="pix-selfie-preview" alt="Selfie de confirmação"><strong class="pos">✅ Selfie anexada ao comprovante!</strong>`
                : `<div class="mut">Tire uma selfie rápida para confirmar que é você autorizando este PIX:</div>`}
              <input id="tSelfie" type="file" accept="image/*" capture="user">
            </div>
          ` : `
            ${p.temSenhaPix ? `
              <label>Digite sua Senha PIX</label>
              <input id="tSenhaPix" type="password" inputmode="numeric" maxlength="6" placeholder="••••">
            ` : `
              <p class="mut" style="color:var(--warn)">Você ainda não cadastrou uma Senha PIX. Cadastre na aba <strong>Perfil</strong> ou use a <strong>Selfie</strong> acima.</p>
            `}
          `}

          <button id="btnTransferir" class="ok" style="width:100%;margin-top:12px">Confirmar e Enviar PIX</button>
        </div>
      `;
    }

    function renderAbaExtrato(p) {
      const logs = [...estado.log].reverse();
      return `
        <div class="card">
          <h3>📒 Meu extrato (livro-caixa)</h3>
          ${BI.livroCaixaHTML(p)}
        </div>
        <div class="card">
          <h3>🤖 Perfil do Consultor IA</h3>
          <p class="mut">Detectado pelas suas jogadas: <strong>${BI.esc(p.perfilDetectado)}</strong></p>
          <label>Modo</label>
          <select id="pModo">
            <option value="auto" ${p.perfilModo === 'auto' ? 'selected' : ''}>Automático (aprende comigo)</option>
            <option value="manual" ${p.perfilModo === 'manual' ? 'selected' : ''}>Manual (eu escolho)</option>
          </select>
          <label>Perfil manual</label>
          <select id="pPerfil" ${p.perfilModo === 'auto' ? 'disabled' : ''}>
            <option value="conservador" ${p.perfil === 'conservador' ? 'selected' : ''}>Conservador (guarda mais caixa)</option>
            <option value="equilibrado" ${p.perfil === 'equilibrado' ? 'selected' : ''}>Equilibrado</option>
            <option value="agressivo" ${p.perfil === 'agressivo' ? 'selected' : ''}>Agressivo (compra quase tudo)</option>
          </select>
          <p class="mut" style="margin:10px 0 0">📸 Para mudar nome, foto ou personagem, toque na sua foto no topo da tela.</p>
        </div>
        <div class="card">
          <h3>📋 Regras desta partida</h3>
          ${BI.regrasHTML(estado.regras)}
        </div>
        <div class="card">
          <h3>🔐 Segurança PIX</h3>
          <p class="mut">${p.temSenhaPix ? 'Senha PIX cadastrada ✅ (você pode alterar abaixo).' : 'Nenhuma Senha PIX cadastrada ainda (você pode autenticar PIX por Selfie ou criar uma senha abaixo).'}</p>
          <label>Nova Senha PIX (4 a 6 números)</label>
          <div class="row">
            <input id="pNovaSenhaPix" type="password" inputmode="numeric" maxlength="6" placeholder="Ex: 1234">
            <button id="btnSalvarSenhaPix" class="ok" style="flex:none">Salvar senha</button>
          </div>
        </div>
        <div class="card">
          <h3>📜 Histórico da partida (todos)</h3>
          <div class="log">${logs.map(renderLogItem).join('')}</div>
        </div>
        <div class="card">
          <div class="row">
            <a class="btn sec" href="/">🏠 Início</a>
            <button id="btnSairSessao" class="bad">🚪 Sair da partida</button>
          </div>
        </div>
      `;
    }

    function ligarEventos(p) {
      const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };

      on('btnRolarApp', () => {
        BI.somLigado();
        enviar({ tipo: 'dados', app: true })
          .then((r) => { if (r?.dados) BI.animarDados(r.dados[0], r.dados[1], 'Você'); })
          .catch(() => {});
      });
      on('btnConfirmarDados', async () => {
        try {
          await enviar({ tipo: 'dados', d1, d2 });
          d1 = 0; d2 = 0;
        } catch {}
      });
      document.querySelectorAll('[data-d1]').forEach((b) => { b.onclick = () => { d1 = Number(b.dataset.d1); render(); }; });
      document.querySelectorAll('[data-d2]').forEach((b) => { b.onclick = () => { d2 = Number(b.dataset.d2); render(); }; });
      on('btnQueroComprar', () => { pagtoCasa = estado.pendente?.casa ?? null; render(true); });
      on('btnVoltarOferta', () => { pagtoCasa = null; render(true); });
      on('btnFecharRecibo', () => { ultimaCompra = null; render(true); });
      document.querySelectorAll('[data-inv-filtro]').forEach((b) => {
        b.onclick = () => { invFiltro = b.dataset.invFiltro; render(true); };
      });
      document.querySelectorAll('[data-usar-saida]').forEach((b) => {
        b.onclick = () => enviar({ tipo: 'cartaSaida' }).catch(() => {});
      });
      on('btnComprar', () => {
        const casaIdx = estado.pendente?.casa;
        const c = estado.edicao.casas[casaIdx];
        const saldoAntes = eu()?.saldo ?? 0;
        enviar({ tipo: 'comprar' }).then(() => {
          pagtoCasa = null;
          ultimaCompra = { nome: c?.nome, valor: c?.preco, saldo: saldoAntes - (c?.preco ?? 0) };
          BI.toast(`🎉 ${c?.nome} agora é seu!`);
          render(true);
        }).catch(() => {});
      });
      on('btnRecusar', () => enviar({ tipo: 'recusar' }).then(() => { pagtoCasa = null; }).catch(() => {}));
      on('btnEncerrarVez', () => enviar({ tipo: 'encerrarVez' }).catch(() => {}));
      on('btnFianca', () => enviar({ tipo: 'fianca' }).catch(() => {}));
      on('btnCartaSaida', () => enviar({ tipo: 'cartaSaida' }).catch(() => {}));
      on('btnFalencia', () => { if (confirm('Tem certeza que quer declarar falência?')) enviar({ tipo: 'falencia' }).catch(() => {}); });

      on('btnSortearCarta', () => {
        const cartas = estado.edicao.cartasSorte || [];
        if (!cartas.length) return;
        cartaSorteadaIdx = Math.floor(Math.random() * cartas.length);
        render(true);
      });
      on('btnCancelarSorteada', () => {
        cartaSorteadaIdx = null;
        render(true);
      });
      on('btnAplicarSorteada', () => {
        const ct = estado.edicao.cartasSorte[cartaSorteadaIdx];
        if (!ct) return;
        enviar({ ...ct, tipo: 'sorte', cartaTipo: ct.tipo }).then(() => {
          cartaSorteadaIdx = null;
          render(true);
        }).catch(() => {});
      });

      document.querySelectorAll('[data-carta]').forEach((b) => {
        b.onclick = () => {
          cartaSorteadaIdx = Number(b.dataset.carta);
          render(true);
        };
      });

      document.querySelectorAll('[data-ver-carta]').forEach((b) => {
        b.onclick = () => {
          modalCartaIdx = Number(b.dataset.verCarta);
          render(true);
        };
      });
      on('btnFecharModalCarta', () => {
        modalCartaIdx = null;
        render(true);
      });
      const sEfeitoEl = document.getElementById('sEfeito');
      if (sEfeitoEl) {
        const atualizarCamposSorte = () => {
          const ef = sEfeitoEl.value;
          const boxVal = document.getElementById('sBoxValor');
          const lblVal = document.getElementById('sLblValor');
          const inVal = document.getElementById('sValor');
          const boxDest = document.getElementById('sBoxDestino');
          const usaValor = ['receber', 'pagar', 'receberDeTodos', 'pagarATodos', 'andar'].includes(ef);
          boxVal.classList.toggle('esconder', !usaValor);
          boxDest.classList.toggle('esconder', ef !== 'avancarPara');
          if (ef === 'andar') {
            lblVal.textContent = 'Nº de casas (ex: -3 ou 4)';
            if (Math.abs(Number(inVal.value)) > 12) inVal.value = '-3';
          } else if (usaValor) {
            lblVal.textContent = 'Valor';
            if (Number(inVal.value) <= 0) inVal.value = '500';
          }
        };
        sEfeitoEl.onchange = atualizarCamposSorte;
        atualizarCamposSorte();
      }
      on('btnSorteCustom', () => {
        const efeito = document.getElementById('sEfeito').value;
        const v = Number(document.getElementById('sValor').value || 0);
        const texto = document.getElementById('sTexto').value.trim();
        const body = { tipo: 'sorte', efeito, texto };
        if (efeito === 'andar') body.passos = v;
        else if (efeito === 'avancarPara') body.destino = Number(document.getElementById('sDestino').value);
        else if (['receber', 'pagar', 'receberDeTodos', 'pagarATodos'].includes(efeito)) body.valor = v;
        enviar(body).then(() => render(true)).catch(() => {});
      });

      document.querySelectorAll('[data-of-aceitar]').forEach((b) => { b.onclick = () => enviar({ tipo: 'responderOferta', ofertaId: b.dataset.ofAceitar, aceitar: true }).catch(() => {}); });
      document.querySelectorAll('[data-of-recusar]').forEach((b) => { b.onclick = () => enviar({ tipo: 'responderOferta', ofertaId: b.dataset.ofRecusar, aceitar: false }).catch(() => {}); });
      document.querySelectorAll('[data-of-cancelar]').forEach((b) => { b.onclick = () => enviar({ tipo: 'responderOferta', ofertaId: b.dataset.ofCancelar, cancelar: true }).catch(() => {}); });

      document.querySelectorAll('[data-construir]').forEach((b) => {
        b.onclick = () => enviar({ tipo: 'construir', casa: Number(b.dataset.construir) }).then((r) => {
          if (r?.pendenteAprovacao) BI.toast('Pedido enviado ao Banqueiro para liberação!');
        }).catch(() => {});
      });
      document.querySelectorAll('[data-vender-casa]').forEach((b) => { b.onclick = () => enviar({ tipo: 'venderCasa', casa: Number(b.dataset.venderCasa) }).catch(() => {}); });
      document.querySelectorAll('[data-hipotecar]').forEach((b) => { b.onclick = () => enviar({ tipo: 'hipotecar', casa: Number(b.dataset.hipotecar) }).catch(() => {}); });
      document.querySelectorAll('[data-resgatar]').forEach((b) => { b.onclick = () => enviar({ tipo: 'resgatar', casa: Number(b.dataset.resgatar) }).catch(() => {}); });

      document.querySelectorAll('[data-vender-prop]').forEach((b) => {
        b.onclick = () => {
          const outros = estado.jogadores.filter((j) => j.id !== p.id && !j.falido);
          const nomes = outros.map((j, idx) => `${idx + 1} - ${j.nome}`).join('\n');
          const esc = Number(prompt(`Vender para qual jogador?\n${nomes}`, '1'));
          const alvo = outros[esc - 1];
          if (!alvo) return;
          const valor = Number(prompt(`Valor para vender a ${alvo.nome}:`, '1000'));
          if (!Number.isFinite(valor) || valor < 0) return;
          enviar({ tipo: 'ofertar', casa: Number(b.dataset.venderProp), para: alvo.id, valor, modo: 'vender' }).then(() => BI.toast('Proposta enviada!')).catch(() => {});
        };
      });
      document.querySelectorAll('[data-ofertar-comprar]').forEach((b) => {
        b.onclick = () => {
          const valor = Number(prompt('Quanto você oferece por esta propriedade?', '1000'));
          if (!Number.isFinite(valor) || valor < 0) return;
          enviar({ tipo: 'ofertar', casa: Number(b.dataset.ofertarComprar), valor, modo: 'comprar' }).then(() => BI.toast('Proposta enviada!')).catch(() => {});
        };
      });

      const tParaEl = document.getElementById('tPara');
      const tValorEl = document.getElementById('tValor');
      const tMotivoEl = document.getElementById('tMotivo');
      if (tParaEl) tParaEl.onchange = () => { pixParaTemp = tParaEl.value; };
      if (tValorEl) tValorEl.oninput = () => { pixValorTemp = tValorEl.value; };
      if (tMotivoEl) tMotivoEl.oninput = () => { pixMotivoTemp = tMotivoEl.value; };

      on('btnModoSelfie', () => { pixAuthModo = 'selfie'; render(true); });
      on('btnModoSenha', () => { pixAuthModo = 'senha'; render(true); });

      const tSelfieEl = document.getElementById('tSelfie');
      if (tSelfieEl) {
        tSelfieEl.onchange = async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try {
            pixSelfieTemp = await BI.comprimirFoto(f);
            BI.toast('Selfie pronta!');
            render(true);
          } catch (err) {
            BI.toast(err.message, true);
          }
        };
      }

      on('btnTransferir', () => {
        const para = document.getElementById('tPara').value;
        const valor = Number(document.getElementById('tValor').value);
        const motivo = document.getElementById('tMotivo').value.trim();
        if (!valor || valor <= 0) return BI.toast('Informe um valor válido.', true);
        const body = { tipo: 'transferir', para, valor, motivo, authModo: pixAuthModo };
        if (pixAuthModo === 'selfie') {
          if (estado.regras.pixAuth && !pixSelfieTemp) return BI.toast('Tire uma selfie para autenticar o PIX.', true);
          if (pixSelfieTemp) body.selfie = pixSelfieTemp;
        } else {
          const senha = document.getElementById('tSenhaPix')?.value?.trim() || '';
          if (estado.regras.pixAuth && !senha) return BI.toast('Digite sua Senha PIX.', true);
          body.senhaPix = senha;
        }
        const selfieUsada = pixAuthModo === 'selfie' ? pixSelfieTemp : '';
        enviar(body).then((r) => {
          ultimoPix = { ...r, selfie: selfieUsada };
          pixValorTemp = '';
          pixMotivoTemp = '';
          pixSelfieTemp = '';
          BI.toast(`PIX ${r.pixId} enviado!`);
          render(true);
        }).catch(() => {});
      });

      on('btnSalvarSenhaPix', () => {
        const senha = document.getElementById('pNovaSenhaPix')?.value?.trim() || '';
        enviar({ tipo: 'definirSenhaPix', senhaPix: senha }).then(() => {
          BI.toast('Senha PIX salva!');
          const el = document.getElementById('pNovaSenhaPix');
          if (el) el.value = '';
          render(true);
        }).catch(() => {});
      });

      const pModo = document.getElementById('pModo');
      const pPerfil = document.getElementById('pPerfil');
      if (pModo) {
        pModo.onchange = () => enviar({ tipo: 'perfil', modo: pModo.value, perfil: pPerfil.value }).catch(() => {});
        pPerfil.onchange = () => enviar({ tipo: 'perfil', modo: pModo.value, perfil: pPerfil.value }).catch(() => {});
      }
      ligarPerfil();
      on('btnSairSessao', async () => {
        const msg = estado.fase === 'jogando'
          ? 'Tem certeza que quer sair da partida?\n\nTodas as suas propriedades e empresas serão devolvidas ao Banco para os outros jogadores poderem comprar.'
          : 'Sair deste perfil neste celular?';
        if (!confirm(msg)) return;
        try {
          await enviar({ tipo: 'sair' });
        } catch {}
        localStorage.removeItem(STORAGE_TOKEN);
        localStorage.removeItem(STORAGE_ID);
        meuToken = '';
        meuId = '';
        BI.toast(estado.fase === 'jogando' ? 'Você saiu da partida. Seus bens voltaram ao Banco.' : 'Sessão encerrada.');
        render(true);
      });
    }

    function render(forcar = false) {
      if (!estado) return;
      const quizJaNaTela = quizModalAberto && Boolean(document.querySelector('.quiz-modal'));
      if (!forcar && (processandoFoto || quizJaNaTela || BI.estaEditando(app))) {
        renderPendente = true;
        return;
      }
      renderPendente = false;
      const p = eu();
      atualizarReacoes(p); // sem jogador: o botão some
      if (!p) return renderEntrada();
      if (estado.fase === 'lobby') {
        renderLobby(p);
        anexarTabNovo(p);
        return;
      }
      tabs.classList.remove('esconder');
      let corpo = '';
      if (aba === 'vez') corpo = renderAbaVez(p);
      else if (aba === 'bens') corpo = renderAbaBens(p);
      else if (aba === 'pagar') corpo = renderAbaPagar(p);
      else corpo = renderAbaExtrato(p);
      const modalHtml = modalCartaIdx != null ? `
        <div class="modal-carta" id="modalCartaOverlay">
          ${BI.cartaPropriedadeHTML(estado, modalCartaIdx)}
          <button id="btnFecharModalCarta" class="sec" style="margin-top:12px;min-width:180px">Fechar carta</button>
        </div>
      ` : '';
      const vist = vistoriaHTML(p);
      const v = estado.vistoria;
      if (v && v.fase === 'convite' && v.jogadorId === p.id && vistAvisada !== v.id) {
        vistAvisada = v.id;
        avisarVistoria();
      }
      // Carta de Notícias que o sistema acabou de sortear
      const un = estado.ultimaNoticia;
      let noticiaHtml = '';
      if (un && un.id > noticiaVista) {
        if (un.jogadorId === p.id) {
          noticiaHtml = `
            <div class="modal-carta" id="modalNoticia">
              <div class="mut" style="color:#e2e8f0;margin-bottom:8px;font-weight:700">📰 Você caiu em ${BI.esc(estado.edicao.nomeCartas || 'Notícias')}! O sistema sorteou:</div>
              ${BI.cartaSorteHTML(un.carta, estado.edicao.nomeCartas)}
              <button id="btnNoticiaOk" class="ok" style="margin-top:12px;min-width:180px">Entendi ✅</button>
            </div>`;
        } else {
          const quem = estado.jogadores.find((j) => j.id === un.jogadorId)?.nome || 'Alguém';
          noticiaVista = un.id;
          sessionStorage.setItem('bi_noticia_vista', String(un.id));
          BI.toast(`📰 ${quem} tirou: ${un.carta.titulo || 'uma Notícia'}`);
        }
      }
      app.innerHTML = renderCabecalho(p) + vist.topo + corpo + modalHtml + perfilModalHTML(p) + vist.modal + noticiaHtml;
      ligarEventos(p);
      ligarVistoria();
      const okNoticia = document.getElementById('btnNoticiaOk');
      if (okNoticia) {
        okNoticia.onclick = () => {
          noticiaVista = un.id;
          sessionStorage.setItem('bi_noticia_vista', String(un.id));
          render(true);
        };
      }
      anexarTabNovo(p);
    }

    BI.conectar((novo) => {
      estado = novo;
      if (meuToken && !eu()) {
        BI.acao({ tipo: 'eu', token: meuToken }, { silencioso: true }).then((r) => {
          meuId = r.id;
          localStorage.setItem(STORAGE_ID, meuId);
          render(true);
        }).catch(() => {
          meuId = '';
          meuToken = '';
          localStorage.removeItem(STORAGE_ID);
          localStorage.removeItem(STORAGE_TOKEN);
          render(true);
        });
      } else {
        render();
      }
    }, { segurar: 'cel', aviso: true }); // a TV mostra a jogada primeiro; o celular atualiza depois
  })();
