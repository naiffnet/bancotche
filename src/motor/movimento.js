'use strict';
/**
 * Movimento no tabuleiro, prisão, efeito da casa, controle de vez, fim de jogo e cartas de Notícias.
 * (Parte do motor de regras: veja src/engine.js.)
 */
const crypto = require('crypto');
const { erro } = require('./constantes');
const { N, calcularAluguel, casa, creditar, destinoBancoOuPote, efeito, fmt, inteiro, jogador, log, novoTurno, pagar, patrimonio, vivos } = require('./nucleo');

/* ------------------------------------------------------------------ */
/* Movimento                                                           */
/* ------------------------------------------------------------------ */

function indicePrisao(s) {
  const i = s.edicao.casas.findIndex((c) => c.tipo === 'prisao');
  return i < 0 ? 0 : i;
}

function andar(s, p, passos) {
  const de = p.posicao;
  const total = N(s);
  // A TV anda com o peão casa por casa, contando 1, 2, 3... (pode haver mais de um movimento por jogada)
  s.seqMov = (s.seqMov || 0) + 1;
  s.movimentos = [...(s.movimentos || []), { id: s.seqMov, jogadorId: p.id, de, passos, em: Date.now() }].slice(-6);
  efeito(s, 'mover', { jogadorId: p.id, de, passos });
  if (passos >= 0) {
    const para = (de + passos) % total;
    const passouInicio = de + passos >= total;
    p.posicao = para;
    log(s, `${p.nome} avançou ${passos} casa(s): ${casa(s, de).nome} → ${casa(s, para).nome}.`, 'movimento', [p.id]);
    if (passouInicio) {
      const dobro = s.regras.salarioDobro && para === 0;
      creditar(s, p, s.regras.salario * (dobro ? 2 : 1), dobro ? 'salário em dobro (parou no Início)' : 'salário ao passar pelo Início');
    }
  } else {
    const para = (((de + passos) % total) + total) % total;
    p.posicao = para;
    log(s, `${p.nome} voltou ${-passos} casa(s): ${casa(s, de).nome} → ${casa(s, para).nome}.`, 'movimento', [p.id]);
  }
  aoParar(s, p);
}

function irPara(s, p, destino) {
  const passos = (destino - p.posicao + N(s)) % N(s);
  andar(s, p, passos);
}

function prender(s, p, motivo) {
  p.posicao = indicePrisao(s);
  efeito(s, 'prisao', { jogadorId: p.id, entrou: true, casa: p.posicao, motivo });
  p.preso = true;
  p.tentativasPrisao = 0;
  p.duplas = 0;
  if (s.turno.jogadorId === p.id) s.turno.podeJogar = false;
  log(s, `${p.nome} foi para a Prisão (${motivo}).`, 'alerta', [p.id]);
}

function sairDaPrisao(s, p, motivo) {
  p.preso = false;
  p.tentativasPrisao = 0;
  efeito(s, 'prisao', { jogadorId: p.id, entrou: false, casa: p.posicao, motivo });
  log(s, `${p.nome} saiu da Prisão (${motivo}).`, 'info', [p.id]);
}

