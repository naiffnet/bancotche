'use strict';
const test = require('node:test');
const assert = require('node:assert');
const engine = require('../src/engine');
// Testes de regra usam o tabuleiro clássico fixo; o do Super tem testes próprios no fim.
const edicao = require('../edicoes/classico-provisorio.json');
const superEd = require('../edicoes/super-120160.json');
const tcheEd = require('../edicoes/banco-tche.json');

test('Banco Tchê: tabuleiro gaúcho completo e coerente', () => {
  assert.strictEqual(tcheEd.casas.length, 40);
  const nomes = tcheEd.casas.map((c) => c.nome.toLowerCase());
  for (const c of tcheEd.casas) {
    if (c.tipo === 'propriedade') {
      assert.ok(tcheEd.grupos[c.grupo], `grupo de ${c.nome}`);
      assert.strictEqual(c.aluguel.length, 6, `aluguéis de ${c.nome}`);
      assert.ok(c.cidade, `cidade de ${c.nome}`);
    }
  }
  for (const carta of tcheEd.cartasSorte) {
    if (carta.destinoNome) assert.ok(nomes.includes(carta.destinoNome.toLowerCase()), `destino ${carta.destinoNome}`);
  }
  assert.strictEqual(tcheEd.regrasPadrao.dados, 'app', 'só digital: dados no app');
});

test('Banco Tchê: parar numa casa registra ultimaParada para a TV', () => {
  const s = engine.criarPartida(tcheEd, { dados: 'ambos' });
  const id = engine.aplicar(s, { tipo: 'entrar', nome: 'Gaudêncio' }, {}).id;
  engine.aplicar(s, { tipo: 'entrar', nome: 'Prenda' }, {});
  engine.aplicar(s, { tipo: 'iniciar' }, BANCO);
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 1 }, { jogadorId: id });
  assert.strictEqual(s.ultimaParada.casa, 2);
  assert.strictEqual(s.ultimaParada.jogadorId, id);
  assert.strictEqual(s.edicao.casas[2].nome, 'Praça Internacional');
  // A TV anima o peão andando: de onde saiu e quantas casas
  const mov = s.movimentos[s.movimentos.length - 1];
  assert.deepStrictEqual([mov.jogadorId, mov.de, mov.passos], [id, 0, 2]);
  // Histórico sem a soma dos dados
  assert.ok(s.log.some((l) => l.msg === 'Gaudêncio tirou 1 e 1 (dupla!).'));
});

const BANCO = { isBanco: true };

function novaPartida(regras = {}, n = 2, { baralho = false } = {}) {
  // Testes antigos simulam o jogador digitando os dados; o modo banqueiro tem testes próprios.
  const s = engine.criarPartida(edicao, { dados: 'ambos', ...regras });
  // Sem baralho no app = carta física tirada da caixa e informada no app (fluxo manual)
  if (!baralho) s.edicao = { ...s.edicao, cartasSorte: [] };
  const ids = [];
  for (let k = 0; k < n; k++) ids.push(engine.aplicar(s, { tipo: 'entrar', nome: `J${k + 1}` }, {}).id);
  engine.aplicar(s, { tipo: 'iniciar' }, BANCO);
  return { s, ids, ctx: (i) => ({ jogadorId: ids[i] }), p: (i) => s.jogadores.find((x) => x.id === ids[i]) };
}

test('início: saldo inicial e vez do primeiro', () => {
  const { s, ids, p } = novaPartida();
  assert.strictEqual(s.fase, 'jogando');
  assert.strictEqual(p(0).saldo, 25000);
  assert.strictEqual(s.turno.jogadorId, ids[0]);
});

test('não pode jogar fora da vez', () => {
  const { s, ctx } = novaPartida();
  assert.throws(() => engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(1)), /Não é a sua vez/);
});

test('movimento, compra, aluguel e encerrar vez', () => {
  const { s, ctx, p } = novaPartida();
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(0)); // casa 3 Av. Presidente Vargas
  assert.strictEqual(p(0).posicao, 3);
  assert.strictEqual(s.pendente.tipo, 'compra');
  engine.aplicar(s, { tipo: 'comprar' }, ctx(0));
  assert.strictEqual(p(0).saldo, 25000 - 600);
  engine.aplicar(s, { tipo: 'encerrarVez' }, ctx(0));
  engine.aplicar(s, { tipo: 'dados', d1: 2, d2: 1 }, ctx(1));
  assert.strictEqual(p(1).saldo, 25000 - 40);
  assert.strictEqual(p(0).saldo, 25000 - 600 + 40);
});

test('salário ao passar pelo início', () => {
  const { s, ctx, p } = novaPartida();
  p(0).posicao = 38;
  engine.aplicar(s, { tipo: 'dados', d1: 2, d2: 3 }, ctx(0)); // 38+5=43 → 3
  assert.strictEqual(p(0).posicao, 3);
  assert.strictEqual(p(0).saldo, 25000 + 2000);
});

test('dupla joga de novo; 3 duplas vai para a prisão', () => {
  const { s, ctx, p } = novaPartida();
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 1 }, ctx(0)); // casa 2 sorte
  engine.aplicar(s, { tipo: 'sorte', efeito: 'nada' }, ctx(0));
  assert.strictEqual(s.turno.podeJogar, true);
  engine.aplicar(s, { tipo: 'dados', d1: 2, d2: 2 }, ctx(0)); // casa 6
  engine.aplicar(s, { tipo: 'recusar' }, ctx(0));
  engine.aplicar(s, { tipo: 'dados', d1: 3, d2: 3 }, ctx(0));
  assert.strictEqual(p(0).preso, true);
  assert.strictEqual(p(0).posicao, 10);
  assert.strictEqual(s.turno.podeJogar, false);
});

test('prisão: 3 tentativas e fiança obrigatória', () => {
  const { s, ctx, p } = novaPartida();
  p(0).preso = true;
  p(0).posicao = 10;
  for (let k = 0; k < 2; k++) {
    engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(0));
    assert.strictEqual(p(0).preso, true);
    engine.aplicar(s, { tipo: 'encerrarVez' }, ctx(0));
    engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(1));
    if (s.pendente) engine.aplicar(s, { tipo: 'recusar' }, ctx(1));
    engine.aplicar(s, { tipo: 'encerrarVez' }, ctx(1));
  }
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(0));
  assert.strictEqual(p(0).preso, false);
  assert.strictEqual(p(0).posicao, 13);
  assert.strictEqual(p(0).saldo, 25000 - 500);
});

test('grupo completo dobra aluguel e construção uniforme', () => {
  const { s, ctx, p, ids } = novaPartida();
  s.props[1].dono = ids[0];
  s.props[3].dono = ids[0];
  s.props[6].dono = ids[0]; // rosa: Leblon, Pres. Vargas e N. Sra. de Copacabana
  assert.strictEqual(engine.calcularAluguel(s, 1, 0), 40);
  engine.aplicar(s, { tipo: 'construir', casa: 1 }, ctx(0));
  assert.throws(() => engine.aplicar(s, { tipo: 'construir', casa: 1 }, ctx(0)), /uniforme/);
  engine.aplicar(s, { tipo: 'construir', casa: 3 }, ctx(0));
  assert.strictEqual(engine.calcularAluguel(s, 1, 0), 100);
  assert.strictEqual(p(0).saldo, 25000 - 1000);
  assert.throws(() => engine.aplicar(s, { tipo: 'hipotecar', casa: 1 }, ctx(0)), /construções/);
});

test('empresa: aluguel = dados × multiplicador × quantidade (regra opcional)', () => {
  const { s, ids } = novaPartida({ empresaPorQuantidade: true });
  s.props[5].dono = ids[0];
  s.props[12].dono = ids[0];
  assert.strictEqual(engine.calcularAluguel(s, 5, 7), 7 * 40 * 2);
});

