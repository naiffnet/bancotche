'use strict';
/**
 * Ações da partida: iniciar, dados, compra, leilão, prisão, fim de vez, falência e encerramento.
 * (Parte do motor de regras: veja src/engine.js.)
 */
const crypto = require('crypto');
const { erro } = require('../constantes');
const { N, casa, destinoBancoOuPote, efeito, fmt, inteiro, jogador, lancar, log, novoTurno, pagar } = require('../nucleo');
const { dadosDoTotal, exigeBanco, exigeFase, exigeJogador, exigePendente, exigeVez } = require('../permissoes');
const { andar, aplicarCarta, encerrar, prender, proximaVez, sairDaPrisao, verificarFim } = require('../movimento');

const acoes = {
  iniciar(s, a, ctx) {
    exigeBanco(ctx);
    exigeFase(s, 'lobby');
    if (s.jogadores.length < 2) throw erro('São necessários pelo menos 2 jogadores.');
    s.podio = null;
    if (a.sortear) {
      for (let i = s.jogadores.length - 1; i > 0; i--) {
        const j = crypto.randomInt(0, i + 1);
        [s.jogadores[i], s.jogadores[j]] = [s.jogadores[j], s.jogadores[i]];
      }
    }
    s._extratoNovo = true; // o livro-caixa começa do zero com o saldo inicial
    for (const p of s.jogadores) {
      p.saldo = s.regras.saldoInicial;
      p.posicao = 0;
      p.extrato = [];
      lancar(s, p, s.regras.saldoInicial, 'Saldo inicial', 'Banco');
    }
    s.fase = 'jogando';
    s.rodada = 1;
    s.turno = novoTurno(s.jogadores[0].id);
    log(s, `Partida iniciada! Cada jogador recebeu ${fmt(s.regras.saldoInicial)}. Ordem: ${s.jogadores.map((p) => p.nome).join(' → ')}.`, 'vez');
    log(s, `Vez de ${s.jogadores[0].nome}.`, 'vez', [s.jogadores[0].id]);
  },

  dados(s, a, ctx) {
    const p = exigeVez(s, ctx);
    if (s.pendente) throw erro('Resolva a ação pendente antes de jogar os dados.');
    if (!s.turno.podeJogar) throw erro('Você não pode jogar os dados agora. Encerre a vez.');
    const modo = s.regras.dados;
    if (modo === 'banqueiro' && !ctx.isBanco) throw erro('Nesta partida quem informa o movimento é o banqueiro.');
    let d1, d2;
    let porTotal = false;
    if (a.app) {
      if (!ctx.isBanco && modo === 'digitados') throw erro('Nesta partida os dados são físicos: digite o resultado.');
      d1 = crypto.randomInt(1, 7);
      d2 = crypto.randomInt(1, 7);
    } else if (a.total != null && a.total !== '') {
      if (!ctx.isBanco && modo === 'app') throw erro('Nesta partida os dados são rolados pelo app.');
      [d1, d2] = dadosDoTotal(inteiro(a.total, 2, 12, 'Total de casas'), Boolean(a.dupla));
      porTotal = true;
    } else {
      if (!ctx.isBanco && modo === 'app') throw erro('Nesta partida os dados são rolados pelo app.');
      d1 = inteiro(a.d1, 1, 6, 'Dado 1');
      d2 = inteiro(a.d2, 1, 6, 'Dado 2');
    }
    const total = d1 + d2;
    const dupla = d1 === d2;
    s.seqDados = (s.seqDados || 0) + 1; // a TV anima cada nova jogada
    s.turno.dados = [d1, d2];
    s.turno.porTotal = porTotal;
    s.turno.jogou = true;
    efeito(s, 'dados', { jogadorId: p.id, d: [d1, d2], porTotal });
    if (porTotal) {
      log(s, `Banqueiro: ${p.nome} anda ${total} casas${dupla ? ' (dupla!)' : ''}.`, 'dados', [p.id]);
    } else {
      log(s, `${p.nome} tirou ${d1} e ${d2}${dupla ? ' (dupla!)' : ''}.`, 'dados', [p.id]); // sem a soma: o jogador conta
    }

    if (p.preso) {
      s.turno.podeJogar = false;
      if (dupla) {
        sairDaPrisao(s, p, 'tirou dupla');
        andar(s, p, total);
      } else {
        p.tentativasPrisao += 1;
        if (p.tentativasPrisao >= 3) {
          pagar(s, p, destinoBancoOuPote(s), s.regras.fianca, 'fiança obrigatória (3ª tentativa)');
          sairDaPrisao(s, p, 'pagou fiança');
          andar(s, p, total);
        } else {
          log(s, `${p.nome} continua preso (tentativa ${p.tentativasPrisao} de 3).`, 'info', [p.id]);
        }
      }
      return { dados: [d1, d2] };
    }

    if (dupla) {
      p.duplas += 1;
      if (p.duplas >= 3) {
        prender(s, p, '3 duplas seguidas');
        return { dados: [d1, d2] };
      }
    } else {
      p.duplas = 0;
    }
    andar(s, p, total);
    s.turno.podeJogar = dupla && !p.preso;
    if (s.turno.podeJogar) {
      efeito(s, 'dupla', { jogadorId: p.id });
      log(s, `${p.nome} tirou dupla e joga de novo.`, 'info', [p.id]);
    }
    return { dados: [d1, d2] };
  },

  comprar(s, a, ctx) {
    const p = exigeVez(s, ctx);
    const pend = exigePendente(s, 'compra', p);
    const c = casa(s, pend.casa);
    if (p.saldo < c.preco) throw erro(`Saldo insuficiente (${fmt(p.saldo)}) para comprar ${c.nome} (${fmt(c.preco)}).`);
    p.saldo -= c.preco;
    lancar(s, p, -c.preco, `compra de ${c.nome}`, 'Banco');
    efeito(s, 'compra', { jogadorId: p.id, casa: pend.casa, valor: c.preco });
    efeito(s, 'dinheiro', { de: p.id, para: 'banco', valor: c.preco, motivo: `compra de ${c.nome}` });
    s.props[pend.casa].dono = p.id;
    p.stats.ofertas += 1;
    p.stats.compras += 1;
    p.stats.somaReserva += p.saldo / Math.max(1, s.regras.saldoInicial);
    s.pendente = null;
    log(s, `${p.nome} comprou ${c.nome} por ${fmt(c.preco)}.`, 'compra', [p.id]);
  },

  recusar(s, a, ctx) {
    const p = exigeVez(s, ctx);
    const pend = exigePendente(s, 'compra', p);
    const c = casa(s, pend.casa);
    p.stats.ofertas += 1;
    p.stats.somaReserva += p.saldo / Math.max(1, s.regras.saldoInicial);
    if (s.regras.leilao) {
      s.pendente = { tipo: 'leilao', jogadorId: p.id, casa: pend.casa };
      log(s, `${p.nome} não comprou ${c.nome}: vai a leilão!`, 'info', [p.id]);
    } else {
      s.pendente = null;
      log(s, `${p.nome} não comprou ${c.nome}.`, 'info', [p.id]);
    }
  },

  leilao(s, a, ctx) {
    exigeBanco(ctx);
    const pend = exigePendente(s, 'leilao');
    const c = casa(s, pend.casa);
    if (a.cancelar) {
      s.pendente = null;
      log(s, `Leilão de ${c.nome} sem vencedor.`, 'info');
      return;
    }
    const v = jogador(s, a.vencedorId);
    if (!v || v.falido) throw erro('Escolha o vencedor do leilão.');
    const valor = inteiro(a.valor, 1, null, 'Lance');
    if (v.saldo < valor) throw erro(`${v.nome} não tem saldo para esse lance.`);
    v.saldo -= valor;
    lancar(s, v, -valor, `leilão: arrematou ${c.nome}`, 'Banco');
    efeito(s, 'leilao', { jogadorId: v.id, casa: pend.casa, valor });
    efeito(s, 'dinheiro', { de: v.id, para: 'banco', valor, motivo: `leilão de ${c.nome}` });
    s.props[pend.casa].dono = v.id;
    s.pendente = null;
    log(s, `${v.nome} arrematou ${c.nome} no leilão por ${fmt(valor)}.`, 'compra', [v.id]);
  },

  sorte(s, a, ctx) {
    const p = exigeVez(s, ctx);
    exigePendente(s, 'sorte', p);
    s.pendente = null;
    aplicarCarta(s, p, a);
  },

  fianca(s, a, ctx) {
    const p = exigeVez(s, ctx);
    if (!p.preso) throw erro('Você não está preso.');
    if (p.saldo < s.regras.fianca) throw erro('Saldo insuficiente para a fiança.');
    pagar(s, p, destinoBancoOuPote(s), s.regras.fianca, 'fiança');
    sairDaPrisao(s, p, 'pagou fiança');
  },

  cartaSaida(s, a, ctx) {
    const p = exigeVez(s, ctx);
    if (!p.preso) throw erro('Você não está preso.');
    if (p.cartasSaida < 1) throw erro('Você não tem carta de Saída Livre.');
    p.cartasSaida -= 1;
    sairDaPrisao(s, p, 'usou carta de Saída Livre');
  },

  encerrarVez(s, a, ctx) {
    const p = exigeVez(s, ctx);
    if (s.pendente) throw erro('Resolva a ação pendente primeiro.');
    if (!s.turno.jogou) throw erro('Jogue os dados primeiro.');
    if (s.turno.podeJogar) throw erro('Você tirou dupla: jogue de novo.');
    if (p.dividas.length) throw erro('Pague suas dívidas (venda construções/hipoteque) ou declare falência.');
    proximaVez(s);
  },

  falencia(s, a, ctx) {
    exigeFase(s, 'jogando');
    const p = exigeJogador(s, ctx, a);
    const credor = p.dividas[0]?.para || 'banco';
    const credorJ = credor !== 'banco' && credor !== 'pote' ? jogador(s, credor) : null;
    for (const [i, pr] of Object.entries(s.props)) {
      if (pr.dono !== p.id) continue;
      pr.casas = 0;
      if (credorJ) {
        pr.dono = credorJ.id;
      } else {
        pr.dono = null;
        pr.hipotecada = false;
      }
      void i;
    }
    efeito(s, 'falencia', { jogadorId: p.id, credor });
    if (p.saldo > 0) efeito(s, 'dinheiro', { de: p.id, para: credorJ ? credorJ.id : 'banco', valor: p.saldo, motivo: 'falência' });
    if (credorJ && p.saldo > 0) {
      credorJ.saldo += p.saldo;
      lancar(s, credorJ, p.saldo, `saldo da falência de ${p.nome}`, p.nome);
    }
    lancar(s, p, -p.saldo, 'falência: saldo restante entregue', credorJ ? credorJ.nome : 'Banco');
    p.saldo = 0;
    p.dividas = [];
    p.falido = true;
    s.ofertas = s.ofertas.filter((o) => o.de !== p.id && o.para !== p.id);
    log(s, `${p.nome} declarou FALÊNCIA. Bens para ${credorJ ? credorJ.nome : 'o Banco'}.`, 'fim', [p.id]);
    const eraVez = s.turno.jogadorId === p.id;
    verificarFim(s);
    if (eraVez && s.fase === 'jogando') proximaVez(s);
  },

  corrigirPosicao(s, a, ctx) {
    exigeBanco(ctx);
    exigeFase(s, 'jogando');
    const p = jogador(s, a.jogadorId);
    if (!p) throw erro('Jogador inválido.');
    p.posicao = inteiro(a.casa, 0, N(s) - 1, 'Casa');
    log(s, `Banqueiro moveu ${p.nome} para ${casa(s, p.posicao).nome} (correção, sem efeitos).`, 'info', [p.id]);
  },

  encerrarPartida(s, a, ctx) {
    exigeBanco(ctx);
    exigeFase(s, 'jogando');
    encerrar(s, 'encerrada pelo banqueiro');
  },
};

module.exports = acoes;