function aoParar(s, p) {
  const i = p.posicao;
  const c = casa(s, i);
  // A TV mostra a casa (foto, cidade, dono) quando o seqParada muda
  s.seqParada = (s.seqParada || 0) + 1;
  s.ultimaParada = { id: s.seqParada, jogadorId: p.id, casa: i, em: Date.now() };
  efeito(s, 'parada', { jogadorId: p.id, casa: i });
  switch (c.tipo) {
    case 'propriedade':
    case 'empresa': {
      const pr = s.props[i];
      if (!pr.dono) {
        s.pendente = { tipo: 'compra', jogadorId: p.id, casa: i };
        log(s, `${c.nome} está à venda por ${fmt(c.preco)}.`, 'info', [p.id]);
      } else if (pr.dono === p.id) {
        log(s, `${p.nome} parou na própria ${c.nome}.`, 'info', [p.id]);
      } else if (pr.hipotecada) {
        log(s, `${c.nome} está hipotecada: sem aluguel.`, 'info', [p.id]);
      } else {
        const dono = jogador(s, pr.dono);
        if (dono.preso && !s.regras.aluguelPreso) {
          log(s, `${dono.nome} está preso: não cobra aluguel de ${c.nome}.`, 'info', [p.id, dono.id]);
          break;
        }
        const total = s.turno.dados ? s.turno.dados[0] + s.turno.dados[1] : 0;
        const valor = calcularAluguel(s, i, total);
        pagar(s, p, dono.id, valor, `aluguel de ${c.nome}`);
      }
      break;
    }
    case 'imposto':
      pagar(s, p, destinoBancoOuPote(s), c.valor || 0, c.nome);
      break;
    case 'lucro':
      creditar(s, p, c.valor || 0, c.nome);
      break;
    case 'sorte': {
      const sorteada = sortearCarta(s);
      if (!sorteada) {
        // Baralho vazio: tira a carta física e informa no app
        s.pendente = { tipo: 'sorte', jogadorId: p.id, casa: i };
        log(s, `${p.nome} caiu em ${c.nome}: tire uma carta.`, 'info', [p.id]);
        break;
      }
      const { idx, carta } = sorteada;
      s.seqNoticia = (s.seqNoticia || 0) + 1;
      s.ultimaNoticia = { id: s.seqNoticia, jogadorId: p.id, casa: i, idx, carta, rodada: s.rodada, em: Date.now() };
      log(s, `📰 ${p.nome} caiu em ${c.nome} e o sistema sorteou uma carta: ${carta.titulo || 'Notícia'}.`, 'sorte', [p.id]);
      aplicarCarta(s, p, { ...carta, cartaTipo: carta.tipo });
      break;
    }
    case 'vaParaPrisao':
      prender(s, p, c.nome);
      break;
    case 'livre':
      if (s.regras.estacionamentoAcumula && s.pote > 0) {
        const v = s.pote;
        s.pote = 0;
        creditar(s, p, v, 'prêmio acumulado da Parada Livre', 'pote');
      }
      break;
    case 'prisao':
      if (!p.preso) log(s, `${p.nome} está só visitando a Prisão.`, 'info', [p.id]);
      break;
    default:
      break;
  }
}

/* ------------------------------------------------------------------ */
/* Controle de vez                                                     */
/* ------------------------------------------------------------------ */

function proximaVez(s) {
  if (s.fase !== 'jogando') return;
  const lista = s.jogadores;
  let idx = lista.findIndex((p) => p.id === s.turno.jogadorId);
  for (let k = 0; k < lista.length; k++) {
    const antes = idx;
    idx = (idx + 1) % lista.length;
    if (idx <= antes) s.rodada += 1;
    if (!lista[idx].falido) break;
  }
  s.pendente = null;
  s.turno = novoTurno(lista[idx].id);
  if (s.regras.fimDeJogo === 'rodadas' && s.rodada > s.regras.limiteRodadas) {
    encerrar(s, 'limite de rodadas atingido');
    return;
  }
  log(s, `Vez de ${lista[idx].nome}.`, 'vez', [lista[idx].id]);
}

function encerrar(s, motivo) {
  const ranking = vivos(s).sort((a, b) => patrimonio(s, b) - patrimonio(s, a));
  s.fase = 'encerrada';
  s.vencedor = ranking[0]?.id || null;
  // Classificação final (o servidor apaga a partida logo depois; só o pódio fica para a TV)
  const falidos = s.jogadores.filter((p) => p.falido).sort((a, b) => patrimonio(s, b) - patrimonio(s, a));
  s.podio = {
    em: Date.now(),
    motivo,
    rodada: s.rodada,
    lista: [...ranking, ...falidos].map((p, k) => ({
      lugar: k + 1,
      id: p.id,
      nome: p.nome,
      cor: p.cor,
      avatar: p.avatar || null,
      fotoV: p.fotoV || 0,
      patrimonio: patrimonio(s, p),
      saldo: p.saldo,
      bens: Object.values(s.props).filter((pr) => pr.dono === p.id).length,
      falido: Boolean(p.falido),
    })),
  };
  log(s, `Fim de jogo (${motivo}). Vencedor: ${ranking[0]?.nome || '—'}!`, 'fim', ranking[0] ? [ranking[0].id] : []);
}

function verificarFim(s) {
  if (s.fase === 'jogando' && vivos(s).length <= 1) encerrar(s, 'só restou um jogador');
}

/* ------------------------------------------------------------------ */
/* Ações                                                               */
/* ------------------------------------------------------------------ */

/**
 * Sorteia a próxima carta do baralho embaralhado (sem repetir até acabar; aí embaralha de novo).
 * A ordem fica escondida no servidor (não vai para os celulares).
 */