test('hipoteca e resgate com juros', () => {
  const { s, ctx, p, ids } = novaPartida();
  s.props[1].dono = ids[0];
  engine.aplicar(s, { tipo: 'hipotecar', casa: 1 }, ctx(0));
  assert.strictEqual(p(0).saldo, 25300);
  engine.aplicar(s, { tipo: 'resgatar', casa: 1 }, ctx(0));
  assert.strictEqual(p(0).saldo, 25300 - 360);
});

test('aluguel com hotel', () => {
  const { s, ctx, p, ids } = novaPartida();
  s.props[39].dono = ids[1];
  s.props[39].casas = 5;
  p(0).posicao = 36;
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(0));
  assert.strictEqual(p(0).saldo, 25000 - 20000);
  assert.strictEqual(p(0).dividas.length, 0);
});

test('dívida maior que o saldo bloqueia encerrar vez; falência finaliza', () => {
  const { s, ctx, p, ids } = novaPartida();
  s.props[39].dono = ids[1];
  s.props[39].casas = 5;
  s.props[1].dono = ids[0];
  p(0).saldo = 5000;
  p(0).posicao = 36;
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(0));
  assert.strictEqual(p(0).saldo, 0);
  assert.strictEqual(p(0).dividas[0].valor, 15000);
  assert.strictEqual(p(1).saldo, 30000);
  assert.throws(() => engine.aplicar(s, { tipo: 'encerrarVez' }, ctx(0)), /dívidas/);
  engine.aplicar(s, { tipo: 'hipotecar', casa: 1 }, ctx(0)); // +300 vai direto para a dívida
  assert.strictEqual(p(0).dividas[0].valor, 14700);
  assert.strictEqual(p(1).saldo, 30300);
  engine.aplicar(s, { tipo: 'falencia' }, ctx(0));
  assert.strictEqual(s.props[1].dono, ids[1]);
  assert.strictEqual(s.fase, 'encerrada');
  assert.strictEqual(s.vencedor, ids[1]);
  // Pódio: vencedor em 1º, o falido por último
  assert.strictEqual(s.podio.lista[0].id, ids[1]);
  assert.strictEqual(s.podio.lista[0].lugar, 1);
  const ultimo = s.podio.lista[s.podio.lista.length - 1];
  assert.strictEqual(ultimo.id, ids[0]);
  assert.strictEqual(ultimo.falido, true);
  assert.ok(!('token' in s.podio.lista[0]));
});

test('pódio some ao iniciar a próxima partida e o banqueiro pode fechá-lo', () => {
  const { s, ctx } = novaPartida();
  engine.aplicar(s, { tipo: 'encerrarPartida' }, BANCO);
  assert.strictEqual(s.fase, 'encerrada');
  assert.ok(s.podio.lista.length >= 2);
  assert.throws(() => engine.aplicar(s, { tipo: 'fecharPodio' }, ctx(0)), /banqueiro/);
  engine.aplicar(s, { tipo: 'fecharPodio' }, BANCO);
  assert.strictEqual(s.podio, null);
});

test('pódio some de todas as telas quando alguém entra na próxima partida', () => {
  const s = engine.criarPartida(edicao, {});
  s.podio = { em: Date.now(), lista: [{ lugar: 1, id: 'x', nome: 'Antigo' }] }; // como o servidor deixa depois do fim
  engine.aplicar(s, { tipo: 'entrar', nome: 'Novo' }, {});
  assert.strictEqual(s.podio, null);
});

test('carta de sorte: receber de todos e voltar casas', () => {
  const { s, ctx, p } = novaPartida({}, 3);
  engine.aplicar(s, { tipo: 'dados', d1: 3, d2: 4 }, ctx(0)); // casa 7 sorte
  engine.aplicar(s, { tipo: 'sorte', efeito: 'receberDeTodos', valor: 500 }, ctx(0));
  assert.strictEqual(p(0).saldo, 26000);
  assert.strictEqual(p(1).saldo, 24500);
});

test('negociação entre jogadores', () => {
  const { s, ctx, p, ids } = novaPartida();
  s.props[1].dono = ids[0];
  engine.aplicar(s, { tipo: 'ofertar', casa: 1, para: ids[1], valor: 1000, modo: 'vender' }, ctx(0));
  const of = s.ofertas[0];
  engine.aplicar(s, { tipo: 'responderOferta', ofertaId: of.id, aceitar: true }, ctx(1));
  assert.strictEqual(s.props[1].dono, ids[1]);
  assert.strictEqual(p(0).saldo, 26000);
  assert.strictEqual(p(1).saldo, 24000);
});

test('consultor recomenda completar o grupo e respeita perfil', () => {
  const { s, ctx, ids } = novaPartida();
  s.props[1].dono = ids[0];
  s.props[6].dono = ids[0]; // falta só a casa 3 para fechar o rosa
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(0));
  const v = engine.visaoPublica(s);
  assert.strictEqual(v.recomendacao.acao, 'comprar');
  assert.ok(v.recomendacao.motivos.some((m) => m.includes('Completa o grupo')));
  assert.ok(!('token' in v.jogadores[0]));
});

test('estacionamento acumula impostos', () => {
  const { s, ctx, p } = novaPartida({ estacionamentoAcumula: true });
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 3 }, ctx(0)); // casa 4 imposto 2000
  assert.strictEqual(s.pote, 2000);
  assert.strictEqual(p(0).saldo, 23000);
});

test('negociação bloqueia grupo com construções e impede proposta duplicada', () => {
  const { s, ctx, ids } = novaPartida();
  s.props[1].dono = ids[0];
  s.props[3].dono = ids[0];
  s.props[6].dono = ids[0];
  engine.aplicar(s, { tipo: 'construir', casa: 1 }, ctx(0));
  assert.throws(
    () => engine.aplicar(s, { tipo: 'ofertar', casa: 3, para: ids[1], valor: 1000, modo: 'vender' }, ctx(0)),
    /construções/
  );
  engine.aplicar(s, { tipo: 'venderCasa', casa: 1 }, ctx(0));
  engine.aplicar(s, { tipo: 'ofertar', casa: 3, para: ids[1], valor: 1000, modo: 'vender' }, ctx(0));
  assert.throws(
    () => engine.aplicar(s, { tipo: 'ofertar', casa: 3, para: ids[1], valor: 1200, modo: 'vender' }, ctx(0)),
    /já existe uma proposta/i
  );
});

test('banqueiro pode resolver compra e sorte pendente pelo jogador da vez', () => {
  const { s, ctx, p, ids } = novaPartida();
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(0)); // casa 3
  assert.strictEqual(s.pendente.tipo, 'compra');
  engine.aplicar(s, { tipo: 'comprar' }, BANCO);
  assert.strictEqual(s.props[3].dono, ids[0]);
  engine.aplicar(s, { tipo: 'encerrarVez' }, BANCO);

  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 1 }, ctx(1)); // casa 2 sorte
  assert.strictEqual(s.pendente.tipo, 'sorte');
  engine.aplicar(s, { tipo: 'sorte', efeito: 'receber', valor: 1000, texto: 'Bônus' }, BANCO);
  assert.strictEqual(p(1).saldo, 26000);
  assert.strictEqual(s.pendente, null);
});

test('carta de sorte avancarPara paga salário ao passar pelo início', () => {
  const { s, ctx, p } = novaPartida();
  p(0).posicao = 34;
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 1 }, ctx(0)); // casa 36 sorte
  assert.strictEqual(s.pendente.tipo, 'sorte');
  engine.aplicar(s, { tipo: 'sorte', efeito: 'avancarPara', destino: 1, texto: 'Ir ao Leblon' }, ctx(0));
  assert.strictEqual(p(0).posicao, 1);
  assert.strictEqual(p(0).saldo, 25000 + 2000);
  assert.strictEqual(s.pendente.tipo, 'compra');
});

