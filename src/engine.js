'use strict';
/**
 * Motor de regras do Banco Tchê digital.
 * Funções puras sobre um objeto de estado serializável (JSON).
 * Toda ação lança erro "público" (mensagem para o usuário) quando inválida.
 */
const crypto = require('crypto');
const consultor = require('./consultor');

const REGRAS_PADRAO = {
  saldoInicial: 25000,
  salario: 2000,
  fianca: 500,
  jurosHipoteca: 20, // % cobrado ao resgatar
  leilao: false, // propriedade recusada vai a leilão
  estacionamentoAcumula: false, // impostos/multas acumulam na Parada Livre
  salarioDobro: false, // parar exatamente no Início paga salário em dobro
  aluguelPreso: true, // dono preso continua recebendo aluguel
  construcaoUniforme: true,
  bancoAprovaConstrucao: false, // se true, jogador solicita e o Banqueiro libera a obra
  monopolioDobraAluguel: true, // grupo completo sem casas = aluguel em dobro
  empresaPorQuantidade: false, // true: aluguel da empresa × nº de empresas do dono
  fimDeJogo: 'falencia', // 'falencia' | 'rodadas'
  limiteRodadas: 30,
  consultor: true,
  pixAuth: true, // exige senha PIX ou selfie nas transferências
  dados: 'banqueiro', // 'banqueiro' | 'digitados' | 'app' | 'ambos'
  fotosNaTv: true, // TV mostra a foto/cartão da casa em que o jogador parou
  reacoes: true, // jogadores podem mandar reações (emojis) para a TV
};
const MODOS_DADOS = ['banqueiro', 'digitados', 'app', 'ambos'];
const REACOES = ['palmas', 'vaia', 'raiva', 'dinheiro', 'risada', 'susto', 'festa', 'coracao'];

const CORES = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#00acc1', '#ec407a'];
const AVATARES = [
  {
    id: 'policial',
    nome: 'Delegado Marcos',
    profissao: 'Policial',
    personalidade: 'Estrategista',
    perfil: 'conservador',
    img: '/avatares/policial.jpg',
    vestimenta: 'Quepe azul-marinho com distintivo dourado, farda impecável e bigode clássico de respeito.',
    historia: 'Passou 20 anos patrulhando as avenidas da cidade e conhece cada esquina do tabuleiro. Agora decidiu investir nas ruas que sempre protegeu — sem nunca deixar o caixa descoberto.',
    frase: '“Ordem nas contas e olho vivo nos adversários!”',
  },
  {
    id: 'medica',
    nome: 'Dra. Helena',
    profissao: 'Médica',
    personalidade: 'Calculista',
    perfil: 'equilibrado',
    img: '/avatares/medica.jpg',
    vestimenta: 'Jaleco branco bem passado, estetoscópio no pescoço, óculos redondos e cabelo preso em coque.',
    historia: 'Acostumada a tomar decisões precisas sob pressão em plantões difíceis, trata suas finanças como um diagnóstico: só compra quando o risco está sob controle.',
    frase: '“Calma, precisão e um bolso sempre saudável.”',
  },
  {
    id: 'chef',
    nome: 'Chef Bento',
    profissao: 'Chef',
    personalidade: 'Ousado',
    perfil: 'agressivo',
    img: '/avatares/chef.jpg',
    vestimenta: 'Chapéu alto branco (toque), dólmã de cozinha impecável, lenço vermelho no pescoço e barba cheia.',
    historia: 'Começou com um pequeno bistrô e sonha em montar uma rede de restaurantes nos bairros mais caros do tabuleiro. Adora arriscar alto para fechar um grande negócio.',
    frase: '“Quem não arrisca o tempero não constrói um império!”',
  },
  {
    id: 'engenheira',
    nome: 'Eng. Sofia',
    profissao: 'Engenheira',
    personalidade: 'Construtora',
    perfil: 'agressivo',
    img: '/avatares/engenheira.jpg',
    vestimenta: 'Capacete amarelo de obra, colete refletivo laranja sobre camisa casual e sorriso determinado.',
    historia: 'Formada com louvor em Engenharia Civil, enxerga terreno vazio como desperdício. Seu objetivo é completar grupos de cor rápido e erguer hotéis antes de todo mundo.',
    frase: '“Terreno parado não rende — bora subir hotel!”',
  },
  {
    id: 'empresario',
    nome: 'Eduardo',
    profissao: 'Empresário',
    personalidade: 'Negociador',
    perfil: 'conservador',
    img: '/avatares/empresario.jpg',
    vestimenta: 'Terno escuro sob medida, camisa branca, gravata dourada e óculos estilosos.',
    historia: 'Fez fortuna negociando imóveis no momento certo. Nunca entra em leilão por impulso, mas quando fecha uma troca, sempre sai levando vantagem.',
    frase: '“Tudo tem um preço — basta saber negociar.”',
  },
  {
    id: 'piloto',
    nome: 'Cmte. Camila',
    profissao: 'Piloto',
    personalidade: 'Aventureira',
    perfil: 'equilibrado',
    img: '/avatares/piloto.jpg',
    vestimenta: 'Quepe de comandante com asas douradas, óculos aviador na aba e uniforme branco com divisas.',
    historia: 'Já cruzou os céus do mundo inteiro e adora dar voltas rápidas no tabuleiro. Tem um carinho especial por empresas de transporte e sabe a hora certa de acelerar.',
    frase: '“Aperte o cinto que a próxima volta é minha!”',
  },
];
const TIPOS = ['inicio', 'propriedade', 'empresa', 'sorte', 'imposto', 'lucro', 'prisao', 'vaParaPrisao', 'livre'];
const MAX_LOG = 400;

