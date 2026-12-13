'use strict';
/**
 * Ações de dinheiro entre jogadores: PIX, cobranças do banco e ofertas de compra/venda.
 * (Parte do motor de regras: veja src/engine.js.)
 */
const crypto = require('crypto');
const { erro } = require('../constantes');
const { N, casa, creditar, efeito, fmt, hashSenhaPix, indicesDoGrupo, inteiro, jogador, lancar, log, nomeDe, pagar, quitarDividas, receber } = require('../nucleo');
const { exigeBanco, exigeFase, exigeJogador } = require('../permissoes');

const acoes = {
  transferir(s, a, ctx) {
    exigeFase(s, 'jogando');
    const p = exigeJogador(s, ctx, a);
    const valor = inteiro(a.valor, 1, 1e8, 'Valor');
    const para = a.para === 'banco' ? 'banco' : jogador(s, a.para);
    if (!para || (para !== 'banco' && para.falido)) throw erro('Destinatário inválido.');
    if (para !== 'banco' && para.id === p.id) throw erro('Escolha outro destinatário.');
    if (p.saldo < valor) throw erro('Saldo insuficiente.');

    let authModo = null;
    if (s.regras.pixAuth && !ctx.isBanco) {
      if (a.authModo === 'senha') {
        if (!p.senhaPixHash) throw erro('Você ainda não cadastrou uma Senha PIX. Use Selfie ou cadastre na aba Perfil.');
        const tentativa = String(a.senhaPix || '').trim();
        if (hashSenhaPix(p.id, tentativa) !== p.senhaPixHash) throw erro('Senha PIX incorreta.');
        authModo = 'senha';
      } else if (a.authModo === 'selfie') {
        if (!a.temSelfie) throw erro('Tire uma selfie para autenticar o PIX.');
        authModo = 'selfie';
      } else {
        throw erro('Autentique o PIX com sua senha ou uma selfie de confirmação.');
      }
    } else if (a.authModo === 'selfie' && a.temSelfie) {
      authModo = 'selfie';
    } else if (a.authModo === 'senha' && p.senhaPixHash && hashSenhaPix(p.id, String(a.senhaPix || '').trim()) === p.senhaPixHash) {
      authModo = 'senha';
    }

    const pixId = 'PIX-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    const motivoBase = String(a.motivo || 'PIX').slice(0, 60);
    const selo = authModo === 'selfie' ? '🤳 Selfie' : authModo === 'senha' ? '🔐 Senha' : 'PIX';
    const destId = para === 'banco' ? 'banco' : para.id;
    p.saldo -= valor;
    efeito(s, 'dinheiro', { de: p.id, para: destId, valor, motivo: `PIX — ${motivoBase}` });
    lancar(s, p, -valor, `PIX enviado — ${motivoBase} [${pixId}]`, nomeDe(s, destId));
    receber(s, destId, valor, `PIX recebido — ${motivoBase} [${pixId}]`, p.id);
    log(
      s,
      `💸 ${p.nome} enviou PIX de ${fmt(valor)} para ${nomeDe(s, destId)} (${motivoBase}) [${pixId} · ${selo}].`,
      'pagamento',
      [p.id, destId],
      { pixId, authModo, comp: authModo === 'selfie' ? pixId : null }
    );
    return { pixId, authModo, valor, paraNome: nomeDe(s, destId), motivo: motivoBase };
  },

  bancoPaga(s, a, ctx) {
    exigeBanco(ctx);
    exigeFase(s, 'jogando');
    const p = jogador(s, a.jogadorId);
    if (!p || p.falido) throw erro('Jogador inválido.');
    creditar(s, p, inteiro(a.valor, 1, 1e8, 'Valor'), String(a.motivo || 'pagamento do Banco').slice(0, 60));
  },

  bancoCobra(s, a, ctx) {
    exigeBanco(ctx);
    exigeFase(s, 'jogando');
    const p = jogador(s, a.jogadorId);
    if (!p || p.falido) throw erro('Jogador inválido.');
    pagar(s, p, 'banco', inteiro(a.valor, 1, 1e8, 'Valor'), String(a.motivo || 'cobrança do Banco').slice(0, 60));
  },

  ofertar(s, a, ctx) {
    exigeFase(s, 'jogando');
    const p = exigeJogador(s, ctx, a);
    const i = inteiro(a.casa, 0, N(s) - 1, 'Casa');
    const pr = s.props[i];
    if (!pr || !pr.dono) throw erro('Propriedade sem dono.');
    const c = casa(s, i);
    if (c.tipo === 'propriedade' && indicesDoGrupo(s, c.grupo).some((g) => s.props[g].casas > 0)) {
      throw erro('Venda as construções do grupo antes de negociar.');
    }
    const outro = jogador(s, a.modo === 'comprar' ? pr.dono : a.para);
    if (!outro || outro.falido || outro.id === p.id) throw erro('Escolha outro jogador.');
    if (a.modo === 'comprar' ? pr.dono === p.id : pr.dono !== p.id) throw erro('Oferta inválida para essa propriedade.');
    const valor = inteiro(a.valor, 0, 1e8, 'Valor');
    if (s.ofertas.some((o) => o.de === p.id && o.para === outro.id && o.casa === i)) {
      throw erro('Já existe uma proposta sua em aberto para essa propriedade.');
    }
    const oferta = {
      id: crypto.randomBytes(5).toString('hex'),
      de: p.id,
      para: outro.id,
      casa: i,
      valor,
      vendedor: pr.dono,
      comprador: pr.dono === p.id ? outro.id : p.id,
    };
    s.ofertas.push(oferta);
    log(s, `${p.nome} propôs ${pr.dono === p.id ? 'vender' : 'comprar'} ${c.nome} ${pr.dono === p.id ? 'para' : 'de'} ${outro.nome} por ${fmt(valor)}.`, 'negocio', [p.id, outro.id]);
  },

  responderOferta(s, a, ctx) {
    exigeFase(s, 'jogando');
    const p = exigeJogador(s, ctx, a);
    const o = s.ofertas.find((x) => x.id === a.ofertaId);
    if (!o) throw erro('Oferta não encontrada.');
    if (a.cancelar ? o.de !== p.id : o.para !== p.id) throw erro('Essa oferta não é para você.');
    s.ofertas = s.ofertas.filter((x) => x.id !== o.id);
    const c = casa(s, o.casa);
    if (!a.aceitar) {
      log(s, `Negociação de ${c.nome} ${a.cancelar ? 'cancelada' : 'recusada'}.`, 'negocio', [o.de, o.para]);
      return;
    }
    const pr = s.props[o.casa];
    const vendedor = jogador(s, o.vendedor);
    const comprador = jogador(s, o.comprador);
    if (pr.dono !== vendedor.id) throw erro('A propriedade mudou de dono.');
    if (c.tipo === 'propriedade' && indicesDoGrupo(s, c.grupo).some((g) => s.props[g].casas > 0)) {
      throw erro('Venda as construções do grupo antes de negociar.');
    }
    if (comprador.saldo < o.valor) throw erro(`${comprador.nome} não tem saldo suficiente.`);
    comprador.saldo -= o.valor;
    vendedor.saldo += o.valor;
    efeito(s, 'dinheiro', { de: comprador.id, para: vendedor.id, valor: o.valor, motivo: `compra de ${c.nome}` });
    efeito(s, 'compra', { jogadorId: comprador.id, casa: o.casa, valor: o.valor });
    lancar(s, comprador, -o.valor, `compra de ${c.nome} (negociação)`, vendedor.nome);
    lancar(s, vendedor, o.valor, `venda de ${c.nome} (negociação)`, comprador.nome);
    quitarDividas(s, vendedor);
    pr.dono = comprador.id;
    log(s, `${comprador.nome} comprou ${c.nome} de ${vendedor.nome} por ${fmt(o.valor)}.`, 'negocio', [comprador.id, vendedor.id]);
  },
};

module.exports = acoes;
