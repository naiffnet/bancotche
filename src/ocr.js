'use strict';
/**
 * OCR local (Tesseract) para a vistoria do tabuleiro.
 *
 * O OCR lê os nomes impressos no tabuleiro físico. Os nomes servem para conferir
 * que a foto é do tabuleiro e, com o módulo visao.js, para localizar cada casa na
 * foto e descobrir pela cor em que casa está cada peão.
 *
 * O dicionário de português é baixado uma vez (na primeira leitura) e fica
 * guardado na pasta ocr/. Depois disso funciona sem internet.
 */
const path = require('path');
const visao = require('./visao');

let Tesseract = null;
try {
  Tesseract = require('tesseract.js');
} catch {
  Tesseract = null; // dependência opcional: sem ela a vistoria funciona sem OCR
}

const PASTA_OCR = path.join(__dirname, '..', 'ocr');
const PALAVRAS_COMUNS = new Set([
  'av', 'avenida', 'rua', 'de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'n', 'sra', 'sr',
  'acoes', 'companhia', 'cia', 'para', 'va', 'ou',
]);

let workerPromessa = null;
let fila = Promise.resolve(); // o worker é um só: uma leitura por vez

function disponivel() {
  return Boolean(Tesseract);
}

function obterWorker() {
  if (!workerPromessa) {
    workerPromessa = Tesseract.createWorker('por', 1, { cachePath: PASTA_OCR }).catch((e) => {
      workerPromessa = null; // permite tentar de novo (ex.: sem internet no 1º uso)
      throw e;
    });
  }
  return workerPromessa;
}

function normalizar(t) {
  return String(t || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Distância de edição limitada (para tolerar letras trocadas pelo OCR). */
function parecido(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || a.length < 6) return false;
  let i = 0;
  let j = 0;
  let dif = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++dif > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return dif + (a.length - i) + (b.length - j) <= 1;
}

/** Quais casas do tabuleiro têm o nome reconhecido no texto lido. */
function reconhecerCasas(texto, casas) {
  const palavrasLidas = new Set(normalizar(texto).split(' ').filter((p) => p.length >= 3));
  const lista = [...palavrasLidas];
  const achadas = [];
  casas.forEach((c, i) => {
    const chave = normalizar(c.nome).split(' ').filter((p) => p.length >= 4 && !PALAVRAS_COMUNS.has(p));
    if (!chave.length) return;
    const todas = chave.every((p) => palavrasLidas.has(p) || lista.some((l) => parecido(l, p)));
    if (todas && !achadas.some((x) => x.nome === c.nome)) achadas.push({ i, nome: c.nome });
  });
  return achadas;
}

/**
 * Lê a foto (data URL) e devolve o resultado para mostrar na vistoria.
 * { ok, reconhecidas: [{i,nome}], total, mensagem, deteccao? }
 * Com jogadores e o pacote jpeg-js, também localiza o tabuleiro e os peões (deteccao).
 */
function analisarFoto(...args) {
  const tarefa = fila.then(() => analisarFotoAgora(...args));
  fila = tarefa.catch(() => {});
  return tarefa;
}

async function analisarFotoAgora(dataUrl, casas, jogadores = []) {
  if (!Tesseract) return { ok: false, reconhecidas: [], total: 0, mensagem: 'OCR não instalado no servidor.' };
  const [cabecalho, base64 = ''] = String(dataUrl).split(',');
  const buffer = Buffer.from(base64, 'base64');
  const worker = await obterWorker();
  let texto = '';
  let deteccao = null;
  if (visao.disponivel() && /jpe?g/i.test(cabecalho) && jogadores.length) {
    // Texto espalhado (modo 11): o tabuleiro tem nomes soltos em todas as direções
    await worker.setParameters({ tessedit_pageseg_mode: '11' });
    const r = await visao.analisarTabuleiro(buffer, casas, jogadores, {
      lerImagem: (b) => worker.recognize(b, {}, { blocks: true, text: true }).then((x) => x.data),
      normalizar,
      parecido,
      comuns: PALAVRAS_COMUNS,
    });
    texto = r.palavras.map((w) => w.texto).join(' ');
    deteccao = r.deteccao;
  } else {
    await worker.setParameters({ tessedit_pageseg_mode: '3' });
    const { data } = await worker.recognize(buffer);
    texto = data.text;
  }
  const reconhecidas = reconhecerCasas(texto, casas);
  const nomesUnicos = new Set(casas.map((c) => c.nome)).size;
  const ok = reconhecidas.length >= 3;
  return {
    ok,
    reconhecidas,
    total: nomesUnicos,
    deteccao,
    mensagem: ok
      ? `O OCR reconheceu ${reconhecidas.length} nomes do tabuleiro na foto.`
      : reconhecidas.length
        ? `O OCR só reconheceu ${reconhecidas.length} nome(s). Confiram se a foto mostra o tabuleiro inteiro e nítido.`
        : 'O OCR não reconheceu nomes do tabuleiro. Confiram a foto antes de aprovar.',
  };
}

/* ---------- Tabuleiro novo: lê cada casa recortada ---------- */

/**
 * Lê a foto de um tabuleiro novo a partir dos 4 cantos tocados (o 1º é o Início).
 * Devolve { leituras: [{ i, texto, faixa, recorte }], H } ou lança erro.
 */
function lerTabuleiroNovo(dataUrl, cantosRel, total = 40) {
  const tarefa = fila.then(async () => {
    if (!Tesseract) throw new Error('OCR não instalado no servidor (rode: npm install).');
    if (!visao.disponivel()) throw new Error('Pacote jpeg-js não instalado (rode: npm install).');
    const leitor = require('./leitorTabuleiro');
    const img = visao.decodificar(Buffer.from(String(dataUrl).split(',')[1] || '', 'base64'));
    const cantos = cantosRel.map(([x, y]) => [x * img.width, y * img.height]);
    const H = leitor.homografiaDosCantos(cantos);
    if (!H) throw new Error('Não consegui usar os 4 cantos marcados. Marque de novo.');
    const worker = await obterWorker();
    await worker.setParameters({ tessedit_pageseg_mode: '6' });
    const lerTexto = async (recorte) => (await worker.recognize(visao.codificar(recorte, 92))).data.text;
    const leituras = await leitor.lerCasas(img, H, lerTexto, total);
    return { leituras, H };
  });
  fila = tarefa.catch(() => {});
  return tarefa;
}

async function encerrar() {
  if (!workerPromessa) return;
  try {
    const w = await workerPromessa;
    await w.terminate();
  } catch { /* já encerrado */ }
  workerPromessa = null;
}

module.exports = { disponivel, analisarFoto, lerTabuleiroNovo, reconhecerCasas, normalizar, parecido, encerrar, PASTA_OCR, PALAVRAS_COMUNS };
