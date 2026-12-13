'use strict';
/**
 * Motor de regras do Banco Tchê digital.
 * Funções puras sobre um objeto de estado serializável (JSON).
 * Toda ação lança erro "público" (mensagem para o usuário) quando inválida.
 *
 * Este arquivo é a porta de entrada: junta as ações de src/motor/acoes/ e expõe
 * aplicar() e visaoPublica(). As regras ficam em src/motor/:
 *   constantes.js  regras padrão, cores, avatares
 *   nucleo.js      criação da partida, consultas e dinheiro (extrato)
 *   permissoes.js  quem pode fazer cada ação
 *   movimento.js   andar, prisão, casa onde parou, vez, fim de jogo, cartas
 *   acoes/*.js     uma função por tipo de ação recebida do servidor
 */
const consultor = require('./consultor');
const { AVATARES, CORES, REGRAS_PADRAO, TIPOS, erro } = require('./motor/constantes');
const { N, calcularAluguel, casa, criarPartida, empresasDe, fecharLancamentos, indicesDoGrupo, jogador, patrimonio, temGrupo } = require('./motor/nucleo');
const { TEMPOS, montarJogada } = require('./motor/jogada');

/** Todas as ações, por tipo (ex.: { tipo: 'comprar' } -> ACOES.comprar). */
const ACOES = {
  ...require('./motor/acoes/jogadores'),
  ...require('./motor/acoes/partida'),
  ...require('./motor/acoes/propriedades'),
  ...require('./motor/acoes/negocios'),
  ...require('./motor/acoes/vistoria'),
};

function aplicar(s, acao, ctx) {
  const fn = ACOES[acao && acao.tipo];
  if (!fn) throw erro('Ação desconhecida.');
  const antes = new Map(s.jogadores.map((p) => [p.id, p.saldo]));
  const seqAntes = s.seq;
  s._lanc = [];
  s._efeitos = [];
  try {
    const r = fn(s, acao, ctx || {}) || {};
    fecharLancamentos(s, antes, seqAntes, acao.tipo);
    if (s.fase === 'jogando') montarJogada(s, s._efeitos);
    return r;
  } finally {
    delete s._lanc;
    delete s._extratoNovo;
    delete s._efeitos;
  }
}

/* ------------------------------------------------------------------ */
/* Visão pública (sem tokens) + dados calculados                       */
/* ------------------------------------------------------------------ */

const helpers = { casa, jogador, indicesDoGrupo, temGrupo, empresasDe, calcularAluguel, N };

function visaoPublica(s) {
  const v = JSON.parse(JSON.stringify(s));
  v.jogadores = s.jogadores.map((p) => {
    const { token, senhaPixHash, ...resto } = p;
    void token;
    return {
      ...resto,
      temSenhaPix: Boolean(senhaPixHash),
      patrimonio: patrimonio(s, p),
      perfilAtual: consultor.perfilDe(p),
      perfilDetectado: consultor.detectarPerfil(p),
    };
  });
  for (const [i, pr] of Object.entries(v.props)) {
    const c = casa(s, i);
    pr.aluguelAtual = c.tipo === 'empresa' ? null : calcularAluguel(s, i, 0);
    pr.empresasDoDono = c.tipo === 'empresa' && pr.dono ? empresasDe(s, pr.dono) : 0;
    pr.custoResgate = Math.ceil((c.hipoteca || 0) * (1 + s.regras.jurosHipoteca / 100));
    if (c.tipo === 'propriedade') {
      const grp = indicesDoGrupo(s, c.grupo);
      const doDono = pr.dono ? grp.filter((g) => s.props[g].dono === pr.dono).length : 0;
      pr.grupoTotal = grp.length;
      pr.grupoDoDono = doDono;
      pr.grupoCompleto = Boolean(pr.dono) && doDono === grp.length;
    }
  }
  v.pedidosObra = s.pedidosObra || [];
  if (s.pendente && s.pendente.tipo === 'compra' && s.regras.consultor) {
    const p = jogador(s, s.pendente.jogadorId);
    v.recomendacao = consultor.recomendar(s, p, s.pendente.casa, helpers);
  }
  v.avatares = AVATARES;
  delete v.baralho; // a ordem das próximas cartas é segredo do servidor
  return v;
}

module.exports = {
  REGRAS_PADRAO,
  TEMPOS,
  CORES,
  AVATARES,
  TIPOS,
  criarPartida,
  aplicar,
  visaoPublica,
  calcularAluguel,
  patrimonio,
  helpers,
};
