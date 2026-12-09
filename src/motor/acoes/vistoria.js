'use strict';
/**
 * Vistoria do tabuleiro pela foto (com votação) e cadastro de tabuleiro novo pela foto.
 * (Parte do motor de regras: veja src/engine.js.)
 */
const crypto = require('crypto');
const { erro } = require('../constantes');
const { N, casa, inteiro, jogador, log, vivos } = require('../nucleo');
const { exigeBanco, exigeFase, exigeJogador } = require('../permissoes');

function exigeVistoria(s, fases) {
  const v = s.vistoria;
  if (!v) throw erro('Não há vistoria do tabuleiro em andamento.');
  if (!fases.includes(v.fase)) throw erro('Esta etapa da vistoria já passou.');
  return v;
}

function exigeTabNovo(s, fases) {
  const t = s.novoTabuleiro;
  if (!t) throw erro('Não há tabuleiro novo sendo fotografado.');
  if (!fases.includes(t.fase)) throw erro('Esta etapa do tabuleiro novo já passou.');
  return t;
}

function exigeFotografoTab(s, t, ctx) {
  const p = jogador(s, t.jogadorId);
  if (!p) throw erro('O jogador escolhido para a foto não está mais na sala.');
  if (!ctx.isBanco && ctx.jogadorId !== p.id) throw erro(`Só ${p.nome} pode fazer esta etapa.`);
  return p;
}

function exigeFotografo(s, v, ctx) {
  const p = jogador(s, v.jogadorId);
  if (!p || p.falido) throw erro('O jogador escolhido para a foto não está mais na partida.');
  if (!ctx.isBanco && ctx.jogadorId !== p.id) throw erro(`Só ${p.nome} pode fazer esta etapa da vistoria.`);
  return p;
}

function textoPredios(n) {
  if (!n) return 'sem construções';
  if (n >= 5) return 'hotel';
  return n === 1 ? '1 casa' : `${n} casas`;
}

/** Quando todos os jogadores ativos aprovaram, aplica a correção (sem cobrar nada). */
function concluirVistoriaSeAprovada(s) {
  const v = s.vistoria;
  if (!v || v.fase !== 'votacao') return;
  if (!vivos(s).every((p) => v.votos[p.id] === true)) return;
  const { posicoes, construcoes, mudancas } = v.proposta;
  for (const p of vivos(s)) if (posicoes[p.id] != null) p.posicao = posicoes[p.id];
  for (const [i, n] of Object.entries(construcoes)) if (s.props[i]) s.props[i].casas = n;
  s.vistoria = null;
  s.ultimaVistoria = { em: Date.now(), mudancas };
  log(s, `📸 Tabuleiro corrigido pela foto, aprovado por todos: ${mudancas.join('; ')}.`, 'alerta');
}

