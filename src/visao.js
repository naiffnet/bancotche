'use strict';
/**
 * Visão do tabuleiro: descobre, a partir da foto, em que casa está cada peão.
 *
 * 1. O OCR (Tesseract) lê a foto em 4 giros (0°, 90°, 180°, 270°), porque cada lado
 *    do tabuleiro tem os nomes virados para um lado. Cada nome de casa reconhecido
 *    vira uma "âncora": um ponto da foto que sabemos a que casa pertence.
 * 2. Com as âncoras calculamos a perspectiva da foto (homografia, com RANSAC para
 *    descartar leituras erradas). Assim sabemos onde fica cada casa na foto, mesmo
 *    com o tabuleiro inclinado ou fotografado meio de lado.
 * 3. Em cada casa contamos os pixels da cor de cada peão (a cor escolhida no app).
 *    A casa com mais pixels da cor de um jogador é onde está o peão dele.
 */

let jpeg = null;
try {
  jpeg = require('jpeg-js');
} catch {
  jpeg = null; // dependência opcional: sem ela só não há detecção automática
}

/* ------------------------------------------------------------------ */
/* Modelo do tabuleiro (coordenadas 0..1, u para a direita, v para baixo)
 * Casa 0 (Início) no canto inferior direito; segue para a esquerda,
 * sobe pela coluna esquerda, vai para a direita no topo e desce pela direita. */
/* ------------------------------------------------------------------ */
const CANTO = 0.13; // tamanho do canto em relação ao tabuleiro
const LARG = (1 - 2 * CANTO) / 9; // largura de uma casa comum
const FAIXA = 0.22; // parte da casa (a partir de dentro) ocupada pela faixa de cor
const PROF_NOME = 0.32; // onde fica o nome, medido a partir da borda de dentro

/** Ponto do tabuleiro de uma casa: ao = -0.5..0.5 ao longo do lado, prof = 0..1 de dentro para fora. */
function pontoDaCasa(i, ao, prof) {
  const C = CANTO;
  const W = LARG;
  const lado = Math.floor(i / 10);
  const k = i % 10;
  if (k === 0) {
    // cantos: ao e prof viram deslocamentos dentro do quadrado C×C
    const cx = [1 - C / 2, C / 2, C / 2, 1 - C / 2][lado];
    const cy = [1 - C / 2, 1 - C / 2, C / 2, C / 2][lado];
    return [cx + ao * C, cy + (prof - 0.5) * C];
  }
  const t = prof * C;
  if (lado === 0) return [1 - C - (k - 0.5 + ao) * W, 1 - C + t];
  if (lado === 1) return [C - t, 1 - C - (k - 0.5 - ao) * W];
  if (lado === 2) return [C + (k - 0.5 + ao) * W, C - t];
  return [1 - C + t, C + (k - 0.5 - ao) * W];
}

function ancoraDaCasa(i) {
  return i % 10 === 0 ? pontoDaCasa(i, 0, 0.5) : pontoDaCasa(i, 0, PROF_NOME);
}