function sortearCarta(s) {
  const cartas = s.edicao.cartasSorte || [];
  if (!cartas.length) return null;
  if (!Array.isArray(s.baralho) || !s.baralho.length || s.baralho.some((k) => !Number.isInteger(k) || k >= cartas.length)) {
    s.baralho = cartas.map((_, k) => k);
    for (let k = s.baralho.length - 1; k > 0; k--) {
      const j = crypto.randomInt(0, k + 1);
      [s.baralho[k], s.baralho[j]] = [s.baralho[j], s.baralho[k]];
    }
  }
  const idx = s.baralho.pop();
  return { idx, carta: JSON.parse(JSON.stringify(cartas[idx])) };
}

/** Aplica o efeito de uma carta (sorteada pelo sistema ou informada no app). */
function aplicarCarta(s, p, a) {
  {
    const texto = a.texto ? `“${String(a.texto).slice(0, 120)}”` : `carta de ${s.edicao.nomeCartas || 'Notícias'}`;
    log(s, `${p.nome} tirou: ${texto}.`, 'sorte', [p.id]);
    const valor = a.valor != null && a.valor !== '' ? inteiro(a.valor, 0, 1e7, 'Valor') : 0;
    // A TV mostra a carta virando antes do efeito dela (dinheiro, caminhada, prisão...)
    efeito(s, 'noticia', {
      jogadorId: p.id,
      carta: {
        titulo: String(a.titulo || '').slice(0, 60),
        texto: String(a.texto || '').slice(0, 160),
        tipo: a.cartaTipo === 'reves' ? 'reves' : a.cartaTipo === 'sorte' ? 'sorte' : '',
        efeito: String(a.efeito || ''),
        valor,
        passos: a.passos != null ? Number(a.passos) || 0 : undefined,
        destinoNome: a.destinoNome ? String(a.destinoNome).slice(0, 60) : undefined,
      },
    });
    // Guarda no inventário do jogador as cartas que ele tirou (as 30 mais recentes)
    if (!Array.isArray(p.noticias)) p.noticias = [];
    p.noticias.push({
      titulo: String(a.titulo || '').slice(0, 60),
      texto: String(a.texto || '').slice(0, 160),
      tipo: a.cartaTipo === 'reves' ? 'reves' : a.cartaTipo === 'sorte' ? 'sorte' : '',
      efeito: String(a.efeito || ''),
      valor,
      rodada: s.rodada,
    });
    if (p.noticias.length > 30) p.noticias.splice(0, p.noticias.length - 30);
    switch (a.efeito) {
      case 'receber':
        creditar(s, p, valor, texto);
        break;
      case 'pagar':
        pagar(s, p, destinoBancoOuPote(s), valor, texto);
        break;
      case 'receberDeTodos':
        for (const o of vivos(s)) if (o.id !== p.id) pagar(s, o, p.id, valor, texto);
        break;
      case 'pagarATodos':
        for (const o of vivos(s)) if (o.id !== p.id) pagar(s, p, o.id, valor, texto);
        break;
      case 'irInicio':
        irPara(s, p, 0);
        break;
      case 'irPrisao':
        prender(s, p, `carta de ${s.edicao.nomeCartas || 'Notícias'}`);
        break;
      case 'cartaSaida':
        p.cartasSaida += 1;
        log(s, `${p.nome} guardou uma carta de Saída Livre da Prisão.`, 'info', [p.id]);
        break;
      case 'avancarPara': {
        // Cartas da edição apontam a casa pelo nome (continua certo se o tabuleiro for editado)
        let destino;
        if (a.destinoNome) {
          const alvo = String(a.destinoNome).toLowerCase();
          destino = s.edicao.casas.findIndex((c) => c.nome.toLowerCase() === alvo);
          if (destino < 0) throw erro(`A casa "${a.destinoNome}" não existe neste tabuleiro.`);
        } else {
          destino = inteiro(a.destino, 0, N(s) - 1, 'Destino');
        }
        irPara(s, p, destino);
        break;
      }
      case 'andar': {
        const passos = inteiro(a.passos, -12, 12, 'Casas');
        andar(s, p, passos);
        break;
      }
      case 'nada':
        break;
      default:
        throw erro('Efeito de carta inválido.');
    }
  }
}

module.exports = { indicePrisao, andar, irPara, prender, sairDaPrisao, aoParar, proximaVez, encerrar, verificarFim, sortearCarta, aplicarCarta };