test('leilão atribui propriedade ao vencedor e desconta lance', () => {
  const { s, ctx, p, ids } = novaPartida({ leilao: true });
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(0)); // casa 3
  engine.aplicar(s, { tipo: 'recusar' }, ctx(0));
  assert.strictEqual(s.pendente.tipo, 'leilao');
  engine.aplicar(s, { tipo: 'leilao', vencedorId: ids[1], valor: 850 }, BANCO);
  assert.strictEqual(s.props[3].dono, ids[1]);
  assert.strictEqual(p(1).saldo, 25000 - 850);
  assert.strictEqual(s.pendente, null);
});

test('personagens caricatos: entrar com avatar e alternar com foto', () => {
  const s = engine.criarPartida(edicao);
  const v = engine.visaoPublica(s);
  assert.strictEqual(v.avatares.length, 6);
  for (const av of v.avatares) {
    assert.ok(av.historia && av.vestimenta && av.frase, `Avatar ${av.id} deve ter história, vestimenta e frase`);
  }
  const j = engine.aplicar(s, { tipo: 'entrar', nome: 'Carlos', avatar: 'policial', perfil: 'conservador' }, {});
  assert.strictEqual(s.jogadores[0].avatar, 'policial');
  assert.strictEqual(s.jogadores[0].perfil, 'conservador');
  assert.strictEqual(s.jogadores[0].perfilModo, 'manual');
  assert.strictEqual(s.jogadores[0].fotoV, 0);
  const ctx = { jogadorId: j.id };
  engine.aplicar(s, { tipo: 'foto' }, ctx);
  assert.strictEqual(s.jogadores[0].fotoV, 1);
  assert.strictEqual(s.jogadores[0].avatar, null);
  engine.aplicar(s, { tipo: 'avatar', avatar: 'medica' }, ctx);
  assert.strictEqual(s.jogadores[0].avatar, 'medica');
  assert.strictEqual(s.jogadores[0].fotoV, 0);
  assert.throws(() => engine.aplicar(s, { tipo: 'avatar', avatar: 'inexistente' }, ctx), /Personagem inválido/);
});

test('modo banqueiro é o padrão e só o banqueiro informa o movimento', () => {
  const s = engine.criarPartida(edicao);
  assert.strictEqual(s.regras.dados, 'banqueiro');
  const a = engine.aplicar(s, { tipo: 'entrar', nome: 'A' }, {});
  engine.aplicar(s, { tipo: 'entrar', nome: 'B' }, {});
  engine.aplicar(s, { tipo: 'iniciar' }, BANCO);
  const ctxA = { jogadorId: a.id };
  assert.throws(() => engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctxA), /banqueiro/);
  assert.throws(() => engine.aplicar(s, { tipo: 'dados', total: 3 }, ctxA), /banqueiro/);
  assert.throws(() => engine.aplicar(s, { tipo: 'dados', app: true }, ctxA), /banqueiro/);

  engine.aplicar(s, { tipo: 'dados', total: 3, dupla: false }, BANCO);
  assert.strictEqual(s.jogadores[0].posicao, 3);
  assert.strictEqual(s.turno.podeJogar, false);
  assert.strictEqual(s.turno.porTotal, true);
  // Jogador continua decidindo a compra no próprio celular
  engine.aplicar(s, { tipo: 'comprar' }, ctxA);
  assert.strictEqual(s.props[3].dono, a.id);
});

test('modo banqueiro: total + dupla (joga de novo, validações e empresas)', () => {
  const { s, p, ids } = novaPartida({ dados: 'banqueiro' });
  assert.throws(() => engine.aplicar(s, { tipo: 'dados', total: 7, dupla: true }, BANCO), /ímpar/);
  assert.throws(() => engine.aplicar(s, { tipo: 'dados', total: 12, dupla: false }, BANCO), /só sai com dupla/);
  assert.throws(() => engine.aplicar(s, { tipo: 'dados', total: 13 }, BANCO), /Total de casas/);

  engine.aplicar(s, { tipo: 'dados', total: 4, dupla: true }, BANCO); // casa 4 imposto
  assert.strictEqual(p(0).posicao, 4);
  assert.deepStrictEqual(s.turno.dados, [2, 2]);
  assert.strictEqual(s.turno.podeJogar, true);
  assert.strictEqual(p(0).duplas, 1);

  // Total sem dupla nunca vira dupla por acidente (ex.: 8 não pode virar 4+4)
  engine.aplicar(s, { tipo: 'dados', total: 8, dupla: false }, BANCO); // casa 12 empresa
  assert.notStrictEqual(s.turno.dados[0], s.turno.dados[1]);
  assert.strictEqual(s.turno.podeJogar, false);
  engine.aplicar(s, { tipo: 'recusar' }, BANCO);
  engine.aplicar(s, { tipo: 'encerrarVez' }, BANCO);

  // Aluguel de empresa usa o total informado
  s.props[5].dono = ids[0];
  engine.aplicar(s, { tipo: 'dados', total: 5, dupla: false }, BANCO); // J2: 0 -> 5
  assert.strictEqual(p(1).saldo, 25000 - 5 * 40);
});

test('modo banqueiro: preso sai com dupla informada pelo banqueiro', () => {
  const { s, p } = novaPartida({ dados: 'banqueiro' });
  p(0).preso = true;
  p(0).posicao = 10;
  engine.aplicar(s, { tipo: 'dados', total: 6, dupla: false }, BANCO);
  assert.strictEqual(p(0).preso, true);
  assert.strictEqual(p(0).tentativasPrisao, 1);
  engine.aplicar(s, { tipo: 'encerrarVez' }, BANCO);
  engine.aplicar(s, { tipo: 'dados', total: 3 }, BANCO);
  if (s.pendente) engine.aplicar(s, { tipo: 'recusar' }, BANCO);
  engine.aplicar(s, { tipo: 'encerrarVez' }, BANCO);
  engine.aplicar(s, { tipo: 'dados', total: 6, dupla: true }, BANCO);
  assert.strictEqual(p(0).preso, false);
  assert.strictEqual(p(0).posicao, 16);
  assert.strictEqual(s.turno.podeJogar, false); // sair da prisão com dupla não dá nova jogada
});

test('PIX autenticado com senha e selfie (sem vazar hash)', () => {
  const { s, ctx, p, ids } = novaPartida({ pixAuth: true });
  // Sem autenticação -> bloqueado
  assert.throws(
    () => engine.aplicar(s, { tipo: 'transferir', para: ids[1], valor: 500, motivo: 'Teste' }, ctx(0)),
    /Autentique o PIX/
  );
  // Tentar senha sem cadastrar
  assert.throws(
    () => engine.aplicar(s, { tipo: 'transferir', para: ids[1], valor: 500, authModo: 'senha', senhaPix: '1234' }, ctx(0)),
    /ainda não cadastrou/
  );
  // Cadastrar senha PIX
  engine.aplicar(s, { tipo: 'definirSenhaPix', senhaPix: '2468' }, ctx(0));
  const v = engine.visaoPublica(s);
  assert.strictEqual(v.jogadores[0].temSenhaPix, true);
  assert.strictEqual('senhaPixHash' in v.jogadores[0], false);
  // Senha errada -> bloqueado
  assert.throws(
    () => engine.aplicar(s, { tipo: 'transferir', para: ids[1], valor: 500, authModo: 'senha', senhaPix: '9999' }, ctx(0)),
    /Senha PIX incorreta/
  );
  // Senha correta -> sucesso
  const r1 = engine.aplicar(s, { tipo: 'transferir', para: ids[1], valor: 500, motivo: 'Acordo', authModo: 'senha', senhaPix: '2468' }, ctx(0));
  assert.ok(r1.pixId.startsWith('PIX-'));
  assert.strictEqual(p(0).saldo, 24500);
  assert.strictEqual(p(1).saldo, 25500);
  // Selfie sem foto -> bloqueado
  assert.throws(
    () => engine.aplicar(s, { tipo: 'transferir', para: 'banco', valor: 300, authModo: 'selfie', temSelfie: false }, ctx(0)),
    /Tire uma selfie/
  );
  // Selfie válida -> sucesso e gera comprovante no log
  const r2 = engine.aplicar(s, { tipo: 'transferir', para: 'banco', valor: 300, motivo: 'Taxa', authModo: 'selfie', temSelfie: true }, ctx(0));
  assert.strictEqual(p(0).saldo, 24200);
  assert.strictEqual(s.log[s.log.length - 1].comp, r2.pixId);
});