/* ------------------------------------------------------------------ */
/* Álgebra: homografia (tabuleiro → foto)                              */
/* ------------------------------------------------------------------ */
function resolver(A, b) {
  const n = b.length;
  const M = A.map((linha, i) => [...linha, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      if (!f) continue;
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((linha, i) => linha[n] / linha[i]);
}

/** Ajusta H por mínimos quadrados: pares [{b:[u,v], f:[x,y]}] (b = tabuleiro, f = foto). */
function ajustarHomografia(pares) {
  if (pares.length < 4) return null;
  const AtA = Array.from({ length: 8 }, () => new Array(8).fill(0));
  const Atb = new Array(8).fill(0);
  const somar = (linha, alvo) => {
    for (let i = 0; i < 8; i++) {
      Atb[i] += linha[i] * alvo;
      for (let j = 0; j < 8; j++) AtA[i][j] += linha[i] * linha[j];
    }
  };
  for (const { b: [u, v], f: [x, y] } of pares) {
    somar([u, v, 1, 0, 0, 0, -u * x, -v * x], x);
    somar([0, 0, 0, u, v, 1, -u * y, -v * y], y);
  }
  const h = resolver(AtA, Atb);
  if (!h || h.some((n) => !Number.isFinite(n))) return null;
  return [...h, 1];
}

function aplicarH(H, u, v) {
  const w = H[6] * u + H[7] * v + H[8];
  return [(H[0] * u + H[1] * v + H[2]) / w, (H[3] * u + H[4] * v + H[5]) / w];
}

function inverter3(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-15) return null;
  return [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((x) => x / det);
}

/** Homografia sem o "espelho" e sem dobrar o tabuleiro: os 4 cantos devem formar um quadrilátero convexo. */
function homografiaRazoavel(H) {
  const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => {
    const w = H[6] * u + H[7] * v + H[8];
    return w > 0 ? aplicarH(H, u, v) : null;
  });
  if (q.some((p) => !p)) return false;
  let sinal = 0;
  for (let k = 0; k < 4; k++) {
    const [ax, ay] = q[k];
    const [bx, by] = q[(k + 1) % 4];
    const [cx, cy] = q[(k + 2) % 4];
    const cruz = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    const s = Math.sign(cruz);
    if (!s || (sinal && s !== sinal)) return false;
    sinal = s;
  }
  return true;
}

/** RANSAC: escolhe a homografia com mais âncoras coerentes. Erro medido no tabuleiro. */
function ransac(pares, { iteracoes = 600, limite = 0.05 } = {}) {
  if (pares.length < 4) return null;
  let melhor = null;
  const sorteio = () => {
    const idx = new Set();
    while (idx.size < 4) idx.add(Math.floor(Math.random() * pares.length));
    return [...idx].map((i) => pares[i]);
  };
  const inliersDe = (H) => {
    const inv = inverter3(H);
    if (!inv) return [];
    return pares.filter((p) => {
      const [u, v] = aplicarH(inv, p.f[0], p.f[1]);
      return Math.hypot(u - p.b[0], v - p.b[1]) < limite;
    });
  };
  const total = Math.min(iteracoes, pares.length <= 8 ? 200 : iteracoes);
  for (let it = 0; it < total; it++) {
    const amostra = sorteio();
    if (new Set(amostra.map((p) => p.casa)).size < 4) continue;
    const H = ajustarHomografia(amostra);
    if (!H || !homografiaRazoavel(H)) continue;
    const ins = inliersDe(H);
    if (!melhor || ins.length > melhor.ins.length) melhor = { H, ins };
  }
  if (!melhor || melhor.ins.length < 5) return null;
  // Refina com todas as âncoras coerentes (duas vezes, para estabilizar)
  let H = ajustarHomografia(melhor.ins) || melhor.H;
  let ins = inliersDe(H);
  if (ins.length >= 5) H = ajustarHomografia(ins) || H;
  ins = inliersDe(H);
  if (!homografiaRazoavel(H) || ins.length < 5) return null;
  return { H, inliers: ins };
}

/* ------------------------------------------------------------------ */
/* Imagem: decodificar, girar, ler pixel                               */
/* ------------------------------------------------------------------ */
function decodificar(buffer) {
  if (!jpeg) throw new Error('Pacote jpeg-js não instalado (rode: npm install).');
  return jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 768 });
}

/** Gira a imagem k×90° no sentido horário. */
function girar(img, k) {
  if (k === 0) return img;
  const { width: W, height: H, data } = img;
  const largura = k % 2 ? H : W;
  const altura = k % 2 ? W : H;
  const out = new Uint8Array(largura * altura * 4);
  for (let yr = 0; yr < altura; yr++) {
    for (let xr = 0; xr < largura; xr++) {
      const [x, y] = paraOriginal(k, xr, yr, W, H);
      const o = (y * W + x) * 4;
      const d = (yr * largura + xr) * 4;
      out[d] = data[o];
      out[d + 1] = data[o + 1];
      out[d + 2] = data[o + 2];
      out[d + 3] = 255;
    }
  }
  return { width: largura, height: altura, data: out };
}

/** Converte um ponto da imagem girada k×90° (horário) para a imagem original W×H. */
function paraOriginal(k, xr, yr, W, H) {
  if (k === 1) return [yr, H - 1 - xr];
  if (k === 2) return [W - 1 - xr, H - 1 - yr];
  if (k === 3) return [W - 1 - yr, xr];
  return [xr, yr];
}

function rgbParaHsv(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max ? d / max : 0, max / 255];
}

function hexParaHsv(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return rgbParaHsv((n >> 16) & 255, (n >> 8) & 255, n & 255);
}

