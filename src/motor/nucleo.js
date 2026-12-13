'use strict';
/**
 * Criação da partida, utilidades de consulta e movimentação de dinheiro (extrato).
 * (Parte do motor de regras: veja src/engine.js.)
 */
const crypto = require('crypto');
const { MAX_LOG, REGRAS_PADRAO, erro } = require('./constantes');

/* ------------------------------------------------------------------ */
/* Criação                                                             */
/* ------------------------------------------------------------------ */

function criarPartida(edicao, regras) {
  const ed = JSON.parse(JSON.stringify(edicao));
  return {
    versao: 1,
    fase: 'lobby', // lobby | jogando | encerrada
    vistoria: null, // foto do tabuleiro físico em análise/votação
    edicao: ed,
    regras: { ...REGRAS_PADRAO, ...(ed.regrasPadrao || {}), ...(regras || {}) },
    jogadores: [],
    vez: 0,
    rodada: 1,
    turno: novoTurno(null),
    pendente: null,
    props: montarProps(ed),
    pote: 0,
    ofertas: [],
    pedidosObra: [],
    log: [],
    seq: 0,
    vencedor: null,
    podio: null, // classificação da última partida (fica só até a próxima começar)
  };
}

function montarProps(ed) {
  const props = {};
  ed.casas.forEach((c, i) => {
    if (c.tipo === 'propriedade' || c.tipo === 'empresa') props[i] = { dono: null, casas: 0, hipotecada: false };
  });
  return props;
}

function novoTurno(jogadorId) {
  return { jogadorId, jogou: false, podeJogar: true, dados: null };
}

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

const N = (s) => s.edicao.casas.length;
const casa = (s, i) => s.edicao.casas[i];
const jogador = (s, id) => s.jogadores.find((p) => p.id === id);
const atual = (s) => jogador(s, s.turno.jogadorId);
const vivos = (s) => s.jogadores.filter((p) => !p.falido);
const nomeDe = (s, id) => (id === 'banco' ? 'Banco' : id === 'pote' ? 'Parada Livre' : jogador(s, id)?.nome || '?');

function log(s, msg, tipo = 'info', ids = [], extra = null) {
  s.seq += 1;
  const item = { n: s.seq, t: Date.now(), msg, tipo, ids };
  if (extra) Object.assign(item, extra);
  s.log.push(item);
  if (s.log.length > MAX_LOG) s.log.splice(0, s.log.length - MAX_LOG);
}

/**
 * Registra um acontecimento visual da ação (dados, caminhada, aluguel, compra...).
 * No fim da ação, src/motor/jogada.js transforma a lista na linha do tempo que a TV encena.
 */
function efeito(s, tipo, dados = {}) {
  if (Array.isArray(s._efeitos)) s._efeitos.push({ tipo, ...dados });
}

function hashSenhaPix(jogadorId, senha) {
  return crypto.createHash('sha256').update(`${jogadorId}:${String(senha)}`).digest('hex');
}

function validarSenhaPix(senha) {
  const limpa = String(senha || '').trim();
  if (!/^\d{4,6}$/.test(limpa)) throw erro('A senha PIX deve ter de 4 a 6 números.');
  return limpa;
}

function inteiro(v, min, max, nome) {
  const n = Number(v);
  if (!Number.isFinite(n) || Math.floor(n) !== n || n < min || (max != null && n > max)) {
    throw erro(`${nome} inválido`);
  }
  return n;
}

const fmt = (v) => '$ ' + Math.round(v).toLocaleString('pt-BR');

function indicesDoGrupo(s, grupo) {
  const r = [];
  s.edicao.casas.forEach((c, i) => {
    if (c.tipo === 'propriedade' && c.grupo === grupo) r.push(i);
  });
  return r;
}

function temGrupo(s, donoId, grupo) {
  const idx = indicesDoGrupo(s, grupo);
  return idx.length > 0 && idx.every((i) => s.props[i].dono === donoId);
}

function empresasDe(s, donoId, incluirHipotecadas = false) {
  return Object.keys(s.props).filter((i) => {
    const pr = s.props[i];
    return casa(s, i).tipo === 'empresa' && pr.dono === donoId && (incluirHipotecadas || !pr.hipotecada);
  }).length;
}

/** Aluguel de uma casa do tabuleiro. totalDados só importa para empresas. */
function calcularAluguel(s, i, totalDados) {
  const c = casa(s, i);
  const pr = s.props[i];
  if (!pr || !pr.dono || pr.hipotecada) return 0;
  if (c.tipo === 'empresa') {
    const qtd = s.regras.empresaPorQuantidade ? empresasDe(s, pr.dono) : 1;
    return (totalDados || 0) * (c.multiplicador || 0) * qtd;
  }
  if (pr.casas > 0) return c.aluguel[pr.casas] || 0;
  const base = c.aluguel[0] || 0;
  if (s.regras.monopolioDobraAluguel && temGrupo(s, pr.dono, c.grupo)) return base * 2;
  return base;
}

function patrimonio(s, p) {
  let total = p.saldo;
  for (const [i, pr] of Object.entries(s.props)) {
    if (pr.dono !== p.id) continue;
    const c = casa(s, i);
    total += pr.hipotecada ? (c.preco || 0) - (c.hipoteca || 0) : c.preco || 0;
    total += (pr.casas || 0) * (c.precoCasa || 0);
  }
  return total;
}

/* ------------------------------------------------------------------ */
/* Dinheiro                                                            */
/* ------------------------------------------------------------------ */

