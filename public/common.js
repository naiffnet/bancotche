'use strict';
/**
 * Funções compartilhadas entre Celular, TV e Banqueiro.
 */
const BI = (() => {
  const CORES = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#00acc1', '#ec407a'];
  const DADOS_EMOJI = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

  function fmt(v) {
    return '$ ' + Math.round(Number(v) || 0).toLocaleString('pt-BR');
  }

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function toast(msg, erro = false) {
    let box = document.getElementById('toast');
    if (!box) {
      box = document.createElement('div');
      box.id = 'toast';
      document.body.appendChild(box);
    }
    const el = document.createElement('div');
    if (erro) el.className = 'erro';
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  async function acao(corpo, opts = {}) {
    const res = await fetch('/api/acao', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    });
    const dados = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = dados.erro || 'Erro ao executar ação.';
      if (!opts.silencioso) toast(msg, true);
      throw new Error(msg);
    }
    return dados;
  }

  /** Indica se o usuário está digitando em algum campo ou com painel expansível aberto. */
  function estaEditando(container) {
    if (!container) return false;
    const ativo = document.activeElement;
    if (ativo && container.contains(ativo)) {
      const tag = ativo.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (tag === 'INPUT' && !['button', 'submit', 'checkbox', 'radio', 'file'].includes(ativo.type)) return true;
    }
    if (container.querySelector('details[open]')) return true;
    return false;
  }

  /**
   * Recebe o estado em tempo real (SSE). Com { atualizarACada: ms }, também busca o estado
   * de tempos em tempos e reabre a conexão se ela caiu (navegadores de TV costumam derrubá-la).
   */
  /* ---------- Relógio do servidor e espera pela TV ---------- */
  let difRelogio = 0; // relógio do servidor menos o deste aparelho (TVs costumam estar com a hora errada)
  const agoraServidor = () => Date.now() + difRelogio;

  /** Aviso no celular enquanto a TV encena a jogada (dados, caminhada, ação da casa). */
  let avisoEl = null;
  let avisoTimer = null;
  function avisoEspera(ate, verAgora) {
    clearInterval(avisoTimer);
    if (!ate) {
      if (avisoEl) avisoEl.remove();
      avisoEl = null;
      return;
    }
    if (!avisoEl) {
      avisoEl = document.createElement('div');
      avisoEl.className = 'espera-tv';
      avisoEl.innerHTML = `<div class="espera-tv-caixa"><div class="espera-tv-icone">📺</div><div class="espera-tv-titulo">Jogada em andamento</div><div class="espera-tv-sub">Acompanhe na TV… <span class="espera-tv-seg"></span></div><button class="sec espera-tv-ver" type="button">Ver agora</button></div>`;
      document.body.appendChild(avisoEl);
    }
    avisoEl.querySelector('.espera-tv-ver').onclick = verAgora;
    const seg = avisoEl.querySelector('.espera-tv-seg');
    const tique = () => { seg.textContent = `${Math.max(1, Math.ceil((ate - agoraServidor()) / 1000))}s`; };
    tique();
    avisoTimer = setInterval(tique, 500);
  }

  /**
   * Segura o estado novo até a TV terminar de encenar a jogada (s.revelar.tv ou .cel).
   * Assim saldos, histórico, cartas e botões só aparecem depois da animação, na ordem certa.
   */
  function criarEspera(exibir, opcoes) {
    const chave = opcoes.segurar === 'tv' ? 'tv' : 'cel';
    let primeira = true;
    let ultimo = null;
    let timer = null;
    let liberadoAte = 0;
    function avaliar() {
      clearTimeout(timer);
      const s = ultimo;
      if (!s) return;
      const ate = (s.revelar && s.revelar[chave]) || 0;
      const falta = ate - agoraServidor();
      if (falta <= 0 || ate <= liberadoAte) {
        if (opcoes.aviso) avisoEspera(null);
        exibir(s);
        return;
      }
      if (opcoes.aviso && falta > 700) avisoEspera(ate, () => { liberadoAte = ate; avaliar(); });
      timer = setTimeout(avaliar, Math.min(falta + 40, 60000));
    }
    return (s) => {
      if (s && typeof s.agora === 'number') difRelogio = s.agora - Date.now();
      ultimo = s;
      if (opcoes.aoChegar) opcoes.aoChegar(s, primeira);
      if (primeira) {
        // Acabou de abrir a tela: mostra o estado como está (sem reencenar jogadas antigas)
        primeira = false;
        exibir(s);
        return;
      }
      avaliar();
    };
  }

  function conectar(aoReceber, opcoes = {}) {
    let es = null;
    let offlineEl = null;
    // O servidor foi reiniciado (versão nova)? Recarrega a página para pegar o código novo.
    let versaoVista = null;
    const receberOriginal = opcoes.segurar ? criarEspera(aoReceber, opcoes) : aoReceber;
    aoReceber = (s) => {
      if (s && s.versaoServidor) {
        if (versaoVista && s.versaoServidor !== versaoVista && !estaEditando(document.body)) {
          location.reload();
          return;
        }
        versaoVista = s.versaoServidor;
      }
      receberOriginal(s);
    };
    function setOffline(off) {
      if (off && !offlineEl) {
        offlineEl = document.createElement('div');
        offlineEl.className = 'offline';
        offlineEl.textContent = 'Sem conexão com o servidor local. Reconectando...';
        document.body.appendChild(offlineEl);
      } else if (!off && offlineEl) {
        offlineEl.remove();
        offlineEl = null;
      }
    }
    function abrir() {
      es = new EventSource('/api/eventos');
      es.onopen = () => setOffline(false);
      es.onmessage = (ev) => {
        setOffline(false);
        try {
          aoReceber(JSON.parse(ev.data));
        } catch (e) {
          console.error(e);
        }
      };
      es.onerror = () => {
        setOffline(true);
      };
    }
    abrir();
    let timer = null;
    if (opcoes.atualizarACada > 0) {
      timer = setInterval(async () => {
        // Conexão em tempo real caiu de vez? Abre de novo.
        if (!es || es.readyState === 2) {
          try { es && es.close(); } catch {}
          abrir();
        }
        try {
          const r = await fetch('/api/estado', { cache: 'no-store' });
          if (!r.ok) throw new Error(String(r.status));
          setOffline(false);
          aoReceber(await r.json());
        } catch {
          setOffline(true);
        }
      }, opcoes.atualizarACada);
    }
    // Rede de segurança: sem a conexão em tempo real, busca o estado a cada poucos segundos
    let timerReserva = null;
    if (opcoes.reserva > 0) {
      timerReserva = setInterval(async () => {
        if (es && es.readyState === 1) return; // tempo real funcionando
        try {
          const r = await fetch('/api/estado', { cache: 'no-store' });
          if (r.ok) aoReceber(await r.json());
        } catch { /* tenta de novo */ }
      }, opcoes.reserva);
    }
    return () => { es && es.close(); if (timer) clearInterval(timer); if (timerReserva) clearInterval(timerReserva); };
  }

  function avatarHTML(p, cls = '') {
    if (!p) return '';
    const estilo = `border-color:${esc(p.cor)};background:${esc(p.cor)}`;
    if (p.fotoV > 0) {
      return `<img class="avatar ${cls}" style="${estilo}" src="/api/foto/${esc(p.id)}?v=${p.fotoV}" alt="${esc(p.nome)}">`;
    }
    if (p.avatar) {
      return `<img class="avatar ${cls}" style="${estilo}" src="/avatares/${esc(p.avatar)}.jpg" alt="${esc(p.nome)}">`;
    }
    const inicial = esc((p.nome || '?').trim().slice(0, 2).toUpperCase());
    return `<span class="avatar ${cls}" style="${estilo}">${inicial}</span>`;
  }

  /** Redimensiona foto da câmera/galeria para JPEG leve (~30KB), compatível com fotos grandes de celular. */
  /** Reduz a foto para JPEG. Por padrão recorta um quadrado (perfil); { inteira: true } mantém a foto toda. */
  async function comprimirFoto(file, maxLado = 280, opcoes = {}) {
    if (!file) throw new Error('Nenhuma foto selecionada.');

    function desenharNoCanvas(fonte, w, h) {
      if (!w || !h) throw new Error('Dimensões da imagem inválidas.');
      const c = document.createElement('canvas');
      const ctx = c.getContext('2d');
      if (opcoes.inteira) {
        const escala = Math.min(1, maxLado / Math.max(w, h));
        c.width = Math.round(w * escala);
        c.height = Math.round(h * escala);
        ctx.drawImage(fonte, 0, 0, w, h, 0, 0, c.width, c.height);
      } else {
        const lado = Math.min(w, h);
        const sx = (w - lado) / 2;
        const sy = (h - lado) / 2;
        c.width = maxLado;
        c.height = maxLado;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, maxLado, maxLado);
        ctx.drawImage(fonte, sx, sy, lado, lado, 0, 0, maxLado, maxLado);
      }
      let out = c.toDataURL('image/jpeg', opcoes.qualidade || 0.8);
      if (!out || out.length < 100 || !out.startsWith('data:image/')) {
        out = c.toDataURL('image/png');
      }
      if (!out || out.length < 100 || !out.startsWith('data:image/')) {
        throw new Error('Não foi possível converter a foto.');
      }
      return out;
    }

    // 1) Tenta createImageBitmap (ideal no Android/iOS para fotos 12MP-50MP + orientação EXIF)
    if (typeof createImageBitmap === 'function') {
      try {
        const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
        try {
          return desenharNoCanvas(bmp, bmp.width, bmp.height);
        } finally {
          if (typeof bmp.close === 'function') bmp.close();
        }
      } catch {
        // segue para fallback com FileReader + Image
      }
    }

    // 2) Fallback com FileReader (mais estável que blob URL em alguns navegadores móveis)
    const dataUrl = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(new Error('Não foi possível ler o arquivo da foto.'));
      fr.readAsDataURL(file);
    });

    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          resolve(desenharNoCanvas(img, img.naturalWidth || img.width, img.naturalHeight || img.height));
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('Formato de foto não suportado pelo navegador (tente JPEG/PNG ou tire outra foto).'));
      img.src = dataUrl;
    });
  }

  const MODOS_DADOS = {
    banqueiro: 'Banqueiro informa o movimento',
    digitados: 'Dados físicos (cada jogador digita)',
    app: 'Dados rolados no app',
    ambos: 'Jogador digita ou rola no app',
  };

  /** Texto curto do último movimento ("3 e 4", sem a soma; ou "7 casas" quando o banqueiro informou o total). */
  function textoDados(turno) {
    const d = turno?.dados;
    if (!d) return '—';
    const dupla = d[0] === d[1] ? ' (dupla)' : '';
    return turno.porTotal ? `${d[0] + d[1]} casas${dupla}` : `${d[0]} e ${d[1]}${dupla}`;
  }

  /** Cor aceita dentro de style="...": #hex, rgb()/hsl() ou nome simples. Qualquer outra coisa vira cinza. */
  const COR_SEGURA = /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([\d\s.,%]+\)|[a-z]{3,20})$/i;
  function corGrupo(estado, grupo) {
    const cor = String(estado?.edicao?.grupos?.[grupo]?.cor || '');
    return COR_SEGURA.test(cor) ? cor : '#64748b';
  }

  /**
   * Abre a selfie de um PIX numa janela sobre a página. A imagem é buscada com o PIN do
   * banqueiro ou o token do jogador no cabeçalho (o servidor recusa quem não participou do PIX).
   */
  async function abrirComprovante(pixId, cred = {}) {
    const headers = {};
    if (cred.pin) headers['X-Pin'] = cred.pin;
    if (cred.token) headers['X-Token'] = cred.token;
    let url;
    try {
      const r = await fetch(`/api/comprovante/${encodeURIComponent(pixId)}`, { headers, cache: 'no-store' });
      if (!r.ok) {
        const dados = await r.json().catch(() => ({}));
        throw new Error(dados.erro || 'Não foi possível abrir a selfie.');
      }
      url = URL.createObjectURL(await r.blob());
    } catch (e) {
      toast(e.message, true);
      return;
    }
    const fundo = document.createElement('div');
    fundo.className = 'comp-modal';
    fundo.innerHTML = `<figure><img alt="Selfie do PIX ${esc(pixId)}"><figcaption>🤳 ${esc(pixId)} · toque para fechar</figcaption></figure>`;
    fundo.querySelector('img').src = url;
    const fechar = () => { fundo.remove(); URL.revokeObjectURL(url); document.removeEventListener('keydown', tecla); };
    const tecla = (ev) => { if (ev.key === 'Escape') fechar(); };
    fundo.addEventListener('click', fechar);
    document.addEventListener('keydown', tecla);
    document.body.appendChild(fundo);
  }

  function prediosTexto(casas) {
    if (!casas) return '';
    return casas >= 5 ? '🏨' : '🏠'.repeat(casas);
  }

  /** Posição (row, col 1..11) de cada casa num tabuleiro de 40 casas (sentido horário a partir do canto inferior direito). */
  function posicaoGrid40(i) {
    if (i <= 10) return { r: 11, c: 11 - i };
    if (i <= 20) return { r: 11 - (i - 10), c: 1 };
    if (i <= 30) return { r: 1, c: 1 + (i - 20) };
    return { r: 1 + (i - 30), c: 11 };
  }

  function iconeEmpresa(nome) {
    const n = String(nome || '').toLowerCase();
    if (n.includes('banco') || n.includes('itaú') || n.includes('itau')) return '🏦';
    if (n.includes('card')) return '💳';
    if (n.includes('commerce')) return '🛒';
    if (n.includes('petrol') || n.includes('posto')) return '⛽';
    if (n.includes('aérea') || n.includes('aerea') || n.includes('tam')) return '✈️';
    if (n.includes('emissora') || n.includes(' tv')) return '📺';
    if (n.includes('ferrov')) return '🚂';
    if (n.includes('viaç') || n.includes('viac')) return '🚌';
    if (n.includes('táxi aéreo') || n.includes('taxi aereo')) return '🚁';
    if (n.includes('táxi') || n.includes('taxi')) return '🚕';
    if (n.includes('naveg')) return '🚢';
    if (n.includes('aviaç') || n.includes('aviac')) return '✈️';
    return '🏢';
  }

  /** Renderiza a arte clássica de Título de Posse ou Certificado de Empresa. */
  function cartaPropriedadeHTML(estado, idx) {
    const c = estado?.edicao?.casas?.[idx];
    if (!c) return '';
    const pr = estado?.props?.[idx] || {};
    const dono = pr.dono ? estado.jogadores.find((j) => j.id === pr.dono) : null;
    const carimbo = pr.hipotecada ? '<div class="bi-carimbo">HIPOTECADA</div>' : '';

    if (c.tipo === 'empresa') {
      const m = c.multiplicador || 0;
      const qtdDono = pr.empresasDoDono || 0;
      const porQtd = Boolean(estado?.regras?.empresaPorQuantidade);
      const tabela = porQtd ? `
              <div class="bi-linha ${qtdDono === 1 ? 'ativa' : ''}"><span>Possuindo 1 companhia</span><strong>${fmt(m)} × dados</strong></div>
              <div class="bi-linha ${qtdDono === 2 ? 'ativa' : ''}"><span>Possuindo 2 companhias</span><strong>${fmt(m * 2)} × dados</strong></div>
              <div class="bi-linha ${qtdDono === 3 ? 'ativa' : ''}"><span>Possuindo 3 companhias</span><strong>${fmt(m * 3)} × dados</strong></div>
              <div class="bi-linha ${qtdDono === 4 ? 'ativa' : ''}"><span>Possuindo 4 companhias</span><strong>${fmt(m * 4)} × dados</strong></div>
              <div class="bi-linha ${qtdDono >= 5 ? 'ativa' : ''}"><span>Possuindo 5 ou 6 companhias</span><strong>${fmt(m * 5)}–${fmt(m * 6)} × dados</strong></div>
      ` : `
              <div class="bi-linha bi-destaque ${dono ? 'ativa' : ''}"><span>Aluguel</span><strong>${fmt(m)} × soma dos dados</strong></div>
              <div class="bi-nota">Ex.: quem cair aqui tirando 7 paga ${fmt(m * 7)}.</div>
      `;
      return `
        <div class="bi-carta bi-carta-emp">
          ${carimbo}
          <div class="bi-carta-borda">
            <div class="bi-emp-topo">
              <div class="bi-carta-sub">AÇÕES · COMPANHIA</div>
              <div class="bi-emp-icone">${iconeEmpresa(c.nome)}</div>
              <div class="bi-carta-nome">${esc(c.nome)}</div>
            </div>
            <div class="bi-carta-tabela">
              ${tabela}
            </div>
            <div class="bi-carta-rodape">
              <div class="bi-linha"><span>Valor de compra</span><strong>${fmt(c.preco)}</strong></div>
              <div class="bi-linha"><span>Valor de hipoteca</span><strong>${fmt(c.hipoteca)}</strong></div>
              ${dono ? `<div class="bi-dono-tag">Proprietário: <strong style="color:${esc(dono.cor)}">${esc(dono.nome)}</strong></div>` : ''}
            </div>
          </div>
        </div>
      `;
    }

    const cor = corGrupo(estado, c.grupo);
    const claro = ['amarelo', 'azulClaro', 'verdeClaro'].includes(c.grupo);
    const al = c.aluguel || [0, 0, 0, 0, 0, 0];
    const casasAtuais = pr.casas || 0;
    return `
      <div class="bi-carta">
        ${carimbo}
        <div class="bi-carta-borda">
          <div class="bi-carta-faixa ${claro ? 'claro' : ''}" style="background:${esc(cor)}">
            <div class="bi-carta-sub">TÍTULO DE POSSE</div>
            <div class="bi-carta-nome">${esc(c.nome)}</div>
          </div>
          <div class="bi-carta-tabela">
            <div class="bi-linha bi-destaque ${dono && casasAtuais === 0 ? 'ativa' : ''}"><span>Aluguel (terreno)</span><strong>${fmt(al[0])}</strong></div>
            <div class="bi-linha ${casasAtuais === 1 ? 'ativa' : ''}"><span>Com 1 casa 🏠</span><strong>${fmt(al[1])}</strong></div>
            <div class="bi-linha ${casasAtuais === 2 ? 'ativa' : ''}"><span>Com 2 casas 🏠🏠</span><strong>${fmt(al[2])}</strong></div>
            <div class="bi-linha ${casasAtuais === 3 ? 'ativa' : ''}"><span>Com 3 casas 🏠🏠🏠</span><strong>${fmt(al[3])}</strong></div>
            <div class="bi-linha ${casasAtuais === 4 ? 'ativa' : ''}"><span>Com 4 casas 🏠🏠🏠🏠</span><strong>${fmt(al[4])}</strong></div>
            <div class="bi-linha bi-hotel ${casasAtuais >= 5 ? 'ativa' : ''}"><span>Com 1 Hotel 🏨</span><strong>${fmt(al[5])}</strong></div>
          </div>
          <div class="bi-carta-rodape">
            <div class="bi-linha"><span>Preço de compra</span><strong>${fmt(c.preco)}</strong></div>
            <div class="bi-linha"><span>Custo de cada casa / hotel</span><strong>${fmt(c.precoCasa)}</strong></div>
            <div class="bi-linha"><span>Valor de hipoteca</span><strong>${fmt(c.hipoteca)}</strong></div>
            <div class="bi-nota">Possuindo todos os terrenos deste grupo, o aluguel sem casas dobra.</div>
            ${dono ? `<div class="bi-dono-tag">Proprietário: <strong style="color:${esc(dono.cor)}">${esc(dono.nome)}</strong></div>` : ''}
          </div>
        </div>
      </div>
    `;
  }

  /** Baralho de Notícias (Banco Tchê / Super) ou Sorte ou Revés (clássico). */
  function ehNoticias(nomeBaralho) {
    return /not[ií]cia/i.test(String(nomeBaralho || ''));
  }

  /** Ícone curto de uma carta (boa ou ruim) conforme o baralho. */
  function iconeCarta(carta, nomeBaralho) {
    const ruim = carta?.tipo === 'reves' || ['pagar', 'pagarATodos', 'irPrisao'].includes(carta?.efeito);
    if (ehNoticias(nomeBaralho)) return ruim ? '📉' : '📈';
    return ruim ? '⚡' : '🍀';
  }

  /** Renderiza a carta do baralho (Notícias ou Sorte ou Revés). */
  function cartaSorteHTML(carta, nomeBaralho = 'Notícias') {
    if (!carta) return '';
    const ehReves = carta.tipo === 'reves' || ['pagar', 'pagarATodos', 'irPrisao'].includes(carta.efeito) || (carta.efeito === 'andar' && Number(carta.passos) < 0);
    const noticia = ehNoticias(nomeBaralho);
    const selo = noticia ? (ehReves ? 'MÁ NOTÍCIA' : 'BOA NOTÍCIA') : (ehReves ? 'REVÉS' : 'SORTE');
    const icone = noticia ? (ehReves ? '📉' : '📈') : (ehReves ? '⚡' : '🍀');
    const titulo = carta.titulo || (noticia ? (ehReves ? 'Má notícia!' : 'Boa notícia!') : (ehReves ? 'Revés!' : 'Dia de Sorte!'));
    let destaque = '';
    if (carta.valor) destaque = fmt(carta.valor);
    else if (carta.efeito === 'andar') destaque = `${carta.passos > 0 ? '+' : ''}${carta.passos} casas`;
    else if (carta.efeito === 'irInicio') destaque = '➡️ Ponto de Partida';
    else if (carta.efeito === 'irPrisao') destaque = '⛓️ Direto para a Prisão';
    else if (carta.efeito === 'cartaSaida') destaque = '🔑 Guarde esta carta';
    else if (carta.efeito === 'avancarPara') destaque = `➡️ Avance até ${carta.destinoNome || `a casa ${carta.destino}`}`;

    return `
      <div class="bi-carta-sorte ${ehReves ? 'reves' : 'sorte'}">
        <div class="bi-sorte-borda">
          <div class="bi-sorte-topo">
            <span>${esc(String(nomeBaralho).toUpperCase())}</span>
            <span class="bi-sorte-selo">${icone} ${selo}</span>
          </div>
          <div class="bi-sorte-icone">${icone}</div>
          <div class="bi-sorte-titulo">${esc(titulo)}</div>
          <p class="bi-sorte-texto">${esc(carta.texto || '')}</p>
          ${destaque ? `<div class="bi-sorte-valor">${esc(destaque)}</div>` : ''}
        </div>
      </div>
    `;
  }

  /** Endereço para digitar: o nome (http://bancotche.local) em destaque e o IP como alternativa. */
  function enderecoHTML(estado, tamanho = '1.2rem') {
    // Só o nome (http://bancotche.local); o IP aparece apenas se o nome não puder ser anunciado na rede
    const principal = estado.urlNome || estado.url;
    return `<div style="font-weight:800;font-size:${tamanho};margin:6px 0 2px">${esc(principal)}</div>`;
  }

  /** Regras combinadas em "plaquinhas" com ícone e frase curta, fáceis de entender. */
  function regrasHTML(r) {
    const mov = {
      banqueiro: 'Jogue os dados de verdade. O banqueiro avisa quantas casas você anda.',
      digitados: 'Jogue os dados de verdade e digite no celular o que tirou.',
      app: 'Os dados são rolados aqui no app.',
      ambos: 'Role no app ou digite os dados físicos.',
    }[r.dados] || '';
    const itens = [
      { i: '💰', t: 'Dinheiro inicial', v: fmt(r.saldoInicial), d: 'Cada jogador começa com este valor.' },
      { i: '🏁', t: 'Salário', v: fmt(r.salario), d: `Ganha toda vez que passar pelo Início${r.salarioDobro ? ' (o dobro se parar em cima!)' : ''}.` },
      { i: '🎲', t: 'Movimento', v: { banqueiro: 'Banqueiro informa', digitados: 'Dados físicos', app: 'Dados no app', ambos: 'App ou físicos' }[r.dados] || r.dados, d: mov },
      { i: '⛓️', t: 'Prisão', v: `Fiança ${fmt(r.fianca)}`, d: `Sai pagando, tirando dupla ou com a carta de saída.${r.aluguelPreso ? ' Preso continua recebendo aluguel.' : ' Preso não recebe aluguel.'}` },
      { i: '🔨', t: 'Leilão', v: r.leilao ? 'Ligado' : 'Desligado', d: r.leilao ? 'Não quis comprar? O imóvel vai a leilão!' : 'Não quis comprar? O imóvel fica com o Banco.', off: !r.leilao },
      { i: '🏖️', t: 'Feriado premiado', v: r.estacionamentoAcumula ? 'Ligado' : 'Desligado', d: r.estacionamentoAcumula ? 'Impostos e multas vão para um pote. Quem parar no Feriado leva tudo!' : 'O Feriado é só descanso.', off: !r.estacionamentoAcumula },
      { i: '🎨', t: 'Cor completa', v: r.monopolioDobraAluguel ? 'Aluguel em dobro' : 'Aluguel normal', d: 'Tenha todos os imóveis de uma cor para poder construir.' },
      { i: '🏗️', t: 'Construir', v: r.bancoAprovaConstrucao ? 'Com aprovação' : 'Livre', d: `${r.bancoAprovaConstrucao ? 'Você pede e o banqueiro libera a obra.' : 'Complete a cor e construa na sua vez.'}${r.construcaoUniforme ? ' Construa por igual em todos da cor.' : ''}` },
      { i: '🏢', t: 'Empresas', v: r.empresaPorQuantidade ? '× nº de empresas' : '× soma dos dados', d: r.empresaPorQuantidade ? 'Aluguel = valor × dados × quantas empresas o dono tem.' : 'Quem cair paga o valor da carta × a soma dos dados.' },
      { i: '🏦', t: 'Hipoteca', v: `Juros ${r.jurosHipoteca}%`, d: 'Precisa de dinheiro? Hipoteque um bem e resgate depois com juros.' },
      { i: '🔐', t: 'PIX', v: r.pixAuth ? 'Protegido' : 'Livre', d: r.pixAuth ? 'Todo PIX pede sua senha ou uma selfie.' : 'PIX sem confirmação.', off: !r.pixAuth },
      { i: '🤖', t: 'Consultor IA', v: r.consultor ? 'Ligado' : 'Desligado', d: r.consultor ? 'Dá dicas se vale a pena comprar.' : 'Sem dicas: decida sozinho!', off: !r.consultor },
      { i: '🏆', t: 'Quem vence', v: r.fimDeJogo === 'rodadas' ? `${r.limiteRodadas} rodadas` : 'Último de pé', d: r.fimDeJogo === 'rodadas' ? `Depois de ${r.limiteRodadas} rodadas, vence quem tiver o maior patrimônio.` : 'Vence quem sobrar sem ir à falência.' },
    ];
    return `<div class="regras-grid">${itens.map((x) => `
      <div class="regra ${x.off ? 'off' : ''}">
        <div class="regra-icone">${x.i}</div>
        <div class="regra-txt">
          <div class="regra-t">${esc(x.t)}</div>
          <div class="regra-v">${esc(x.v)}</div>
          <div class="regra-d">${esc(x.d)}</div>
        </div>
      </div>`).join('')}</div>`;
  }

  /* ---------- Vistoria do tabuleiro (foto + correção votada) ---------- */
  function nomeJogador(estado, id) {
    return estado.jogadores.find((j) => j.id === id)?.nome || '?';
  }

  function textoVistoria(estado) {
    const v = estado.vistoria;
    if (!v) return '';
    const quem = nomeJogador(estado, v.jogadorId);
    const vivos = estado.jogadores.filter((j) => !j.falido);
    if (v.fase === 'convite') return `📸 Aguardando ${quem} aceitar fotografar o tabuleiro`;
    if (v.fase === 'foto') return `📸 ${quem} está fotografando o tabuleiro`;
    if (v.fase === 'marcacao') {
      if (v.ocr?.status === 'lendo') return `🔎 O servidor está lendo a foto de ${quem} e procurando os peões`;
      return `✏️ ${quem} está conferindo os peões na foto`;
    }
    const ok = vivos.filter((j) => v.votos[j.id] === true).length;
    return `🗳️ ${v.proposta?.automatica ? 'Correção automática' : 'Correção do tabuleiro'}: ${ok} de ${vivos.length} aprovaram`;
  }

  function urlFotoVistoria(v) {
    return `/api/vistoria/foto?v=${encodeURIComponent(v.id)}-${v.fotoV}`;
  }

  function ocrVistoriaHTML(v, estado) {
    if (!v.fotoV) return '';
    if (!v.ocr || v.ocr.status === 'lendo') return '<p class="mut">🔎 O servidor está lendo a foto: nomes das casas e cor de cada peão (leva alguns segundos)...</p>';
    const nomes = (v.ocr.reconhecidas || []).slice(0, 14).map((x) => `<span class="tag">${esc(x.nome)}</span>`).join(' ');
    let html = `<div class="vist-ocr ${v.ocr.ok ? 'ok' : 'alerta'}">${v.ocr.ok ? '✅' : '⚠️'} ${esc(v.ocr.mensagem || '')}${nomes ? `<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:4px">${nomes}</div>` : ''}</div>`;
    const det = v.ocr.deteccao;
    if (det) {
      let linhas = '';
      if (det.ok && estado) {
        linhas = estado.jogadores.filter((j) => !j.falido).map((j) => {
          const d = det.posicoes?.[j.id];
          const onde = d?.achou ? `${esc(estado.edicao.casas[d.casa]?.nome || '?')} <span class="mut">(${Math.round((d.conf || 0) * 100)}%)</span>`
            : d?.semCor ? '<span class="mut">cor sem contraste, marque à mão</span>'
              : '<span class="mut">não achei, marque à mão</span>';
          const mudou = d?.achou && d.casa !== j.posicao;
          return `<div class="vist-det ${mudou ? 'mudou' : ''}">${avatarHTML(j, 'p')}<span>${esc(j.nome)}</span><span style="margin-left:auto;text-align:right">${onde}${mudou ? ' ⚠️' : d?.achou ? ' ✅' : ''}</span></div>`;
        }).join('');
      }
      html += `<div class="vist-ocr ${det.ok ? 'ok' : 'alerta'}">🤖 ${esc(det.mensagem || '')}${linhas ? `<div style="margin-top:6px">${linhas}</div>` : ''}</div>`;
    }
    return html;
  }

  /** Quadro completo da vistoria (banqueiro e quem já votou). */
  function vistoriaStatusHTML(estado) {
    const v = estado.vistoria;
    if (!v) return '';
    const vivos = estado.jogadores.filter((j) => !j.falido);
    return `
      <p style="font-weight:700;margin:4px 0 8px">${esc(textoVistoria(estado))}</p>
      ${v.proposta && v.fase === 'votacao' ? `<div class="vist-mudancas"><strong>Mudanças propostas:</strong><ul>${v.proposta.mudancas.map((m) => `<li>${esc(m)}</li>`).join('')}</ul></div>` : ''}
      ${v.fase === 'votacao' ? `<div class="vist-votos">${vivos.map((j) => `<span class="sala-chip">${avatarHTML(j, 'p')}${esc(j.nome)} ${v.votos[j.id] === true ? '✅' : '⏳'}</span>`).join('')}</div>` : ''}
      ${v.recusas?.length ? `<p class="mut" style="color:var(--warn)">Recusada antes por: ${esc(v.recusas.join(', '))}</p>` : ''}
      ${v.fotoV ? `<a href="${urlFotoVistoria(v)}" target="_blank"><img class="vist-foto" src="${urlFotoVistoria(v)}" alt="Foto do tabuleiro"></a>` : ''}
      ${ocrVistoriaHTML(v, estado)}
    `;
  }

  /** Passo a passo de como se compra um imóvel ou empresa pelo celular. */
  function comoComprarHTML() {
    const passos = [
      ['🎲', 'Ande no tabuleiro', 'Jogue os dados e mova seu peão.'],
      ['🏠', 'Caiu num imóvel livre?', 'A carta dele aparece aqui no seu celular, com preço e aluguel.'],
      ['💳', 'Pague ao Banco', 'Toque em Comprar e confirme. O valor sai do seu saldo na hora.'],
      ['🃏', 'Pegue o título', 'Peça ao banqueiro o título de posse. Agora quem cair ali paga aluguel a você!'],
    ];
    return `
      <div class="passos">${passos.map(([i, t, d], n) => `
        <div class="passo"><div class="passo-n">${n + 1}</div><div class="passo-i">${i}</div><div><strong>${esc(t)}</strong><div class="mut">${esc(d)}</div></div></div>`).join('')}
      </div>
      <p class="mut" style="margin:8px 0 0">💡 Sem saldo? Hipoteque um bem na aba <strong>Bens</strong> ou faça uma proposta a outro jogador.</p>`;
  }

  /* ---------- Reações e animações (TV e celulares) ---------- */
  const REACOES = {
    palmas: { e: '👏', nome: 'Palmas' },
    vaia: { e: '👎', nome: 'Vaia' },
    raiva: { e: '😡', nome: 'Raiva' },
    dinheiro: { e: '💸', nome: 'Dinheiro voando' },
    risada: { e: '😂', nome: 'Risada' },
    susto: { e: '😱', nome: 'Susto' },
    festa: { e: '🎉', nome: 'Festa' },
    coracao: { e: '❤️', nome: 'Amei' },
  };

  function camadaFx() {
    let fx = document.getElementById('biFx');
    if (!fx) {
      fx = document.createElement('div');
      fx.id = 'biFx';
      document.body.appendChild(fx);
    }
    return fx;
  }

  function particula(fx, txt, estilo, classe, ms) {
    const el = document.createElement('div');
    el.className = `fx-p ${classe}`;
    el.textContent = txt;
    Object.assign(el.style, estilo);
    fx.appendChild(el);
    setTimeout(() => el.remove(), ms);
    return el;
  }

  const rnd = (a, b) => a + Math.random() * (b - a);

  // Sons sintetizados (sem arquivos). Navegadores só tocam depois de um toque na tela.
  let audio = null;
  function somLigado() {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      return audio.state === 'running';
    } catch {
      return false;
    }
  }
  function tom(freq, ini, dur, tipo = 'sine', vol = 0.15, freqFim) {
    const ctx = audio;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = tipo;
    o.frequency.setValueAtTime(freq, ctx.currentTime + ini);
    if (freqFim) o.frequency.exponentialRampToValueAtTime(freqFim, ctx.currentTime + ini + dur);
    g.gain.setValueAtTime(vol, ctx.currentTime + ini);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + ini + dur);
    o.connect(g).connect(ctx.destination);
    o.start(ctx.currentTime + ini);
    o.stop(ctx.currentTime + ini + dur + 0.05);
  }
  function ruido(ini, dur, vol = 0.3, freq = 1500, filtro = 'bandpass') {
    const ctx = audio;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let k = 0; k < d.length; k++) d[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / d.length, 3);
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = filtro;
    f.frequency.value = freq;
    src.buffer = buf;
    g.gain.value = vol;
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(ctx.currentTime + ini);
  }
  function somReacao(tipo) {
    if (!audio || audio.state !== 'running') return;
    try {
      if (tipo === 'palmas') for (let k = 0; k < 10; k++) ruido(k * 0.11 + Math.random() * 0.04, 0.08, 0.5);
      else if (tipo === 'vaia') { tom(180, 0, 1.2, 'sawtooth', 0.08, 120); tom(150, 0.05, 1.2, 'sawtooth', 0.06, 100); }
      else if (tipo === 'raiva') { tom(90, 0, 0.5, 'square', 0.12, 60); tom(95, 0.5, 0.5, 'square', 0.12, 55); }
      else if (tipo === 'dinheiro') for (let k = 0; k < 6; k++) { tom(1800, k * 0.12, 0.12, 'triangle', 0.08); tom(2400, k * 0.12 + 0.05, 0.15, 'triangle', 0.06); }
      else if (tipo === 'festa') { /* os fogos fazem o próprio som (assobio + estouro) */ }
      else if (tipo === 'risada') for (let k = 0; k < 5; k++) tom(500 - k * 20, k * 0.14, 0.1, 'sine', 0.1, 380);
      else if (tipo === 'susto') tom(300, 0, 0.6, 'sine', 0.12, 1200);
      else if (tipo === 'coracao') { tom(660, 0, 0.2, 'sine', 0.1); tom(880, 0.2, 0.3, 'sine', 0.1); }
    } catch { /* sem som */ }
  }

  /**
   * Mostra uma reação na tela. opcoes.grande = TV (efeito completo); senão, efeito discreto (celular).
   */
  function animarReacao(tipo, nome, opcoes = {}) {
    const r = REACOES[tipo];
    if (!r) return;
    const fx = camadaFx();
    const grande = Boolean(opcoes.grande);
    const n = grande ? 22 : 6;
    // Faixa com quem reagiu
    particula(fx, `${r.e} ${nome}`, {}, `fx-faixa ${grande ? 'g' : ''}`, 2600);
    if (tipo === 'dinheiro') {
      for (let k = 0; k < n * 1.5; k++) {
        particula(fx, ['💸', '💵', '💰', '🪙'][k % 4], { left: `${rnd(0, 96)}vw`, animationDelay: `${rnd(0, 1.2)}s`, fontSize: `${rnd(grande ? 2.5 : 1.4, grande ? 4.5 : 2.2)}rem` }, 'fx-cai', 4200);
      }
    } else if (tipo === 'festa') {
      // Fogos de artifício de verdade (foguetes sobem, estouram e caem) + chuva de confete
      fogos({ grande, foguetes: grande ? 7 : 3, duracao: grande ? 2400 : 1200, som: opcoes.som !== false });
      confete(grande ? 70 : 18, grande ? 3.4 : 2.6);
    } else if (tipo === 'raiva') {
      particula(fx, '😡', { fontSize: grande ? '14rem' : '5rem' }, 'fx-centro fx-treme', 2000);
      particula(fx, '', {}, 'fx-vermelho', 1200);
      if (grande) document.body.classList.add('fx-tremer');
      setTimeout(() => document.body.classList.remove('fx-tremer'), 700);
      for (let k = 0; k < n / 2; k++) particula(fx, '💢', { left: `${rnd(10, 90)}vw`, top: `${rnd(15, 75)}vh`, fontSize: `${rnd(2, 4)}rem`, animationDelay: `${rnd(0, 0.6)}s` }, 'fx-pop', 1800);
    } else if (tipo === 'vaia') {
      particula(fx, 'BUUU!', { fontSize: grande ? '7rem' : '3rem' }, 'fx-centro fx-buu', 2200);
      for (let k = 0; k < n; k++) particula(fx, ['👎', '🍅'][k % 2], { left: `${rnd(0, 96)}vw`, animationDelay: `${rnd(0, 1)}s`, fontSize: `${rnd(2, grande ? 4 : 2.4)}rem` }, 'fx-cai', 3500);
    } else {
      // palmas, risada, susto, coração: sobem de baixo
      particula(fx, r.e, { fontSize: grande ? '11rem' : '4rem' }, 'fx-centro fx-pulsa', 1800);
      for (let k = 0; k < n; k++) {
        particula(fx, r.e, { left: `${rnd(2, 94)}vw`, animationDelay: `${rnd(0, 1.2)}s`, fontSize: `${rnd(grande ? 2.5 : 1.5, grande ? 5 : 2.6)}rem`, '--gira': `${rnd(-40, 40)}deg` }, 'fx-sobe', 4000);
      }
    }
    if (opcoes.som !== false) somReacao(tipo);
  }

  /* ---------- Fogos de artifício (canvas, leve o bastante para TV) ---------- */
  const CORES_FOGOS = [
    ['#ff4d4d', '#ffc2c2'], ['#ffd23f', '#fff4c2'], ['#3ddc97', '#c2ffe6'], ['#4dabff', '#cfe8ff'],
    ['#c77dff', '#eedcff'], ['#ff7ad9', '#ffe0f6'], ['#ff9a3c', '#ffe2c4'], ['#ffffff', '#fff3c4'],
  ];
  function somFogo(tipo) {
    if (!audio || audio.state !== 'running') return;
    try {
      if (tipo === 'sobe') tom(rnd(450, 650), 0, 0.75, 'sine', 0.025, rnd(1500, 2100));
      else {
        ruido(0, 1.1, 0.9, 300, 'lowpass'); // estrondo grave
        ruido(0, 0.25, 0.35, 2500); // estalo
        for (let k = 0; k < 10; k++) ruido(0.3 + rnd(0, 0.9), 0.035, 0.12, 4000, 'highpass'); // crepitar
      }
    } catch { /* sem som */ }
  }

  /**
   * Foguetes sobem do pé da tela, estouram em esfera/anel/salgueiro e as faíscas caem com rastro.
   * opcoes: { grande, foguetes, duracao (janela de lançamentos, ms), som }
   */
  function fogos(opcoes = {}) {
    const fx = camadaFx();
    const grande = opcoes.grande !== false;
    const total = opcoes.foguetes || (grande ? 6 : 3);
    const janela = opcoes.duracao || (grande ? 2400 : 1200);
    const som = opcoes.som !== false;
    const cv = document.createElement('canvas');
    cv.className = 'fx-fogos';
    const W = (cv.width = window.innerWidth);
    const H = (cv.height = window.innerHeight);
    fx.appendChild(cv);
    const ctx = cv.getContext('2d');
    const esc = Math.max(0.55, Math.min(W, H) / 720) * (grande ? 1 : 0.8);
    const foguetes = [];
    const faiscas = [];
    const clarões = [];
    const horarios = Array.from({ length: total }, (_, k) => (k === 0 ? 0 : rnd(0, janela))).sort((a, b) => a - b);
    let lancados = 0;
    const inicio = performance.now();
    let ultimo = inicio;

    function lancar() {
      const g = 0.24 * esc; // sobe em ~1 s
      const alvoY = rnd(H * 0.1, H * 0.42);
      const y0 = H + 4;
      foguetes.push({
        x: rnd(W * 0.12, W * 0.88), y: y0, vx: rnd(-0.8, 0.8) * esc, vy: -Math.sqrt(2 * g * (y0 - alvoY)), g,
        cor: CORES_FOGOS[Math.floor(Math.random() * CORES_FOGOS.length)],
      });
      if (som) somFogo('sobe');
    }
    function estourar(f) {
      const tipo = ['esfera', 'esfera', 'anel', 'salgueiro', 'dupla'][Math.floor(Math.random() * 5)];
      const n = Math.round((grande ? 110 : 55) * (tipo === 'anel' ? 0.65 : 1));
      const forca = rnd(5.5, 7.5) * esc;
      const [c1, c2] = f.cor;
      const outra = CORES_FOGOS[Math.floor(Math.random() * CORES_FOGOS.length)][0];
      for (let k = 0; k < n; k++) {
        const ang = (k / n) * Math.PI * 2 + rnd(-0.06, 0.06);
        const v = tipo === 'anel' ? forca * rnd(0.95, 1.05) : forca * Math.sqrt(Math.random());
        const salg = tipo === 'salgueiro';
        faiscas.push({
          x: f.x, y: f.y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v,
          vida: 1, decai: salg ? rnd(0.0055, 0.008) : rnd(0.011, 0.018),
          cor: salg ? (Math.random() < 0.8 ? '#ffcf6e' : '#fff1c9') : tipo === 'dupla' && k % 2 ? outra : Math.random() < 0.75 ? c1 : c2,
          r: rnd(1.6, 3) * esc, pisca: !salg && Math.random() < 0.3,
          arrasto: salg ? 0.962 : 0.972, g: (salg ? 0.05 : 0.038) * esc,
        });
      }
      clarões.push({ x: f.x, y: f.y, vida: 1, cor: c1 });
      if (som) somFogo('estouro');
    }
    // Física em passos fixos: TV lenta (poucos quadros por segundo) mostra os fogos na velocidade certa
    function passo(dt, agora) {
      while (lancados < total && agora - inicio >= horarios[lancados]) { lancar(); lancados++; }
      for (let i = clarões.length - 1; i >= 0; i--) {
        clarões[i].vida -= 0.12 * dt;
        if (clarões[i].vida <= 0) clarões.splice(i, 1);
      }
      for (let i = foguetes.length - 1; i >= 0; i--) {
        const f = foguetes[i];
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.vy += f.g * dt;
        if (Math.random() < 0.7 * dt) {
          faiscas.push({ x: f.x, y: f.y, vx: rnd(-0.35, 0.35) * esc, vy: rnd(0.4, 1.4) * esc, vida: 0.7, decai: 0.045, cor: '#ffb347', r: 1.3 * esc, arrasto: 0.94, g: 0.02 * esc });
        }
        if (f.vy >= -0.6 * esc) { foguetes.splice(i, 1); estourar(f); }
      }
      for (let i = faiscas.length - 1; i >= 0; i--) {
        const p = faiscas[i];
        const a = Math.pow(p.arrasto, dt);
        p.vx *= a;
        p.vy = p.vy * a + p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vida -= p.decai * dt;
        if (p.vida <= 0 || p.y > H + 10) faiscas.splice(i, 1);
      }
    }
    function quadro(agora) {
      if (!cv.isConnected) return;
      const dtTotal = Math.min(40, (agora - ultimo) / 16.7); // no máx. ~0,7 s de atraso recuperado
      ultimo = agora;
      const n = Math.max(1, Math.ceil(dtTotal / 1.5));
      for (let k = 1; k <= n; k++) passo(dtTotal / n, agora - ((n - k) * dtTotal * 16.7) / n);
      // Apaga aos poucos o quadro anterior: as faíscas deixam rastro
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = `rgba(0,0,0,${Math.min(0.6, 0.22 * dtTotal)})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      for (const c of clarões) {
        const raio = 160 * esc * (1.2 - c.vida * 0.4);
        const gr = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, raio);
        gr.addColorStop(0, `rgba(255,255,255,${0.55 * c.vida})`);
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = gr;
        ctx.fillRect(c.x - raio, c.y - raio, raio * 2, raio * 2);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff2c4';
      for (const f of foguetes) {
        ctx.beginPath();
        ctx.arc(f.x, f.y, 2.4 * esc, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const p of faiscas) {
        ctx.globalAlpha = Math.min(1, p.vida * 1.4) * (p.pisca && Math.random() < 0.45 ? 0.25 : 1);
        ctx.fillStyle = p.cor;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.55 + 0.45 * p.vida), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (lancados < total || foguetes.length || faiscas.length || clarões.length) requestAnimationFrame(quadro);
      else cv.remove();
    }
    requestAnimationFrame(quadro);
    setTimeout(() => cv.remove(), janela + 9000); // garantia (aba escondida pausa a animação)
  }

  /** Chuva de confete colorido caindo e girando. */
  function confete(n = 60, seg = 3.4) {
    const fx = camadaFx();
    const cores = ['#ef4444', '#f59e0b', '#fde047', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#ffffff'];
    for (let k = 0; k < n; k++) {
      particula(fx, '', {
        left: `${rnd(0, 100)}vw`, background: cores[k % cores.length],
        width: `${rnd(0.5, 0.9)}rem`, height: `${rnd(0.9, 1.5)}rem`,
        animationDelay: `${rnd(0, 1.4)}s`, animationDuration: `${rnd(seg * 0.8, seg * 1.25)}s`,
        '--vai': `${rnd(-14, 14)}vw`, '--gira': `${rnd(360, 1080) * (Math.random() < 0.5 ? -1 : 1)}deg`,
      }, 'fx-confete', (seg * 1.25 + 1.6) * 1000);
    }
  }

  /* ---------- Pódio do fim de jogo ---------- */
  const MEDALHAS = { 1: '🥇', 2: '🥈', 3: '🥉' };
  /** Pódio (3 degraus) + demais colocados. opcoes.destaque = id do jogador deste celular. */
  function podioHTML(podio, opcoes = {}) {
    if (!podio?.lista?.length) return '';
    const top = podio.lista.slice(0, 3);
    const ordem = [top[1], top[0], top[2]].filter(Boolean); // 2º, 1º, 3º
    const resto = podio.lista.slice(3);
    const eu = podio.lista.find((j) => j.id === opcoes.destaque);
    return `
      <div class="podio ${opcoes.tv ? 'podio-tv' : ''}">
        <div class="podio-titulo">🏆 ${opcoes.tv ? 'FIM DE JOGO' : 'Fim de jogo'}</div>
        <div class="podio-sub">${top[0] ? `${esc(top[0].nome)} venceu com ${fmt(top[0].patrimonio)} de patrimônio` : ''}${podio.rodada ? ` · ${podio.rodada} rodada(s)` : ''}</div>
        ${eu && !opcoes.tv ? `<div class="podio-eu">Você ficou em <strong>${eu.lugar}º lugar</strong>${MEDALHAS[eu.lugar] ? ` ${MEDALHAS[eu.lugar]}` : ''}</div>` : ''}
        <div class="podio-degraus">
          ${ordem.map((j) => `
            <div class="podio-col l${j.lugar} ${j.id === opcoes.destaque ? 'eu' : ''}" style="--cor:${esc(j.cor)}">
              ${j.lugar === 1 ? '<div class="podio-coroa">👑</div>' : ''}
              ${avatarHTML(j, 'podio-av')}
              <div class="podio-nome">${esc(j.nome)}</div>
              <div class="podio-valor">${fmt(j.patrimonio)}</div>
              <div class="podio-degrau"><span>${MEDALHAS[j.lugar]}</span><b>${j.lugar}º</b></div>
            </div>`).join('')}
        </div>
        ${resto.length ? `<div class="podio-resto">${resto.map((j) => `
          <div class="${j.id === opcoes.destaque ? 'eu' : ''}"><b>${j.lugar}º</b> ${avatarHTML(j)} <span>${esc(j.nome)}${j.falido ? ' · falido' : ''}</span> <span class="mut">${fmt(j.patrimonio)}</span></div>`).join('')}</div>` : ''}
      </div>`;
  }

  /** TV: pódio em tela cheia com degraus subindo, coroa e fogos. Uma vez por partida encerrada. */
  let podioAberto = null; // { em, el, timers }
  function mostrarPodio(podio, endereco = '') {
    if (!podio) return esconderPodio();
    if (podioAberto?.em === podio.em) return;
    esconderPodio();
    const el = document.createElement('div');
    el.className = 'fx-podio';
    el.innerHTML = `${podioHTML(podio, { tv: true })}${endereco ? `<div class="podio-rodape">Nova partida? Entre pelo celular em <strong>${esc(endereco.replace(/^https?:\/\//, ''))}</strong></div>` : ''}`;
    document.body.appendChild(el);
    const timers = [];
    const depois = (ms, fn) => timers.push(setTimeout(fn, ms));
    // 3º, 2º e por fim o 1º sobem; depois a coroa, os fogos e o confete
    depois(1400, () => { confete(90, 4); fogos({ grande: true, foguetes: 8, duracao: 2600 }); somVitoria(); });
    for (let k = 1; k <= 7; k++) depois(1400 + k * 5200, () => fogos({ grande: true, foguetes: 5, duracao: 2400 }));
    depois(9000, () => confete(60, 4));
    podioAberto = { em: podio.em, el, timers };
  }
  function esconderPodio() {
    if (!podioAberto) return;
    podioAberto.timers.forEach(clearTimeout);
    const el = podioAberto.el;
    el.classList.add('saindo');
    setTimeout(() => el.remove(), 600);
    podioAberto = null;
  }
  function somVitoria() {
    if (!audio || audio.state !== 'running') return;
    try {
      // Fanfarra curta: sol-dó-mi-sol ... dó agudo
      [[392, 0, 0.18], [523, 0.18, 0.18], [659, 0.36, 0.18], [784, 0.54, 0.35], [659, 0.92, 0.15], [784, 1.08, 0.7]]
        .forEach(([f, ini, dur]) => { tom(f, ini, dur, 'triangle', 0.12); tom(f * 2, ini, dur, 'sine', 0.03); });
    } catch { /* sem som */ }
  }

  /* ---------- Dados em 3D ---------- */
  // Pontos de cada face numa grade 3x3 (casas 1..9, da esquerda para a direita, de cima para baixo)
  const PONTOS = { 1: [5], 2: [3, 7], 3: [3, 5, 7], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  // Faces do cubo: frente 1, direita 2, cima 3, baixo 4, esquerda 5, trás 6 (lados opostos somam 7)
  const FACE_CUBO = { 1: 'rotateY(0deg)', 2: 'rotateY(90deg)', 3: 'rotateX(90deg)', 4: 'rotateX(-90deg)', 5: 'rotateY(-90deg)', 6: 'rotateY(180deg)' };
  // Giro do cubo que deixa a face N de frente para a tela
  const MOSTRA_FACE = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };
  function faceDadoHTML(n) {
    return PONTOS[n].map((c) => `<i style="grid-area:${Math.ceil(c / 3)} / ${((c - 1) % 3) + 1}"></i>`).join('');
  }
  function dado3dHTML() {
    return `<div class="dado3d"><div class="dado3d-cubo">${[1, 2, 3, 4, 5, 6].map((n) => `<div class="dado3d-face" style="transform:${FACE_CUBO[n]} translateZ(calc(var(--t) / 2))">${faceDadoHTML(n)}</div>`).join('')}</div><div class="dado3d-sombra"></div></div>`;
  }

  /**
   * Dados em 3D jogados na tela: caem quicando, giram e param na face sorteada.
   * Não mostra a soma (os jogadores contam as casas). Depois de parar, os dados ficam
   * parados e bem visíveis por PARADO_MS. Devolve o tempo até os dados saírem da tela (ms).
   */
  const ROLA_MS = 2600; // rolando
  const PARADO_PADRAO_MS = 3000; // parados, mostrando o resultado (na TV, o tempo vem da jogada)
  function animarDados(d1, d2, nome, opcoes = {}) {
    const PARADO_MS = opcoes.paradoMs > 0 ? opcoes.paradoMs : PARADO_PADRAO_MS;
    const fx = camadaFx();
    const caixa = document.createElement('div');
    caixa.className = 'fx-dados';
    caixa.innerHTML = `<div class="fx-dados-nome">🎲 ${esc(nome)}</div><div class="fx-dados-par">${dado3dHTML()}${dado3dHTML()}</div><div class="fx-dados-total"></div>`;
    fx.appendChild(caixa);
    const finais = [];
    caixa.querySelectorAll('.dado3d').forEach((dado, k) => {
      const valor = k === 0 ? d1 : d2;
      const cubo = dado.querySelector('.dado3d-cubo');
      dado.style.setProperty('--sx', `${k === 0 ? -rnd(25, 40) : rnd(25, 40)}vw`);
      dado.style.setProperty('--rz', `${rnd(-10, 10)}deg`);
      dado.style.animationDuration = `${ROLA_MS}ms`;
      dado.style.animationDelay = `${k * 0.1}s`;
      // Face sorteada de frente, levemente inclinada (dá para ver que é um cubo e ler os pontos)
      const [bx, by] = MOSTRA_FACE[valor];
      const final = `rotateX(${bx - 12}deg) rotateY(${by + (k === 0 ? 14 : -14)}deg)`;
      finais.push([cubo, final]);
      // Começa torto e gira 1 ou 2 voltas em cada eixo até a face sorteada
      const voltas = () => 360 * (1 + Math.floor(Math.random() * 2)) * (Math.random() < 0.5 ? -1 : 1);
      cubo.style.transform = `rotateX(${rnd(0, 360)}deg) rotateY(${rnd(0, 360)}deg)`;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        cubo.style.transition = `transform ${ROLA_MS - 150}ms cubic-bezier(.2,.65,.3,1)`;
        cubo.style.transform = `rotateX(${bx - 12 + voltas()}deg) rotateY(${by + (k === 0 ? 14 : -14) + voltas()}deg)`;
      }));
    });
    // Barulho dos dados batendo na mesa, cada vez mais espaçado
    if (audio && audio.state === 'running') {
      try {
        let t = 0.4;
        for (let k = 0; k < 9; k++) { t += 0.08 + k * 0.035; ruido(t, 0.03, 0.35 - k * 0.025, 2200); }
      } catch { /* sem som */ }
    }
    setTimeout(() => {
      // Trava na face certa, sem transição: em TV lenta a animação pode atrasar, mas o resultado
      // que fica parado na tela é sempre o sorteado
      for (const [cubo, final] of finais) {
        cubo.style.transition = 'none';
        cubo.style.transform = final;
      }
      caixa.querySelectorAll('.dado3d').forEach((d) => { d.style.animation = 'none'; });
      caixa.classList.add('parou');
      // Dupla só quando os dois dados são iguais (1-1, 2-2... 6-6), junto com os dados parados
      if (d1 === d2) caixa.querySelector('.fx-dados-total').textContent = `🎯 DUPLA de ${d1}!`;
      if (audio && audio.state === 'running') { try { tom(880, 0, 0.12, 'triangle', 0.08); tom(1320, 0.1, 0.2, 'triangle', 0.08); } catch {} }
    }, ROLA_MS + 100);
    setTimeout(() => caixa.classList.add('saindo'), ROLA_MS + 100 + PARADO_MS);
    setTimeout(() => caixa.remove(), ROLA_MS + 100 + PARADO_MS + 500);
    return ROLA_MS + 100 + PARADO_MS;
  }

  /**
   * TV: o peão anda casa por casa, e cada casa percorrida ganha um número (1, 2, 3...).
   * casaEl(i) devolve o elemento da casa i no tabuleiro. Devolve a duração (ms).
   */
  function animarCaminhada(jogador, de, passos, total, casaEl, passoFixo) {
    const n = Math.abs(passos);
    if (!n || !jogador) return 0;
    const dir = passos > 0 ? 1 : -1;
    const passoMs = passoFixo > 0 ? passoFixo : Math.max(140, Math.min(420, 5200 / n));
    const fx = camadaFx();
    const peao = document.createElement('div');
    peao.className = 'fx-peao';
    peao.innerHTML = avatarHTML(jogador, 'p');
    fx.appendChild(peao);
    const marcas = [];
    const centro = (i) => {
      const el = casaEl(((i % total) + total) % total);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    };
    const ir = (i, pulo) => {
      const c = centro(i);
      if (!c) return;
      peao.style.transform = `translate(${c.x}px, ${c.y}px) translate(-50%, -50%) ${pulo ? 'translateY(-22px) scale(1.15)' : ''}`;
    };
    peao.style.transition = 'none';
    ir(de, false);
    void peao.getBoundingClientRect(); // aplica a posição inicial antes de animar (senão ele "voa" do canto da tela)
    for (let k = 1; k <= n; k++) {
      setTimeout(() => {
        const i = de + dir * k;
        peao.style.transition = `transform ${passoMs * 0.9}ms cubic-bezier(.3,.7,.4,1)`;
        ir(i, true);
        setTimeout(() => ir(i, false), passoMs * 0.45);
        const c = centro(i);
        if (c) {
          const m = document.createElement('div');
          m.className = `fx-conta ${k === n ? 'ultima' : ''}`;
          m.textContent = String(k);
          m.style.left = `${c.x}px`;
          m.style.top = `${c.y}px`;
          m.style.fontSize = `${Math.max(16, Math.min(c.w, c.h) * (k === n ? 0.62 : 0.5))}px`;
          fx.appendChild(m);
          marcas.push(m);
        }
        if (audio && audio.state === 'running') { try { tom(520 + k * 40, 0, 0.09, 'sine', 0.07); } catch {} }
      }, (k - 1) * passoMs);
    }
    const fim = n * passoMs;
    setTimeout(() => {
      peao.classList.add('chegou');
      marcas.forEach((m) => m.classList.add('saindo'));
    }, fim + 900);
    setTimeout(() => { peao.remove(); marcas.forEach((m) => m.remove()); }, fim + 1500);
    return fim + 900;
  }

  /**
   * Casa em que o jogador parou, em tela cheia (TV): foto da rua (campo imagem da casa)
   * com zoom lento; sem foto, um cartão na cor do grupo com o ícone da casa.
   */
  function animarParada(s, parada, ms = 7200) {
    const c = s.edicao.casas[parada.casa];
    if (!c || ['sorte', 'prisao', 'inicio'].includes(c.tipo)) return;
    const quem = s.jogadores.find((j) => j.id === parada.jogadorId);
    const pr = s.props[parada.casa];
    const dono = pr?.dono ? s.jogadores.find((j) => j.id === pr.dono) : null;
    const cor = c.tipo === 'propriedade' ? corGrupo(s, c.grupo) : '#b45309';
    const grupo = c.tipo === 'propriedade' ? s.edicao.grupos?.[c.grupo]?.nome || '' : c.tipo === 'empresa' ? 'Ações' : '';
    let situacao = '';
    if (c.tipo === 'propriedade' || c.tipo === 'empresa') {
      if (!dono) situacao = `À venda por <b>${fmt(c.preco)}</b>`;
      else if (dono.id === parada.jogadorId) situacao = 'Em casa, tchê! 🏡';
      else if (pr.hipotecada) situacao = `De ${esc(dono.nome)} · hipotecada`;
      else situacao = `De <b>${esc(dono.nome)}</b> · paga aluguel`;
    } else if (c.valor) {
      situacao = `${c.tipo === 'lucro' ? 'Recebe' : 'Paga'} <b>${fmt(c.valor)}</b>`;
    }
    const fx = camadaFx();
    const caixa = document.createElement('div');
    caixa.className = 'fx-parada';
    caixa.style.setProperty('--cor', cor);
    caixa.innerHTML = `
      <div class="fx-parada-fundo"><span class="fx-parada-icone">${esc(c.icone || '📍')}</span></div>
      <div class="fx-parada-texto">
        <div class="fx-parada-quem">${esc(quem?.nome || '')} parou em</div>
        ${grupo ? `<div class="fx-parada-grupo">${esc(grupo)}</div>` : ''}
        <div class="fx-parada-nome">${esc(c.nome)}</div>
        ${c.cidade ? `<div class="fx-parada-cidade">📍 ${esc(c.cidade)} · RS</div>` : ''}
        ${c.descricao ? `<div class="fx-parada-desc">${esc(c.descricao)}</div>` : ''}
        ${situacao ? `<div class="fx-parada-sit">${situacao}</div>` : ''}
      </div>`;
    if (c.imagem) {
      const img = new Image();
      img.onload = () => {
        const fundo = caixa.querySelector('.fx-parada-fundo');
        fundo.style.backgroundImage = `url("${img.src}")`;
        fundo.classList.add('com-foto');
        if (c.fotoCredito) caixa.insertAdjacentHTML('beforeend', `<div class="fx-parada-credito">${esc(c.fotoCredito)}</div>`);
      };
      img.src = c.imagem;
    }
    fx.appendChild(caixa);
    setTimeout(() => caixa.classList.add('saindo'), Math.max(600, ms - 600));
    setTimeout(() => caixa.remove(), ms);
  }

  /* ---------- Animações das ações na TV (aluguel, compra, obra, prisão...) ---------- */

  /** Sons curtos das ações (sintetizados, sem arquivos). */
  function somAcao(tipo) {
    if (!audio || audio.state !== 'running') return;
    try {
      if (tipo === 'moedas') for (let k = 0; k < 7; k++) { tom(1700 + rnd(-200, 300), k * 0.09, 0.1, 'triangle', 0.07); tom(2500, k * 0.09 + 0.04, 0.12, 'triangle', 0.04); }
      else if (tipo === 'caixa') { tom(1200, 0, 0.08, 'square', 0.05); tom(1800, 0.09, 0.25, 'triangle', 0.08); }
      else if (tipo === 'carimbo') { ruido(0, 0.18, 0.9, 180, 'lowpass'); tom(110, 0, 0.2, 'sine', 0.2, 60); }
      else if (tipo === 'martelo') for (let k = 0; k < 3; k++) { ruido(k * 0.38, 0.12, 0.8, 600); tom(220, k * 0.38, 0.15, 'square', 0.06, 120); }
      else if (tipo === 'grades') { for (let k = 0; k < 4; k++) tom(320 - k * 30, k * 0.07, 0.35, 'sawtooth', 0.05, 200); ruido(0.32, 0.3, 0.7, 900); }
      else if (tipo === 'soltura') { tom(520, 0, 0.12, 'triangle', 0.08); tom(780, 0.12, 0.25, 'triangle', 0.08); }
      else if (tipo === 'obra') { ruido(0, 0.12, 0.7, 300, 'lowpass'); tom(660, 0.12, 0.15, 'triangle', 0.07); tom(990, 0.25, 0.2, 'triangle', 0.07); }
      else if (tipo === 'cadeado') { tom(1400, 0, 0.05, 'square', 0.06); tom(900, 0.07, 0.08, 'square', 0.06); }
      else if (tipo === 'carta') { ruido(0, 0.25, 0.25, 3000, 'highpass'); tom(700, 0.3, 0.2, 'sine', 0.06, 1100); }
      else if (tipo === 'falencia') { tom(400, 0, 1.4, 'sawtooth', 0.07, 60); ruido(1.1, 0.5, 0.8, 200, 'lowpass'); }
      else if (tipo === 'dupla') { tom(660, 0, 0.12, 'triangle', 0.08); tom(880, 0.12, 0.12, 'triangle', 0.08); tom(1320, 0.24, 0.25, 'triangle', 0.08); }
    } catch { /* sem som */ }
  }

  /** Faixa grande no alto da TV contando o que está acontecendo. */
  function faixaTv(html, ms = 2400, cor = '#fbbf24') {
    const fx = camadaFx();
    const el = document.createElement('div');
    el.className = 'fx-aviso';
    el.style.setProperty('--cor', cor);
    el.innerHTML = html;
    fx.appendChild(el);
    setTimeout(() => el.classList.add('saindo'), Math.max(400, ms - 450));
    setTimeout(() => el.remove(), ms);
    return el;
  }

  const centroDe = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

  /**
   * Dinheiro voando: notas e moedas saem de quem paga e chegam em quem recebe.
   * lista: [{ de, para, valor, motivo }]; rectDe(id) devolve o retângulo na tela (jogador, banco ou pote);
   * aoChegar(item) é chamado quando as notas chegam (para atualizar o saldo na tela).
   */
  function animarDinheiro(lista, opcoes) {
    const { rectDe, nomeDe, aoChegar, ms = 2400 } = opcoes;
    const fx = camadaFx();
    const voo = Math.min(1300, ms * 0.5);
    const total = lista.reduce((t, x) => t + x.valor, 0);
    const motivo = lista[0]?.motivo || '';
    const nomes = (ids) => [...new Set(ids)].map((id) => esc(nomeDe(id))).join(', ');
    faixaTv(`💸 <b>${nomes(lista.map((x) => x.de))}</b> → <b>${nomes(lista.map((x) => x.para))}</b> · <span class="fx-aviso-valor">${fmt(lista.length > 1 ? lista[0].valor : total)}${lista.length > 1 ? ' cada' : ''}</span>${motivo ? `<div class="fx-aviso-sub">${esc(motivo)}</div>` : ''}`, ms, '#22c55e');
    somAcao('moedas');
    lista.forEach((item, k) => {
      const a = rectDe(item.de);
      const b = rectDe(item.para);
      setTimeout(() => aoChegar && aoChegar(item), voo + 120 + k * 120);
      if (!a || !b) return;
      const pa = centroDe(a);
      const pb = centroDe(b);
      const n = Math.min(12, 4 + Math.round(Math.log10(Math.max(10, item.valor)) * 1.5));
      for (let j = 0; j < n; j++) {
        const el = document.createElement('div');
        el.className = 'fx-nota';
        el.textContent = ['💵', '💸', '🪙', '💰'][j % 4];
        el.style.transform = `translate(${pa.x}px, ${pa.y}px) translate(-50%, -50%) scale(.6)`;
        fx.appendChild(el);
        const atraso = k * 120 + j * 70;
        const curva = rnd(-90, 90);
        setTimeout(() => {
          el.style.transition = `transform ${voo}ms cubic-bezier(.4,.1,.3,1), opacity .3s ${voo - 200}ms`;
          el.style.transform = `translate(${pb.x + rnd(-12, 12)}px, ${pb.y + rnd(-12, 12)}px) translate(-50%, -50%) scale(1.1) rotate(${curva}deg)`;
          el.style.opacity = '0';
        }, 30 + atraso);
        setTimeout(() => el.remove(), voo + atraso + 400);
      }
    });
  }

  /** Mostra "+$ 200" ou "-$ 200" subindo de um elemento (saldo do jogador). */
  function deltaSaldo(el, valor) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    const fx = camadaFx();
    const d = document.createElement('div');
    d.className = `fx-delta ${valor >= 0 ? 'mais' : 'menos'}`;
    d.textContent = `${valor >= 0 ? '+' : '−'}${fmt(Math.abs(valor))}`;
    d.style.left = `${r.left + r.width / 2}px`;
    d.style.top = `${r.top}px`;
    fx.appendChild(d);
    setTimeout(() => d.remove(), 1700);
  }

  /** Número do saldo correndo do valor antigo até o novo. */
  function contarValor(el, de, para, ms = 700) {
    if (!el) return;
    const t0 = performance.now();
    el.classList.add(para >= de ? 'pisca-mais' : 'pisca-menos');
    const passo = (t) => {
      if (!el.isConnected) return;
      const k = Math.min(1, (t - t0) / ms);
      el.textContent = fmt(de + (para - de) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  }

  /** Algo aparecendo em cima de uma casa do tabuleiro (carimbo, prédio caindo, cadeado). */
  function efeitoNaCasa(casaEl, html, classe, ms = 2000) {
    if (!casaEl) return null;
    const r = casaEl.getBoundingClientRect();
    const fx = camadaFx();
    const el = document.createElement('div');
    el.className = `fx-na-casa ${classe}`;
    el.innerHTML = html;
    el.style.left = `${r.left + r.width / 2}px`;
    el.style.top = `${r.top + r.height / 2}px`;
    el.style.setProperty('--lado', `${Math.max(40, Math.min(r.width, r.height))}px`);
    fx.appendChild(el);
    casaEl.classList.add('fx-destaque');
    setTimeout(() => { el.classList.add('saindo'); casaEl.classList.remove('fx-destaque'); }, Math.max(400, ms - 400));
    setTimeout(() => el.remove(), ms);
    return el;
  }

  function animarCompra(casaEl, nome, nomeCasa, valor, cor, ms) {
    efeitoNaCasa(casaEl, '<span>VENDIDO</span>', 'fx-carimbo', ms);
    faixaTv(`🏠 <b>${esc(nome)}</b> comprou <b>${esc(nomeCasa)}</b>${valor ? ` por <span class="fx-aviso-valor">${fmt(valor)}</span>` : ''}`, ms, cor);
    setTimeout(() => somAcao('carimbo'), 250);
  }

  function animarObra(casaEl, nome, nomeCasa, nivel, vendeu, ms) {
    const hotel = nivel === 5 || (vendeu && nivel === 4);
    const icone = hotel ? '🏨' : '🏠';
    efeitoNaCasa(casaEl, icone, vendeu ? 'fx-demole' : 'fx-cai-casa', ms);
    const texto = vendeu
      ? `🔨 <b>${esc(nome)}</b> vendeu ${hotel ? 'o hotel' : 'uma casa'} de <b>${esc(nomeCasa)}</b>`
      : `🏗️ <b>${esc(nome)}</b> construiu ${nivel === 5 ? 'um HOTEL' : `a ${nivel}ª casa`} em <b>${esc(nomeCasa)}</b>`;
    faixaTv(texto, ms, '#38bdf8');
    setTimeout(() => somAcao('obra'), vendeu ? 0 : 450);
  }

  function animarHipoteca(casaEl, nome, nomeCasa, hipotecada, ms) {
    efeitoNaCasa(casaEl, hipotecada ? '🔒' : '🔓', 'fx-cadeado', ms);
    faixaTv(hipotecada ? `🔒 <b>${esc(nome)}</b> hipotecou <b>${esc(nomeCasa)}</b>` : `🔓 <b>${esc(nome)}</b> resgatou <b>${esc(nomeCasa)}</b>`, ms, '#94a3b8');
    somAcao('cadeado');
  }

  /** Cartão grande no meio da TV (leilão, prisão, falência). */
  function cartaoCentro(html, classe, ms) {
    const fx = camadaFx();
    const el = document.createElement('div');
    el.className = `fx-cartao ${classe}`;
    el.innerHTML = html;
    fx.appendChild(el);
    setTimeout(() => el.classList.add('saindo'), Math.max(500, ms - 500));
    setTimeout(() => el.remove(), ms);
    return el;
  }

  function animarLeilao(nome, nomeCasa, valor, ms) {
    cartaoCentro(`<div class="fx-martelo">🔨</div><div class="fx-cartao-titulo">VENDIDO!</div><div class="fx-cartao-sub"><b>${esc(nomeCasa)}</b> arrematada por <b>${esc(nome)}</b></div><div class="fx-cartao-valor">${fmt(valor)}</div>`, 'fx-leilao', ms);
    somAcao('martelo');
  }

  function animarPrisao(jogador, entrou, motivo, ms) {
    const el = cartaoCentro(`<div class="fx-cela">${avatarHTML(jogador, 'g')}<div class="fx-grades"></div></div><div class="fx-cartao-titulo">${entrou ? '⛓️ PRESO!' : '🔓 LIVRE!'}</div><div class="fx-cartao-sub"><b>${esc(jogador?.nome || '')}</b> ${entrou ? 'foi para a Prisão' : 'saiu da Prisão'}${motivo ? ` · ${esc(motivo)}` : ''}</div>`, entrou ? 'fx-preso' : 'fx-solto', ms);
    somAcao(entrou ? 'grades' : 'soltura');
    return el;
  }

  function animarFalencia(jogador, ms) {
    cartaoCentro(`<div class="fx-cai-peao">${avatarHTML(jogador, 'g')}</div><div class="fx-cartao-titulo">💥 FALÊNCIA</div><div class="fx-cartao-sub"><b>${esc(jogador?.nome || '')}</b> quebrou e saiu do jogo</div>`, 'fx-falencia', ms);
    somAcao('falencia');
  }

  /** Carta de Notícias aparecendo de costas e virando para mostrar o texto. */
  function animarNoticia(carta, nome, nomeBaralho, ms = 5500) {
    const fx = camadaFx();
    const el = document.createElement('div');
    el.className = 'fx-noticia';
    el.innerHTML = `<div class="fx-noticia-quem">📰 ${esc(nome)} tirou uma carta</div>
      <div class="fx-noticia-carta"><div class="fx-noticia-giro">
        <div class="fx-noticia-verso"><span>${ehNoticias(nomeBaralho) ? '📰' : '❓'}</span><b>${esc(String(nomeBaralho || 'Notícias').toUpperCase())}</b></div>
        <div class="fx-noticia-frente">${cartaSorteHTML(carta, nomeBaralho)}</div>
      </div></div>`;
    fx.appendChild(el);
    somAcao('carta');
    setTimeout(() => el.classList.add('virou'), 900);
    setTimeout(() => el.classList.add('saindo'), Math.max(1200, ms - 500));
    setTimeout(() => el.remove(), ms);
  }

  /* ---------- Livro-caixa do jogador (extrato com entradas, saídas e saldo) ---------- */
  function livroCaixaHTML(p) {
    const ext = (p && p.extrato) || [];
    if (!ext.length) return '<p class="mut">Nenhuma movimentação ainda. Cada entrada e saída de dinheiro aparece aqui, com o saldo depois dela.</p>';
    const entradas = ext.reduce((t, l) => t + (l.valor > 0 ? l.valor : 0), 0);
    const saidas = ext.reduce((t, l) => t + (l.valor < 0 ? -l.valor : 0), 0);
    const hora = (t) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const linhas = [...ext].reverse().map((l) => `
      <tr>
        <td class="lc-data">${l.rodada ? `R${l.rodada}` : ''}<br><span>${hora(l.t)}</span></td>
        <td class="lc-hist">${esc(l.desc)}${l.com ? `<span>${l.valor > 0 ? 'de' : 'para'} ${esc(l.com)}</span>` : ''}</td>
        <td class="lc-val ${l.valor > 0 ? 'pos' : 'neg'}">${l.valor > 0 ? '+' : '−'} ${fmt(Math.abs(l.valor))}</td>
        <td class="lc-saldo ${l.saldo < 0 ? 'neg' : ''}">${fmt(l.saldo)}</td>
      </tr>`).join('');
    return `
      <div class="lc-resumo">
        <div><span>Entradas</span><strong class="pos">+ ${fmt(entradas)}</strong></div>
        <div><span>Saídas</span><strong class="neg">− ${fmt(saidas)}</strong></div>
        <div><span>Saldo</span><strong>${fmt(p.saldo)}</strong></div>
      </div>
      <div class="lc-tabela">
        <table>
          <thead><tr><th>Rodada</th><th>Histórico</th><th>Valor</th><th>Saldo</th></tr></thead>
          <tbody>${linhas}</tbody>
        </table>
      </div>
      <p class="mut" style="margin:6px 0 0;font-size:.75rem">Mais recentes no topo · ${ext.length} lançamento(s)${ext.length >= 200 ? ' (os mais antigos saem da lista)' : ''}.</p>`;
  }

  return { livroCaixaHTML, CORES, DADOS_EMOJI, MODOS_DADOS, REACOES, animarReacao, animarDados, animarCaminhada, animarParada, agoraServidor, somAcao, faixaTv, animarDinheiro, deltaSaldo, contarValor, animarCompra, animarObra, animarHipoteca, animarLeilao, animarPrisao, animarFalencia, animarNoticia, fogos, confete, podioHTML, mostrarPodio, esconderPodio, somLigado, textoDados, enderecoHTML, regrasHTML, comoComprarHTML, iconeEmpresa, iconeCarta, textoVistoria, vistoriaStatusHTML, ocrVistoriaHTML, urlFotoVistoria, fmt, esc, toast, acao, abrirComprovante, estaEditando, conectar, avatarHTML, comprimirFoto, corGrupo, prediosTexto, posicaoGrid40, cartaPropriedadeHTML, cartaSorteHTML };
})();