test('sair no lobby remove jogador; sair no jogo devolve propriedades ao Banco', () => {
  // No lobby
  const sLobby = engine.criarPartida(edicao);
  const jL = engine.aplicar(sLobby, { tipo: 'entrar', nome: 'Temp', cor: '#e53935' }, {});
  assert.strictEqual(sLobby.jogadores.length, 1);
  engine.aplicar(sLobby, { tipo: 'sair' }, { jogadorId: jL.id });
  assert.strictEqual(sLobby.jogadores.length, 0);

  // Em partida com 3 jogadores
  const { s, ctx, p, ids } = novaPartida({}, 3);
  s.props[1].dono = ids[0];
  s.props[1].casas = 2;
  s.props[3].dono = ids[0];
  s.props[3].hipotecada = true;
  s.props[5].dono = ids[0]; // empresa
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 5 }, ctx(0)); // casa 6 -> compra pendente
  assert.strictEqual(s.pendente.tipo, 'compra');

  const res = engine.aplicar(s, { tipo: 'sair' }, ctx(0));
  assert.strictEqual(res.devolvidas, 3);
  assert.strictEqual(p(0).falido, true);
  assert.strictEqual(p(0).saldo, 0);
  assert.strictEqual(s.props[1].dono, null);
  assert.strictEqual(s.props[1].casas, 0);
  assert.strictEqual(s.props[3].dono, null);
  assert.strictEqual(s.props[3].hipotecada, false);
  assert.strictEqual(s.props[5].dono, null);
  assert.strictEqual(s.pendente, null);
  assert.strictEqual(s.turno.jogadorId, ids[1]);

  // Outro jogador pode comprar a propriedade devolvida (casa 3)
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(1)); // casa 3
  assert.strictEqual(s.pendente.tipo, 'compra');
  engine.aplicar(s, { tipo: 'comprar' }, ctx(1));
  assert.strictEqual(s.props[3].dono, ids[1]);
});

test('banqueiro administra títulos do cofre e aprova construções', () => {
  const { s, ctx, p, ids } = novaPartida({ bancoAprovaConstrucao: true });
  // Banco entrega os 3 terrenos do grupo rosa para J1
  engine.aplicar(s, { tipo: 'atribuirPropriedade', casa: 1, jogadorId: ids[0], cobrar: true, valor: 600 }, BANCO);
  engine.aplicar(s, { tipo: 'atribuirPropriedade', casa: 3, jogadorId: ids[0], cobrar: false }, BANCO);
  engine.aplicar(s, { tipo: 'atribuirPropriedade', casa: 6, jogadorId: ids[0], cobrar: false }, BANCO);
  assert.strictEqual(s.props[1].dono, ids[0]);
  assert.strictEqual(s.props[3].dono, ids[0]);
  assert.strictEqual(p(0).saldo, 24400);

  // J1 solicita construção -> fica aguardando aprovação do Banco
  const req = engine.aplicar(s, { tipo: 'construir', casa: 1 }, ctx(0));
  assert.strictEqual(req.pendenteAprovacao, true);
  assert.strictEqual(s.props[1].casas, 0);
  assert.strictEqual(s.pedidosObra.length, 1);

  // Banqueiro libera a obra
  engine.aplicar(s, { tipo: 'aprovarConstrucao', pedidoId: req.pedidoId, aprovar: true }, BANCO);
  assert.strictEqual(s.props[1].casas, 1);
  assert.strictEqual(p(0).saldo, 24400 - 500);
  assert.strictEqual(s.pedidosObra.length, 0);

  // Banqueiro recolhe título de volta ao cofre
  engine.aplicar(s, { tipo: 'atribuirPropriedade', casa: 1, jogadorId: 'banco' }, BANCO);
  assert.strictEqual(s.props[1].dono, null);
  assert.strictEqual(s.props[1].casas, 0);
});

/* ---------------- Tabuleiro do Super Banco Imobiliário ---------------- */

test('Super: 40 casas, 22 imóveis em 8 grupos, 6 empresas e 6 Notícias', () => {
  const casas = superEd.casas;
  assert.strictEqual(casas.length, 40);
  assert.strictEqual(casas.filter((c) => c.tipo === 'propriedade').length, 22);
  assert.strictEqual(casas.filter((c) => c.tipo === 'empresa').length, 6);
  assert.strictEqual(casas.filter((c) => c.tipo === 'sorte').length, 6);
  assert.strictEqual(casas[10].tipo, 'prisao');
  assert.strictEqual(casas[30].tipo, 'vaParaPrisao');
  for (const c of casas.filter((x) => x.tipo === 'propriedade')) {
    assert.ok(superEd.grupos[c.grupo], `${c.nome} tem grupo válido`);
    assert.strictEqual(c.aluguel.length, 6, `${c.nome} tem 6 aluguéis`);
  }
  // Todas as cartas "Avance até" apontam para casas que existem
  const s = engine.criarPartida(superEd);
  for (const ct of superEd.cartasSorte.filter((x) => x.efeito === 'avancarPara')) {
    assert.ok(casas.some((c) => c.nome === ct.destinoNome), `destino ${ct.destinoNome} existe`);
  }
  assert.strictEqual(s.regras.empresaPorQuantidade, false);
});

test('Super: empresa cobra 500 × dados e carta Avance usa o nome da casa', () => {
  const s = engine.criarPartida(superEd, { dados: 'ambos' });
  const a = engine.aplicar(s, { tipo: 'entrar', nome: 'A' }, {}).id;
  const b = engine.aplicar(s, { tipo: 'entrar', nome: 'B' }, {}).id;
  engine.aplicar(s, { tipo: 'iniciar' }, BANCO);
  s.edicao = { ...s.edicao, cartasSorte: [] }; // carta física, escolhida no app
  const pa = () => s.jogadores.find((x) => x.id === a);
  const pb = () => s.jogadores.find((x) => x.id === b);

  // A cai em Ações do Banco (casa 3) e compra
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, { jogadorId: a });
  assert.strictEqual(s.edicao.casas[3].nome, 'Ações do Banco');
  engine.aplicar(s, { tipo: 'comprar' }, { jogadorId: a });
  assert.strictEqual(pa().saldo, 23000);
  s.props[8].dono = a; // segunda empresa não multiplica (regra padrão do Super)
  engine.aplicar(s, { tipo: 'encerrarVez' }, { jogadorId: a });

  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, { jogadorId: b });
  assert.strictEqual(pb().saldo, 25000 - 500 * 3);

  // Carta "Visita à Av. Niemeyer" leva até a casa pelo nome
  engine.aplicar(s, { tipo: 'encerrarVez' }, { jogadorId: b });
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, { jogadorId: a }); // 3 -> 6 Notícias
  assert.strictEqual(s.pendente.tipo, 'sorte');
  const carta = superEd.cartasSorte.find((c) => c.destinoNome === 'Av. Niemeyer');
  engine.aplicar(s, { ...carta, tipo: 'sorte', cartaTipo: carta.tipo }, { jogadorId: a });
  assert.strictEqual(pa().posicao, 39);
  // A carta tirada fica no inventário do jogador
  assert.strictEqual(pa().noticias.length, 1);
  assert.strictEqual(pa().noticias[0].titulo, carta.titulo);
  assert.throws(() => engine.aplicar(s, { tipo: 'sorte', efeito: 'avancarPara', destinoNome: 'Rua Inexistente' }, BANCO), /Nada a resolver|não existe/);
});

