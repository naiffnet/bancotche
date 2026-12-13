/* Painel do banqueiro: preparação, regras, inventário de tabuleiros, controle da partida e extrato. Página: public/banco.html (usa /common.js). */
  (() => {
    const STORAGE_PIN = 'bi_banco_pin';
    let pin = sessionStorage.getItem(STORAGE_PIN) || '';
    // Selfie de um PIX: abre com o PIN do banqueiro no cabeçalho
    document.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-comp]');
      if (b) BI.abrirComprovante(b.dataset.comp, { pin });
    });
    let autenticado = false;
    let estado = null;
    let editandoTab = false;
    let abaBanco = 'controle'; // controle | cofre | jogadores | extrato
    let filtroCofre = 'banco'; // banco | jogadores | empresas | sorte
    let modalCartaBanco = null; // { tipo: 'prop', idx } | { tipo: 'sorte', idx }
    let telaAtual = '';
    let enviando = false;
    let renderPendente = false;

    const app = document.getElementById('app');

    app.addEventListener('focusout', () => {
      if (!renderPendente) return;
      setTimeout(() => {
        if (renderPendente && !BI.estaEditando(app) && !editandoTab) {
          renderPendente = false;
          render(true);
        }
      }, 250);
    });

    async function enviar(corpo) {
      if (enviando) return;
      enviando = true;
      try {
        return await BI.acao({ ...corpo, pin });
      } finally {
        enviando = false;
      }
    }

    function renderLogin() {
      telaAtual = 'login';
      app.innerHTML = `
        <div class="card">
          <h1>🏦 Painel do Banqueiro</h1>
          <p class="mut">Digite o PIN de 4 dígitos exibido no terminal do servidor.</p>
          <label>PIN do banqueiro</label>
          <input id="inPin" type="password" inputmode="numeric" maxlength="10" placeholder="Ex: 1234">
          <button id="btnEntrar" class="ok" style="width:100%;margin-top:12px">Entrar</button>
        </div>
        <div class="card row">
          <a class="btn sec" href="/">🏠 Voltar ao início</a>
        </div>
      `;
      const tentar = async () => {
        const val = document.getElementById('inPin').value.trim();
        if (!val) return;
        try {
          await BI.acao({ tipo: 'loginBanco', pin: val });
          pin = val;
          autenticado = true;
          sessionStorage.setItem(STORAGE_PIN, pin);
          render();
        } catch {}
      };
      document.getElementById('btnEntrar').onclick = tentar;
      document.getElementById('inPin').onkeydown = (e) => { if (e.key === 'Enter') tentar(); };
    }

    function renderEditorTabuleiro() {
      telaAtual = 'editor';
      const casas = estado.edicao.casas;
      app.innerHTML = `
        <div class="card">
          <div class="row" style="justify-content:space-between">
            <h2>✏️ Editar Tabuleiro (${BI.esc(estado.edicao.codigoBarras || estado.edicao.codigo)})</h2>
            <button id="btnVoltarTab" class="sec peq">Voltar</button>
          </div>
          <p class="mut">Ajuste os nomes e valores conforme os títulos de posse do seu jogo. As alterações ficam salvas automaticamente para as próximas partidas.</p>
          <div style="overflow:auto">
            <table>
              <thead><tr><th>#</th><th>Nome</th><th>Tipo</th><th>Preço</th><th>Casa</th><th>Hipoteca</th><th>Aluguel (0,1,2,3,4,H) / Valor</th></tr></thead>
              <tbody>
                ${casas.map((c, i) => `
                  <tr data-i="${i}">
                    <td>${i}</td>
                    <td><input data-f="nome" value="${BI.esc(c.nome)}" style="min-width:140px"></td>
                    <td class="mut">${BI.esc(c.tipo)}</td>
                    <td>${c.preco != null ? `<input data-f="preco" type="number" value="${c.preco}" style="width:85px">` : '—'}</td>
                    <td>${c.precoCasa != null ? `<input data-f="precoCasa" type="number" value="${c.precoCasa}" style="width:80px">` : '—'}</td>
                    <td>${c.hipoteca != null ? `<input data-f="hipoteca" type="number" value="${c.hipoteca}" style="width:80px">` : '—'}</td>
                    <td>
                      ${c.tipo === 'propriedade' ? `<input data-f="aluguel" value="${c.aluguel.join(',')}" style="min-width:170px">` : ''}
                      ${c.tipo === 'empresa' ? `× <input data-f="multiplicador" type="number" value="${c.multiplicador}" style="width:70px">` : ''}
                      ${c.tipo === 'imposto' || c.tipo === 'lucro' ? `<input data-f="valor" type="number" value="${c.valor}" style="width:85px">` : ''}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          <button id="btnSalvarTab" class="ok" style="width:100%;margin-top:12px">Salvar tabuleiro</button>
        </div>
      `;
      document.getElementById('btnVoltarTab').onclick = () => { editandoTab = false; telaAtual = ''; render(true); };
      document.getElementById('btnSalvarTab').onclick = async () => {
        const novas = estado.edicao.casas.map((c, i) => {
          const tr = document.querySelector(`tr[data-i="${i}"]`);
          const copia = { ...c };
          copia.nome = tr.querySelector('[data-f="nome"]').value.trim() || c.nome;
          const getN = (f) => Number(tr.querySelector(`[data-f="${f}"]`).value);
          if (c.tipo === 'propriedade') {
            copia.preco = getN('preco');
            copia.precoCasa = getN('precoCasa');
            copia.hipoteca = getN('hipoteca');
            copia.aluguel = tr.querySelector('[data-f="aluguel"]').value.split(',').map((x) => Number(x.trim()));
          } else if (c.tipo === 'empresa') {
            copia.preco = getN('preco');
            copia.hipoteca = getN('hipoteca');
            copia.multiplicador = getN('multiplicador');
          } else if (c.tipo === 'imposto' || c.tipo === 'lucro') {
            copia.valor = getN('valor');
          }
          return copia;
        });
        try {
          await enviar({ tipo: 'editarTabuleiro', casas: novas });
          invEdicoes = null; // o inventário recarrega a marcação "EDITADO"
          BI.toast('Tabuleiro salvo!');
          editandoTab = false;
          telaAtual = '';
          render(true);
        } catch {}
      };
    }

    function atualizarJogadoresLobby() {
      const box = document.getElementById('boxJogLobby');
      if (!box) return;
      box.innerHTML = `
        <h2>Jogadores (${estado.jogadores.length})</h2>
        ${estado.jogadores.length ? estado.jogadores.map((j) => `
          <div class="jog-tv">
            ${BI.avatarHTML(j)}
            <strong>${BI.esc(j.nome)}</strong>
            <button class="bad peq" style="margin-left:auto" data-rem="${j.id}">Remover</button>
          </div>
        `).join('') : '<p class="mut">Nenhum jogador entrou ainda.</p>'}
        <div class="row" style="margin-top:10px">
          <button id="btnIniciar" class="ok" ${estado.jogadores.length < 2 ? 'disabled' : ''}>▶️ Iniciar partida</button>
          <button id="btnIniciarSort" class="warn" ${estado.jogadores.length < 2 ? 'disabled' : ''}>🔀 Sortear ordem e iniciar</button>
        </div>
      `;
      box.querySelectorAll('[data-rem]').forEach((b) => { b.onclick = () => enviar({ tipo: 'remover', jogadorId: b.dataset.rem }).catch(() => {}); });
      document.getElementById('btnIniciar').onclick = () => enviar({ tipo: 'iniciar', sortear: false }).catch(() => {});
      document.getElementById('btnIniciarSort').onclick = () => enviar({ tipo: 'iniciar', sortear: true }).catch(() => {});
    }

    /* =================== Inventário (tabuleiros, títulos, empresas, cartas) =================== */
    let abaLobby = 'preparar'; // preparar | inventario
    let invFiltro = 'tabuleiros'; // tabuleiros | titulos | empresas | cartas | mapa
    let invEdicoes = null; // resumo de /api/edicoes
    let invVer = null; // tabuleiro em pré-visualização (null = o que está em uso)
    let invModal = null; // { tipo: 'prop' | 'sorte', idx }

    const TIPO_CASA = {
      inicio: '🏁 Início', propriedade: '🏠 Imóvel', empresa: '🏢 Empresa', sorte: '🃏 Cartas',
      imposto: '💸 Imposto', lucro: '💰 Recebe', prisao: '⛓️ Prisão', vaParaPrisao: '🚓 Vá p/ Prisão', livre: '🅿️ Livre',
    };

    function tabsLobbyHTML() {
      return `
        <div class="banco-tabs" style="grid-template-columns:1fr 1fr;margin:10px 0 0">
          <button data-ltab="preparar" class="${abaLobby === 'preparar' ? 'ativo' : ''}">⚙️ Preparar partida</button>
          <button data-ltab="inventario" class="${abaLobby === 'inventario' ? 'ativo' : ''}">📚 Inventário (tabuleiros e cartas)</button>
        </div>
      `;
    }
    function ligarTabsLobby() {
      document.querySelectorAll('[data-ltab]').forEach((b) => {
        b.onclick = () => { abaLobby = b.dataset.ltab; invModal = null; render(true); };
      });
    }

    async function carregarEdicoes() {
      try {
        invEdicoes = await (await fetch('/api/edicoes')).json();
      } catch {
        invEdicoes = [];
      }
    }

    /** Estado "de mentira" para desenhar cartas de um tabuleiro que não está em uso. */
    function estadoDoInventario() {
      if (!invVer || invVer.id === estado.edicao.id) return estado;
      return { edicao: invVer, props: {}, jogadores: [], regras: { ...estado.regras, ...(invVer.regrasPadrao || {}) } };
    }

    /** Cartão para ligar/desligar os dados virtuais no meio da partida. */
    function dadosVirtuaisHTML() {
      const modo = estado.regras.dados;
      const virtual = modo === 'app';
      return `
        <div class="card">
          <h2>🎲 Dados ${virtual ? '<span class="tag" style="background:#15803d">VIRTUAIS LIGADOS</span>' : ''}</h2>
          <p class="mut" style="margin-top:0">Agora: <strong>${BI.esc(BI.MODOS_DADOS[modo] || modo)}</strong>. ${virtual ? 'Cada jogador toca em "Rolar dados" no celular e a TV mostra os dados rolando.' : 'Ligue os dados virtuais se faltar dado físico ou para agilizar.'}</p>
          <div class="row">
            ${virtual
              ? '<button class="sec" data-modo-dados="banqueiro">🙋 Voltar: banqueiro informa</button><button class="sec" data-modo-dados="ambos">✋ Físico ou virtual</button>'
              : '<button class="ok" data-modo-dados="app">🎲 Ligar dados virtuais</button>'}
          </div>
        </div>`;
    }

    /** Cartão para ligar/desligar, a qualquer momento, as fotos das casas na TV e as reações dos jogadores. */
    function efeitosTvHTML() {
      const r = estado.regras;
      return `
        <div class="card">
          <h2>📺 Efeitos na TV</h2>
          <div style="display:grid;gap:8px">
            <label><input type="checkbox" data-efeito-tv="fotosNaTv" style="width:auto" ${r.fotosNaTv !== false ? 'checked' : ''}> 📸 Mostrar a foto da casa onde o jogador parou</label>
            <label><input type="checkbox" data-efeito-tv="reacoes" style="width:auto" ${r.reacoes !== false ? 'checked' : ''}> 😀 Permitir reações (emojis) dos jogadores</label>
            <label><input type="checkbox" data-efeito-tv="animacoes" style="width:auto" ${r.animacoes !== false ? 'checked' : ''}> ✨ Animar as ações (aluguel, compra, obras, prisão...). Desligue para partidas rápidas</label>
          </div>
          <p class="mut" style="margin:8px 0 0;font-size:.8rem">Vale na hora, sem desfazer nada da partida.</p>
          ${tvIpHTML()}
        </div>`;
    }

    // Navegadores de TV costumam não abrir nomes .local: o endereço pelo IP fica só aqui, para o banqueiro
    function tvIpHTML() {
      if (!estado.url || !estado.urlNome || estado.url === estado.urlNome) return '';
      return `<p class="mut" style="margin:8px 0 0;font-size:.8rem">📺 A TV não abre <strong>${BI.esc(estado.urlNome.replace(/^https?:\/\//, ''))}</strong>? No navegador da TV, digite <strong style="color:var(--gold);font-size:.95rem;user-select:all">${BI.esc(estado.url)}/tv</strong></p>`;
    }

    /* ---------- Tabuleiro novo pela foto ---------- */
    let tabNovoAjustes = { chave: '', nome: '', casas: {} }; // edições do banqueiro antes de salvar
    const ORIGEM_TAB = {
      inventario: ['🃏', 'Carta do inventário', '#15803d'],
      nova: ['✨', 'Carta nova (padrão)', '#7c3aed'],
      canto: ['📐', 'Canto', '#475569'],
      cartas: ['📰', 'Casa de cartas', '#475569'],
    };

    function tabNovoBancoHTML() {
      const t = estado.novoTabuleiro;
      if (!t) {
        const jogs = estado.jogadores.filter((j) => !j.falido);
        return `
          <div class="card tabnovo">
            <h3 style="margin-top:0">➕ Novo tabuleiro pela foto</h3>
            <p class="mut" style="margin-top:0">Um jogador fotografa o tabuleiro novo. O servidor lê cada casa, usa as cartas que já estão no inventário e cria as que faltarem no padrão do tabuleiro em uso.</p>
            ${jogs.length ? `
              <div class="row">
                <select id="tnJog" style="flex:1">${jogs.map((j) => `<option value="${BI.esc(j.id)}">${BI.esc(j.nome)}</option>`).join('')}</select>
                <button id="btnTnPedir" class="ok" style="flex:none">➕ Pedir foto</button>
              </div>` : '<p class="mut">Espere um jogador entrar na sala para pedir a foto.</p>'}
          </div>`;
      }
      const quem = estado.jogadores.find((j) => j.id === t.jogadorId)?.nome || '?';
      const status = {
        convite: `📲 Aguardando ${quem} aceitar o pedido...`,
        foto: `📷 ${quem} está fotografando o tabuleiro novo...`,
        cantos: `👆 ${quem} está marcando os 4 cantos na foto...`,
        lendo: '🔎 Lendo as casas do tabuleiro (leva uns 20 segundos)...',
        erro: `⚠️ ${t.mensagem}`,
        pronto: `✅ ${t.mensagem}`,
      }[t.fase] || '';
      let revisao = '';
      if (t.fase === 'pronto' && t.edicao) {
        const chave = `${t.id}-${t.fotoV}`;
        if (tabNovoAjustes.chave !== chave) tabNovoAjustes = { chave, nome: t.edicao.nome, casas: {} };
        const linhas = t.resumo.map((r) => {
          const c = t.edicao.casas[r.i];
          const aj = tabNovoAjustes.casas[r.i] || {};
          const [ic, rot, cor] = ORIGEM_TAB[r.origem] || ['', '', '#475569'];
          const corG = c.tipo === 'propriedade' ? (t.edicao.grupos[c.grupo]?.cor || '#999') : 'transparent';
          const temValor = c.preco != null || c.valor != null;
          return `
            <div class="tn-casa ${r.conferir ? 'conferir' : ''}" style="border-left-color:${BI.esc(corG)}">
              <img src="/api/tabnovo/casa/${r.i}?v=${chave}" alt="Casa ${r.i}" loading="lazy">
              <div class="tn-dados">
                <div class="row" style="gap:6px;align-items:center">
                  <span class="mut">#${r.i}</span>
                  <span class="tag" style="background:${cor}">${ic} ${rot}</span>
                  ${r.conferir ? '<span class="tag" style="background:#b45309">⚠️ conferir</span>' : ''}
                </div>
                <input data-tn-nome="${r.i}" value="${BI.esc(aj.nome ?? c.nome)}" maxlength="40">
                <div class="row" style="gap:6px;align-items:center">
                  <span class="mut" style="flex:1">${TIPO_CASA[c.tipo] || BI.esc(c.tipo)}</span>
                  ${temValor ? `<label class="mut" style="display:flex;align-items:center;gap:4px">$ <input data-tn-valor="${r.i}" type="number" step="10" min="0" value="${aj.preco ?? aj.valor ?? c.preco ?? c.valor}" style="width:90px"></label>` : ''}
                </div>
              </div>
            </div>`;
        }).join('');
        revisao = `
          <label class="mut" style="display:block;margin-top:10px">Nome do tabuleiro</label>
          <input id="tnNome" value="${BI.esc(tabNovoAjustes.nome)}" maxlength="60">
          <p class="mut">Confira cada casa com a foto ao lado. Os aluguéis acompanham o preço que você digitar. Depois de salvo, use "✏️ Corrigir valores" para os detalhes.</p>
          <div class="tn-lista">${linhas}</div>
          <button id="btnTnSalvar" class="ok grande" style="margin-top:12px">💾 Salvar no inventário</button>`;
      }
      return `
        <div class="card tabnovo">
          <h3 style="margin-top:0">➕ Novo tabuleiro pela foto</h3>
          <p style="font-weight:700">${BI.esc(status)}</p>
          ${t.fotoV && ['lendo', 'pronto', 'erro'].includes(t.fase) ? `<a href="/api/tabnovo/foto?v=${t.id}-${t.fotoV}" target="_blank"><img class="vist-foto" src="/api/tabnovo/foto?v=${t.id}-${t.fotoV}" alt="Foto do tabuleiro novo"></a>` : ''}
          ${revisao}
          <button id="btnTnCancelar" class="sec peq" style="width:100%;margin-top:8px">✖️ Cancelar</button>
        </div>`;
    }

    function ligarTabNovoBanco() {
      const pedir = document.getElementById('btnTnPedir');
      if (pedir) pedir.onclick = () => enviar({ tipo: 'tabNovoPedir', jogadorId: document.getElementById('tnJog').value }).then(() => BI.toast('Pedido enviado ao celular do jogador!')).catch(() => {});
      const cancelar = document.getElementById('btnTnCancelar');
      if (cancelar) cancelar.onclick = () => { if (confirm('Cancelar o tabuleiro novo?')) enviar({ tipo: 'tabNovoCancelar' }).catch(() => {}); };
      const nome = document.getElementById('tnNome');
      if (nome) nome.oninput = () => { tabNovoAjustes.nome = nome.value; };
      document.querySelectorAll('[data-tn-nome]').forEach((el) => {
        el.oninput = () => { (tabNovoAjustes.casas[el.dataset.tnNome] ||= {}).nome = el.value; };
      });
      document.querySelectorAll('[data-tn-valor]').forEach((el) => {
        el.oninput = () => {
          const i = el.dataset.tnValor;
          const c = estado.novoTabuleiro.edicao.casas[i];
          (tabNovoAjustes.casas[i] ||= {})[c.preco != null ? 'preco' : 'valor'] = Number(el.value);
        };
      });
      const salvar = document.getElementById('btnTnSalvar');
      if (salvar) {
        salvar.onclick = () => {
          enviar({ tipo: 'tabNovoSalvar', nome: tabNovoAjustes.nome, ajustes: tabNovoAjustes.casas })
            .then(async () => {
              await carregarEdicoes();
              BI.toast('Tabuleiro novo salvo no inventário!');
              render(true);
            })
            .catch(() => {});
        };
      }
    }

    function renderInventario() {
      telaAtual = 'inventario';
      if (!invEdicoes) {
        app.innerHTML = '<div class="card">Carregando inventário...</div>';
        carregarEdicoes().then(() => render(true));
        return;
      }
      const est = estadoDoInventario();
      const ed = est.edicao;
      const emUso = ed.id === estado.edicao.id;
      const casas = ed.casas;
      const nomeCartas = ed.nomeCartas || 'Notícias';
      const idxImoveis = casas.map((c, i) => i).filter((i) => casas[i].tipo === 'propriedade');
      const idxEmpresas = casas.map((c, i) => i).filter((i) => casas[i].tipo === 'empresa');
      const cartas = ed.cartasSorte || [];

      const banner = emUso ? '' : `
        <div class="card" style="border:2px solid var(--warn)">
          <strong>👁️ Visualizando: ${BI.esc(ed.nome)}</strong>
          <p class="mut">Este tabuleiro <strong>não</strong> está em uso. As cartas abaixo são só para consulta.</p>
          <div class="row">
            <button class="ok peq" data-inv-usar="${BI.esc(ed.id)}">✅ Usar este tabuleiro</button>
            <button class="sec peq" id="btnInvVoltar">Voltar ao tabuleiro em uso</button>
          </div>
        </div>
      `;

      let corpo = '';
      if (invFiltro === 'tabuleiros') {
        corpo = tabNovoBancoHTML() + invEdicoes.map((e) => `
          <div class="prop" style="border-left-color:${e.emUso ? 'var(--gold)' : '#475569'}">
            <div class="row" style="justify-content:space-between">
              <strong>${BI.esc(e.nome)}</strong>
              <span>
                ${e.emUso ? '<span class="tag vez">EM USO</span>' : ''}
                ${e.editada ? '<span class="tag" style="background:#7c3aed">EDITADO</span>' : ''}
                ${e.verificado ? '<span class="tag" style="background:#15803d">CONFERIDO</span>' : '<span class="tag" style="background:#b45309">NÃO CONFERIDO</span>'}
              </span>
            </div>
            <div class="mut" style="margin-top:4px">
              ${BI.esc(e.fabricante)}${e.codigo ? ` · Cód. ${BI.esc(e.codigo)}` : ''} ·
              ${e.casas} casas · ${e.imoveis} imóveis · ${e.empresas} empresas · ${e.cartas} cartas de ${BI.esc(e.nomeCartas)}
            </div>
            <div class="acoes">
              <button class="peq sec" data-inv-ver="${BI.esc(e.id)}">👁️ Ver cartas</button>
              ${!e.emUso ? `<button class="peq ok" data-inv-usar="${BI.esc(e.id)}">✅ Usar este tabuleiro</button>` : ''}
              ${e.emUso && e.editada ? '<button class="peq warn" id="btnInvRestaurar">↩️ Restaurar valores originais</button>' : ''}
            </div>
          </div>
        `).join('');
        const atual = estado.edicao;
        corpo += `
          <div class="card" style="margin-top:12px">
            <h3>ℹ️ Sobre o tabuleiro em uso</h3>
            <p class="mut">${BI.esc(atual.observacao || 'Sem observações.')}</p>
            ${(atual.aConferir || []).length ? `<strong>Pontos a conferir com as cartas físicas:</strong><ul class="mut">${atual.aConferir.map((x) => `<li>${BI.esc(x)}</li>`).join('')}</ul>` : ''}
            ${(atual.fontes || []).length ? `<div class="mut">Fontes: ${atual.fontes.map((u) => `<a href="${BI.esc(u)}" target="_blank" rel="noopener">${BI.esc(u.replace(/^https?:\/\//, ''))}</a>`).join(' · ')}</div>` : ''}
          </div>
        `;
      } else if (invFiltro === 'titulos') {
        const grupos = {};
        for (const i of idxImoveis) (grupos[casas[i].grupo] = grupos[casas[i].grupo] || []).push(i);
        corpo = Object.entries(grupos).map(([g, idxs]) => `
          <h3 style="margin:14px 0 4px;display:flex;align-items:center;gap:8px">
            <span style="width:16px;height:16px;border-radius:4px;background:${BI.esc(BI.corGrupo(est, g))}"></span>
            ${BI.esc(ed.grupos?.[g]?.nome || g)} <span class="mut">(${idxs.length})</span>
          </h3>
          <div class="inv-grid">${idxs.map((i) => `<div class="inv-item" data-inv-prop="${i}">${BI.cartaPropriedadeHTML(est, i)}</div>`).join('')}</div>
        `).join('');
      } else if (invFiltro === 'empresas') {
        corpo = `<div class="inv-grid">${idxEmpresas.map((i) => `<div class="inv-item" data-inv-prop="${i}">${BI.cartaPropriedadeHTML(est, i)}</div>`).join('')}</div>`;
      } else if (invFiltro === 'cartas') {
        const nS = cartas.filter((c) => c.tipo !== 'reves').length;
        corpo = `
          <p class="mut">${cartas.length} cartas: ${nS} positivas (🍀) e ${cartas.length - nS} negativas (⚡).</p>
          <div class="inv-grid">${cartas.map((ct, idx) => `<div class="inv-item" data-inv-sorte="${idx}">${BI.cartaSorteHTML(ct, nomeCartas)}</div>`).join('')}</div>
        `;
      } else {
        corpo = `
          <div style="overflow:auto">
            <table>
              <thead><tr><th>#</th><th>Casa</th><th>Tipo</th><th>Preço</th><th>Aluguel / valor</th><th>Hipoteca</th></tr></thead>
              <tbody>
                ${casas.map((c, i) => `
                  <tr>
                    <td>${i}</td>
                    <td>${c.tipo === 'propriedade' ? `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${BI.esc(BI.corGrupo(est, c.grupo))}"></span> ` : ''}${BI.esc(c.nome)}</td>
                    <td class="mut">${TIPO_CASA[c.tipo] || BI.esc(c.tipo)}</td>
                    <td>${c.preco != null ? BI.fmt(c.preco) : '—'}</td>
                    <td>${c.tipo === 'propriedade' ? BI.fmt(c.aluguel[0]) + ' … ' + BI.fmt(c.aluguel[5]) : c.tipo === 'empresa' ? `${BI.fmt(c.multiplicador)} × dados` : c.valor != null ? BI.fmt(c.valor) : '—'}</td>
                    <td>${c.hipoteca != null ? BI.fmt(c.hipoteca) : '—'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
      }

      const modal = invModal ? `
        <div class="modal-carta">
          ${invModal.tipo === 'prop' ? BI.cartaPropriedadeHTML(est, invModal.idx) : BI.cartaSorteHTML(cartas[invModal.idx], nomeCartas)}
          <button id="btnInvFecharModal" class="sec" style="margin-top:12px;min-width:180px">Fechar carta</button>
        </div>
      ` : '';

      app.innerHTML = `
        <div class="card">
          <div class="row" style="justify-content:space-between">
            <h1>🏦 Banqueiro — Preparação</h1>
            <a class="btn sec peq" href="/tv" target="_blank">📺 Abrir TV</a>
          </div>
          ${tabsLobbyHTML()}
        </div>
        ${banner}
        <div class="card">
          <h2>📚 ${BI.esc(ed.nome)}</h2>
          <div class="filtros-bar">
            <button data-inv-f="tabuleiros" class="${invFiltro === 'tabuleiros' ? 'ativo' : ''}">🗺️ Tabuleiros (${invEdicoes.length})</button>
            <button data-inv-f="titulos" class="${invFiltro === 'titulos' ? 'ativo' : ''}">🏠 Títulos (${idxImoveis.length})</button>
            <button data-inv-f="empresas" class="${invFiltro === 'empresas' ? 'ativo' : ''}">🏢 Empresas (${idxEmpresas.length})</button>
            <button data-inv-f="cartas" class="${invFiltro === 'cartas' ? 'ativo' : ''}">🃏 ${BI.esc(nomeCartas)} (${cartas.length})</button>
            <button data-inv-f="mapa" class="${invFiltro === 'mapa' ? 'ativo' : ''}">📍 Casas do tabuleiro (${casas.length})</button>
          </div>
          ${corpo}
          ${emUso ? '<button id="btnInvEditar" class="sec" style="width:100%;margin-top:12px">✏️ Corrigir valores deste tabuleiro</button>' : ''}
        </div>
        ${modal}
      `;

      ligarTabsLobby();
      ligarTabNovoBanco();
      document.querySelectorAll('[data-inv-f]').forEach((b) => { b.onclick = () => { invFiltro = b.dataset.invF; render(true); }; });
      document.querySelectorAll('[data-inv-prop]').forEach((b) => { b.onclick = () => { invModal = { tipo: 'prop', idx: Number(b.dataset.invProp) }; render(true); }; });
      document.querySelectorAll('[data-inv-sorte]').forEach((b) => { b.onclick = () => { invModal = { tipo: 'sorte', idx: Number(b.dataset.invSorte) }; render(true); }; });
      const fechar = document.getElementById('btnInvFecharModal');
      if (fechar) fechar.onclick = () => { invModal = null; render(true); };
      const voltar = document.getElementById('btnInvVoltar');
      if (voltar) voltar.onclick = () => { invVer = null; render(true); };
      const editar = document.getElementById('btnInvEditar');
      if (editar) editar.onclick = () => { editandoTab = true; render(true); };
      document.querySelectorAll('[data-inv-ver]').forEach((b) => {
        b.onclick = async () => {
          const id = b.dataset.invVer;
          if (id === estado.edicao.id) invVer = null;
          else {
            try {
              invVer = await (await fetch(`/api/edicoes/${encodeURIComponent(id)}`)).json();
            } catch {
              return BI.toast('Não foi possível abrir esse tabuleiro.', true);
            }
          }
          invFiltro = 'titulos';
          render(true);
        };
      });
      document.querySelectorAll('[data-inv-usar]').forEach((b) => {
        b.onclick = () => {
          const e = invEdicoes.find((x) => x.id === b.dataset.invUsar);
          if (!confirm(`Usar o tabuleiro "${e?.nome || b.dataset.invUsar}" nesta partida?\n\nSaldo inicial, salário, fiança e juros passam para os valores desse tabuleiro. Os jogadores na sala continuam.`)) return;
          enviar({ tipo: 'trocarEdicao', edicaoId: b.dataset.invUsar }).then(async () => {
            invVer = null;
            invFiltro = 'tabuleiros';
            await carregarEdicoes();
            BI.toast('Tabuleiro trocado!');
            render(true);
          }).catch(() => {});
        };
      });
      const restaurar = document.getElementById('btnInvRestaurar');
      if (restaurar) {
        restaurar.onclick = () => {
          if (!confirm('Apagar as correções feitas neste tabuleiro e voltar aos valores originais do arquivo?')) return;
          enviar({ tipo: 'restaurarEdicao' }).then(async () => {
            await carregarEdicoes();
            BI.toast('Valores originais restaurados.');
            render(true);
          }).catch(() => {});
        };
      }
    }

    function renderLobby() {
      telaAtual = 'lobby';
      const r = estado.regras;
      app.innerHTML = `
        ${estado.podio ? `
        <div class="card destaque">
          ${BI.podioHTML(estado.podio)}
          <p class="mut" style="margin:8px 0">A partida foi apagada do servidor. O pódio some de todas as telas quando o primeiro jogador entrar na próxima partida.</p>
          <button id="btnFecharPodio" class="sec peq">✖️ Fechar o pódio agora</button>
        </div>` : ''}
        <div class="card">
          <div class="row" style="justify-content:space-between">
            <h1>🏦 Banqueiro — Preparação</h1>
            <a class="btn sec peq" href="/tv" target="_blank">📺 Abrir TV</a>
          </div>
          ${tabsLobbyHTML()}
          <p class="mut">${BI.esc(estado.edicao.nome)} · Cód. ${BI.esc(estado.edicao.codigoBarras || estado.edicao.codigo)}</p>
          ${!estado.edicao.verificado ? `<p style="color:var(--warn);font-size:.85rem">⚠️ ${BI.esc(estado.edicao.observacao || '')}</p>` : ''}
          <div class="row" style="align-items:center">
            ${estado.temQr ? `<div class="qr" style="flex:none"><img src="/api/qr.svg" alt="QR"></div>` : ''}
            <div>
              <strong>Endereço para os celulares:</strong>
              ${BI.enderecoHTML(estado)}
              <p class="mut">Todos os celulares e a TV devem estar no mesmo Wi-Fi.</p>
              ${tvIpHTML()}
              <button id="btnEditarTab" class="sec peq">✏️ Editar valores do tabuleiro</button>
            </div>
          </div>
        </div>

        <div class="card" id="boxJogLobby"></div>

        <div class="card">
          <h2>⚙️ Regras da partida</h2>
          <div class="grid2">
            <div><label>Saldo inicial</label><input id="rSaldo" type="number" value="${r.saldoInicial}"></div>
            <div><label>Salário (Início)</label><input id="rSalario" type="number" value="${r.salario}"></div>
            <div><label>Fiança da Prisão</label><input id="rFianca" type="number" value="${r.fianca}"></div>
            <div><label>Juros hipoteca (%)</label><input id="rJuros" type="number" value="${r.jurosHipoteca}"></div>
          </div>
          <label>Dados</label>
          <select id="rDados">
            <option value="banqueiro" ${r.dados === 'banqueiro' ? 'selected' : ''}>Só o banqueiro informa o movimento (recomendado)</option>
            <option value="ambos" ${r.dados === 'ambos' ? 'selected' : ''}>Jogador digita os dados físicos ou rola no app</option>
            <option value="digitados" ${r.dados === 'digitados' ? 'selected' : ''}>Jogador digita os dados físicos</option>
            <option value="app" ${r.dados === 'app' ? 'selected' : ''}>Dados rolados no app</option>
          </select>
          <label>Fim de jogo</label>
          <select id="rFim">
            <option value="falencia" ${r.fimDeJogo === 'falencia' ? 'selected' : ''}>Último não falido</option>
            <option value="rodadas" ${r.fimDeJogo === 'rodadas' ? 'selected' : ''}>Limite de rodadas</option>
          </select>
          <label>Limite de rodadas (se escolhido acima)</label>
          <input id="rLimRod" type="number" value="${r.limiteRodadas}">
          <div style="margin-top:10px;display:grid;gap:6px">
            <label><input type="checkbox" id="rLeilao" style="width:auto" ${r.leilao ? 'checked' : ''}> Propriedade recusada vai a leilão</label>
            <label><input type="checkbox" id="rPote" style="width:auto" ${r.estacionamentoAcumula ? 'checked' : ''}> Impostos e multas acumulam na Parada Livre</label>
            <label><input type="checkbox" id="rDobro" style="width:auto" ${r.salarioDobro ? 'checked' : ''}> Salário em dobro ao parar exatamente no Início</label>
            <label><input type="checkbox" id="rPreso" style="width:auto" ${r.aluguelPreso ? 'checked' : ''}> Jogador preso continua recebendo aluguel</label>
            <label><input type="checkbox" id="rEmpQtd" style="width:auto" ${r.empresaPorQuantidade ? 'checked' : ''}> Aluguel de empresa multiplica pela quantidade de empresas do dono</label>
            <label><input type="checkbox" id="rUnif" style="width:auto" ${r.construcaoUniforme ? 'checked' : ''}> Construção uniforme obrigatória</label>
            <label><input type="checkbox" id="rBancoObra" style="width:auto" ${r.bancoAprovaConstrucao ? 'checked' : ''}> Banqueiro precisa aprovar construções (casas/hotéis)</label>
            <label><input type="checkbox" id="rCons" style="width:auto" ${r.consultor ? 'checked' : ''}> Consultor IA (comprar / não comprar)</label>
            <label><input type="checkbox" id="rPixAuth" style="width:auto" ${r.pixAuth ? 'checked' : ''}> Exigir autenticação PIX (Selfie ou Senha)</label>
            <label><input type="checkbox" id="rFotosTv" style="width:auto" ${r.fotosNaTv !== false ? 'checked' : ''}> 📸 TV mostra a foto da casa onde o jogador parou</label>
            <label><input type="checkbox" id="rReacoes" style="width:auto" ${r.reacoes !== false ? 'checked' : ''}> 😀 Jogadores podem mandar reações (emojis) para a TV</label>
            <label><input type="checkbox" id="rAnimacoes" style="width:auto" ${r.animacoes !== false ? 'checked' : ''}> ✨ TV anima as ações (aluguel, compra, obras, prisão...)</label>
          </div>
          <button id="btnSalvarRegras" class="sec" style="width:100%;margin-top:12px">Salvar regras</button>
        </div>
      `;

      atualizarJogadoresLobby();
      ligarTabsLobby();
      document.getElementById('btnEditarTab').onclick = () => { editandoTab = true; render(true); };
      const btnFecharPodio = document.getElementById('btnFecharPodio');
      if (btnFecharPodio) btnFecharPodio.onclick = () => enviar({ tipo: 'fecharPodio' }).catch(() => {});
      document.getElementById('btnSalvarRegras').onclick = () => enviar({
        tipo: 'regras',
        regras: {
          saldoInicial: Number(document.getElementById('rSaldo').value),
          salario: Number(document.getElementById('rSalario').value),
          fianca: Number(document.getElementById('rFianca').value),
          jurosHipoteca: Number(document.getElementById('rJuros').value),
          dados: document.getElementById('rDados').value,
          fimDeJogo: document.getElementById('rFim').value,
          limiteRodadas: Number(document.getElementById('rLimRod').value),
          leilao: document.getElementById('rLeilao').checked,
          estacionamentoAcumula: document.getElementById('rPote').checked,
          salarioDobro: document.getElementById('rDobro').checked,
          aluguelPreso: document.getElementById('rPreso').checked,
          construcaoUniforme: document.getElementById('rUnif').checked,
          empresaPorQuantidade: document.getElementById('rEmpQtd').checked,
          bancoAprovaConstrucao: document.getElementById('rBancoObra').checked,
          consultor: document.getElementById('rCons').checked,
          pixAuth: document.getElementById('rPixAuth').checked,
          fotosNaTv: document.getElementById('rFotosTv').checked,
          reacoes: document.getElementById('rReacoes').checked,
          animacoes: document.getElementById('rAnimacoes').checked,
        },
      }).then(() => BI.toast('Regras salvas!')).catch(() => {});
    }

    /* ---------- Movimento informado pelo banqueiro (total de casas + dupla) ---------- */
    let movTotal = 0;
    let movDupla = false;
    let movParaId = null;

    function duplaPossivel(t) { return t > 0 && t % 2 === 0; }
    function duplaObrigatoria(t) { return t === 2 || t === 12; }

    function renderCartaoMovimento(vezDe) {
      if (!vezDe) return '';
      if (movParaId !== vezDe.id) {
        movParaId = vezDe.id;
        movTotal = 0;
        movDupla = false;
      }
      const t = estado.turno;
      const dupla = duplaObrigatoria(movTotal) || (movDupla && duplaPossivel(movTotal));
      let status = '';
      if (vezDe.preso) {
        status = `<p class="mut">⛓️ ${BI.esc(vezDe.nome)} está preso (tentativa ${vezDe.tentativasPrisao + 1} de 3): só sai com dupla, fiança ou carta.</p>`;
      }
      if (!t.podeJogar) {
        return `
          <div class="card">
            <h2>🎲 Movimento de ${BI.esc(vezDe.nome)}</h2>
            <p>Registrado: <strong>${BI.esc(BI.textoDados(t))}</strong></p>
            <p class="mut">Resolva o que estiver pendente e passe a vez.</p>
            <button id="btnBancoPassar" class="ok" style="width:100%">Passar a vez ➡️</button>
          </div>
        `;
      }
      return `
        <div class="card destaque">
          <h2>🎲 Quantas casas ${BI.esc(vezDe.nome)} anda?</h2>
          ${t.jogou ? '<p class="mut">Tirou dupla: informe o novo movimento.</p>' : ''}
          ${status}
          <div class="dado-sel" id="movTotais">
            ${[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => `<button type="button" data-mov="${n}" class="${movTotal === n ? 'sel' : ''}">${n}</button>`).join('')}
          </div>
          <button type="button" id="btnMovDupla" class="${dupla ? 'warn' : 'sec'}" style="width:100%" ${!duplaPossivel(movTotal) || duplaObrigatoria(movTotal) ? 'disabled' : ''}>
            ${dupla ? '🎯 Foi DUPLA (joga de novo)' : 'Não foi dupla — toque se foi'}
          </button>
          <button id="btnBancoMover" class="ok" style="width:100%;margin-top:10px" ${movTotal ? '' : 'disabled'}>
            ${movTotal ? `Andar ${movTotal} casas${dupla ? ' (dupla)' : ''}` : 'Escolha o total'}
          </button>
          ${vezDe.preso ? `
            <div class="row" style="margin-top:8px">
              <button id="btnBancoFianca" class="warn peq" ${vezDe.saldo < estado.regras.fianca ? 'disabled' : ''}>Pagar fiança (${BI.fmt(estado.regras.fianca)})</button>
              ${vezDe.cartasSaida > 0 ? '<button id="btnBancoSaida" class="ok peq">Usar Saída Livre</button>' : ''}
            </div>
          ` : ''}
        </div>
      `;
    }

    function ligarCartaoMovimento() {
      document.querySelectorAll('[data-mov]').forEach((b) => {
        b.onclick = () => {
          movTotal = Number(b.dataset.mov);
          if (!duplaPossivel(movTotal)) movDupla = false;
          render(true);
        };
      });
      const btnDupla = document.getElementById('btnMovDupla');
      if (btnDupla) btnDupla.onclick = () => { movDupla = !movDupla; render(true); };
      const btnMover = document.getElementById('btnBancoMover');
      if (btnMover) {
        btnMover.onclick = () => {
          const dupla = duplaObrigatoria(movTotal) || (movDupla && duplaPossivel(movTotal));
          enviar({ tipo: 'dados', total: movTotal, dupla }).then(() => {
            movTotal = 0;
            movDupla = false;
            render(true);
          }).catch(() => {});
        };
      }
      const btnPassar = document.getElementById('btnBancoPassar');
      if (btnPassar) btnPassar.onclick = () => enviar({ tipo: 'encerrarVez' }).catch(() => {});
      const btnFianca = document.getElementById('btnBancoFianca');
      if (btnFianca) btnFianca.onclick = () => enviar({ tipo: 'fianca' }).catch(() => {});
      const btnSaida = document.getElementById('btnBancoSaida');
      if (btnSaida) btnSaida.onclick = () => enviar({ tipo: 'cartaSaida' }).catch(() => {});
    }

    function renderJogando() {
      telaAtual = 'jogando';
      const vezDe = estado.jogadores.find((j) => j.id === estado.turno.jogadorId);
      const vivos = estado.jogadores.filter((j) => !j.falido);
      const pedidos = estado.pedidosObra || [];
      const qtdAlertas = pedidos.length + (estado.pendente ? 1 : 0) + (estado.vistoria ? 1 : 0);

      let pendHtml = '';
      if (pedidos.length) {
        pendHtml += `
          <div class="card destaque">
            <h2>🏗️ Pedidos de Construção (${pedidos.length})</h2>
            <p class="mut">Jogadores aguardando liberação do Banco para construir:</p>
            ${pedidos.map((ped) => {
              const j = estado.jogadores.find((x) => x.id === ped.jogadorId);
              const c = estado.edicao.casas[ped.casa];
              return `
                <div class="prop" style="border-left-color:${BI.corGrupo(estado, c?.grupo)}">
                  <div class="row" style="justify-content:space-between">
                    <span><strong>${BI.esc(j?.nome || '?')}</strong> quer construir <strong>${ped.nivel === 5 ? '1 HOTEL 🏨' : `${ped.nivel}ª casa 🏠`}</strong> em <strong>${BI.esc(c?.nome || '')}</strong></span>
                    <span class="mut">${BI.fmt(ped.custo)}</span>
                  </div>
                  <div class="acoes">
                    <button class="peq ok" data-obra-ok="${ped.id}">✅ Liberar obra</button>
                    <button class="peq bad" data-obra-nao="${ped.id}">❌ Recusar</button>
                    <button class="peq sec" data-bver-prop="${ped.casa}">🃏 Ver carta</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `;
      }
      if (estado.pendente?.tipo === 'leilao') {
        const c = estado.edicao.casas[estado.pendente.casa];
        pendHtml += `
          <div class="card destaque">
            <h2>🔨 Leilão: ${BI.esc(c.nome)}</h2>
            <label>Vencedor</label>
            <select id="lVenc">${vivos.map((j) => `<option value="${j.id}">${BI.esc(j.nome)} (${BI.fmt(j.saldo)})</option>`).join('')}</select>
            <label>Valor do lance</label>
            <input id="lVal" type="number" min="1" value="${c.preco}">
            <div class="row" style="margin-top:10px">
              <button id="btnLeilaoOk" class="ok">Confirmar arremate</button>
              <button id="btnLeilaoCanc" class="sec">Sem vencedor</button>
            </div>
          </div>
        `;
      } else if (estado.pendente?.tipo === 'compra') {
        const c = estado.edicao.casas[estado.pendente.casa];
        pendHtml += `
          <div class="card destaque">
            <h2>🏠 Compra pendente (${BI.esc(vezDe?.nome || '')})</h2>
            <p>${BI.esc(c.nome)} — <strong>${BI.fmt(c.preco)}</strong></p>
            <div class="row">
              <button id="btnBancoComprar" class="ok" ${(vezDe?.saldo || 0) < c.preco ? 'disabled' : ''}>Comprar pelo jogador</button>
              <button id="btnBancoRecusar" class="sec">Recusar</button>
              <button class="sec peq" data-bver-prop="${estado.pendente.casa}" style="flex:none">🃏 Carta</button>
            </div>
          </div>
        `;
      } else if (estado.pendente?.tipo === 'sorte') {
        const cartas = estado.edicao.cartasSorte || [];
        pendHtml += `
          <div class="card destaque">
            <h2>🃏 ${BI.esc(estado.edicao.nomeCartas || 'Notícias')} pendente (${BI.esc(vezDe?.nome || '')})</h2>
            <p class="mut">Se o celular do jogador estiver indisponível, aplique a carta aqui:</p>
            <select id="bCartaIdx">
              ${cartas.map((ct, idx) => `<option value="${idx}">${BI.esc(ct.titulo ? ct.titulo + ' — ' : '')}${BI.esc(ct.texto)}${ct.valor ? ' ' + BI.fmt(ct.valor) : ''}</option>`).join('')}
            </select>
            <div class="row" style="margin-top:8px">
              <button id="btnBancoCarta" class="ok">Aplicar carta</button>
              <button id="btnBancoCartaNada" class="sec">Sem efeito</button>
            </div>
          </div>
        `;
      }

      const vist = estado.vistoria;
      const vistoriaHtml = vist ? `
        <div class="card destaque">
          <h2>📸 Vistoria do tabuleiro</h2>
          ${BI.vistoriaStatusHTML(estado)}
          <button id="btnVistoriaCancelar" class="bad peq" style="width:100%;margin-top:8px">Cancelar vistoria</button>
        </div>
      ` : `
        <div class="card">
          <h2>📸 Vistoria do tabuleiro</h2>
          <p class="mut">O tabuleiro virtual ficou diferente do físico? Escolha um jogador: ele recebe um aviso, fotografa o tabuleiro, marca as diferenças e <strong>todos os jogadores votam</strong> antes de corrigir.</p>
          <label>Quem vai fotografar</label>
          <select id="vJog">${vivos.map((j) => `<option value="${j.id}">${BI.esc(j.nome)}</option>`).join('')}</select>
          <button id="btnVistoriaPedir" class="ok" style="width:100%;margin-top:8px">📸 Pedir foto do tabuleiro</button>
        </div>
      `;

      let corpoAba = '';
      if (abaBanco === 'controle') {
        corpoAba = `
          ${pendHtml}
          ${vist ? vistoriaHtml : ''}
          ${renderCartaoMovimento(vezDe)}
          ${dadosVirtuaisHTML()}
          ${efeitosTvHTML()}
          ${vist ? '' : vistoriaHtml}

          <div class="card">
            <h2>💵 Pagar ou cobrar pelo Banco</h2>
            <label>Jogador</label>
            <select id="mJog">${vivos.map((j) => `<option value="${j.id}">${BI.esc(j.nome)} (${BI.fmt(j.saldo)})</option>`).join('')}</select>
            <label>Valor</label>
            <input id="mVal" type="number" min="1" placeholder="Ex: 2000">
            <label>Motivo</label>
            <input id="mMot" placeholder="Ex: Prêmio / Ajuste">
            <div class="row" style="margin-top:10px">
              <button id="btnPagar" class="ok">+ Pagar ao jogador</button>
              <button id="btnCobrar" class="bad">- Cobrar do jogador</button>
            </div>
          </div>

          <div class="card">
            <h2>📍 Corrigir posição de peão</h2>
            <label>Jogador</label>
            <select id="cJog">${vivos.map((j) => `<option value="${j.id}">${BI.esc(j.nome)} (casa ${j.posicao})</option>`).join('')}</select>
            <label>Casa de destino</label>
            <select id="cCasa">${estado.edicao.casas.map((c, i) => `<option value="${i}">${i} - ${BI.esc(c.nome)}</option>`).join('')}</select>
            <button id="btnCorrigir" class="sec" style="width:100%;margin-top:8px">Mover (sem cobrar)</button>
          </div>
        `;
      } else if (abaBanco === 'cofre') {
        const todasProps = [];
        let imoveisBanco = 0, empBanco = 0, totalCasas = 0, totalHoteis = 0;
        estado.edicao.casas.forEach((c, i) => {
          const pr = estado.props[i];
          if (!pr) return;
          todasProps.push({ i, c, pr });
          if (!pr.dono) {
            if (c.tipo === 'empresa') empBanco++;
            else imoveisBanco++;
          }
          if (pr.casas >= 5) totalHoteis++;
          else totalCasas += pr.casas || 0;
        });
        const cartasSorte = estado.edicao.cartasSorte || [];
        let listaHtml = '';
        if (filtroCofre === 'sorte') {
          listaHtml = cartasSorte.map((ct, idx) => `
            <div class="prop" style="border-left-color:${ct.tipo === 'reves' ? '#ef4444' : '#facc15'}">
              <div class="row" style="justify-content:space-between">
                <span>${BI.iconeCarta(ct, estado.edicao.nomeCartas)} <strong>${BI.esc(ct.titulo || estado.edicao.nomeCartas || 'Notícias')}</strong></span>
                <button class="peq sec" data-bver-sorte="${idx}" style="flex:none">🃏 Ver carta</button>
              </div>
              <div class="mut" style="margin-top:4px">${BI.esc(ct.texto)} ${ct.valor ? `<strong>${BI.fmt(ct.valor)}</strong>` : ''}</div>
            </div>
          `).join('');
        } else {
          const filtradas = todasProps.filter(({ c, pr }) => {
            if (filtroCofre === 'banco') return !pr.dono;
            if (filtroCofre === 'jogadores') return Boolean(pr.dono);
            if (filtroCofre === 'empresas') return c.tipo === 'empresa';
            return true;
          });
          listaHtml = filtradas.length ? filtradas.map(({ i, c, pr }) => {
            const dono = pr.dono ? estado.jogadores.find((j) => j.id === pr.dono) : null;
            const cor = c.tipo === 'propriedade' ? BI.corGrupo(estado, c.grupo) : '#94a3b8';
            return `
              <div class="prop" style="border-left-color:${cor}">
                <div class="row" style="justify-content:space-between">
                  <span><strong>${BI.esc(c.nome)}</strong> ${BI.prediosTexto(pr.casas)}</span>
                  <span class="tag">${dono ? BI.esc(dono.nome) : '🏦 No Banco'}</span>
                </div>
                <div class="mut" style="margin-top:2px">
                  ${c.tipo === 'empresa' ? `Companhia · ${BI.fmt(c.preco)}` : `Imóvel · ${BI.fmt(c.preco)} · Aluguel ${BI.fmt(pr.aluguelAtual)}`}
                  ${pr.hipotecada ? ' · <strong style="color:var(--warn)">HIPOTECADA</strong>' : ''}
                </div>
                <div class="acoes">
                  <button class="peq sec" data-bver-prop="${i}">🃏 Ver carta</button>
                  ${!dono ? `<button class="peq ok" data-bentregar="${i}">Entregar / Vender</button>` : ''}
                  ${dono && c.tipo === 'propriedade' && pr.grupoCompleto && !pr.hipotecada && pr.casas < 5 ? `<button class="peq ok" data-bconst="${i}" data-bjog="${dono.id}">+ ${pr.casas === 4 ? 'Hotel' : 'Casa'}</button>` : ''}
                  ${dono && pr.casas > 0 ? `<button class="peq warn" data-bvender-casa="${i}" data-bjog="${dono.id}">- Casa</button>` : ''}
                  ${dono ? `<button class="peq bad" data-brecolher="${i}">Recolher ao Banco</button>` : ''}
                </div>
              </div>
            `;
          }).join('') : '<p class="mut">Nenhum título neste filtro.</p>';
        }

        corpoAba = `
          <div class="card">
            <h2>🏦 Cofre de Títulos e Cartas do Banco</h2>
            <p class="mut">
              No cofre: <strong>${imoveisBanco}</strong> imóveis · <strong>${empBanco}</strong> empresas/ações · <strong>${cartasSorte.length}</strong> cartas de ${BI.esc(estado.edicao.nomeCartas || 'Notícias')}<br>
              Construídos no tabuleiro: <strong>${totalCasas}</strong> casas · <strong>${totalHoteis}</strong> hotéis
            </p>
            <div class="filtros-bar">
              <button class="${filtroCofre === 'banco' ? 'ativo' : ''}" data-fcofre="banco">🏦 No Banco (${imoveisBanco + empBanco})</button>
              <button class="${filtroCofre === 'jogadores' ? 'ativo' : ''}" data-fcofre="jogadores">👥 Vendidas</button>
              <button class="${filtroCofre === 'empresas' ? 'ativo' : ''}" data-fcofre="empresas">🏢 Empresas (6)</button>
              <button class="${filtroCofre === 'sorte' ? 'ativo' : ''}" data-fcofre="sorte">🃏 ${BI.esc(estado.edicao.nomeCartas || 'Notícias')} (${cartasSorte.length})</button>
            </div>
            ${listaHtml}
          </div>
        `;
      } else if (abaBanco === 'jogadores') {
        const ranking = [...estado.jogadores].sort((a, b) => (a.falido - b.falido) || (b.patrimonio - a.patrimonio));
        corpoAba = `
          <div class="card">
            <h2>👥 Jogadores na Partida (${estado.jogadores.length})</h2>
            ${ranking.map((j) => {
              const qtdProps = Object.values(estado.props).filter((pr) => pr.dono === j.id).length;
              const div = (j.dividas || []).reduce((a, d) => a + d.valor, 0);
              return `
                <div class="jog-tv ${estado.turno.jogadorId === j.id ? 'vez' : ''} ${j.falido ? 'falido' : ''}">
                  ${BI.avatarHTML(j)}
                  <div>
                    <strong>${BI.esc(j.nome)}</strong> ${j.preso ? '⛓️' : ''} ${j.falido ? '(Saiu/Falido)' : ''}
                    <div class="mut">${qtdProps} título(s) · Casa ${j.posicao} · IA: ${BI.esc(j.perfilAtual || j.perfil)}</div>
                    ${div > 0 ? `<div class="neg" style="font-size:.8rem">Dívida: ${BI.fmt(div)}</div>` : ''}
                  </div>
                  <div class="val">
                    <div class="${j.saldo <= 0 ? 'neg' : 'pos'}">${BI.fmt(j.saldo)}</div>
                    <div class="mut">Patr. ${BI.fmt(j.patrimonio)}</div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `;
      } else {
        const logs = [...estado.log].slice(-40).reverse();
        corpoAba = `
          <div class="card">
            <h2>📜 Extrato completo</h2>
            <div class="log">
              ${logs.map((l) => {
                const link = l.comp ? `<button type="button" class="pix-comp-link" data-comp="${BI.esc(l.comp)}">🤳 Ver selfie</button>` : '';
                return `<div class="${l.tipo}">${BI.esc(l.msg)}${link}</div>`;
              }).join('')}
            </div>
          </div>
        `;
      }

      const modalHtml = modalCartaBanco ? `
        <div class="modal-carta">
          ${modalCartaBanco.tipo === 'prop'
            ? BI.cartaPropriedadeHTML(estado, modalCartaBanco.idx)
            : BI.cartaSorteHTML(estado.edicao.cartasSorte?.[modalCartaBanco.idx], estado.edicao.nomeCartas)}
          <button id="btnFecharModalBanco" class="sec" style="margin-top:12px;min-width:180px">Fechar carta</button>
        </div>
      ` : '';

      app.innerHTML = `
        <div class="card">
          <div class="row" style="justify-content:space-between">
            <h1>🏦 Banqueiro · Rodada ${estado.rodada}</h1>
            <button id="btnDesfazer" class="warn peq" ${estado.podeDesfazer ? '' : 'disabled'}>↩️ Desfazer</button>
          </div>
          <p class="mut">Vez de: <strong>${BI.esc(vezDe?.nome || '—')}</strong> · Fase: ${BI.esc(estado.fase)}</p>
          <div class="row">
            <a class="btn sec peq" href="/tv" target="_blank">📺 TV</a>
            ${estado.fase === 'jogando' ? '<button id="btnEncerrar" class="bad peq">Encerrar partida</button>' : ''}
            <button id="btnNova" class="sec peq">Nova partida</button>
          </div>
        </div>

        <div class="banco-tabs">
          <button data-btab="controle" class="${abaBanco === 'controle' ? 'ativo' : ''}">🎮 Controle${qtdAlertas ? `<span class="badge-notif">${qtdAlertas}</span>` : ''}</button>
          <button data-btab="cofre" class="${abaBanco === 'cofre' ? 'ativo' : ''}">🏦 Cartas</button>
          <button data-btab="jogadores" class="${abaBanco === 'jogadores' ? 'ativo' : ''}">👥 Jogadores</button>
          <button data-btab="extrato" class="${abaBanco === 'extrato' ? 'ativo' : ''}">📜 Extrato</button>
        </div>

        ${corpoAba}
        ${modalHtml}
      `;

      document.querySelectorAll('[data-btab]').forEach((b) => {
        b.onclick = () => { abaBanco = b.dataset.btab; render(true); };
      });
      document.querySelectorAll('[data-fcofre]').forEach((b) => {
        b.onclick = () => { filtroCofre = b.dataset.fcofre; render(true); };
      });
      document.querySelectorAll('[data-bver-prop]').forEach((b) => {
        b.onclick = () => { modalCartaBanco = { tipo: 'prop', idx: Number(b.dataset.bverProp) }; render(true); };
      });
      document.querySelectorAll('[data-bver-sorte]').forEach((b) => {
        b.onclick = () => { modalCartaBanco = { tipo: 'sorte', idx: Number(b.dataset.bverSorte) }; render(true); };
      });
      const btnFecharModal = document.getElementById('btnFecharModalBanco');
      if (btnFecharModal) btnFecharModal.onclick = () => { modalCartaBanco = null; render(true); };

      document.querySelectorAll('[data-obra-ok]').forEach((b) => {
        b.onclick = () => enviar({ tipo: 'aprovarConstrucao', pedidoId: b.dataset.obraOk, aprovar: true }).then(() => BI.toast('Obra liberada!')).catch(() => {});
      });
      document.querySelectorAll('[data-obra-nao]').forEach((b) => {
        b.onclick = () => enviar({ tipo: 'aprovarConstrucao', pedidoId: b.dataset.obraNao, aprovar: false }).then(() => BI.toast('Pedido recusado.')).catch(() => {});
      });

      document.querySelectorAll('[data-bentregar]').forEach((b) => {
        b.onclick = () => {
          const i = Number(b.dataset.bentregar);
          const c = estado.edicao.casas[i];
          if (!vivos.length) return;
          const nomes = vivos.map((j, idx) => `${idx + 1} - ${j.nome} (${BI.fmt(j.saldo)})`).join('\n');
          const esc = Number(prompt(`Entregar "${c.nome}" para qual jogador?\n${nomes}`, '1'));
          const alvo = vivos[esc - 1];
          if (!alvo) return;
          const valStr = prompt(`Valor a cobrar de ${alvo.nome} (digite 0 para entregar sem cobrar):`, String(c.preco || 0));
          if (valStr === null) return;
          const valor = Number(valStr);
          if (!Number.isFinite(valor) || valor < 0) return;
          enviar({ tipo: 'atribuirPropriedade', casa: i, jogadorId: alvo.id, cobrar: valor > 0, valor }).then(() => BI.toast('Título entregue!')).catch(() => {});
        };
      });
      document.querySelectorAll('[data-brecolher]').forEach((b) => {
        b.onclick = () => {
          const i = Number(b.dataset.brecolher);
          if (!confirm(`Recolher "${estado.edicao.casas[i].nome}" de volta ao cofre do Banco?`)) return;
          enviar({ tipo: 'atribuirPropriedade', casa: i, jogadorId: 'banco' }).then(() => BI.toast('Título devolvido ao cofre!')).catch(() => {});
        };
      });
      document.querySelectorAll('[data-bconst]').forEach((b) => {
        b.onclick = () => enviar({ tipo: 'construir', casa: Number(b.dataset.bconst), jogadorId: b.dataset.bjog }).then(() => BI.toast('Construção liberada!')).catch(() => {});
      });
      document.querySelectorAll('[data-bvender-casa]').forEach((b) => {
        b.onclick = () => enviar({ tipo: 'venderCasa', casa: Number(b.dataset.bvenderCasa), jogadorId: b.dataset.bjog }).then(() => BI.toast('Construção vendida.')).catch(() => {});
      });

      document.getElementById('btnDesfazer').onclick = () => enviar({ tipo: 'desfazer' }).catch(() => {});
      const btnEnc = document.getElementById('btnEncerrar');
      if (btnEnc) btnEnc.onclick = () => {
        if (!confirm('Encerrar a partida agora?\n\nA TV mostra o pódio e o servidor APAGA tudo: jogadores, jogadas, fotos, extratos e o Desfazer. Não dá para voltar atrás.')) return;
        enviar({ tipo: 'encerrarPartida' }).then(() => BI.toast('🏆 Partida encerrada. Servidor zerado.')).catch(() => {});
      };
      document.getElementById('btnNova').onclick = () => {
        const manter = confirm('OK = manter os mesmos jogadores\nCancelar = começar sala vazia');
        enviar({ tipo: 'novaPartida', manterJogadores: manter }).catch(() => {});
      };
      ligarCartaoMovimento();
      const btnPag = document.getElementById('btnPagar');
      if (btnPag) {
        btnPag.onclick = () => enviar({ tipo: 'bancoPaga', jogadorId: document.getElementById('mJog').value, valor: Number(document.getElementById('mVal').value), motivo: document.getElementById('mMot').value }).then(() => BI.toast('Pago!')).catch(() => {});
        document.getElementById('btnCobrar').onclick = () => enviar({ tipo: 'bancoCobra', jogadorId: document.getElementById('mJog').value, valor: Number(document.getElementById('mVal').value), motivo: document.getElementById('mMot').value }).then(() => BI.toast('Cobrado!')).catch(() => {});
      }
      document.querySelectorAll('[data-modo-dados]').forEach((b) => {
        b.onclick = () => enviar({ tipo: 'modoDados', modo: b.dataset.modoDados })
          .then(() => BI.toast(b.dataset.modoDados === 'app' ? '🎲 Dados virtuais ligados!' : 'Modo dos dados alterado.'))
          .catch(() => {});
      });
      document.querySelectorAll('[data-efeito-tv]').forEach((cb) => {
        cb.onchange = () => {
          const chave = cb.dataset.efeitoTv;
          const nome = chave === 'reacoes' ? 'Reações' : 'Fotos na TV';
          enviar({ tipo: 'efeitosTv', [chave]: cb.checked })
            .then(() => BI.toast(`${nome} ${cb.checked ? 'ligadas' : 'desligadas'}.`))
            .catch(() => { cb.checked = !cb.checked; });
        };
      });
      const btnVPedir = document.getElementById('btnVistoriaPedir');
      if (btnVPedir) {
        btnVPedir.onclick = () => {
          const id = document.getElementById('vJog').value;
          enviar({ tipo: 'vistoriaPedir', jogadorId: id }).then(() => BI.toast('Pedido enviado ao celular do jogador!')).catch(() => {});
        };
      }
      const btnVCanc = document.getElementById('btnVistoriaCancelar');
      if (btnVCanc) btnVCanc.onclick = () => { if (confirm('Cancelar a vistoria do tabuleiro?')) enviar({ tipo: 'vistoriaCancelar' }).catch(() => {}); };
      const btnCor = document.getElementById('btnCorrigir');
      if (btnCor) {
        btnCor.onclick = () => enviar({ tipo: 'corrigirPosicao', jogadorId: document.getElementById('cJog').value, casa: Number(document.getElementById('cCasa').value) }).then(() => BI.toast('Posição corrigida.')).catch(() => {});
      }
      const btnLOk = document.getElementById('btnLeilaoOk');
      if (btnLOk) {
        btnLOk.onclick = () => enviar({ tipo: 'leilao', vencedorId: document.getElementById('lVenc').value, valor: Number(document.getElementById('lVal').value) }).catch(() => {});
        document.getElementById('btnLeilaoCanc').onclick = () => enviar({ tipo: 'leilao', cancelar: true }).catch(() => {});
      }
      const btnBComp = document.getElementById('btnBancoComprar');
      if (btnBComp) {
        btnBComp.onclick = () => enviar({ tipo: 'comprar' }).catch(() => {});
        document.getElementById('btnBancoRecusar').onclick = () => enviar({ tipo: 'recusar' }).catch(() => {});
      }
      const btnBCarta = document.getElementById('btnBancoCarta');
      if (btnBCarta) {
        btnBCarta.onclick = () => {
          const ct = estado.edicao.cartasSorte[Number(document.getElementById('bCartaIdx').value)];
          if (ct) enviar({ ...ct, tipo: 'sorte', cartaTipo: ct.tipo }).catch(() => {});
        };
        document.getElementById('btnBancoCartaNada').onclick = () => enviar({ tipo: 'sorte', efeito: 'nada' }).catch(() => {});
      }
    }

    function render(forcar = false) {
      if (!estado) return;
      if (!autenticado) {
        if (telaAtual === 'login' && !forcar) return;
        return renderLogin();
      }
      if (editandoTab && estado.fase === 'lobby') {
        if (telaAtual === 'editor' && !forcar) return;
        return renderEditorTabuleiro();
      }
      if (estado.fase === 'lobby' && abaLobby === 'inventario') {
        if (telaAtual === 'inventario' && !forcar) return;
        return renderInventario();
      }
      if (estado.fase === 'lobby') {
        if (telaAtual === 'lobby' && !forcar) {
          atualizarJogadoresLobby();
          return;
        }
        return renderLobby();
      }
      if (!forcar && BI.estaEditando(app)) {
        renderPendente = true;
        return;
      }
      renderPendente = false;
      renderJogando();
    }

    BI.conectar((novo) => {
      estado = novo;
      if (pin && !autenticado) {
        BI.acao({ tipo: 'loginBanco', pin }, { silencioso: true }).then(() => { autenticado = true; render(true); }).catch(() => { pin = ''; sessionStorage.removeItem(STORAGE_PIN); render(true); });
      } else {
        render();
      }
    }, { segurar: 'cel', aviso: true }); // a TV mostra a jogada primeiro; o celular atualiza depois
  })();