const acoes = {
  /* ---------- Vistoria: foto do tabuleiro físico corrige o virtual (com votação) ---------- */

  vistoriaPedir(s, a, ctx) {
    exigeBanco(ctx);
    exigeFase(s, 'jogando');
    if (s.vistoria) throw erro('Já existe uma vistoria em andamento. Cancele a atual antes de pedir outra.');
    const p = jogador(s, a.jogadorId);
    if (!p || p.falido) throw erro('Escolha um jogador ativo para fotografar o tabuleiro.');
    s.vistoria = {
      id: crypto.randomBytes(4).toString('hex'),
      fase: 'convite', // convite | foto | marcacao | votacao
      jogadorId: p.id,
      criadaEm: Date.now(),
      fotoV: 0,
      ocr: null,
      proposta: null,
      votos: {},
      recusas: [],
    };
    log(s, `📸 O banqueiro pediu a ${p.nome} uma foto do tabuleiro para conferir o jogo.`, 'alerta', [p.id]);
  },

  vistoriaResponder(s, a, ctx) {
    const v = exigeVistoria(s, ['convite']);
    const p = exigeFotografo(s, v, ctx);
    if (a.aceitar) {
      v.fase = 'foto';
      log(s, `📸 ${p.nome} aceitou fotografar o tabuleiro.`, 'info', [p.id]);
    } else {
      s.vistoria = null;
      log(s, `${p.nome} não pôde fotografar o tabuleiro agora.`, 'info', [p.id]);
    }
  },

  vistoriaFoto(s, a, ctx) {
    const v = exigeVistoria(s, ['foto', 'marcacao']);
    exigeFotografo(s, v, ctx);
    if (!a.temFoto) throw erro('Tire a foto do tabuleiro.');
    v.fotoV += 1;
    v.fase = 'marcacao';
    v.ocr = { status: 'lendo' };
    v.proposta = null;
    v.votos = {};
    return { vistoriaId: v.id, fotoV: v.fotoV };
  },

  vistoriaPropor(s, a, ctx) {
    const v = exigeVistoria(s, ['marcacao']);
    const autor = exigeFotografo(s, v, ctx);
    if (!v.fotoV) throw erro('Tire a foto do tabuleiro antes.');
    const posicoes = {};
    const construcoes = {};
    const mudancas = [];
    for (const p of vivos(s)) {
      const nova = a.posicoes && a.posicoes[p.id] != null ? inteiro(a.posicoes[p.id], 0, N(s) - 1, 'Casa') : p.posicao;
      posicoes[p.id] = nova;
      if (nova !== p.posicao) mudancas.push(`${p.nome}: ${casa(s, p.posicao).nome} → ${casa(s, nova).nome}`);
    }
    for (const [i, pr] of Object.entries(s.props)) {
      const c = casa(s, i);
      if (c.tipo !== 'propriedade' || !pr.dono) continue;
      const nova = a.construcoes && a.construcoes[i] != null ? inteiro(a.construcoes[i], 0, 5, 'Construções') : pr.casas;
      if (nova > 0 && pr.hipotecada) throw erro(`${c.nome} está hipotecada e não pode ter construções.`);
      construcoes[i] = nova;
      if (nova !== pr.casas) mudancas.push(`${c.nome}: ${textoPredios(pr.casas)} → ${textoPredios(nova)}`);
    }
    if (!mudancas.length) throw erro('Nada a corrigir: o tabuleiro virtual já está igual ao que você marcou.');
    v.proposta = { posicoes, construcoes, mudancas, autorId: autor.id };
    v.fase = 'votacao';
    v.votos = { [autor.id]: true }; // quem marcou já aprova
    log(s, `🗳️ ${autor.nome} propôs corrigir o tabuleiro (${mudancas.length} mudança(s)). Todos precisam aprovar.`, 'alerta');
    concluirVistoriaSeAprovada(s);
  },

  /**
   * Resultado da leitura automática da foto (só o próprio servidor chama: ctx.sistema).
   * a = { vistoriaId, fotoV, ocr: { ..., deteccao: { ok, posicoes: { id: { casa, conf, achou } } } } }
   * - Peões encontrados em outra casa → proposta automática, todos votam (inclusive quem fotografou).
   * - Todos encontrados na casa certa → vistoria encerrada: o tabuleiro confere.
   * - Nada seguro → continua na marcação, com o que foi detectado já preenchido no celular.
   */
  vistoriaAuto(s, a, ctx) {
    if (!ctx.sistema) throw erro('Ação interna do servidor.');
    const v = s.vistoria;
    if (!v || v.id !== a.vistoriaId || v.fotoV !== a.fotoV || v.fase !== 'marcacao') return { ignorada: true };
    v.ocr = { status: 'pronto', ...(a.ocr || {}) };
    const det = v.ocr.deteccao;
    if (!det || !det.ok) return {};
    const posicoes = {};
    const mudancas = [];
    let todosAchados = true;
    for (const p of vivos(s)) {
      const d = det.posicoes && det.posicoes[p.id];
      const achou = d && d.achou && Number.isInteger(d.casa) && d.casa >= 0 && d.casa < N(s);
      if (!achou) { todosAchados = false; posicoes[p.id] = p.posicao; continue; }
      posicoes[p.id] = d.casa;
      if (d.casa !== p.posicao) mudancas.push(`${p.nome}: ${casa(s, p.posicao).nome} → ${casa(s, d.casa).nome}`);
    }
    if (!mudancas.length) {
      if (!todosAchados) return {};
      s.vistoria = null;
      s.ultimaVistoria = { em: Date.now(), mudancas: [] };
      log(s, '📸 O servidor conferiu a foto: todos os peões estão nas casas certas. Nada a corrigir.', 'info');
      return { conferiu: true };
    }
    const construcoes = {};
    for (const [i, pr] of Object.entries(s.props)) if (casa(s, i).tipo === 'propriedade' && pr.dono) construcoes[i] = pr.casas;
    v.proposta = { posicoes, construcoes, mudancas, autorId: null, automatica: true };
    v.fase = 'votacao';
    v.votos = {};
    log(s, `🤖 O servidor leu a foto e propôs corrigir ${mudancas.length} peão(ões): ${mudancas.join('; ')}. Todos precisam aprovar.`, 'alerta');
    return { proposta: true };
  },

  vistoriaVotar(s, a, ctx) {
    const v = exigeVistoria(s, ['votacao']);
    if (ctx.isBanco) throw erro('O voto é de cada jogador, no próprio celular.');
    const p = exigeJogador(s, ctx, a);
    if (!a.aprovar) {
      v.fase = 'marcacao';
      v.votos = {};
      v.recusas.push(p.nome);
      log(s, `❌ ${p.nome} recusou a correção do tabuleiro. Quem fotografou pode ajustar e enviar de novo.`, 'alerta', [p.id]);
      return;
    }
    v.votos[p.id] = true;
    log(s, `✅ ${p.nome} aprovou a correção do tabuleiro.`, 'info', [p.id]);
    concluirVistoriaSeAprovada(s);
  },

  /* ---------- Tabuleiro novo pela foto (banqueiro pede, um jogador fotografa) ---------- */

  tabNovoPedir(s, a, ctx) {
    exigeBanco(ctx);
    exigeFase(s, 'lobby');
    if (s.novoTabuleiro) throw erro('Já existe um tabuleiro novo sendo fotografado. Cancele antes de pedir outro.');
    const p = jogador(s, a.jogadorId);
    if (!p || p.falido) throw erro('Escolha um jogador para fotografar o tabuleiro novo.');
    s.novoTabuleiro = { id: crypto.randomBytes(4).toString('hex'), fase: 'convite', jogadorId: p.id, fotoV: 0, mensagem: '', resumo: null, edicao: null, criadoEm: Date.now() };
    log(s, `🗺️ O banqueiro pediu a ${p.nome} uma foto de um tabuleiro novo.`, 'alerta', [p.id]);
  },

  tabNovoResponder(s, a, ctx) {
    const t = exigeTabNovo(s, ['convite']);
    const p = exigeFotografoTab(s, t, ctx);
    if (a.aceitar) {
      t.fase = 'foto';
      log(s, `🗺️ ${p.nome} vai fotografar o tabuleiro novo.`, 'info', [p.id]);
    } else {
      s.novoTabuleiro = null;
      log(s, `${p.nome} não pôde fotografar o tabuleiro novo agora.`, 'info', [p.id]);
    }
  },

  tabNovoFoto(s, a, ctx) {
    const t = exigeTabNovo(s, ['foto', 'cantos', 'pronto', 'erro']);
    exigeFotografoTab(s, t, ctx);
    if (!a.temFoto) throw erro('Tire a foto do tabuleiro novo.');
    t.fotoV += 1;
    t.fase = 'cantos';
    t.mensagem = '';
    t.resumo = null;
    t.edicao = null;
    return { tabId: t.id, fotoV: t.fotoV };
  },

  /** Volta a marcar os cantos na mesma foto (depois de um erro de leitura). */
  tabNovoFotoMesma(s, a, ctx) {
    const t = exigeTabNovo(s, ['erro', 'pronto']);
    exigeFotografoTab(s, t, ctx);
    t.fase = 'cantos';
    t.mensagem = '';
  },

  tabNovoCantos(s, a, ctx) {
    const t = exigeTabNovo(s, ['cantos', 'pronto', 'erro']);
    exigeFotografoTab(s, t, ctx);
    const c = a.cantos;
    const ok = Array.isArray(c) && c.length === 4 && c.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && n >= -0.05 && n <= 1.05));
    if (!ok) throw erro('Marque os 4 cantos do tabuleiro na foto.');
    t.cantos = c.map(([x, y]) => [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000]);
    t.fase = 'lendo';
    t.mensagem = '';
    return { tabId: t.id, fotoV: t.fotoV, cantos: t.cantos };
  },

  /** Resultado da leitura (só o servidor). */
  tabNovoResultado(s, a, ctx) {
    if (!ctx.sistema) throw erro('Ação interna do servidor.');
    const t = s.novoTabuleiro;
    if (!t || t.id !== a.tabId || t.fotoV !== a.fotoV || t.fase !== 'lendo') return { ignorada: true };
    if (a.erro) {
      t.fase = 'erro';
      t.mensagem = String(a.erro).slice(0, 200);
      return {};
    }
    const lidas = a.resumo.filter((r) => !r.conferir).length;
    if (lidas < 5) {
      t.fase = 'erro';
      t.mensagem = 'Não consegui ler os nomes das casas. Tire outra foto mais de perto, com boa luz, e marque os cantos bem nas pontas do tabuleiro.';
      return {};
    }
    t.fase = 'pronto';
    t.edicao = a.edicao;
    t.resumo = a.resumo;
    const novas = a.resumo.filter((r) => r.origem === 'nova').length;
    const inv = a.resumo.filter((r) => r.origem === 'inventario').length;
    const conferir = a.resumo.length - lidas;
    t.mensagem = `Li ${lidas} de ${a.resumo.length} casas: ${inv} carta(s) já existiam no inventário e ${novas} foram criadas no padrão do tabuleiro em uso.${conferir ? ` ${conferir} casa(s) precisam ser conferidas.` : ''}`;
    log(s, `🗺️ Tabuleiro novo lido pela foto: ${inv} carta(s) do inventário, ${novas} nova(s). O banqueiro confere e salva.`, 'alerta');
    return {};
  },

  /** Banqueiro confere, ajusta nomes/preços/tipos e salva. O servidor grava o arquivo. */
  tabNovoSalvar(s, a, ctx) {
    exigeBanco(ctx);
    const t = exigeTabNovo(s, ['pronto']);
    const ed = JSON.parse(JSON.stringify(t.edicao));
    ed.nome = String(a.nome || ed.nome).trim().slice(0, 60) || ed.nome;
    for (const [k, aj] of Object.entries(a.ajustes || {})) {
      const c = ed.casas[Number(k)];
      if (!c || !aj) continue;
      if (aj.nome != null && String(aj.nome).trim()) c.nome = String(aj.nome).trim().slice(0, 40);
      if (aj.preco != null && c.preco != null) {
        const novo = inteiro(aj.preco, 0, 1e7, `Preço (casa ${k})`);
        if (novo && novo !== c.preco && c.tipo === 'propriedade') {
          const f = novo / c.preco;
          c.aluguel = c.aluguel.map((v) => Math.max(10, Math.round((v * f) / 10) * 10));
          c.hipoteca = Math.max(50, Math.round((c.hipoteca * f) / 50) * 50);
        }
        c.preco = novo;
      }
      if (aj.valor != null && c.valor != null) c.valor = inteiro(aj.valor, 0, 1e7, `Valor (casa ${k})`);
    }
    if (ed.casas[0]?.tipo !== 'inicio') throw erro('A primeira casa precisa ser o Início.');
    s.novoTabuleiro = null;
    log(s, `🗺️ Novo tabuleiro salvo no inventário: ${ed.nome}.`, 'info');
    return { edicao: ed };
  },

  tabNovoCancelar(s, a, ctx) {
    exigeBanco(ctx);
    if (!s.novoTabuleiro) throw erro('Não há tabuleiro novo em andamento.');
    s.novoTabuleiro = null;
    log(s, 'O banqueiro cancelou a foto do tabuleiro novo.', 'info');
  },

  vistoriaCancelar(s, a, ctx) {
    exigeBanco(ctx);
    if (!s.vistoria) throw erro('Não há vistoria em andamento.');
    s.vistoria = null;
    log(s, 'O banqueiro cancelou a vistoria do tabuleiro.', 'info');
  },
};

module.exports = acoes;