test('jogador troca o próprio nome (sem repetir o de outro)', () => {
  const s = engine.criarPartida(superEd, {});
  const { id: a } = engine.aplicar(s, { tipo: 'entrar', nome: 'Ana' }, {});
  engine.aplicar(s, { tipo: 'entrar', nome: 'Bia' }, {});
  engine.aplicar(s, { tipo: 'renomear', nome: '  Aninha  ' }, { jogadorId: a });
  assert.strictEqual(s.jogadores[0].nome, 'Aninha');
  assert.throws(() => engine.aplicar(s, { tipo: 'renomear', nome: 'bia' }, { jogadorId: a }), /Já existe/);
  assert.throws(() => engine.aplicar(s, { tipo: 'renomear', nome: '   ' }, { jogadorId: a }), /Digite/);
  assert.throws(() => engine.aplicar(s, { tipo: 'renomear', nome: 'X' }, {}), /.+/); // sem jogador identificado
  assert.strictEqual(s.jogadores[0].nome, 'Aninha');
});

test('carta de Revés aplicada pelo app vai para o inventário como revés', () => {
  const s = engine.criarPartida(superEd, { dados: 'ambos' });
  const { id: a } = engine.aplicar(s, { tipo: 'entrar', nome: 'Ana' }, {});
  engine.aplicar(s, { tipo: 'entrar', nome: 'Bia' }, {});
  engine.aplicar(s, { tipo: 'iniciar', sortear: false }, BANCO);
  s.edicao = { ...s.edicao, cartasSorte: [] }; // carta física, escolhida no app
  engine.aplicar(s, { tipo: 'dados', d1: 2, d2: 4 }, { jogadorId: a }); // 0 -> 6 Notícias
  assert.strictEqual(s.pendente.tipo, 'sorte');
  const reves = superEd.cartasSorte.find((c) => c.tipo === 'reves' && c.efeito === 'pagar');
  const antes = s.jogadores[0].saldo;
  engine.aplicar(s, { ...reves, tipo: 'sorte', cartaTipo: reves.tipo }, { jogadorId: a });
  assert.strictEqual(s.jogadores[0].saldo, antes - reves.valor);
  assert.strictEqual(s.jogadores[0].noticias[0].tipo, 'reves');
});

test('vistoria: banqueiro pede foto, jogador marca, todos aprovam e o tabuleiro é corrigido', () => {
  const { s, ctx, p, ids } = novaPartida();
  s.props[1].dono = ids[0];
  s.props[3].dono = ids[0];
  s.props[6].dono = ids[0];
  // Só o banqueiro pede, e só um jogador ativo pode fotografar
  assert.throws(() => engine.aplicar(s, { tipo: 'vistoriaPedir', jogadorId: ids[1] }, ctx(0)), /banqueiro/);
  engine.aplicar(s, { tipo: 'vistoriaPedir', jogadorId: ids[1] }, BANCO);
  assert.strictEqual(s.vistoria.fase, 'convite');
  assert.throws(() => engine.aplicar(s, { tipo: 'vistoriaPedir', jogadorId: ids[0] }, BANCO), /em andamento/);
  // Outro jogador não responde pelo fotógrafo
  assert.throws(() => engine.aplicar(s, { tipo: 'vistoriaResponder', aceitar: true }, ctx(0)), /Só J2/);
  engine.aplicar(s, { tipo: 'vistoriaResponder', aceitar: true }, ctx(1));
  assert.strictEqual(s.vistoria.fase, 'foto');
  assert.throws(() => engine.aplicar(s, { tipo: 'vistoriaFoto' }, ctx(1)), /foto/);
  const r = engine.aplicar(s, { tipo: 'vistoriaFoto', temFoto: true }, ctx(1));
  assert.strictEqual(r.fotoV, 1);
  assert.strictEqual(s.vistoria.fase, 'marcacao');
  // Nada mudou -> não envia
  assert.throws(() => engine.aplicar(s, { tipo: 'vistoriaPropor', posicoes: {}, construcoes: {} }, ctx(1)), /Nada a corrigir/);
  engine.aplicar(s, { tipo: 'vistoriaPropor', posicoes: { [ids[0]]: 7 }, construcoes: { 1: 2 } }, ctx(1));
  assert.strictEqual(s.vistoria.fase, 'votacao');
  assert.strictEqual(s.vistoria.proposta.mudancas.length, 2);
  assert.strictEqual(s.vistoria.votos[ids[1]], true); // quem marcou já aprova
  // Banqueiro não vota; J1 recusa -> volta para marcação
  assert.throws(() => engine.aplicar(s, { tipo: 'vistoriaVotar', aprovar: true }, BANCO), /cada jogador/);
  engine.aplicar(s, { tipo: 'vistoriaVotar', aprovar: false }, ctx(0));
  assert.strictEqual(s.vistoria.fase, 'marcacao');
  assert.strictEqual(p(0).posicao, 0);
  // Nova proposta, desta vez todos aprovam
  engine.aplicar(s, { tipo: 'vistoriaPropor', posicoes: { [ids[0]]: 7 }, construcoes: { 1: 2 } }, ctx(1));
  const saldo = p(0).saldo;
  engine.aplicar(s, { tipo: 'vistoriaVotar', aprovar: true }, ctx(0));
  assert.strictEqual(s.vistoria, null);
  assert.strictEqual(p(0).posicao, 7);
  assert.strictEqual(s.props[1].casas, 2);
  assert.strictEqual(p(0).saldo, saldo, 'correção não cobra nada');
  assert.ok(s.ultimaVistoria.mudancas.length === 2);
});

test('vistoria: recusar o convite encerra e o banqueiro pode cancelar', () => {
  const { s, ctx, ids } = novaPartida();
  engine.aplicar(s, { tipo: 'vistoriaPedir', jogadorId: ids[0] }, BANCO);
  engine.aplicar(s, { tipo: 'vistoriaResponder', aceitar: false }, ctx(0));
  assert.strictEqual(s.vistoria, null);
  engine.aplicar(s, { tipo: 'vistoriaPedir', jogadorId: ids[0] }, BANCO);
  engine.aplicar(s, { tipo: 'vistoriaCancelar' }, BANCO);
  assert.strictEqual(s.vistoria, null);
});