function erro(msg) {
  const e = new Error(msg);
  e.publico = true;
  return e;
}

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

function creditar(s, p, valor, motivo) {
  if (valor <= 0) return;
  p.saldo += valor;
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
    lancar(s, p, -v, `quitação de dívida (${d.motivo || 'dívida'})`, nomeDe(s, d.para));
    receber(s, d.para, v, `quitação de dívida de ${p.nome}`, p.id);
    log(s, `${p.nome} quitou ${fmt(v)} da dívida com ${nomeDe(s, d.para)}.`, 'pagamento', [p.id, d.para]);
    if (d.valor <= 0) p.dividas.shift();
  }
}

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
  p.preso = true;
  p.tentativasPrisao = 0;
  p.duplas = 0;
  if (s.turno.jogadorId === p.id) s.turno.podeJogar = false;
  log(s, `${p.nome} foi para a Prisão (${motivo}).`, 'alerta', [p.id]);
}

function sairDaPrisao(s, p, motivo) {
  p.preso = false;
  p.tentativasPrisao = 0;
  log(s, `${p.nome} saiu da Prisão (${motivo}).`, 'info', [p.id]);
}

function aoParar(s, p) {
  const i = p.posicao;
  const c = casa(s, i);
  // A TV mostra a casa (foto, cidade, dono) quando o seqParada muda
  s.seqParada = (s.seqParada || 0) + 1;
  s.ultimaParada = { id: s.seqParada, jogadorId: p.id, casa: i, em: Date.now() };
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
        creditar(s, p, v, 'prêmio acumulado da Parada Livre');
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

const ACOES = {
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
    const nomes = { fotosNaTv: 'fotos das casas na TV', reacoes: 'reações dos jogadores' };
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
    if (s.turno.podeJogar) log(s, `${p.nome} tirou dupla e joga de novo.`, 'info', [p.id]);
    return { dados: [d1, d2] };
  },

  comprar(s, a, ctx) {
    const p = exigeVez(s, ctx);
    const pend = exigePendente(s, 'compra', p);
    const c = casa(s, pend.casa);
    if (p.saldo < c.preco) throw erro(`Saldo insuficiente (${fmt(p.saldo)}) para comprar ${c.nome} (${fmt(c.preco)}).`);
    p.saldo -= c.preco;
    lancar(s, p, -c.preco, `compra de ${c.nome}`, 'Banco');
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
    ACOES.construir(s, { casa: ped.casa, jogadorId: p.id }, { isBanco: true });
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
    }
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
    pr.hipotecada = false;
    log(s, `${p.nome} resgatou a hipoteca de ${c.nome} por ${fmt(custo)}.`, 'pagamento', [p.id]);
  },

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
    lancar(s, comprador, -o.valor, `compra de ${c.nome} (negociação)`, vendedor.nome);
    lancar(s, vendedor, o.valor, `venda de ${c.nome} (negociação)`, comprador.nome);
    quitarDividas(s, vendedor);
    pr.dono = comprador.id;
    log(s, `${comprador.nome} comprou ${c.nome} de ${vendedor.nome} por ${fmt(o.valor)}.`, 'negocio', [comprador.id, vendedor.id]);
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

function aplicar(s, acao, ctx) {
  const fn = ACOES[acao && acao.tipo];
  if (!fn) throw erro('Ação desconhecida.');
  const antes = new Map(s.jogadores.map((p) => [p.id, p.saldo]));
  const seqAntes = s.seq;
  s._lanc = [];
  try {
    const r = fn(s, acao, ctx || {}) || {};
    fecharLancamentos(s, antes, seqAntes, acao.tipo);
    return r;
  } finally {
    delete s._lanc;
    delete s._extratoNovo;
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
