'use strict';
/**
 * Leitor de tabuleiro novo pela foto.
 *
 * Quem fotografou toca nos 4 cantos do tabuleiro (primeiro o Início). Com isso o
 * servidor sabe onde fica cada uma das 40 casas na foto, recorta cada casa "de pé"
 * (texto na horizontal), lê o texto com o OCR e mede a cor da faixa.
 *
 * Depois monta o tabuleiro:
 * - casa com nome de uma carta que já existe no inventário (outros tabuleiros) → usa a carta;
 * - casa sem carta conhecida → cria uma carta nova no padrão do tabuleiro em uso
 *   (aluguéis, hipoteca e construção proporcionais ao preço lido na foto).
 */
const visao = require('./visao');

const { pontoDaCasa, ajustarHomografia, aplicarH, CANTO, LARG } = visao;

/* ------------------------------------------------------------------ */
/* Geometria                                                           */
/* ------------------------------------------------------------------ */

/**
 * cantos: 4 pontos [x,y] em pixels; o primeiro é o canto do Início.
 * Os outros são ordenados no sentido do jogo (horário na foto).
 * No modelo do tabuleiro o Início é o canto (1,1) e o jogo segue (0,1) → (0,0) → (1,0).
 */
function homografiaDosCantos(cantos) {
  if (!Array.isArray(cantos) || cantos.length !== 4) return null;
  const cx = cantos.reduce((s, p) => s + p[0], 0) / 4;
  const cy = cantos.reduce((s, p) => s + p[1], 0) / 4;
  const ang = (p) => Math.atan2(p[1] - cy, p[0] - cx);
  const a0 = ang(cantos[0]);
  const resto = cantos.slice(1).sort((p, q) => {
    const da = (ang(p) - a0 + 4 * Math.PI) % (2 * Math.PI);
    const db = (ang(q) - a0 + 4 * Math.PI) % (2 * Math.PI);
    return da - db;
  });
  const ordem = [cantos[0], ...resto];
  const tab = [[1, 1], [0, 1], [0, 0], [1, 0]];
  return ajustarHomografia(ordem.map((f, k) => ({ b: tab[k], f })));
}

// Sentido de leitura de cada lado (quem senta daquele lado lê o nome da esquerda para a direita)
const SENTIDO = [-1, 1, -1, 1];

function amostrar(img, x, y) {
  const { width: W, height: H, data } = img;
  if (x < 0 || y < 0 || x > W - 1 || y > H - 1) return [255, 255, 255];
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(W - 1, x0 + 1);
  const y1 = Math.min(H - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const out = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const a = data[(y0 * W + x0) * 4 + c] * (1 - fx) + data[(y0 * W + x1) * 4 + c] * fx;
    const b = data[(y1 * W + x0) * 4 + c] * (1 - fx) + data[(y1 * W + x1) * 4 + c] * fx;
    out[c] = a * (1 - fy) + b * fy;
  }
  return out;
}