test('OCR: reconhece nomes de casas no texto lido, mesmo com acento e erro de 1 letra', () => {
  const ocr = require('../src/ocr');
  const casas = [{ nome: 'Leblon' }, { nome: 'Av. Brigadeiro Faria Lima' }, { nome: 'Av. Atlântica' }, { nome: 'Interlagos' }, { nome: 'Sorte ou Revés' }];
  const achadas = ocr.reconhecerCasas('AV. BRIGADEIRO FARIA LIMA  $1.000\nLEBL0N\nAV ATLANTICA\nSORTE OU REVES', casas).map((x) => x.nome);
  assert.ok(achadas.includes('Av. Brigadeiro Faria Lima'));
  assert.ok(achadas.includes('Av. Atlântica'));
  assert.ok(achadas.includes('Sorte ou Revés'));
  assert.ok(!achadas.includes('Interlagos'));
});
test('vistoria automática: o servidor propõe os peões achados na foto, ou encerra se tudo confere', () => {
  const { s, p, ids } = novaPartida();
  const SIS = { sistema: true };
  engine.aplicar(s, { tipo: 'vistoriaPedir', jogadorId: ids[0] }, BANCO);
  engine.aplicar(s, { tipo: 'vistoriaResponder', aceitar: true }, BANCO);
  engine.aplicar(s, { tipo: 'vistoriaFoto', temFoto: true }, BANCO);
  const v = s.vistoria;
  const det = (a, b) => ({ ok: true, deteccao: { ok: true, posicoes: { [ids[0]]: a, [ids[1]]: b } } });
  // Só o servidor pode mandar o resultado
  assert.throws(() => engine.aplicar(s, { tipo: 'vistoriaAuto', vistoriaId: v.id, fotoV: 1, ocr: det() }, BANCO), /interna/);
  // Foto antiga é ignorada
  assert.ok(engine.aplicar(s, { tipo: 'vistoriaAuto', vistoriaId: v.id, fotoV: 0, ocr: det() }, SIS).ignorada);
  // J1 achado em outra casa, J2 não achado -> proposta só com J1, todos votam (inclusive quem fotografou)
  engine.aplicar(s, { tipo: 'vistoriaAuto', vistoriaId: v.id, fotoV: 1, ocr: det({ casa: 9, conf: 0.9, achou: true }, { casa: 3, conf: 0.1, achou: false }) }, SIS);
  assert.strictEqual(s.vistoria.fase, 'votacao');
  assert.ok(s.vistoria.proposta.automatica);
  assert.strictEqual(s.vistoria.proposta.mudancas.length, 1);
  assert.deepStrictEqual(s.vistoria.votos, {});
  engine.aplicar(s, { tipo: 'vistoriaVotar', aprovar: true }, { jogadorId: ids[0] });
  assert.ok(s.vistoria, 'falta o voto de J2');
  engine.aplicar(s, { tipo: 'vistoriaVotar', aprovar: true }, { jogadorId: ids[1] });
  assert.strictEqual(s.vistoria, null);
  assert.strictEqual(p(0).posicao, 9);
  assert.strictEqual(p(1).posicao, 0);
  // Nova foto em que todos estão onde o app diz -> encerra sozinha
  engine.aplicar(s, { tipo: 'vistoriaPedir', jogadorId: ids[1] }, BANCO);
  engine.aplicar(s, { tipo: 'vistoriaResponder', aceitar: true }, BANCO);
  engine.aplicar(s, { tipo: 'vistoriaFoto', temFoto: true }, BANCO);
  const r = engine.aplicar(s, { tipo: 'vistoriaAuto', vistoriaId: s.vistoria.id, fotoV: 1, ocr: det({ casa: 9, achou: true }, { casa: 0, achou: true }) }, SIS);
  assert.ok(r.conferiu);
  assert.strictEqual(s.vistoria, null);
});

test('visão: acha o tabuleiro pelas âncoras (com leituras erradas) e o peão pela cor', () => {
  const visao = require('../src/visao');
  // Foto sintética 900x800: tabuleiro girado 20°, em escala 600 px, deslocado
  const W = 900, H = 800;
  const ang = (20 * Math.PI) / 180, esc = 600;
  const Hv = [esc * Math.cos(ang), -esc * Math.sin(ang), 150, esc * Math.sin(ang), esc * Math.cos(ang), 80, 0, 0, 1];
  // Âncoras: nomes de 10 casas + 3 leituras erradas (casa trocada)
  const ancoras = [1, 3, 6, 9, 11, 14, 19, 21, 26, 34].map((i) => ({ casa: i, b: visao.ancoraDaCasa(i), f: visao.aplicarH(Hv, ...visao.ancoraDaCasa(i)) }));
  for (const [i, falsa] of [[5, 30], [8, 22], [17, 2]]) ancoras.push({ casa: i, b: visao.ancoraDaCasa(i), f: visao.aplicarH(Hv, ...visao.ancoraDaCasa(falsa)) });
  const aj = visao.ransac(ancoras);
  assert.ok(aj, 'achou a homografia');
  assert.strictEqual(aj.inliers.length, 10);
  // Imagem bege com um peão vermelho na casa 23 e um azul na 37
  const data = new Uint8Array(W * H * 4);
  for (let k = 0; k < data.length; k += 4) { data[k] = 240; data[k + 1] = 235; data[k + 2] = 220; data[k + 3] = 255; }
  const pintar = (i, rgb) => {
    const [cx, cy] = visao.aplicarH(Hv, ...visao.pontoDaCasa(i, 0, 0.6));
    for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) {
      if (x * x + y * y > 64) continue;
      const o = ((Math.round(cy) + y) * W + Math.round(cx) + x) * 4;
      data[o] = rgb[0]; data[o + 1] = rgb[1]; data[o + 2] = rgb[2];
    }
  };
  pintar(23, [229, 57, 53]);
  pintar(37, [30, 136, 229]);
  const casas = Array.from({ length: 40 }, (_, i) => ({ nome: `C${i}`, tipo: i % 2 ? 'propriedade' : 'especial' }));
  const pos = visao.detectarPeoes({ width: W, height: H, data }, aj.H, [
    { id: 'a', nome: 'A', cor: '#e53935' }, { id: 'b', nome: 'B', cor: '#1e88e5' }, { id: 'c', nome: 'C', cor: '#43a047' },
  ], 40, casas);
  assert.deepStrictEqual([pos.a.casa, pos.a.achou], [23, true]);
  assert.deepStrictEqual([pos.b.casa, pos.b.achou], [37, true]);
  assert.strictEqual(pos.c.achou, false, 'peão verde não está na foto');
});

