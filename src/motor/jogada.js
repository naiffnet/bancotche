'use strict';
/**
 * Linha do tempo de cada jogada: a ordem e a duração do que a TV encena.
 *
 * O motor resolve a ação inteira na hora (regras, dinheiro, Desfazer), mas cada acontecimento
 * visual fica anotado com efeito(). No fim da ação, esta lista vira "etapas" com horário de
 * início e duração: dados → caminhada → casa onde parou → ação da casa (carta, aluguel...).
 * As telas só mostram o estado novo (saldos, histórico, cartas, botões) quando a última etapa
 * termina: s.revelar.tv para a TV e s.revelar.cel para os celulares.
 * (Parte do motor de regras: veja src/engine.js.)
 */

/** Tempos de cada passo, em milissegundos. Ajuste aqui para deixar o jogo mais rápido ou mais lento. */
const TEMPOS = {
  dados: 4300, // dados 3D rolando (2,7 s) e depois parados mostrando o resultado
  dadosRola: 2700, // parte do tempo acima em que os dados ainda estão girando
  dadosTotal: 1800, // dados físicos (banqueiro informa o total): só a faixa "anda N casas"
  passoMin: 140, // caminhada: tempo mínimo por casa
  passoMax: 420, // caminhada: tempo máximo por casa
  passoTotal: 5200, // caminhada: tempo total desejado (dividido pelo número de casas)
  chegada: 900, // peão parado na casa de chegada antes do próximo passo
  parada: 4200, // foto ou cartão da casa em tela cheia
  noticia: 5500, // carta de Notícias virando e sendo lida
  dinheiro: 2400, // notas voando de um jogador para outro (ou banco/pote)
  compra: 2200, // carimbo VENDIDO na casa
  obra: 2000, // casinha ou hotel caindo no terreno
  hipoteca: 1800, // cadeado na casa
  leilao: 2400, // martelo do leilão
  prisao: 2400, // grades descendo
  soltura: 1800, // grades subindo
  falencia: 3200, // peão caindo do tabuleiro
  dupla: 1800, // faixa "DUPLA! Jogue de novo"
  folga: 300, // respiro entre um passo e o próximo
};

// Com as animações desligadas, a TV ainda mostra o essencial (dados, caminhada e a casa)
const ESSENCIAIS = new Set(['dados', 'mover', 'parada']);
// Casas sem foto em tela cheia (a carta ou a prisão já têm a própria animação)
const SEM_FOTO = ['sorte', 'prisao', 'inicio'];

const passoMs = (n) => Math.round(Math.max(TEMPOS.passoMin, Math.min(TEMPOS.passoMax, TEMPOS.passoTotal / n)));

function etapasDe(s, efeitos) {
  const etapas = [];
  const animacoes = s.regras.animacoes !== false;
  for (const e of efeitos) {
    if (!animacoes && !ESSENCIAIS.has(e.tipo)) continue;
    switch (e.tipo) {
      case 'dados':
        etapas.push({ ...e, dur: e.porTotal ? TEMPOS.dadosTotal : TEMPOS.dados });
        break;
      case 'mover': {
        const n = Math.abs(e.passos);
        if (!n) break;
        const pm = passoMs(n);
        etapas.push({ ...e, passoMs: pm, dur: n * pm + TEMPOS.chegada });
        break;
      }
      case 'parada': {
        const c = s.edicao.casas[e.casa];
        if (s.regras.fotosNaTv === false || !c || SEM_FOTO.includes(c.tipo)) break;
        etapas.push({ ...e, dur: TEMPOS.parada });
        break;
      }
      case 'dinheiro': {
        // Vários pagamentos do mesmo motivo (ex.: "pague a cada jogador") voam juntos
        const ult = etapas[etapas.length - 1];
        const item = { de: e.de, para: e.para, valor: e.valor, motivo: e.motivo || '' };
        if (ult && ult.tipo === 'dinheiro' && ult.lista[0].motivo === item.motivo && ult.lista.length < 12) ult.lista.push(item);
        else etapas.push({ tipo: 'dinheiro', lista: [item], dur: TEMPOS.dinheiro });
        break;
      }
      case 'prisao':
        etapas.push({ ...e, dur: e.entrou ? TEMPOS.prisao : TEMPOS.soltura });
        break;
      case 'noticia':
      case 'compra':
      case 'obra':
      case 'hipoteca':
      case 'leilao':
      case 'falencia':
      case 'dupla':
        etapas.push({ ...e, dur: TEMPOS[e.tipo] });
        break;
      default:
        break;
    }
  }
  return etapas;
}

/**
 * Transforma os efeitos da ação em uma jogada com horário. Se a TV ainda estiver encenando
 * a jogada anterior, esta começa logo depois (nada acontece fora de ordem).
 */
function montarJogada(s, efeitos) {
  if (!efeitos || !efeitos.length) return;
  const etapas = etapasDe(s, efeitos);
  if (!etapas.length) return;
  const agora = Date.now();
  const rev = s.revelar || {};
  const inicio = Math.max(agora, rev.tv || 0);
  let t = 0;
  for (const e of etapas) {
    e.ini = t;
    t += e.dur + TEMPOS.folga;
  }
  const fim = inicio + t;
  // Dados e caminhada seguram também os celulares (a TV mostra primeiro)
  const segurar = etapas.some((e) => e.tipo === 'dados' || e.tipo === 'mover');
  s.seqJogada = (s.seqJogada || 0) + 1;
  s.jogadas = [...(s.jogadas || []), { id: s.seqJogada, inicio, fim, segurar, etapas }].slice(-4);
  s.revelar = { tv: fim, cel: segurar ? fim : rev.cel || 0 };
}

module.exports = { TEMPOS, montarJogada, etapasDe };
