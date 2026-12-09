'use strict';
/**
 * Checagens de permissão (banqueiro, fase, vez, dono) e conversão de dados.
 * (Parte do motor de regras: veja src/engine.js.)
 */
const { erro } = require('./constantes');
const { atual, jogador } = require('./nucleo');

/* ------------------------------------------------------------------ */
/* Permissões                                                          */
/* ------------------------------------------------------------------ */

function exigeBanco(ctx) {
  if (!ctx.isBanco) throw erro('Só o banqueiro pode fazer isso.');
}
function exigeFase(s, fase) {
  if (s.fase !== fase) throw erro(fase === 'lobby' ? 'A partida já começou.' : 'A partida não está em andamento.');
}
function exigeVez(s, ctx) {
  exigeFase(s, 'jogando');
  const p = atual(s);
  if (!(ctx.isBanco || ctx.jogadorId === p.id)) throw erro('Não é a sua vez.');
  return p;
}
function exigeJogador(s, ctx, a) {
  const id = ctx.isBanco && a.jogadorId ? a.jogadorId : ctx.jogadorId;
  const p = jogador(s, id);
  if (!p) throw erro('Jogador não identificado. Entre na partida novamente.');
  if (p.falido) throw erro('Jogador falido.');
  return p;
}
function exigePendente(s, tipo, p) {
  if (!s.pendente || s.pendente.tipo !== tipo || (p && s.pendente.jogadorId !== p.id)) throw erro('Nada a resolver aqui.');
  return s.pendente;
}
function exigeDono(s, p, i) {
  const pr = s.props[i];
  if (!pr) throw erro('Essa casa não é uma propriedade.');
  if (pr.dono !== p.id) throw erro('Essa propriedade não é sua.');
  return pr;
}

/**
 * Converte o total anunciado pelo banqueiro (+ se foi dupla) em dois dados
 * equivalentes. O total define o movimento e o aluguel de empresas; a dupla
 * define jogar de novo, 3 duplas e saída da Prisão.
 */
function dadosDoTotal(total, dupla) {
  if (dupla) {
    if (total % 2 !== 0) throw erro(`Total ${total} é ímpar: não pode ser dupla.`);
    return [total / 2, total / 2];
  }
  if (total === 2 || total === 12) throw erro(`Total ${total} só sai com dupla. Marque "Foi dupla".`);
  let d1 = Math.max(1, total - 6);
  let d2 = total - d1;
  if (d1 === d2) {
    d1 -= 1;
    d2 += 1;
  }
  return [d1, d2];
}

module.exports = { exigeBanco, exigeFase, exigeVez, exigeJogador, exigePendente, exigeDono, dadosDoTotal };