test('visão: girar a foto e voltar as coordenadas para a original', () => {
  const visao = require('../src/visao');
  const W = 5, H = 3;
  const data = new Uint8Array(W * H * 4).map((_, k) => k);
  for (const k of [1, 2, 3]) {
    const g = visao.girar({ width: W, height: H, data }, k);
    for (let yr = 0; yr < g.height; yr++) for (let xr = 0; xr < g.width; xr++) {
      const [x, y] = visao.paraOriginal(k, xr, yr, W, H);
      assert.strictEqual(g.data[(yr * g.width + xr) * 4], data[(y * W + x) * 4]);
    }
  }
});
test('tabuleiro novo: monta pela leitura das casas, usa cartas do inventário e cria as que faltam no padrão', () => {
  const leitor = require('../src/leitorTabuleiro');
  const ocr = require('../src/ocr');
  const modelo = superEd;
  const textos = {
    0: 'INÍCIO', 1: 'LEBLON\n$600', 2: 'NOTÍCIAS\n?', 3: 'AV. JASMIM\n$ 1.200', 4: 'RUA NOVA\n$1200', 5: 'AÇÕES DO PORTO\n$2000',
    10: 'PRISÃO', 20: 'FERIADO', 28: 'RECEITA FEDERAL\nPAGUE $2000', 30: 'VÁ PARA A PRISÃO', 38: 'RESTITUIÇÃO\n$1500',
  };
  const cores = { 1: '#d81b60', 3: '#1e88e5', 4: '#1e88e5', 39: '#0d47a1' };
  const leituras = Array.from({ length: 40 }, (_, i) => ({
    i,
    texto: textos[i] || (i === 39 ? 'AV. OURO\n$4000' : ''),
    faixa: cores[i] ? { cor: cores[i], hsv: require('../src/visao').hexParaHsv(cores[i]) } : null,
  }));
  const { edicao, resumo } = leitor.montarTabuleiro({
    leituras,
    catalogo: leitor.montarCatalogo([require('../edicoes/classico-provisorio.json'), superEd]),
    modelo,
    id: 'foto-teste',
    nome: 'Teste',
    parecido: ocr.parecido,
  });
  const c = edicao.casas;
  assert.strictEqual(c.length, 40);
  assert.strictEqual(c[0].tipo, 'inicio');
  assert.strictEqual(c[10].tipo, 'prisao');
  assert.strictEqual(c[30].tipo, 'vaParaPrisao');
  // Leblon existe no clássico com $600: usa a carta do inventário
  assert.strictEqual(resumo[1].origem, 'inventario');
  assert.strictEqual(c[1].nome, 'Leblon');
  // Casa sem carta conhecida: carta nova com aluguel proporcional ao preço lido
  assert.strictEqual(resumo[4].origem, 'nova');
  assert.strictEqual(c[4].nome, 'Rua Nova');
  assert.strictEqual(c[4].preco, 1200);
  assert.strictEqual(c[4].aluguel.length, 6);
  assert.ok(c[4].aluguel.every((v, k) => v > 0 && (k === 0 || v >= c[4].aluguel[k - 1])));
  assert.strictEqual(c[3].preco, 1200, '$ 1.200 vira 1200');
  // Mesma cor e perto: mesmo grupo; a mesma cor longe vira outro grupo
  assert.strictEqual(c[3].grupo, c[4].grupo);
  assert.notStrictEqual(c[39].grupo, c[3].grupo);
  assert.strictEqual(c[2].tipo, 'sorte');
  assert.strictEqual(c[5].tipo, 'empresa');
  assert.strictEqual(c[28].tipo, 'imposto');
  assert.strictEqual(c[28].valor, 2000);
  assert.strictEqual(c[38].tipo, 'lucro');
  assert.strictEqual(c[38].valor, 1500);
  assert.strictEqual(edicao.cartasSorte.length, superEd.cartasSorte.length, 'baralho do padrão em uso');
  // O tabuleiro montado é jogável
  const s = engine.criarPartida(edicao);
  assert.ok(Object.keys(s.props).length >= 5);
});

test('tabuleiro novo: cantos tocados em qualquer ordem (o 1º é o Início) viram a perspectiva certa', () => {
  const leitor = require('../src/leitorTabuleiro');
  const visao = require('../src/visao');
  // Foto de cabeça para baixo: Início (1,1) aparece no alto à esquerda
  const fotoDe = ([u, v]) => [800 - 600 * u, 700 - 600 * v];
  const cantos = [fotoDe([1, 1]), fotoDe([1, 0]), fotoDe([0, 1]), fotoDe([0, 0])];
  const H = leitor.homografiaDosCantos(cantos);
  for (const p of [[0.5, 0.5], [0.1, 0.9], [0.93, 0.2]]) {
    const [x, y] = visao.aplicarH(H, ...p);
    const [ex, ey] = fotoDe(p);
    assert.ok(Math.hypot(x - ex, y - ey) < 0.5, `ponto ${p}`);
  }
});

test('tabuleiro novo: tabuleiro com menos de 5 casas lidas pede outra foto', () => {
  const { s, ids } = novaPartida();
  s.fase = 'lobby';
  engine.aplicar(s, { tipo: 'tabNovoPedir', jogadorId: ids[0] }, BANCO);
  engine.aplicar(s, { tipo: 'tabNovoResponder', aceitar: true }, { jogadorId: ids[0] });
  engine.aplicar(s, { tipo: 'tabNovoFoto', temFoto: true }, { jogadorId: ids[0] });
  assert.throws(() => engine.aplicar(s, { tipo: 'tabNovoCantos', cantos: [[0, 0]] }, { jogadorId: ids[0] }), /4 cantos/);
  const r = engine.aplicar(s, { tipo: 'tabNovoCantos', cantos: [[0.9, 0.9], [0.1, 0.9], [0.1, 0.1], [0.9, 0.1]] }, { jogadorId: ids[0] });
  const resumo = Array.from({ length: 40 }, (_, i) => ({ i, conferir: i > 2, origem: 'nova' }));
  engine.aplicar(s, { tipo: 'tabNovoResultado', tabId: r.tabId, fotoV: r.fotoV, resumo, edicao: {} }, { sistema: true });
  assert.strictEqual(s.novoTabuleiro.fase, 'erro');
  // Remarcar os cantos na mesma foto
  engine.aplicar(s, { tipo: 'tabNovoFotoMesma' }, { jogadorId: ids[0] });
  assert.strictEqual(s.novoTabuleiro.fase, 'cantos');
});
test('Notícias: ao cair na casa o sistema sorteia a carta e aplica, sem repetir até o baralho acabar', () => {
  const { s, p, ids } = novaPartida({}, 2, { baralho: true });
  const nCartas = s.edicao.cartasSorte.length;
  const casaNoticia = s.edicao.casas.findIndex((c) => c.tipo === 'sorte');
  const vistas = [];
  for (let k = 0; k < nCartas; k++) {
    s.pendente = null;
    p(0).posicao = casaNoticia - 3 < 0 ? casaNoticia + 37 : casaNoticia - 3;
    p(0).preso = false;
    s.turno = { ...s.turno, jogadorId: ids[0], podeJogar: true };
    engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2, total: 3 }, BANCO);
    assert.ok(s.ultimaNoticia, 'carta sorteada');
    assert.notStrictEqual(s.pendente?.tipo, 'sorte', 'não fica esperando escolher a carta');
    vistas.push(s.ultimaNoticia.idx);
  }
  assert.strictEqual(new Set(vistas).size, nCartas, 'todas as cartas saem uma vez antes de repetir');
  assert.ok(p(0).noticias.length > 0);
  // A ordem do baralho não vai para os celulares
  assert.strictEqual(engine.visaoPublica(s).baralho, undefined);
});
test('reações: jogador reage na TV (com intervalo mínimo) e o banqueiro troca os dados no meio da partida', () => {
  const { s, ids } = novaPartida();
  const r = engine.aplicar(s, { tipo: 'reagir', reacao: 'palmas' }, { jogadorId: ids[0] });
  assert.ok(r.id > 0);
  assert.strictEqual(s.reacoes.at(-1).reacao, 'palmas');
  assert.throws(() => engine.aplicar(s, { tipo: 'reagir', reacao: 'vaia' }, { jogadorId: ids[0] }), /Calma/);
  engine.aplicar(s, { tipo: 'reagir', reacao: 'dinheiro' }, { jogadorId: ids[1] });
  assert.throws(() => engine.aplicar(s, { tipo: 'reagir', reacao: 'xingar' }, { jogadorId: ids[1] }), /inválida/);
  assert.throws(() => engine.aplicar(s, { tipo: 'modoDados', modo: 'app' }, { jogadorId: ids[0] }), /banqueiro/);
  engine.aplicar(s, { tipo: 'modoDados', modo: 'app' }, BANCO);
  assert.strictEqual(s.regras.dados, 'app');
  assert.throws(() => engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, { jogadorId: ids[0] }), /rolados pelo app/);
  const antes = s.seqDados || 0;
  const d = engine.aplicar(s, { tipo: 'dados', app: true }, { jogadorId: ids[0] });
  assert.ok(d.dados.every((n) => n >= 1 && n <= 6));
  assert.strictEqual(s.seqDados, antes + 1);
});
test('efeitos da TV: banqueiro desliga fotos e reações a qualquer momento', () => {
  const { s, ids } = novaPartida();
  assert.strictEqual(s.regras.fotosNaTv, true);
  assert.strictEqual(s.regras.reacoes, true);
  assert.throws(() => engine.aplicar(s, { tipo: 'efeitosTv', reacoes: false }, { jogadorId: ids[0] }), /banqueiro/);
  engine.aplicar(s, { tipo: 'efeitosTv', reacoes: false, fotosNaTv: false }, BANCO);
  assert.strictEqual(s.regras.reacoes, false);
  assert.strictEqual(s.regras.fotosNaTv, false);
  assert.throws(() => engine.aplicar(s, { tipo: 'reagir', reacao: 'palmas' }, { jogadorId: ids[0] }), /desligou as reações/);
  engine.aplicar(s, { tipo: 'efeitosTv', reacoes: true }, BANCO);
  assert.strictEqual(s.regras.fotosNaTv, false, 'só muda o que foi enviado');
  assert.ok(engine.aplicar(s, { tipo: 'reagir', reacao: 'palmas' }, { jogadorId: ids[0] }).id > 0);
});
test('editar tabuleiro mantém foto, cidade e descrição das casas', () => {
  const s = engine.criarPartida(tcheEd);
  const casas = s.edicao.casas.map((c, i) => (i === 1 ? { ...c, preco: 1100 } : c));
  engine.aplicar(s, { tipo: 'editarTabuleiro', casas }, BANCO);
  const c = s.edicao.casas[1];
  assert.strictEqual(c.preco, 1100);
  assert.strictEqual(c.imagem, '/img/casas/ponte-uruguaiana.jpg');
  assert.strictEqual(c.cidade, 'Uruguaiana');
  assert.ok(c.fotoCredito && c.descricao && c.icone);
});
test('livro-caixa: cada movimentação vira lançamento com saldo corrente', () => {
  const { s, ctx, p, ids } = novaPartida();
  assert.strictEqual(p(0).extrato.length, 1);
  assert.strictEqual(p(0).extrato[0].desc, 'Saldo inicial');
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(0)); // casa 3
  engine.aplicar(s, { tipo: 'comprar' }, BANCO);
  engine.aplicar(s, { tipo: 'encerrarVez' }, BANCO);
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(1)); // cai na casa 3 de Ana: aluguel
  for (const j of [p(0), p(1)]) {
    let saldo = 0;
    for (const l of j.extrato) { saldo += l.valor; assert.strictEqual(l.saldo, saldo); }
    assert.strictEqual(saldo, j.saldo, `saldo final de ${j.nome}`);
  }
  const compra = p(0).extrato.find((l) => l.valor === -edicao.casas[3].preco);
  assert.ok(compra, 'compra lançada');
  const aluguelPago = p(1).extrato.find((l) => l.valor < 0 && /aluguel/.test(l.desc));
  const aluguelRecebido = p(0).extrato.find((l) => l.valor > 0 && /aluguel/.test(l.desc));
  assert.ok(aluguelPago && aluguelRecebido);
  assert.strictEqual(aluguelPago.valor, -aluguelRecebido.valor);
  assert.strictEqual(aluguelRecebido.com, p(1).nome);
  // Ações sem dinheiro não criam lançamentos
  const n = p(0).extrato.length;
  engine.aplicar(s, { tipo: 'reagir', reacao: 'palmas' }, { jogadorId: ids[0] });
  assert.strictEqual(p(0).extrato.length, n);
});
test('livro-caixa: partida que já estava em andamento abre o extrato com o saldo anterior', () => {
  const { s, ctx, p } = novaPartida();
  for (const j of s.jogadores) delete j.extrato; // como num save antigo
  p(0).saldo = 18000;
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(0));
  engine.aplicar(s, { tipo: 'comprar' }, BANCO);
  const ext = p(0).extrato;
  assert.strictEqual(ext[0].desc, 'Saldo anterior (início do extrato)');
  assert.strictEqual(ext[0].saldo, 18000);
  assert.strictEqual(ext[ext.length - 1].saldo, p(0).saldo);
  assert.strictEqual(p(1).extrato, undefined); // quem não movimentou ainda não tem extrato
});
/* ------------------------------------------------------------------ */
/* Linha do tempo da jogada (TV encena em ordem; telas revelam depois) */
/* ------------------------------------------------------------------ */