function destinoBancoOuPote(s) {
  return s.regras.estacionamentoAcumula ? 'pote' : 'banco';
}

/* Livro-caixa: cada movimentação de saldo vira um lançamento no extrato do jogador.
   As funções de dinheiro anotam lançamentos detalhados; o que mudar o saldo por fora
   delas é conciliado no fim da ação (ver fecharLancamentos). */
const MAX_EXTRATO = 200;

function lancar(s, p, valor, desc, com) {
  if (!valor || !p || !s._lanc) return;
  s._lanc.push({ id: p.id, valor, desc, com: com || null });
}

function fecharLancamentos(s, antes, seqAntes, tipoAcao) {
  const lanc = s._lanc || [];
  const novo = s._extratoNovo;
  delete s._lanc;
  delete s._extratoNovo;
  if (s.fase === 'lobby') return;
  const msgs = s.log.filter((l) => l.n > seqAntes);
  for (const p of s.jogadores) {
    const inicial = !novo && antes.has(p.id) ? antes.get(p.id) : 0;
    const meus = lanc.filter((l) => l.id === p.id);
    const anotado = meus.reduce((t, l) => t + l.valor, 0);
    const resto = p.saldo - inicial - anotado;
    if (resto) {
      const m = [...msgs].reverse().find((l) => (l.ids || []).includes(p.id)) || msgs[msgs.length - 1];
      meus.unshift({ valor: resto, desc: m ? m.msg : `Ajuste (${tipoAcao})` });
    }
    if (!meus.length) continue;
    let saldo = inicial;
    if (!Array.isArray(p.extrato)) {
      // Partida que já estava rolando antes do livro-caixa existir: abre com o saldo que ele tinha
      p.extrato = [];
      if (inicial) { meus.unshift({ valor: inicial, desc: 'Saldo anterior (início do extrato)' }); saldo = 0; }
    }
    for (const l of meus) {
      saldo += l.valor;
      s.seqExtrato = (s.seqExtrato || 0) + 1;
      p.extrato.push({ n: s.seqExtrato, t: Date.now(), rodada: s.rodada || 0, valor: l.valor, desc: l.desc, com: l.com || null, saldo });
    }
    if (p.extrato.length > MAX_EXTRATO) p.extrato.splice(0, p.extrato.length - MAX_EXTRATO);
  }
}

function receber(s, paraId, valor, desc, deId) {
  if (valor <= 0) return;
  if (paraId === 'banco') return;
  if (paraId === 'pote') {
    s.pote += valor;
    return;
  }
  const p = jogador(s, paraId);
  if (!p) return;
  p.saldo += valor;
  if (desc) lancar(s, p, valor, desc, deId ? nomeDe(s, deId) : null);
  quitarDividas(s, p);
}

/** Paga de um jogador para outro/banco/pote. Se faltar saldo, gera dívida. */
function pagar(s, de, paraId, valor, motivo) {
  if (valor <= 0) return;
  const disponivel = Math.max(0, Math.min(de.saldo, valor));
  de.saldo -= disponivel;
  if (disponivel > 0) efeito(s, 'dinheiro', { de: de.id, para: paraId, valor: disponivel, motivo });
  lancar(s, de, -disponivel, motivo, nomeDe(s, paraId));
  receber(s, paraId, disponivel, motivo, de.id);
  const falta = valor - disponivel;
  if (falta > 0) {
    const d = de.dividas.find((x) => x.para === paraId);
    if (d) d.valor += falta;
    else de.dividas.push({ para: paraId, valor: falta, motivo });
    log(s, `${de.nome} não tinha saldo: ficou devendo ${fmt(falta)} a ${nomeDe(s, paraId)} (${motivo}).`, 'alerta', [de.id, paraId]);
  }
  log(s, `${de.nome} pagou ${fmt(disponivel)} a ${nomeDe(s, paraId)} — ${motivo}.`, 'pagamento', [de.id, paraId]);
}

function creditar(s, p, valor, motivo, origem = 'banco') {
  if (valor <= 0) return;
  p.saldo += valor;
  efeito(s, 'dinheiro', { de: origem, para: p.id, valor, motivo });
  lancar(s, p, valor, motivo, 'Banco');
  log(s, `${p.nome} recebeu ${fmt(valor)} — ${motivo}.`, 'recebimento', [p.id]);
  quitarDividas(s, p);
}

function quitarDividas(s, p) {
  while (p.dividas.length && p.saldo > 0) {
    const d = p.dividas[0];
    const v = Math.min(p.saldo, d.valor);
    p.saldo -= v;
    d.valor -= v;
    efeito(s, 'dinheiro', { de: p.id, para: d.para, valor: v, motivo: 'quitação de dívida' });
    lancar(s, p, -v, `quitação de dívida (${d.motivo || 'dívida'})`, nomeDe(s, d.para));
    receber(s, d.para, v, `quitação de dívida de ${p.nome}`, p.id);
    log(s, `${p.nome} quitou ${fmt(v)} da dívida com ${nomeDe(s, d.para)}.`, 'pagamento', [p.id, d.para]);
    if (d.valor <= 0) p.dividas.shift();
  }
}

module.exports = { criarPartida, montarProps, novoTurno, N, casa, jogador, atual, vivos, nomeDe, log, efeito,hashSenhaPix, validarSenhaPix, inteiro, fmt, indicesDoGrupo, temGrupo, empresasDe, calcularAluguel, patrimonio, destinoBancoOuPote, MAX_EXTRATO, lancar, fecharLancamentos, receber, pagar, creditar, quitarDividas };
