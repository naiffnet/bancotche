'use strict';
/**
 * Ações sobre imóveis: construir, aprovar obra, atribuir, vender casa, hipotecar e resgatar.
 * (Parte do motor de regras: veja src/engine.js.)
 */
const crypto = require('crypto');
const { erro } = require('../constantes');
const { N, casa, creditar, efeito, fmt, indicesDoGrupo, inteiro, jogador, lancar, log, temGrupo } = require('../nucleo');
const { exigeBanco, exigeDono, exigeFase, exigeJogador } = require('../permissoes');

const acoes = {
  construir(s, a, ctx) {
    exigeFase(s, 'jogando');
    const p = exigeJogador(s, ctx, a);
    const i = inteiro(a.casa, 0, N(s) - 1, 'Casa');
    const pr = exigeDono(s, p, i);
    const c = casa(s, i);
    if (c.tipo !== 'propriedade') throw erro('Só é possível construir em terrenos.');
    if (!temGrupo(s, p.id, c.grupo)) throw erro('Você precisa ter todo o grupo de cor para construir.');
    const grupo = indicesDoGrupo(s, c.grupo);
    if (grupo.some((g) => s.props[g].hipotecada)) throw erro('Resgate as hipotecas do grupo antes de construir.');
    if (pr.casas >= 5) throw erro('Já tem hotel.');
    if (s.regras.construcaoUniforme) {
      const min = Math.min(...grupo.map((g) => s.props[g].casas));
      if (pr.casas > min) throw erro('Construção uniforme: construa primeiro nos outros terrenos do grupo.');
    }
    if (p.saldo < c.precoCasa) throw erro(`Saldo insuficiente (custa ${fmt(c.precoCasa)}).`);

    // Se a regra exige liberação do Banqueiro e quem pediu não é o próprio Banqueiro
    if (s.regras.bancoAprovaConstrucao && !ctx.isBanco) {
      s.pedidosObra = s.pedidosObra || [];
      if (s.pedidosObra.some((o) => o.jogadorId === p.id && o.casa === i)) {
        throw erro('Já existe um pedido de obra seu aguardando liberação do Banco para este terreno.');
      }
      const pedido = { id: crypto.randomBytes(5).toString('hex'), jogadorId: p.id, casa: i, custo: c.precoCasa, nivel: pr.casas + 1 };
      s.pedidosObra.push(pedido);
      log(s, `${p.nome} solicitou ao Banco construir ${pedido.nivel === 5 ? 'um HOTEL' : `a ${pedido.nivel}ª casa`} em ${c.nome} (${fmt(c.precoCasa)}).`, 'info', [p.id]);
      return { pendenteAprovacao: true, pedidoId: pedido.id };
    }

    p.saldo -= c.precoCasa;
    lancar(s, p, -c.precoCasa, `construção em ${c.nome}`, 'Banco');
    pr.casas += 1;
    efeito(s, 'obra', { jogadorId: p.id, casa: i, nivel: pr.casas });
    efeito(s, 'dinheiro', { de: p.id, para: 'banco', valor: c.precoCasa, motivo: `construção em ${c.nome}` });
    log(s, `${p.nome} construiu ${pr.casas === 5 ? 'um HOTEL' : `a ${pr.casas}ª casa`} em ${c.nome} (${fmt(c.precoCasa)}).`, 'construcao', [p.id]);
  },

  aprovarConstrucao(s, a, ctx) {
    exigeBanco(ctx);
    exigeFase(s, 'jogando');
    s.pedidosObra = s.pedidosObra || [];
    const ped = s.pedidosObra.find((o) => o.id === a.pedidoId);
    if (!ped) throw erro('Pedido de construção não encontrado.');
    s.pedidosObra = s.pedidosObra.filter((o) => o.id !== ped.id);
    const p = jogador(s, ped.jogadorId);
    const c = casa(s, ped.casa);
    if (!a.aprovar) {
      log(s, `O Banco recusou o pedido de construção de ${p?.nome || '?'} em ${c.nome}.`, 'alerta', p ? [p.id] : []);
      return;
    }
    if (!p || p.falido) throw erro('Jogador inválido.');
    acoes.construir(s, { casa: ped.casa, jogadorId: p.id }, { isBanco: true });
  },

  atribuirPropriedade(s, a, ctx) {
    exigeBanco(ctx);
    exigeFase(s, 'jogando');
    const i = inteiro(a.casa, 0, N(s) - 1, 'Casa');
    const pr = s.props[i];
    if (!pr) throw erro('Essa casa não é uma propriedade ou empresa.');
    const c = casa(s, i);
    if (!a.jogadorId || a.jogadorId === 'banco') {
      pr.dono = null;
      pr.casas = 0;
      pr.hipotecada = false;
      log(s, `O Banco recolheu o título de ${c.nome} de volta ao cofre.`, 'info');
      return;
    }
    const p = jogador(s, a.jogadorId);
    if (!p || p.falido) throw erro('Jogador inválido.');
    const cobrar = a.cobrar !== false;
    const valor = a.valor != null && a.valor !== '' ? inteiro(a.valor, 0, 1e8, 'Valor') : (c.preco || 0);
    if (cobrar && valor > 0) {
      if (p.saldo < valor) throw erro(`${p.nome} não tem saldo suficiente (${fmt(valor)}).`);
      p.saldo -= valor;
      lancar(s, p, -valor, `título de ${c.nome}`, 'Banco');
      efeito(s, 'dinheiro', { de: p.id, para: 'banco', valor, motivo: `título de ${c.nome}` });
    }
    efeito(s, 'compra', { jogadorId: p.id, casa: i, valor: cobrar ? valor : 0 });
    pr.dono = p.id;
    pr.casas = 0;
    pr.hipotecada = false;
    log(
      s,
      `O Banco entregou o título de ${c.nome} para ${p.nome}${cobrar && valor > 0 ? ` por ${fmt(valor)}` : ' (sem cobrança)'}.`,
      'compra',
      [p.id]
    );
  },

  venderCasa(s, a, ctx) {
    exigeFase(s, 'jogando');
    const p = exigeJogador(s, ctx, a);
    const i = inteiro(a.casa, 0, N(s) - 1, 'Casa');
    const pr = exigeDono(s, p, i);
    const c = casa(s, i);
    if (!pr.casas) throw erro('Não há construções para vender.');
    if (s.regras.construcaoUniforme) {
      const max = Math.max(...indicesDoGrupo(s, c.grupo).map((g) => s.props[g].casas));
      if (pr.casas < max) throw erro('Construção uniforme: venda primeiro nos terrenos com mais casas.');
    }
    pr.casas -= 1;
    efeito(s, 'obra', { jogadorId: p.id, casa: i, nivel: pr.casas, vendeu: true });
    creditar(s, p, Math.floor(c.precoCasa / 2), `venda de construção em ${c.nome} ao Banco (50%)`);
  },

  hipotecar(s, a, ctx) {
    exigeFase(s, 'jogando');
    const p = exigeJogador(s, ctx, a);
    const i = inteiro(a.casa, 0, N(s) - 1, 'Casa');
    const pr = exigeDono(s, p, i);
    const c = casa(s, i);
    if (pr.hipotecada) throw erro('Já está hipotecada.');
    if (c.tipo === 'propriedade' && indicesDoGrupo(s, c.grupo).some((g) => s.props[g].casas > 0)) {
      throw erro('Venda as construções do grupo antes de hipotecar.');
    }
    pr.hipotecada = true;
    efeito(s, 'hipoteca', { jogadorId: p.id, casa: i, hipotecada: true });
    creditar(s, p, c.hipoteca, `hipoteca de ${c.nome}`);
  },

  resgatar(s, a, ctx) {
    exigeFase(s, 'jogando');
    const p = exigeJogador(s, ctx, a);
    const i = inteiro(a.casa, 0, N(s) - 1, 'Casa');
    const pr = exigeDono(s, p, i);
    const c = casa(s, i);
    if (!pr.hipotecada) throw erro('Não está hipotecada.');
    const custo = Math.ceil(c.hipoteca * (1 + s.regras.jurosHipoteca / 100));
    if (p.saldo < custo) throw erro(`Saldo insuficiente (resgate custa ${fmt(custo)}).`);
    p.saldo -= custo;
    lancar(s, p, -custo, `resgate da hipoteca de ${c.nome}`, 'Banco');
    efeito(s, 'dinheiro', { de: p.id, para: 'banco', valor: custo, motivo: `resgate de ${c.nome}` });
    efeito(s, 'hipoteca', { jogadorId: p.id, casa: i, hipotecada: false });
    pr.hipotecada = false;
    log(s, `${p.nome} resgatou a hipoteca de ${c.nome} por ${fmt(custo)}.`, 'pagamento', [p.id]);
  },
};

module.exports = acoes;
