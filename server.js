'use strict';
/**
 * Servidor local do Banco Tchê digital.
 * Sem dependências obrigatórias: Node.js puro (http + Server-Sent Events).
 * Uso: node server.js   (opcional: PORT=3210 PIN=1234 NOME_LOCAL=bancotche MDNS=0)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const engine = require('./src/engine');

let QR = null;
try {
  QR = require('qrcode');
} catch {
  /* QR Code opcional */
}

// Porta 80 deixa o endereço sem ":número" (http://bancotche.local). Se estiver ocupada, usa 3210.
const PORTA_FIXA = Number(process.env.PORT) || 0;
const PORTA_RESERVA = 3210;
let PORT = PORTA_FIXA || 80;
// Nome na rede: http://<NOME_LOCAL>.local  (MDNS=0 desliga o anúncio)
const NOME_LOCAL = String(process.env.NOME_LOCAL || 'bancotche').toLowerCase().replace(/[^a-z0-9-]/g, '') || 'bancotche';
const MDNS_LIGADO = process.env.MDNS !== '0';
const mdns = require('./src/mdns');
const ocr = require('./src/ocr');
const { ipLocal: ipDaRedeLocal } = require('./src/redeLocal');
// Muda a cada reinício e a cada partida encerrada: as telas se recarregam sozinhas
let VERSAO_SERVIDOR = crypto.randomBytes(4).toString('hex');
const PIN = process.env.PIN || String(crypto.randomInt(1000, 10000));
const RAIZ = __dirname;
const PUBLICO = path.join(RAIZ, 'public');
const DADOS = process.env.DADOS_DIR || path.join(RAIZ, 'dados');
const ARQ_PARTIDA = path.join(DADOS, 'partida.json');
const ARQ_PARTIDA_BAK = path.join(DADOS, 'partida.bak.json'); // gravação anterior, para recuperar
const ARQ_FOTOS = path.join(DADOS, 'fotos.json');
const ARQ_COMPROVANTES = path.join(DADOS, 'comprovantes.json');
const ARQ_EDICAO_EDITADA_ANTIGA = path.join(DADOS, 'edicao-editada.json'); // formato antigo (1 tabuleiro só)
const ARQ_EDICAO_ESCOLHIDA = path.join(DADOS, 'edicao-escolhida.json');
const PASTA_EDICOES = path.join(RAIZ, 'edicoes');
const PASTA_EDICOES_NOVAS = path.join(DADOS, 'edicoes-novas'); // tabuleiros montados pela foto
const EDICAO_PADRAO = 'banco-tche';
const EDICAO_ARQ_ANTIGO = 'super-120160'; // dono do arquivo antigo edicao-editada.json

fs.mkdirSync(DADOS, { recursive: true });

const avisadosCorrompidos = new Set();
/**
 * Lê um JSON. Arquivo ausente → padrão, em silêncio. Arquivo estragado → padrão também, mas
 * antes guarda uma cópia (<nome>.corrompido-<data>.json) e avisa no terminal, para a partida
 * não ser apagada sem ninguém perceber quando o servidor gravar por cima.
 */
function lerJSON(arq, padrao) {
  let texto;
  try {
    texto = fs.readFileSync(arq, 'utf8');
  } catch {
    return padrao;
  }
  try {
    return JSON.parse(texto.replace(/^﻿/, '')); // aceita arquivo salvo com BOM (Bloco de Notas)
  } catch (e) {
    if (!avisadosCorrompidos.has(arq)) {
      avisadosCorrompidos.add(arq);
      const copia = `${arq.replace(/\.json$/i, '')}.corrompido-${Date.now()}.json`;
      let guardado = '';
      try {
        fs.copyFileSync(arq, copia);
        guardado = ` Cópia guardada em ${path.relative(RAIZ, copia)}.`;
      } catch { /* sem cópia */ }
      console.log(`   ⚠️  Arquivo corrompido: ${path.relative(RAIZ, arq)} (${e.message}).${guardado}`);
    }
    return padrao;
  }
}

/* ---------------- Catálogo de tabuleiros (edicoes/*.json) ---------------- */
const idSeguro = (id) => String(id || '').replace(/[^a-z0-9_-]/gi, '');
const arqEditada = (id) => path.join(DADOS, `edicao-editada-${idSeguro(id)}.json`);

/** Lê todos os tabuleiros originais da pasta edicoes/: { id -> json } */
function catalogoOriginal() {
  const cat = {};
  const arquivos = [];
  for (const pasta of [PASTA_EDICOES, PASTA_EDICOES_NOVAS]) {
    let nomes = [];
    try { nomes = fs.readdirSync(pasta); } catch { continue; }
    for (const nome of nomes) if (nome.endsWith('.json')) arquivos.push([pasta, nome]);
  }
  for (const [pasta, nome] of arquivos) {
    const ed = lerJSON(path.join(pasta, nome), null);
    if (!ed || !Array.isArray(ed.casas)) continue;
    const id = idSeguro(ed.id || nome.replace(/\.json$/, ''));
    cat[id] = { ...ed, id };
  }
  return cat;
}