const etapasDe = (s) => s.jogadas[s.jogadas.length - 1].etapas.map((e) => e.tipo);

test('jogada: dados → caminhada → casa, em ordem, e as telas só revelam no fim', () => {
  const { s, ctx } = novaPartida();
  const antes = Date.now();
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(0)); // para na Av. Presidente Vargas (à venda)
  const j = s.jogadas[s.jogadas.length - 1];
  assert.deepStrictEqual(etapasDe(s), ['dados', 'mover', 'parada']);
  assert.ok(j.segurar, 'dados seguram os celulares também');
  for (let k = 1; k < j.etapas.length; k++) {
    const ant = j.etapas[k - 1];
    assert.ok(j.etapas[k].ini >= ant.ini + ant.dur, 'cada passo começa depois que o anterior termina');
  }
  const mover = j.etapas[1];
  assert.deepStrictEqual([mover.de, mover.passos], [0, 3]);
  assert.ok(j.inicio >= antes);
  assert.strictEqual(s.revelar.tv, j.fim);
  assert.strictEqual(s.revelar.cel, j.fim);
  assert.ok(j.fim - j.inicio >= engine.TEMPOS.dados + engine.TEMPOS.parada);
});

test('jogada: aluguel vira dinheiro voando de quem paga para o dono, depois da casa', () => {
  const { s, ids, ctx } = novaPartida();
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(0));
  engine.aplicar(s, { tipo: 'comprar' }, ctx(0));
  assert.deepStrictEqual(etapasDe(s), ['compra', 'dinheiro']);
  const compra = s.jogadas[s.jogadas.length - 1];
  assert.strictEqual(compra.segurar, false, 'compra não segura os celulares');
  engine.aplicar(s, { tipo: 'encerrarVez' }, ctx(0));
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(1));
  assert.deepStrictEqual(etapasDe(s), ['dados', 'mover', 'parada', 'dinheiro']);
  const din = s.jogadas[s.jogadas.length - 1].etapas[3].lista[0];
  assert.deepStrictEqual([din.de, din.para], [ids[1], ids[0]]);
  assert.ok(din.valor > 0);
});

test('jogada: ação feita durante a animação começa depois da anterior (nada fora de ordem)', () => {
  const { s, ctx } = novaPartida();
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(0));
  const primeira = s.jogadas[s.jogadas.length - 1];
  engine.aplicar(s, { tipo: 'comprar' }, ctx(0));
  const segunda = s.jogadas[s.jogadas.length - 1];
  assert.ok(segunda.inicio >= primeira.fim);
  assert.strictEqual(s.revelar.tv, segunda.fim);
  assert.strictEqual(s.revelar.cel, primeira.fim, 'celulares esperam só os dados e a caminhada');
});

test('jogada: carta de Notícias aparece antes do efeito dela', () => {
  const { s, ctx } = novaPartida({}, 2, { baralho: true });
  s.edicao.cartasSorte = [{ titulo: 'Prêmio', texto: 'Receba 100', efeito: 'receber', valor: 100 }];
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 1 }, ctx(0)); // casa 2 = Notícias (dupla)
  assert.deepStrictEqual(etapasDe(s), ['dados', 'mover', 'noticia', 'dinheiro', 'dupla']);
});

test('jogada: com animações desligadas a TV mostra só dados, caminhada e casa', () => {
  const { s, ctx } = novaPartida({ animacoes: false });
  engine.aplicar(s, { tipo: 'dados', d1: 1, d2: 2 }, ctx(0));
  const n = s.jogadas.length;
  assert.deepStrictEqual(etapasDe(s), ['dados', 'mover', 'parada']);
  engine.aplicar(s, { tipo: 'comprar' }, ctx(0));
  assert.strictEqual(s.jogadas.length, n, 'compra sem animação não cria jogada');
});
