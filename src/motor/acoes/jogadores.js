'use strict';
/**
 * Ações de sala e jogador: entrar, perfil, foto, regras, efeitos da TV, editor do tabuleiro.
 * (Parte do motor de regras: veja src/engine.js.)
 */
const crypto = require('crypto');
const { AVATARES, CORES, MODOS_DADOS, REACOES, REGRAS_PADRAO, TIPOS, erro } = require('../constantes');
const { hashSenhaPix, inteiro, jogador, log, montarProps, validarSenhaPix } = require('../nucleo');
const { exigeBanco, exigeFase, exigeJogador } = require('../permissoes');
const { proximaVez, verificarFim } = require('../movimento');

const acoes = {
  entrar(s, a, ctx) {
    if (s.fase !== 'lobby' && !ctx.isBanco) throw erro('A partida já começou. Peça ao banqueiro para incluir você.');
    const nome = String(a.nome || '').trim().slice(0, 20);
    if (!nome) throw erro('Digite seu nome.');
    if (s.jogadores.some((p) => p.nome.toLowerCase() === nome.toLowerCase())) throw erro('Já existe um jogador com esse nome.');
    if (s.jogadores.length >= 8) throw erro('Máximo de 8 jogadores.');
    const usadas = s.jogadores.map((p) => p.cor);
    const cor = CORES.includes(a.cor) && !usadas.includes(a.cor) ? a.cor : CORES.find((c) => !usadas.includes(c));
    const id = crypto.randomBytes(6).toString('hex');
    const senhaLimpa = a.senhaPix ? validarSenhaPix(a.senhaPix) : null;
    const perfilValido = ['conservador', 'equilibrado', 'agressivo'].includes(a.perfil) ? a.perfil : null;
    const p = {
      id,
      token: crypto.randomBytes(18).toString('hex'),
      nome,
      cor,
      saldo: s.fase === 'lobby' ? 0 : s.regras.saldoInicial,
      posicao: 0,
      preso: false,
      tentativasPrisao: 0,
      cartasSaida: 0,
      noticias: [], // cartas de Notícias/Sorte que o jogador tirou
      falido: false,
      duplas: 0,
      dividas: [],
      perfilModo: perfilValido ? (a.perfilModo === 'auto' ? 'auto' : 'manual') : 'auto',
      perfil: perfilValido || 'equilibrado',
      stats: { ofertas: 0, compras: 0, somaReserva: 0 },
      fotoV: a.temFoto ? 1 : 0,
      avatar: !a.temFoto && AVATARES.some((x) => x.id === a.avatar) ? a.avatar : null,
      senhaPixHash: senhaLimpa ? hashSenhaPix(id, senhaLimpa) : null,
    };
    s.jogadores.push(p);
    // Próxima partida sendo montada: o pódio da anterior sai de todas as telas (TV, banqueiro, celulares)
    if (s.fase === 'lobby') s.podio = null;
    log(s, `${nome} entrou na partida.`, 'info', [p.id]);
    return { id: p.id, token: p.token };
  },

  foto(s, a, ctx) {
    const p = exigeJogador(s, ctx, a);
    p.fotoV += 1;
    p.avatar = null;
  },

  avatar(s, a, ctx) {
    const p = exigeJogador(s, ctx, a);
    if (a.avatar != null && !AVATARES.some((x) => x.id === a.avatar)) {
      throw erro('Personagem inválido.');
    }
    p.avatar = a.avatar || null;
    p.fotoV = 0;
  },

  renomear(s, a, ctx) {
    const p = exigeJogador(s, ctx, a);
    const nome = String(a.nome || '').trim().slice(0, 20);
    if (!nome) throw erro('Digite um nome.');
    if (nome === p.nome) return;
    if (s.jogadores.some((o) => o.id !== p.id && o.nome.toLowerCase() === nome.toLowerCase())) throw erro('Já existe um jogador com esse nome.');
    const antigo = p.nome;
    p.nome = nome;
    log(s, `${antigo} agora se chama ${nome}.`, 'info', [p.id]);
  },

  definirSenhaPix(s, a, ctx) {
    const p = exigeJogador(s, ctx, a);
    const senhaLimpa = validarSenhaPix(a.senhaPix);
    p.senhaPixHash = hashSenhaPix(p.id, senhaLimpa);
  },

  remover(s, a, ctx) {
    exigeBanco(ctx);
    exigeFase(s, 'lobby');
    const p = jogador(s, a.jogadorId);
    if (!p) throw erro('Jogador não encontrado.');
    s.jogadores = s.jogadores.filter((x) => x.id !== p.id);
    log(s, `${p.nome} foi removido.`, 'info');
  },

  sair(s, a, ctx) {
    const id = ctx.isBanco && a.jogadorId ? a.jogadorId : ctx.jogadorId;
    const p = jogador(s, id);
    if (!p) throw erro('Jogador não encontrado.');

    if (s.fase === 'lobby') {
      s.jogadores = s.jogadores.filter((x) => x.id !== p.id);
      log(s, `${p.nome} saiu da sala.`, 'info');
      return { removido: true, id: p.id };
    }

    if (s.fase === 'encerrada' || p.falido) {
      return { saiu: true, devolvidas: 0, id: p.id };
    }

    let devolvidas = 0;
    for (const pr of Object.values(s.props)) {
      if (pr.dono !== p.id) continue;
      pr.dono = null;
      pr.casas = 0;
      pr.hipotecada = false;
      devolvidas += 1;
    }
    p.saldo = 0;
    p.dividas = [];
    p.cartasSaida = 0;
    p.preso = false;
    p.falido = true;
    s.ofertas = s.ofertas.filter((o) => o.de !== p.id && o.para !== p.id);
    s.pedidosObra = (s.pedidosObra || []).filter((o) => o.jogadorId !== p.id);
    if (s.pendente && s.pendente.jogadorId === p.id) s.pendente = null;

    log(
      s,
      `${p.nome} saiu da partida.${devolvidas > 0 ? ` ${devolvidas} propriedade(s)/empresa(s) devolvida(s) ao Banco.` : ''}`,
      'alerta',
      [p.id]
    );
    const eraVez = s.turno.jogadorId === p.id;
    verificarFim(s);
    if (eraVez && s.fase === 'jogando') proximaVez(s);
    return { saiu: true, devolvidas, id: p.id };
  },

  perfil(s, a, ctx) {
    const p = exigeJogador(s, ctx, a);
    p.perfilModo = a.modo === 'manual' ? 'manual' : 'auto';
    if (['conservador', 'equilibrado', 'agressivo'].includes(a.perfil)) p.perfil = a.perfil;
  },

  regras(s, a, ctx) {
    exigeBanco(ctx);
    exigeFase(s, 'lobby');
    const novas = a.regras || {};
    for (const [k, padrao] of Object.entries(REGRAS_PADRAO)) {
      if (!(k in novas)) continue;
      const v = novas[k];
      if (typeof padrao === 'boolean') s.regras[k] = Boolean(v);
      else if (typeof padrao === 'number') s.regras[k] = inteiro(v, 0, 10000000, k);
      else if (k === 'fimDeJogo' && ['falencia', 'rodadas'].includes(v)) s.regras[k] = v;
      else if (k === 'dados' && MODOS_DADOS.includes(v)) s.regras[k] = v;
    }
    log(s, 'O banqueiro atualizou as regras da partida.', 'info');
  },

  /** Banqueiro troca o modo dos dados a qualquer momento (ex.: liga os dados virtuais no meio da partida). */
  modoDados(s, a, ctx) {
    exigeBanco(ctx);
    if (!MODOS_DADOS.includes(a.modo)) throw erro('Modo de dados inválido.');
    if (s.regras.dados === a.modo) return {};
    s.regras.dados = a.modo;
    const texto = {
      banqueiro: 'o banqueiro informa o movimento',
      digitados: 'cada jogador digita os dados físicos',
      app: '🎲 dados virtuais: cada jogador rola no celular',
      ambos: 'cada jogador digita os dados físicos ou rola no celular',
    }[a.modo];
    log(s, `O banqueiro mudou os dados: ${texto}.`, 'alerta');
    return {};
  },

  /** Banqueiro liga/desliga a qualquer momento as fotos das casas na TV e as reações dos jogadores. */
  efeitosTv(s, a, ctx) {
    exigeBanco(ctx);
    const nomes = { fotosNaTv: 'fotos das casas na TV', reacoes: 'reações dos jogadores', animacoes: 'animações das jogadas na TV' };
    for (const k of Object.keys(nomes)) {
      if (!(k in a)) continue;
      const v = Boolean(a[k]);
      if (s.regras[k] === v) continue;
      s.regras[k] = v;
      log(s, `O banqueiro ${v ? 'ligou' : 'desligou'} as ${nomes[k]}.`, 'info');
    }
    return {};
  },

  /** Reação na TV (palmas, vaia...). Não entra no histórico nem no Desfazer. */
  reagir(s, a, ctx) {
    const p = exigeJogador(s, ctx, a);
    if (s.regras.reacoes === false) throw erro('O banqueiro desligou as reações nesta partida.');
    if (!REACOES.includes(a.reacao)) throw erro('Reação inválida.');
    const agora = Date.now();
    if (p.ultimaReacao && agora - p.ultimaReacao < 1500) throw erro('Calma! Espere um pouquinho para reagir de novo.');
    p.ultimaReacao = agora;
    s.seqReacao = (s.seqReacao || 0) + 1;
    if (!Array.isArray(s.reacoes)) s.reacoes = [];
    s.reacoes.push({ id: s.seqReacao, jogadorId: p.id, reacao: a.reacao, em: agora });
    if (s.reacoes.length > 12) s.reacoes.splice(0, s.reacoes.length - 12);
    return { id: s.seqReacao };
  },

  editarTabuleiro(s, a, ctx) {
    exigeBanco(ctx);
    exigeFase(s, 'lobby');
    const casas = a.casas;
    if (!Array.isArray(casas) || casas.length < 12 || casas.length > 60) throw erro('Tabuleiro inválido.');
    const limpas = casas.map((c, i) => {
      if (!TIPOS.includes(c.tipo)) throw erro(`Tipo inválido na casa ${i}.`);
      const nova = { nome: String(c.nome || `Casa ${i}`).slice(0, 40), tipo: c.tipo };
      // Dados visuais da casa (foto na TV, cidade, descrição) passam adiante
      if (typeof c.imagem === 'string' && /^\/img\/[a-z0-9/_-]+\.(jpe?g|png|webp)$/i.test(c.imagem)) nova.imagem = c.imagem;
      for (const k of ['cidade', 'descricao', 'icone', 'fotoCredito']) if (c[k]) nova[k] = String(c[k]).slice(0, 200);
      if (c.tipo === 'propriedade') {
        nova.grupo = String(c.grupo || '');
        nova.preco = inteiro(c.preco, 0, 1e7, `Preço (casa ${i})`);
        nova.precoCasa = inteiro(c.precoCasa, 0, 1e7, `Preço da construção (casa ${i})`);
        nova.hipoteca = inteiro(c.hipoteca, 0, 1e7, `Hipoteca (casa ${i})`);
        if (!Array.isArray(c.aluguel) || c.aluguel.length !== 6) throw erro(`Informe 6 aluguéis na casa ${i} (sem casa, 1 a 4 casas, hotel).`);
        nova.aluguel = c.aluguel.map((v) => inteiro(v, 0, 1e7, `Aluguel (casa ${i})`));
      } else if (c.tipo === 'empresa') {
        nova.preco = inteiro(c.preco, 0, 1e7, `Preço (casa ${i})`);
        nova.hipoteca = inteiro(c.hipoteca, 0, 1e7, `Hipoteca (casa ${i})`);
        nova.multiplicador = inteiro(c.multiplicador, 0, 1e6, `Multiplicador (casa ${i})`);
      } else if (c.tipo === 'imposto' || c.tipo === 'lucro') {
        nova.valor = inteiro(c.valor, 0, 1e7, `Valor (casa ${i})`);
      }
      return nova;
    });
    if (limpas[0].tipo !== 'inicio') throw erro('A primeira casa precisa ser o Início.');
    s.edicao.casas = limpas;
    s.props = montarProps(s.edicao);
    log(s, 'O banqueiro atualizou o tabuleiro.', 'info');
  },

  fecharPodio(s, a, ctx) {
    exigeBanco(ctx);
    s.podio = null;
    return {};
  },
};

module.exports = acoes;