/** Recorta a casa i "de pé": de cima (borda de dentro do tabuleiro) para baixo (borda de fora). */
function recortarCasa(img, H, i, largura = 240) {
  const canto = i % 10 === 0;
  const lado = Math.floor(i / 10);
  const w = canto ? Math.round(largura * 1.4) : largura;
  const h = canto ? w : Math.round((largura * CANTO) / LARG);
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // 4% de folga dos lados: o toque nos cantos nunca é perfeito
      const ao = canto ? x / (w - 1) - 0.5 : SENTIDO[lado] * 1.04 * (x / (w - 1) - 0.5);
      const prof = y / (h - 1);
      const [u, v] = pontoDaCasa(i, ao, prof);
      const [px, py] = aplicarH(H, u, v);
      const [r, g, b] = amostrar(img, px, py);
      const o = (y * w + x) * 4;
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

function rgbHex([r, g, b]) {
  return `#${[r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`;
}

function mediana(vals) {
  const o = [...vals].sort((a, b) => a - b);
  return o[Math.floor(o.length / 2)];
}

function corMediana(img, H, i, profIni, profFim) {
  const rs = [];
  const gs = [];
  const bs = [];
  for (let a = 0; a < 9; a++) {
    for (let b = 0; b < 5; b++) {
      const [u, v] = pontoDaCasa(i, -0.38 + (0.76 * a) / 8, profIni + ((profFim - profIni) * b) / 4);
      const [x, y] = aplicarH(H, u, v);
      const [r, g, bl] = amostrar(img, x, y);
      rs.push(r);
      gs.push(g);
      bs.push(bl);
    }
  }
  return [mediana(rs), mediana(gs), mediana(bs)];
}

/** Cor da faixa da casa (se houver): compara o topo da casa com o miolo. */
function faixaDaCasa(img, H, i) {
  if (i % 10 === 0) return null;
  const topo = corMediana(img, H, i, 0.03, 0.15);
  const miolo = corMediana(img, H, i, 0.55, 0.85);
  const hsv = visao.hexParaHsv(rgbHex(topo));
  const dist = Math.hypot(topo[0] - miolo[0], topo[1] - miolo[1], topo[2] - miolo[2]);
  const colorida = hsv[1] >= 0.3 && hsv[2] >= 0.2 && dist >= 50;
  return colorida ? { cor: rgbHex(topo), hsv } : null;
}

/**
 * Lê as 40 casas. lerTexto(imagemRGBA) => Promise<string>.
 * Cantos: o texto costuma estar inclinado; tenta os 4 giros e fica com o que tem mais letras.
 */
/** Margem branca em volta: o OCR perde letras encostadas na borda. */
function comMargem(img, m = 28) {
  const w = img.width + 2 * m;
  const h = img.height + 2 * m;
  const data = new Uint8Array(w * h * 4).fill(255);
  for (let y = 0; y < img.height; y++) {
    data.set(img.data.subarray(y * img.width * 4, (y + 1) * img.width * 4), ((y + m) * w + m) * 4);
  }
  return { width: w, height: h, data };
}

/** Gira a imagem em qualquer ângulo (graus), com fundo branco — para o texto diagonal dos cantos. */
function girarLivre(img, graus) {
  const a = (graus * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const w = Math.ceil(Math.abs(img.width * cos) + Math.abs(img.height * sin));
  const h = Math.ceil(Math.abs(img.width * sin) + Math.abs(img.height * cos));
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - w / 2;
      const dy = y - h / 2;
      const sx = cos * dx + sin * dy + img.width / 2;
      const sy = -sin * dx + cos * dy + img.height / 2;
      const o = (y * w + x) * 4;
      const [r, g, b] = sx < 0 || sy < 0 || sx > img.width - 1 || sy > img.height - 1 ? [255, 255, 255] : amostrar(img, sx, sy);
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

const PALAVRAS_CANTO = /inicio|partida|saida|prisao|visita|cadeia|feriado|parada|livre|estacionamento|camburao|policia|va para/;

async function lerCasas(img, H, lerTexto, total = 40) {
  const leituras = [];
  for (let i = 0; i < total; i++) {
    const recorte = recortarCasa(img, H, i);
    let texto = '';
    if (i % 10 === 0) {
      // Cantos: o texto costuma vir em 45°; tenta giros retos e diagonais e fica com o que parece nome de canto
      let melhor = { t: '', nota: -1 };
      for (const graus of [45, -45, 135, -135, 0, 90, 180, 270]) {
        const t = await lerTexto(comMargem(girarLivre(recorte, graus)));
        const nota = (PALAVRAS_CANTO.test(normalizarBasico(t)) ? 100 : 0) + letras(t);
        if (nota > melhor.nota) melhor = { t, nota };
        if (nota >= 100 + 6) break;
      }
      texto = melhor.t;
    } else {
      texto = await lerTexto(comMargem(recorte));
    }
    leituras.push({ i, texto: String(texto || '').trim(), faixa: faixaDaCasa(img, H, i), recorte });
  }
  return leituras;
}

function letras(t) {
  return (String(t || '').match(/[A-Za-zÀ-ú]/g) || []).length;
}

/* ------------------------------------------------------------------ */
/* Montagem do tabuleiro                                               */
/* ------------------------------------------------------------------ */
const MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'para', 'ou']);

function normalizarBasico(t) {
  return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Nome legível a partir do texto do OCR (sem preço, sem lixo). */
function limparNome(texto) {
  const linhas = String(texto || '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const palavras = [];
  for (const l of linhas) {
    if (/\$|\d{3}/.test(l) && letras(l) < 4) continue; // linha de preço
    for (const p of l.split(/\s+/)) {
      const limpa = p.replace(/[^A-Za-zÀ-ú.\-]/g, '').replace(/^[.\-]+/, '').replace(/-+$/, '');
      if (letras(limpa) >= 1 && !(letras(limpa) === 1 && !/^[aeoAEO]$/.test(limpa))) palavras.push(limpa);
    }
  }
  const nome = palavras
    .map((p, n) => {
      const min = p.toLowerCase();
      if (n > 0 && MINUSCULAS.has(min)) return min;
      if (min === 'av' || min === 'av.') return 'Av.';
      return min.charAt(0).toUpperCase() + min.slice(1);
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return nome.slice(0, 40);
}

/** Maior valor em dinheiro do texto ($ 1.500 → 1500). */
function lerPreco(texto) {
  const nums = [];
  const re = /\$?\s?(\d{1,2}[.,]\d{3}|\d{3,5})/g;
  let m;
  while ((m = re.exec(String(texto || '')))) {
    const n = Number(m[1].replace(/[.,]/g, ''));
    if (n >= 50 && n <= 50000 && n % 10 === 0) nums.push(n);
  }
  return nums.length ? Math.max(...nums) : null;
}

function tipoPeloTexto(norm, i) {
  if (i % 10 === 0) return ['inicio', 'prisao', 'livre', 'vaParaPrisao'][i / 10];
  if (/noticia|sorte|reves/.test(norm)) return 'sorte';
  if (/\bacoes\b|companhia|\bcia\b/.test(norm)) return 'empresa';
  if (/receita|imposto|\btaxa\b/.test(norm)) return 'imposto';
  if (/stitui|lucro|dividend|premio|bonus|heranca/.test(norm)) return 'lucro';
  return null;
}

const arred = (n, passo) => Math.max(passo, Math.round(n / passo) * passo);

/** Procura no inventário (cartas de todos os tabuleiros) a carta com este nome. */
function cartaDoInventario(norm, catalogo, parecido) {
  const lidas = norm.split(' ').filter((p) => p.length >= 3);
  let melhor = null;
  for (const c of catalogo) {
    const chaves = c.norm.split(' ').filter((p) => p.length >= 4 && !['avenida', 'acoes', 'companhia', 'rua'].includes(p));
    if (!chaves.length) continue;
    const todas = chaves.every((ch) => lidas.some((l) => l === ch || parecido(l, ch)));
    if (todas && (!melhor || chaves.length > melhor.n)) melhor = { c, n: chaves.length };
  }
  return melhor ? melhor.c : null;
}

/**
 * leituras: [{ i, texto, faixa: {cor, hsv} | null }]
 * catalogo: [{ nome, norm, tipo, carta }] — imóveis e empresas de todos os tabuleiros
 * modelo: tabuleiro em uso (padrão para criar cartas novas)
 * Devolve { edicao, resumo: [{ i, nome, tipo, origem, conferir, texto, preco }] }
 */
function montarTabuleiro({ leituras, catalogo, modelo, nome, id, parecido }) {
  const props = modelo.casas.filter((c) => c.tipo === 'propriedade' && c.preco);
  const empresasModelo = modelo.casas.filter((c) => c.tipo === 'empresa');
  const refPorPreco = (preco, lista) => lista.reduce((m, c) => (!m || Math.abs(c.preco - preco) < Math.abs(m.preco - preco) ? c : m), null);
  const nomeCartas = modelo.nomeCartas || 'Notícias';

  const casas = [];
  const resumo = [];
  for (const l of leituras) {
    const { i } = l;
    const norm = normalizarBasico(l.texto);
    const preco = lerPreco(l.texto);
    const lido = limparNome(l.texto);
    let tipo = tipoPeloTexto(norm, i);
    const doInventario = i % 10 === 0 ? null : cartaDoInventario(norm, catalogo, parecido);
    if (!tipo && doInventario) tipo = doInventario.tipo;
    if (!tipo) tipo = 'propriedade';
    if (tipo === 'propriedade' && !l.faixa && !doInventario) tipo = 'propriedade';
    const casaModelo = modelo.casas[i] || {};
    let origem = 'nova';
    let conferir = false;
    let casa;

    if (i % 10 === 0) {
      const padrao = casaModelo.tipo === tipo ? casaModelo.nome : ['Início', 'Prisão / Visita', 'Parada Livre', 'Vá para a Prisão'][i / 10];
      const nomeCanto = PALAVRAS_CANTO.test(norm) && letras(lido) >= 4 ? lido : padrao;
      if (nomeCanto === padrao && !PALAVRAS_CANTO.test(norm)) conferir = true;
      casa = { nome: nomeCanto, tipo };
      origem = 'canto';
    } else if (tipo === 'sorte') {
      casa = { nome: /sorte|reves/.test(norm) ? 'Sorte ou Revés' : nomeCartas, tipo };
      origem = 'cartas';
    } else if (tipo === 'imposto' || tipo === 'lucro') {
      const ref = modelo.casas.find((c) => c.tipo === tipo);
      casa = { nome: letras(lido) >= 4 ? lido : ref?.nome || (tipo === 'imposto' ? 'Imposto' : 'Lucros'), tipo, valor: preco || ref?.valor || 2000 };
      if (!preco) conferir = true;
    } else if (tipo === 'empresa') {
      if (doInventario && doInventario.tipo === 'empresa' && (!preco || preco === doInventario.carta.preco)) {
        const { nome: n, preco: p, hipoteca, multiplicador } = doInventario.carta;
        casa = { nome: n, tipo, preco: p, hipoteca, multiplicador };
        origem = 'inventario';
      } else {
        const ref = refPorPreco(preco || 2000, empresasModelo) || { preco: 2000, hipoteca: 1000, multiplicador: 500 };
        const p = preco || ref.preco;
        casa = { nome: letras(lido) >= 4 ? lido : `Empresa ${i}`, tipo, preco: p, hipoteca: arred((ref.hipoteca * p) / ref.preco, 50), multiplicador: ref.multiplicador };
        if (!preco || letras(lido) < 4) conferir = true;
      }
    } else {
      // Imóvel
      if (doInventario && doInventario.tipo === 'propriedade' && (!preco || preco === doInventario.carta.preco)) {
        const c = doInventario.carta;
        casa = { nome: c.nome, tipo, grupo: '', preco: c.preco, precoCasa: c.precoCasa, hipoteca: c.hipoteca, aluguel: [...c.aluguel] };
        origem = 'inventario';
      } else {
        const p = preco || (casaModelo.tipo === 'propriedade' ? casaModelo.preco : null) || 1000;
        const ref = refPorPreco(p, props) || { preco: 1000, precoCasa: 500, hipoteca: 500, aluguel: [60, 300, 900, 2700, 4000, 5000] };
        const f = p / ref.preco;
        casa = {
          nome: letras(lido) >= 4 ? lido : `Imóvel ${i}`,
          tipo,
          grupo: '',
          preco: p,
          precoCasa: ref.precoCasa,
          hipoteca: arred(ref.hipoteca * f, 50),
          aluguel: ref.aluguel.map((a) => arred(a * f, 10)),
        };
        if (!preco || letras(lido) < 4) conferir = true;
      }
      casa._faixa = l.faixa;
    }
    casas.push(casa);
    resumo.push({ i, nome: casa.nome, tipo, origem, conferir, texto: l.texto.slice(0, 120), preco: casa.preco ?? casa.valor ?? null, cor: l.faixa?.cor || null });
  }

  // Grupos de cor: junta faixas parecidas e dá a cada grupo a cor/nome do grupo mais parecido do modelo
  const grupos = {};
  const clusters = [];
  const idxProps = casas.map((c, i) => i).filter((i) => casas[i].tipo === 'propriedade');
  for (const i of idxProps) {
    const fx = casas[i]._faixa;
    if (!fx) continue;
    // Mesmo grupo = cor parecida E perto no tabuleiro (grupos ficam juntos, no mesmo lado)
    let alvo = clusters.find((cl) => i - cl.membros[cl.membros.length - 1] <= 5
      && hueDif(cl.hsv[0], fx.hsv[0]) < 12 && Math.abs(cl.hsv[2] - fx.hsv[2]) < 0.2 && Math.abs(cl.hsv[1] - fx.hsv[1]) < 0.3);
    if (!alvo) {
      alvo = { hsv: fx.hsv, cor: fx.cor, membros: [] };
      clusters.push(alvo);
    }
    alvo.membros.push(i);
  }
  const gruposModelo = Object.entries(modelo.grupos || {}).map(([gid, g]) => ({ gid, ...g, hsv: visao.hexParaHsv(g.cor) })).filter((g) => g.hsv);
  const usados = new Set();
  clusters.forEach((cl, n) => {
    const perto = gruposModelo
      .filter((g) => !usados.has(g.gid))
      .map((g) => ({ g, d: hueDif(g.hsv[0], cl.hsv[0]) + 60 * Math.abs(g.hsv[2] - cl.hsv[2]) }))
      .sort((a, b) => a.d - b.d)[0];
    let gid;
    if (perto && perto.d < 30) {
      gid = perto.g.gid;
      usados.add(gid);
      grupos[gid] = { nome: perto.g.nome, cor: perto.g.cor };
    } else {
      gid = `cor${n + 1}`;
      const nomes = Object.values(grupos).map((g) => g.nome);
      let nomeCor = nomeDaCor(cl.hsv);
      if (nomes.includes(nomeCor)) nomeCor = `${nomeCor} ${n + 1}`;
      grupos[gid] = { nome: nomeCor, cor: cl.cor };
    }
    for (const i of cl.membros) casas[i].grupo = gid;
  });
  // Imóvel sem faixa lida: entra no grupo do vizinho mais próximo (e fica para conferir)
  for (const i of idxProps) {
    if (casas[i].grupo) continue;
    let gid = '';
    for (let d = 1; d < 6 && !gid; d++) gid = casas[i - d]?.grupo || casas[i + d]?.grupo || '';
    if (!gid) {
      gid = 'semCor';
      grupos.semCor = { nome: 'Sem cor', cor: '#9e9e9e' };
    }
    casas[i].grupo = gid;
    resumo[i].conferir = true;
  }
  // Construção: mesmo preço dentro do grupo (o mais comum entre os membros)
  for (const gid of Object.keys(grupos)) {
    const membros = idxProps.filter((i) => casas[i].grupo === gid);
    const contagem = {};
    for (const i of membros) contagem[casas[i].precoCasa] = (contagem[casas[i].precoCasa] || 0) + 1;
    const comum = Number(Object.entries(contagem).sort((a, b) => b[1] - a[1])[0]?.[0]);
    if (comum) for (const i of membros) casas[i].precoCasa = comum;
  }
  for (const c of casas) delete c._faixa;

  const novas = resumo.filter((r) => r.origem === 'nova').length;
  const doInv = resumo.filter((r) => r.origem === 'inventario').length;
  const edicao = {
    id,
    nome: nome || 'Tabuleiro novo (foto)',
    fabricante: 'Montado pela foto',
    codigo: '',
    verificado: false,
    nomeCartas,
    observacao: `Montado a partir da foto do tabuleiro: ${doInv} carta(s) já existiam no inventário e ${novas} foram criadas no padrão de "${modelo.nome}". Confira os valores com os títulos físicos.`,
    aConferir: resumo.filter((r) => r.conferir).map((r) => `Casa ${r.i} (${r.nome}): conferir nome/valor na mesa.`),
    regrasPadrao: { ...(modelo.regrasPadrao || {}) },
    dinheiro: modelo.dinheiro,
    grupos,
    casas,
    cartasSorte: JSON.parse(JSON.stringify(modelo.cartasSorte || [])),
  };
  return { edicao, resumo };
}

function nomeDaCor([h, s, v]) {
  const base = h < 15 || h >= 345 ? 'Vermelho' : h < 40 ? 'Laranja' : h < 70 ? 'Amarelo' : h < 160 ? 'Verde' : h < 195 ? 'Ciano' : h < 255 ? 'Azul' : h < 290 ? 'Roxo' : 'Rosa';
  if (v < 0.6) return `${base}-escuro`;
  if (s < 0.5) return `${base}-claro`;
  return base;
}

function hueDif(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/** Junta as cartas (imóveis e empresas) de todos os tabuleiros num inventário único. */
function montarCatalogo(edicoes) {
  const vistos = new Set();
  const lista = [];
  for (const ed of edicoes) {
    for (const c of ed.casas || []) {
      if (c.tipo !== 'propriedade' && c.tipo !== 'empresa') continue;
      const norm = normalizarBasico(c.nome);
      const chave = `${c.tipo}:${norm}:${c.preco}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      lista.push({ nome: c.nome, norm, tipo: c.tipo, carta: c, origem: ed.nome });
    }
  }
  return lista;
}

module.exports = {
  homografiaDosCantos,
  recortarCasa,
  faixaDaCasa,
  lerCasas,
  montarTabuleiro,
  montarCatalogo,
  limparNome,
  lerPreco,
};