/** Tabuleiro como será jogado: versão editada pelo banqueiro (se houver) ou a original. */
function carregarEdicao(id) {
  const original = catalogoOriginal()[idSeguro(id)];
  if (!original) return null;
  const editada = lerJSON(arqEditada(original.id), null)
    || (original.id === EDICAO_ARQ_ANTIGO ? lerJSON(ARQ_EDICAO_EDITADA_ANTIGA, null) : null);
  return editada ? { ...editada, id: original.id } : original;
}

function idEscolhido() {
  return lerJSON(ARQ_EDICAO_ESCOLHIDA, {}).id || EDICAO_PADRAO;
}

function edicaoAtual() {
  return carregarEdicao(idEscolhido()) || carregarEdicao(EDICAO_PADRAO) || Object.values(catalogoOriginal())[0];
}

function resumoEdicoes() {
  const emUso = estado?.edicao?.id;
  return Object.values(catalogoOriginal()).map((orig) => {
    const ed = carregarEdicao(orig.id);
    const conta = (tipo) => ed.casas.filter((c) => c.tipo === tipo).length;
    return {
      id: ed.id,
      nome: ed.nome,
      fabricante: ed.fabricante || '',
      codigo: ed.codigoBarras || ed.codigo || '',
      verificado: Boolean(ed.verificado),
      editada: fs.existsSync(arqEditada(ed.id)),
      emUso: ed.id === emUso,
      casas: ed.casas.length,
      imoveis: conta('propriedade'),
      empresas: conta('empresa'),
      cartas: (ed.cartasSorte || []).length,
      nomeCartas: ed.nomeCartas || 'Notícias',
    };
  });
}

let estado = lerJSON(ARQ_PARTIDA, null);
// Só copia partida.json para o .bak quando ele está bom (senão o backup bom seria trocado pelo estragado)
let partidaJsonValido = Boolean(estado) || !fs.existsSync(ARQ_PARTIDA);
if (!estado && fs.existsSync(ARQ_PARTIDA)) {
  // partida.json estragado: tenta a gravação anterior
  estado = lerJSON(ARQ_PARTIDA_BAK, null);
  if (estado) console.log('   Partida recuperada da gravação anterior (partida.bak.json).');
}
if (!estado) estado = engine.criarPartida(edicaoAtual());
// Sala ainda aberta: recarrega o tabuleiro do arquivo (pega correções feitas nos .json)
if (estado.fase === 'lobby') {
  try {
    const ed = carregarEdicao(estado.edicao?.id || idEscolhido());
    const novo = engine.criarPartida(ed, estado.regras);
    novo.jogadores = estado.jogadores;
    novo.log = estado.log;
    novo.seq = estado.seq;
    estado = novo;
  } catch (e) {
    console.log(`   (Aviso: não foi possível recarregar o tabuleiro: ${e.message})`);
  }
}
let fotos = lerJSON(ARQ_FOTOS, {});
let comprovantes = lerJSON(ARQ_COMPROVANTES, {});
let pilhaDesfazer = [];
const clientes = new Set();

/* ---------------- Rede local ---------------- */
function listarIpsLocais() {
  const ignorarNome = /(vethernet|wsl|hyper-v|virtualbox|vmware|docker|vbox|tailscale|zerotier|hamachi|loopback|bluetooth)/i;
  const reais = [];
  const outros = [];
  for (const [nome, ifs] of Object.entries(os.networkInterfaces())) {
    const virtual = ignorarNome.test(nome);
    for (const i of ifs || []) {
      if (i.family !== 'IPv4' || i.internal) continue;
      if (i.address.startsWith('169.254.')) continue; // link-local sem DHCP
      (virtual ? outros : reais).push({ nome, ip: i.address });
    }
  }
  const ordenar = (arr) => arr.sort((a, b) => {
    const peso = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : ip.startsWith('172.') ? 2 : 3);
    return peso(a.ip) - peso(b.ip);
  });
  return [...ordenar(reais), ...ordenar(outros)];
}