function difHue(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/* ------------------------------------------------------------------ */
/* OCR com posição das palavras                                        */
/* ------------------------------------------------------------------ */
function palavrasDoResultado(data) {
  const lista = [];
  for (const bloco of data.blocks || []) {
    for (const par of bloco.paragraphs || []) {
      for (const linha of par.lines || []) {
        for (const w of linha.words || []) lista.push(w);
      }
    }
  }
  return lista;
}

/**
 * Lê as palavras nos 4 giros e devolve cada uma com o centro já na foto original.
 * lerImagem(buffer) => Promise<data do Tesseract com blocks>
 */
async function lerPalavras(img, bufferOriginal, lerImagem) {
  const todas = [];
  for (let k = 0; k < 4; k++) {
    const buffer = k === 0 && bufferOriginal ? bufferOriginal : Buffer.from(jpeg.encode(girar(img, k), 90).data);
    const data = await lerImagem(buffer);
    for (const w of palavrasDoResultado(data)) {
      const { x0, y0, x1, y1 } = w.bbox;
      const [cx, cy] = paraOriginal(k, (x0 + x1) / 2, (y0 + y1) / 2, img.width, img.height);
      todas.push({ texto: w.text, giro: k, centro: [cx, cy], altura: Math.max(4, y1 - y0) });
    }
  }
  return todas;
}

/**
 * Transforma palavras lidas em âncoras (casa, ponto na foto).
 * Usa só palavras que identificam uma única casa.
 */
function encontrarAncoras(palavras, casas, { normalizar, parecido, comuns }) {
  const chavesDe = casas.map((c) => normalizar(c.nome).split(' ').filter((p) => p.length >= 4 && !comuns.has(p)));
  const usoDaChave = new Map();
  chavesDe.forEach((ch, i) => {
    const nome = normalizar(casas[i].nome);
    for (const p of new Set(ch)) {
      const set = usoDaChave.get(p) || new Set();
      set.add(nome);
      usoDaChave.set(p, set);
    }
  });
  const lidas = palavras
    .map((w) => ({ ...w, norm: normalizar(w.texto) }))
    .filter((w) => w.norm.length >= 4 && !w.norm.includes(' '));

  const ancoras = [];
  chavesDe.forEach((chaves, i) => {
    const unicas = [...new Set(chaves)].filter((p) => usoDaChave.get(p).size === 1);
    if (!unicas.length) return;
    // A mesma casa pode aparecer duas vezes no tabuleiro (ex.: nome repetido): aí não serve de âncora
    const nome = normalizar(casas[i].nome);
    if (casas.filter((c) => normalizar(c.nome) === nome).length > 1) return;
    const [primeira, ...resto] = unicas;
    for (const w of lidas.filter((l) => l.norm === primeira || parecido(l.norm, primeira))) {
      const grupo = [w];
      let ok = true;
      for (const outra of resto) {
        const perto = lidas
          .filter((l) => l.giro === w.giro && (l.norm === outra || parecido(l.norm, outra)))
          .map((l) => ({ l, d: Math.hypot(l.centro[0] - w.centro[0], l.centro[1] - w.centro[1]) }))
          .filter((x) => x.d < w.altura * 8)
          .sort((a, b) => a.d - b.d)[0];
        if (!perto) { ok = false; break; }
        grupo.push(perto.l);
      }
      if (!ok) continue;
      const cx = grupo.reduce((s, g) => s + g.centro[0], 0) / grupo.length;
      const cy = grupo.reduce((s, g) => s + g.centro[1], 0) / grupo.length;
      ancoras.push({ casa: i, nome: casas[i].nome, f: [cx, cy], b: ancoraDaCasa(i) });
    }
  });
  return ancoras;
}

/* ------------------------------------------------------------------ */
/* Peões pela cor                                                      */
/* ------------------------------------------------------------------ */
function detectarPeoes(img, H, jogadores, nCasas, casas) {
  const alvos = jogadores
    .map((j) => ({ id: j.id, nome: j.nome, hsv: hexParaHsv(j.cor) }))
    .filter((a) => a.hsv && a.hsv[1] >= 0.35 && a.hsv[2] >= 0.3);
  const semCor = jogadores.filter((j) => !alvos.some((a) => a.id === j.id)).map((j) => j.id);
  // Tolerância de matiz: até 16°, mas nunca a ponto de confundir duas cores da mesa
  for (const a of alvos) {
    const vizinho = Math.min(360, ...alvos.filter((b) => b !== a).map((b) => difHue(a.hsv[0], b.hsv[0])));
    a.tol = Math.max(6, Math.min(16, vizinho / 2 - 1));
  }

  const { width: W, height: Hh, data } = img;
  const total = Math.min(40, nCasas);
  const PASSO = 0.004; // amostra a cada 0,4% do tabuleiro (mesma densidade em todas as casas)
  const contagens = alvos.map(() => new Array(total).fill(0));
  for (let i = 0; i < total; i++) {
    const comFaixa = casas[i] && casas[i].tipo === 'propriedade';
    const canto = i % 10 === 0;
    const profMin = canto ? 0.05 : comFaixa ? FAIXA + 0.04 : 0.05;
    const NA = Math.max(4, Math.round(((canto ? CANTO : LARG) * 0.9) / PASSO));
    const NB = Math.max(4, Math.round((CANTO * (0.95 - profMin)) / PASSO));
    const conta = alvos.map(() => 0);
    for (let a = 0; a < NA; a++) {
      for (let b = 0; b < NB; b++) {
        const ao = -0.45 + (0.9 * a) / (NA - 1);
        const prof = profMin + ((0.95 - profMin) * b) / (NB - 1);
        const [u, v] = pontoDaCasa(i, ao, prof);
        const [x, y] = aplicarH(H, u, v);
        const px = Math.round(x);
        const py = Math.round(y);
        if (px < 1 || py < 1 || px >= W - 1 || py >= Hh - 1) continue;
        // média 3×3 para reduzir o ruído do JPEG
        let r = 0;
        let g = 0;
        let bl = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const o = ((py + dy) * W + (px + dx)) * 4;
            r += data[o];
            g += data[o + 1];
            bl += data[o + 2];
          }
        }
        const [h, s, vv] = rgbParaHsv(r / 9, g / 9, bl / 9);
        if (s < 0.4 || vv < 0.28) continue;
        let melhor = -1;
        let melhorDif = 999;
        alvos.forEach((al, k) => {
          const d = difHue(h, al.hsv[0]);
          if (d <= al.tol && d < melhorDif) { melhor = k; melhorDif = d; }
        });
        if (melhor >= 0) conta[melhor]++;
      }
    }
    alvos.forEach((_, k) => { contagens[k][i] = conta[k]; });
  }

  const posicoes = {};
  alvos.forEach((al, k) => {
    const f = contagens[k];
    const ordenado = [...f].sort((a, b) => a - b);
    const mediana = ordenado[Math.floor(ordenado.length / 2)];
    const sinal = f.map((x) => Math.max(0, x - mediana));
    let casa = 0;
    sinal.forEach((x, i) => { if (x > sinal[casa]) casa = i; });
    const melhor = sinal[casa];
    const segundo = Math.max(0, ...sinal.filter((_, i) => i !== casa));
    if (process.env.VISAO_DEBUG) {
      const top = sinal.map((x, i) => [i, x]).sort((p, q) => q[1] - p[1]).slice(0, 4);
      console.log('[visao]', al.nome, 'mediana', mediana, 'top', JSON.stringify(top));
    }
    // Peão = mancha da cor dele bem maior numa casa do que em qualquer outra
    const achou = melhor >= 5 && melhor >= segundo * 2.5;
    const conf = melhor <= 0 ? 0 : (1 - segundo / melhor) * Math.min(1, melhor / 15);
    posicoes[al.id] = { casa, conf: Math.round(conf * 100) / 100, achou };
  });
  for (const id of semCor) posicoes[id] = { casa: null, conf: 0, achou: false, semCor: true };
  return posicoes;
}