function ipLocal() {
  if (process.env.HOST_IP) return process.env.HOST_IP;
  const lista = listarIpsLocais();
  return lista[0]?.ip || 'localhost';
}
const IPS_LOCAIS = listarIpsLocais();
const IP_LAN = ipLocal();
const sufixoPorta = () => (PORT === 80 ? '' : `:${PORT}`);
let URL_LAN = ''; // pelo IP: sempre funciona (usado no QR Code)
let URL_NOME = ''; // pelo nome .local: mais fácil de digitar
let nomeAtivo = false;
function definirUrls() {
  URL_LAN = `http://${IP_LAN}${sufixoPorta()}`;
  URL_NOME = nomeAtivo ? `http://${NOME_LOCAL}.local${sufixoPorta()}` : '';
}
definirUrls();

/* ---------------- Persistência ---------------- */
function escreverAtomico(arq, conteudo) {
  const tmp = `${arq}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFile(tmp, conteudo, (err) => {
    if (err) return;
    fs.rename(tmp, arq, (errRen) => {
      if (errRen) fs.unlink(tmp, () => {});
    });
  });
}

let timerSalvar = null;
// Fotos e comprovantes são grandes (base64): só regrava quando algum mudou
let fotosMudaram = false;
let comprovantesMudaram = false;
function salvar() {
  clearTimeout(timerSalvar);
  timerSalvar = setTimeout(() => {
    const conteudo = JSON.stringify(estado);
    // Guarda a gravação anterior antes de trocar (partida.json nunca fica pela metade: a troca é atômica)
    if (partidaJsonValido) fs.copyFile(ARQ_PARTIDA, ARQ_PARTIDA_BAK, () => escreverAtomico(ARQ_PARTIDA, conteudo));
    else escreverAtomico(ARQ_PARTIDA, conteudo);
    partidaJsonValido = true;
    if (fotosMudaram) escreverAtomico(ARQ_FOTOS, JSON.stringify(fotos));
    if (comprovantesMudaram) escreverAtomico(ARQ_COMPROVANTES, JSON.stringify(comprovantes));
    fotosMudaram = false;
    comprovantesMudaram = false;
  }, 300);
}

function payload() {
  const v = engine.visaoPublica(estado);
  v.url = URL_LAN;
  v.urlNome = URL_NOME;
  v.temQr = Boolean(QR);
  v.podeDesfazer = pilhaDesfazer.length > 0;
  v.agora = Date.now(); // relógio do servidor (o da TV pode estar errado)
  v.versaoServidor = VERSAO_SERVIDOR; // muda a cada reinício: as telas se recarregam sozinhas
  return JSON.stringify(v);
}

function transmitir() {
  const dados = `data: ${payload()}\n\n`;
  for (const res of [...clientes]) {
    try {
      if (res.writableEnded || res.destroyed) {
        clientes.delete(res);
        continue;
      }
      res.write(dados);
    } catch {
      clientes.delete(res);
    }
  }
  salvar();
}

/* ---------------- Fim de partida: servidor zerado ---------------- */
let fotosPodio = {}; // selfies de quem está no pódio (só em memória, some na próxima partida)

/**
 * Partida encerrada: esquece jogadores, jogadas, fotos, comprovantes, Desfazer e conexões.
 * Fica só o pódio (nomes, cores e patrimônio final) para a TV mostrar, mais as regras e o
 * tabuleiro escolhidos pelo banqueiro.
 */
function limparServidor(anterior) {
  const podio = anterior.podio || null;
  fotosPodio = {};
  for (const j of podio?.lista || []) if (j.lugar <= 3 && fotos[j.id]) fotosPodio[j.id] = fotos[j.id];
  estado = engine.criarPartida(edicaoAtual(), anterior.regras);
  estado.podio = podio;
  pilhaDesfazer = [];
  fotos = {};
  comprovantes = {};
  fotosMudaram = true;
  comprovantesMudaram = true;
  fotoVistoria = null;
  fotoTabNovo = null;
  recortesTabNovo = { chave: '', casas: [] };
  falhas.clear();
  // Derruba todas as conexões: cada tela reconecta, vê a versão nova e recarrega do zero
  VERSAO_SERVIDOR = crypto.randomBytes(4).toString('hex');
  for (const res of [...clientes]) {
    try { res.end(); } catch { /* já fechada */ }
  }
  clientes.clear();
  salvar();
}

/* ---------------- HTTP helpers ---------------- */
function json(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function lerCorpo(req, limite = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let tam = 0;
    const partes = [];
    req.on('data', (c) => {
      tam += c.length;
      if (tam > limite) {
        reject(Object.assign(new Error('Envio muito grande.'), { publico: true }));
        req.destroy();
      } else partes.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(partes).toString('utf8') || '{}'));
      } catch {
        reject(Object.assign(new Error('JSON inválido.'), { publico: true }));
      }
    });
    req.on('error', reject);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function estatico(req, res, rota) {
  const mapa = { '/': '/inicio.html', '/jogador': '/index.html', '/tv': '/tv.html', '/banco': '/banco.html' };
  const rel = mapa[rota] || rota;
  const arq = path.normalize(path.join(PUBLICO, rel));
  if (!arq.startsWith(PUBLICO)) return json(res, 403, { erro: 'Proibido' });
  fs.readFile(arq, (err, conteudo) => {
    if (err) return json(res, 404, { erro: 'Não encontrado' });
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(arq)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      // Defesa extra contra HTML injetado: nada de <object>/<embed> nem troca do <base>
      'Content-Security-Policy': "object-src 'none'; base-uri 'self'",
    });
    res.end(conteudo);
  });
}

/** Responde com a imagem guardada como data URL (já validada por validarFoto ao chegar). */
function enviarImagem(res, dataUrl, cache) {
  const [cab, b64] = dataUrl.split(',');
  res.writeHead(200, {
    'Content-Type': cab.slice(5, cab.indexOf(';')),
    'Cache-Control': cache,
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(Buffer.from(b64, 'base64'));
}

/**
 * Selfie de um PIX: só o banqueiro (cabeçalho X-Pin) e quem enviou ou recebeu (X-Token).
 * O código do PIX aparece no extrato e no histórico de todos, então ele sozinho não basta.
 */
function enviarComprovante(req, res, pixId) {
  const comp = comprovantes[pixId];
  if (!comp) return json(res, 404, { erro: 'Comprovante não encontrado' });
  const ctx = contexto({ pin: req.headers['x-pin'], token: req.headers['x-token'] }, req.socket.remoteAddress || '?');
  // Formato antigo (só a foto, sem saber de quem é): só o banqueiro vê
  const ids = typeof comp === 'string' ? [] : comp.ids || [];
  if (!ctx.isBanco && !(ctx.jogadorId && ids.includes(ctx.jogadorId))) {
    return json(res, 403, { erro: 'Só o banqueiro e quem fez ou recebeu o PIX podem ver esta selfie.' });
  }
  enviarImagem(res, typeof comp === 'string' ? comp : comp.foto, 'private, no-store');
}

function validarFoto(foto, max = 2 * 1024 * 1024) {
  return typeof foto === 'string' && foto.length < max && /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(foto);
}

/* ---------------- Vistoria: foto do tabuleiro + OCR local ---------------- */
let fotoVistoria = null; // { id, fotoV, foto } — só a foto mais recente, em memória

function lerFotoVistoriaComOcr(vistoriaId, fotoV, foto) {
  if (!ocr.disponivel()) {
    if (estado.vistoria?.id === vistoriaId) {
      estado.vistoria.ocr = { ok: false, reconhecidas: [], total: 0, mensagem: 'OCR não instalado no servidor (rode: npm install).' };
      transmitir();
    }
    return;
  }
  const jogadores = estado.jogadores.filter((j) => !j.falido).map((j) => ({ id: j.id, nome: j.nome, cor: j.cor }));
  ocr.analisarFoto(foto, estado.edicao.casas, jogadores)
    .catch((e) => ({ ok: false, reconhecidas: [], total: 0, mensagem: `Não foi possível ler a foto: ${e.message || e}` }))
    .then((r) => {
      // Só grava se ainda for a mesma vistoria e a mesma foto
      if (estado.vistoria?.id !== vistoriaId || estado.vistoria.fotoV !== fotoV) return;
      const copia = structuredClone(estado);
      try {
        const res = engine.aplicar(copia, { tipo: 'vistoriaAuto', vistoriaId, fotoV, ocr: r }, { sistema: true });
        if (res.ignorada) return;
      } catch (e) {
        console.error('Vistoria automática:', e.message);
        return;
      }
      estado = copia;
      transmitir();
    });
}

/* ---------------- Tabuleiro novo pela foto ---------------- */
let fotoTabNovo = null; // { id, fotoV, foto }
let recortesTabNovo = { chave: '', casas: [] }; // JPEG de cada casa, para o banqueiro conferir

function lerTabuleiroNovo(tabId, fotoV, cantos) {
  const aplicarResultado = (dados) => {
    if (estado.novoTabuleiro?.id !== tabId || estado.novoTabuleiro.fotoV !== fotoV) return;
    const copia = structuredClone(estado);
    try {
      const r = engine.aplicar(copia, { tipo: 'tabNovoResultado', tabId, fotoV, ...dados }, { sistema: true });
      if (r.ignorada) return;
    } catch (e) {
      console.error('Tabuleiro novo:', e.message);
      return;
    }
    estado = copia;
    transmitir();
  };
  if (!fotoTabNovo || fotoTabNovo.id !== tabId || fotoTabNovo.fotoV !== fotoV) {
    return aplicarResultado({ erro: 'A foto se perdeu (o servidor reiniciou). Tire outra.' });
  }
  ocr.lerTabuleiroNovo(fotoTabNovo.foto, cantos, Math.min(40, estado.edicao.casas.length))
    .then(({ leituras }) => {
      const leitor = require('./src/leitorTabuleiro');
      const visao = require('./src/visao');
      recortesTabNovo = { chave: `${tabId}-${fotoV}`, casas: leituras.map((l) => visao.codificar(l.recorte, 80)) };
      const todas = Object.values(catalogoOriginal()).map((o) => carregarEdicao(o.id)).filter(Boolean);
      const { edicao, resumo } = leitor.montarTabuleiro({
        leituras,
        catalogo: leitor.montarCatalogo(todas),
        modelo: estado.edicao,
        id: `foto-${tabId}`,
        nome: `Tabuleiro novo (${new Date().toLocaleDateString('pt-BR')})`,
        parecido: ocr.parecido,
      });
      aplicarResultado({ edicao, resumo });
    })
    .catch((e) => aplicarResultado({ erro: `Não consegui ler o tabuleiro: ${e.message || e}` }));
}

/* ---------------- Limite de tentativas (PIN e Senha PIX) ---------------- */
const MAX_FALHAS = 5; // tentativas livres antes do bloqueio
const BLOQUEIO_INICIAL_S = 30; // dobra a cada nova falha, até 15 min
const BLOQUEIO_MAX_S = 15 * 60;
const falhas = new Map(); // chave -> { n, ate }

function segundosBloqueado(chave) {
  const f = falhas.get(chave);
  return f && f.ate > Date.now() ? Math.ceil((f.ate - Date.now()) / 1000) : 0;
}
function registrarFalha(chave) {
  const f = falhas.get(chave) || { n: 0, ate: 0 };
  f.n += 1;
  if (f.n >= MAX_FALHAS) {
    const seg = Math.min(BLOQUEIO_INICIAL_S * 2 ** (f.n - MAX_FALHAS), BLOQUEIO_MAX_S);
    f.ate = Date.now() + seg * 1000;
  }
  falhas.set(chave, f);
}
function erroBloqueio(msg) {
  return Object.assign(new Error(msg), { publico: true, status: 429 });
}
function pinConfere(tentativa) {
  const a = Buffer.from(String(tentativa));
  const b = Buffer.from(PIN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function contexto(corpo, ip) {
  const ctx = { isBanco: false, jogadorId: null };
  if (corpo.pin != null && corpo.pin !== '') {
    const chave = `pin:${ip}`;
    const espera = segundosBloqueado(chave);
    if (espera) throw erroBloqueio(`Muitas tentativas de PIN erradas. Aguarde ${espera}s.`);
    if (pinConfere(corpo.pin)) {
      ctx.isBanco = true;
      falhas.delete(chave);
    } else {
      registrarFalha(chave);
    }
  }
  if (corpo.token) {
    const p = estado.jogadores.find((x) => x.token === corpo.token);
    if (p) ctx.jogadorId = p.id;
  }
  return ctx;
}

/* ---------------- Ações ---------------- */
async function tratarAcao(req, res) {
  const corpo = await lerCorpo(req);
  const ctx = contexto(corpo, req.socket.remoteAddress || '?');
  const tipo = corpo.tipo;

  if (tipo === 'loginBanco') {
    return ctx.isBanco ? json(res, 200, { ok: true }) : json(res, 403, { erro: 'PIN incorreto.' });
  }
  if (tipo === 'eu') {
    const p = estado.jogadores.find((x) => x.id === ctx.jogadorId);
    return p ? json(res, 200, { id: p.id }) : json(res, 404, { erro: 'Sessão não encontrada.' });
  }
  if (tipo === 'desfazer') {
    if (!ctx.isBanco) return json(res, 403, { erro: 'Só o banqueiro pode desfazer.' });
    if (!pilhaDesfazer.length) return json(res, 400, { erro: 'Nada para desfazer.' });
    estado = pilhaDesfazer.pop();
    estado.seq += 1;
    estado.log.push({ n: estado.seq, t: Date.now(), msg: 'O banqueiro desfez a última ação.', tipo: 'alerta', ids: [] });
    transmitir();
    return json(res, 200, { ok: true });
  }
  if (tipo === 'novaPartida') {
    if (!ctx.isBanco) return json(res, 403, { erro: 'Só o banqueiro pode iniciar uma nova partida.' });
    const manterJogadores = Boolean(corpo.manterJogadores);
    const antigos = estado.jogadores;
    const regras = estado.regras;
    pilhaDesfazer.push(estado);
    estado = engine.criarPartida(edicaoAtual(), regras);
    if (manterJogadores) {
      estado.jogadores = antigos.map((p) => ({
        ...p, saldo: 0, posicao: 0, preso: false, tentativasPrisao: 0, cartasSaida: 0, noticias: [],
        falido: false, duplas: 0, dividas: [], stats: { ofertas: 0, compras: 0, somaReserva: 0 },
      }));
    } else {
      fotos = {};
      comprovantes = {};
      fotosMudaram = true;
      comprovantesMudaram = true;
    }
    transmitir();
    return json(res, 200, { ok: true });
  }
  if (tipo === 'trocarEdicao' || tipo === 'restaurarEdicao') {
    if (!ctx.isBanco) return json(res, 403, { erro: 'Só o banqueiro pode trocar o tabuleiro.' });
    if (estado.fase !== 'lobby') return json(res, 400, { erro: 'Troque o tabuleiro antes de iniciar a partida.' });
    const id = tipo === 'restaurarEdicao' ? estado.edicao.id : idSeguro(corpo.edicaoId);
    if (!catalogoOriginal()[id]) return json(res, 404, { erro: 'Tabuleiro não encontrado.' });
    if (tipo === 'restaurarEdicao') {
      try { fs.unlinkSync(arqEditada(id)); } catch { /* não havia edição */ }
      if (id === EDICAO_ARQ_ANTIGO) try { fs.unlinkSync(ARQ_EDICAO_EDITADA_ANTIGA); } catch { /* idem */ }
    }
    const ed = carregarEdicao(id);
    pilhaDesfazer.push(estado);
    // Valores oficiais do tabuleiro escolhido (saldo, salário...) substituem os atuais
    const novo = engine.criarPartida(ed, { ...estado.regras, ...(ed.regrasPadrao || {}) });
    novo.jogadores = estado.jogadores;
    novo.log = estado.log;
    novo.seq = estado.seq + 1;
    const msg = tipo === 'restaurarEdicao'
      ? `O banqueiro restaurou os valores originais de "${ed.nome}".`
      : `O banqueiro escolheu o tabuleiro "${ed.nome}".`;
    novo.log.push({ n: novo.seq, t: Date.now(), msg, tipo: 'alerta', ids: [] });
    estado = novo;
    escreverAtomico(ARQ_EDICAO_ESCOLHIDA, JSON.stringify({ id }));
    transmitir();
    return json(res, 200, { ok: true, id });
  }

  if (tipo === 'foto' && !validarFoto(corpo.foto)) return json(res, 400, { erro: 'Foto inválida.' });
  if (tipo === 'tabNovoFoto' && !validarFoto(corpo.foto, 4 * 1024 * 1024)) return json(res, 400, { erro: 'Foto do tabuleiro inválida ou grande demais.' });
  if (tipo === 'vistoriaFoto' && !validarFoto(corpo.foto, 4 * 1024 * 1024)) return json(res, 400, { erro: 'Foto do tabuleiro inválida ou grande demais.' });
  if (tipo === 'entrar' && corpo.foto && !validarFoto(corpo.foto)) return json(res, 400, { erro: 'Foto inválida.' });
  if (tipo === 'transferir' && corpo.selfie && !validarFoto(corpo.selfie)) return json(res, 400, { erro: 'Selfie de autenticação inválida.' });

  const usaSenhaPix = tipo === 'transferir' && corpo.authModo === 'senha' && ctx.jogadorId && !ctx.isBanco;
  const chavePix = `pix:${ctx.jogadorId}`;
  if (usaSenhaPix) {
    const espera = segundosBloqueado(chavePix);
    if (espera) throw erroBloqueio(`Muitas senhas PIX erradas. Aguarde ${espera}s ou use a selfie.`);
  }

  const copia = structuredClone(estado);
  let resultado;
  try {
    resultado = engine.aplicar(copia, { ...corpo, temFoto: Boolean(corpo.foto), temSelfie: Boolean(corpo.selfie) }, ctx);
  } catch (e) {
    if (usaSenhaPix && /Senha PIX incorreta/.test(e.message)) registrarFalha(chavePix);
    throw e;
  }
  if (usaSenhaPix) falhas.delete(chavePix);

  if (tipo === 'entrar' && corpo.foto) fotos[resultado.id] = corpo.foto;
  if (tipo === 'foto') fotos[ctx.isBanco && corpo.jogadorId ? corpo.jogadorId : ctx.jogadorId] = corpo.foto;
  if (tipo === 'avatar') delete fotos[ctx.isBanco && corpo.jogadorId ? corpo.jogadorId : ctx.jogadorId];
  if (tipo === 'sair' && resultado.removido) delete fotos[resultado.id];
  if (['entrar', 'foto', 'avatar', 'sair'].includes(tipo)) fotosMudaram = true;
  if (tipo === 'transferir' && corpo.selfie && resultado.pixId) {
    comprovantes[resultado.pixId] = { foto: corpo.selfie, ids: [ctx.jogadorId, String(corpo.para)] };
    const chaves = Object.keys(comprovantes);
    if (chaves.length > 40) delete comprovantes[chaves[0]];
    comprovantesMudaram = true;
  }
  if (tipo === 'tabNovoSalvar') {
    fs.mkdirSync(PASTA_EDICOES_NOVAS, { recursive: true });
    fs.writeFileSync(path.join(PASTA_EDICOES_NOVAS, `${idSeguro(resultado.edicao.id)}.json`), JSON.stringify(resultado.edicao, null, 2));
  }
  if (tipo === 'editarTabuleiro') {
    escreverAtomico(arqEditada(copia.edicao.id), JSON.stringify(copia.edicao, null, 2));
  }

  // Reações, modo dos dados e efeitos da TV não entram no Desfazer (não mexem no dinheiro nem no tabuleiro)
  if (!['reagir', 'modoDados', 'efeitosTv'].includes(tipo)) {
    pilhaDesfazer.push(estado);
    if (pilhaDesfazer.length > 60) pilhaDesfazer.shift();
  }
  estado = copia;
  if (estado.fase === 'encerrada') {
    // Fim de jogo (banqueiro encerrou, falência geral ou limite de rodadas): zera o servidor
    limparServidor(estado);
    return json(res, 200, { ok: true, encerrada: true });
  }
  transmitir();
  json(res, 200, { ok: true, ...resultado });

  if (tipo === 'tabNovoFoto') fotoTabNovo = { id: resultado.tabId, fotoV: resultado.fotoV, foto: corpo.foto };
  if (tipo === 'tabNovoCantos') lerTabuleiroNovo(resultado.tabId, resultado.fotoV, resultado.cantos);
  if (tipo === 'vistoriaFoto') {
    fotoVistoria = { id: resultado.vistoriaId, fotoV: resultado.fotoV, foto: corpo.foto };
    lerFotoVistoriaComOcr(resultado.vistoriaId, resultado.fotoV, corpo.foto);
  }
}

/* ---------------- Servidor ---------------- */
const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local');
  const rota = url.pathname;
  try {
    if (rota === '/api/eventos' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write(`retry: 2000\ndata: ${payload()}\n\n`);
      clientes.add(res);
      const ping = setInterval(() => {
        try {
          if (res.writableEnded || res.destroyed) throw new Error('closed');
          res.write(': ping\n\n');
        } catch {
          clearInterval(ping);
          clientes.delete(res);
        }
      }, 20000);
      req.on('close', () => {
        clearInterval(ping);
        clientes.delete(res);
      });
      return;
    }
    if (rota === '/api/estado' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(payload());
    }
    if (rota === '/api/edicoes' && req.method === 'GET') {
      return json(res, 200, resumoEdicoes());
    }
    if (rota.startsWith('/api/edicoes/') && req.method === 'GET') {
      const ed = carregarEdicao(rota.slice('/api/edicoes/'.length));
      return ed ? json(res, 200, ed) : json(res, 404, { erro: 'Tabuleiro não encontrado.' });
    }
    if (rota.startsWith('/api/foto/') && req.method === 'GET') {
      const idFoto = rota.slice('/api/foto/'.length);
      const foto = fotos[idFoto] || (estado.podio && fotosPodio[idFoto]);
      if (!foto) return json(res, 404, { erro: 'Sem foto' });
      // Foto de perfil: a TV mostra para todos, então não pede login. "private" impede
      // que proxies guardem; a URL leva a versão (?v=), então trocar a foto não mostra a antiga.
      return enviarImagem(res, foto, 'private, max-age=86400');
    }
    if (rota.startsWith('/api/comprovante/') && req.method === 'GET') {
      return enviarComprovante(req, res, rota.slice('/api/comprovante/'.length));
    }
    if (rota === '/api/vistoria/foto' && req.method === 'GET') {
      const v = estado.vistoria;
      if (!v || !fotoVistoria || fotoVistoria.id !== v.id || fotoVistoria.fotoV !== v.fotoV) {
        return json(res, 404, { erro: 'Sem foto do tabuleiro.' });
      }
      return enviarImagem(res, fotoVistoria.foto, 'no-store');
    }
    if (rota === '/api/tabnovo/foto' && req.method === 'GET') {
      const t = estado.novoTabuleiro;
      if (!t || !fotoTabNovo || fotoTabNovo.id !== t.id || fotoTabNovo.fotoV !== t.fotoV) return json(res, 404, { erro: 'Sem foto.' });
      return enviarImagem(res, fotoTabNovo.foto, 'private, max-age=900'); // a URL leva a versão da foto
    }
    if (rota.startsWith('/api/tabnovo/casa/') && req.method === 'GET') {
      const t = estado.novoTabuleiro;
      const i = Number(rota.slice('/api/tabnovo/casa/'.length));
      const buf = t && recortesTabNovo.chave === `${t.id}-${t.fotoV}` ? recortesTabNovo.casas[i] : null;
      if (!buf) return json(res, 404, { erro: 'Sem recorte.' });
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' });
      return res.end(buf);
    }
    if (rota === '/api/qr.svg' && req.method === 'GET') {
      if (!QR) return json(res, 404, { erro: 'QR indisponível' });
      const svg = await QR.toString(URL_LAN, { type: 'svg', margin: 1, color: { dark: '#000000', light: '#ffffff' } });
      res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
      return res.end(svg);
    }
    if (rota === '/api/qr.png' && req.method === 'GET') {
      if (!QR) return json(res, 404, { erro: 'QR indisponível' });
      const png = await QR.toBuffer(URL_LAN, { type: 'png', margin: 2, scale: 8 });
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
      return res.end(png);
    }
    if (rota === '/api/acao' && req.method === 'POST') return await tratarAcao(req, res);
    if (req.method === 'GET') return estatico(req, res, rota);
    json(res, 405, { erro: 'Método não permitido' });
  } catch (e) {
    if (e.publico) return json(res, e.status || 400, { erro: e.message });
    console.error(e);
    json(res, 500, { erro: 'Erro interno no servidor.' });
  }
});

/** Para o programa do Windows (Banco Tchê.exe): uma linha que ele lê para mostrar endereço, PIN e QR. */
function avisarLancador() {
  if (process.env.LANCADOR !== '1') return;
  console.log(`@@LANCADOR ${JSON.stringify({ url: URL_LAN, urlNome: URL_NOME, porta: PORT, pin: PIN, local: `http://127.0.0.1:${PORT}` })}`);
}

function aoIniciar() {
  // Partida salva já encerrada (servidor caiu no fim do jogo): zera tudo também
  if (estado.fase === 'encerrada') limparServidor(estado);
  if (MDNS_LIGADO && IP_LAN !== 'localhost') {
    nomeAtivo = true;
    mdns.anunciar(NOME_LOCAL, IP_LAN, (msg) => {
      nomeAtivo = false;
      definirUrls();
      console.log(`   (Aviso: não foi possível anunciar ${NOME_LOCAL}.local: ${msg}. Use o endereço pelo IP.)`);
      avisarLancador();
    });
  }
  definirUrls();
  avisarLancador();
  console.log('');
  console.log('  ==============================================');
  console.log('   BANCO TCHÊ — servidor local');
  console.log('  ==============================================');
  // Mostra só o endereço pelo nome (http://bancotche.local). O IP só aparece se o nome não puder ser anunciado.
  console.log(`   ENDEREÇO:             ${URL_NOME || URL_LAN}`);
  console.log('   Lá cada um escolhe: Jogador, Banqueiro ou TV.');
  console.log('');
  console.log(`   PIN do banqueiro:     ${PIN}`);
  if (portaOcupada) {
    console.log('');
    console.log(`   ⚠️  A porta 80 está ocupada (${portaOcupada}), por isso o endereço ficou com ":${PORT}".`);
    console.log('      Feche o outro servidor do jogo (ou o programa que usa a porta 80) e inicie de novo');
    console.log(`      para o endereço ficar só ${`http://${NOME_LOCAL}.local`}.`);
  }
  console.log('  ==============================================');
  console.log('   Todos precisam estar no mesmo Wi-Fi.');
  console.log('');
}

// Só a rede de casa: conexões vindas da internet são derrubadas antes de qualquer resposta
if (process.env.REDE_LOCAL !== '0') {
  servidor.on('connection', (socket) => {
    if (!ipDaRedeLocal(socket.remoteAddress)) socket.destroy();
  });
}

let portaOcupada = ''; // motivo de a porta 80 não estar disponível (o endereço ganha ":3210")
servidor.on('error', (e) => {
  // Porta 80 ocupada ou sem permissão: cai para a 3210 (só se ninguém fixou a porta)
  if (!PORTA_FIXA && PORT !== PORTA_RESERVA && ['EADDRINUSE', 'EACCES'].includes(e.code)) {
    portaOcupada = e.code === 'EACCES' ? 'sem permissão' : 'outro programa está usando';
    PORT = PORTA_RESERVA;
    servidor.listen(PORT, '0.0.0.0', aoIniciar);
    return;
  }
  console.error(e);
  process.exit(1);
});
servidor.listen(PORT, '0.0.0.0', aoIniciar);

module.exports = servidor;