/**
 * Faz tudo: lê nomes (4 giros), acha o tabuleiro e os peões.
 * opcoes: { lerImagem, normalizar, parecido, comuns }
 * Devolve { ok, palavras, ancoras, deteccao: { ok, ancoras, posicoes, mensagem } }
 */
async function analisarTabuleiro(buffer, casas, jogadores, opcoes) {
  const img = decodificar(buffer);
  const palavras = await lerPalavras(img, buffer, opcoes.lerImagem);
  const ancoras = encontrarAncoras(palavras, casas, opcoes);
  const ajuste = ransac(ancoras);
  if (!ajuste) {
    return {
      palavras,
      ancoras,
      deteccao: {
        ok: false,
        ancoras: 0,
        posicoes: {},
        mensagem: `Não consegui localizar o tabuleiro na foto (${new Set(ancoras.map((a) => a.casa)).size} nome(s) de casa lidos; preciso de pelo menos 5 em lados diferentes). Fotografe de cima, com o tabuleiro inteiro e boa luz.`,
      },
    };
  }
  const posicoes = detectarPeoes(img, ajuste.H, jogadores, casas.length, casas);
  const achados = Object.values(posicoes).filter((p) => p.achou).length;
  return {
    palavras,
    ancoras,
    deteccao: {
      ok: true,
      ancoras: new Set(ajuste.inliers.map((a) => a.casa)).size,
      posicoes,
      mensagem: `Tabuleiro localizado por ${new Set(ajuste.inliers.map((a) => a.casa)).size} nomes de casas. Peões encontrados: ${achados} de ${jogadores.length}.`,
    },
  };
}

function disponivel() {
  return Boolean(jpeg);
}

function codificar(img, qualidade = 90) {
  return Buffer.from(jpeg.encode(img, qualidade).data);
}

module.exports = {
  disponivel,
  analisarTabuleiro,
  decodificar,
  codificar,
  // exportados para testes
  pontoDaCasa,
  ancoraDaCasa,
  ajustarHomografia,
  aplicarH,
  ransac,
  girar,
  paraOriginal,
  detectarPeoes,
  encontrarAncoras,
  hexParaHsv,
  CANTO,
  LARG,
};
