'use strict';
/**
 * Constantes do jogo (regras padrão, cores, avatares) e erro público.
 * (Parte do motor de regras: veja src/engine.js.)
 */
const consultor = require('../consultor');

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
  animacoes: true, // TV anima as ações (aluguel, compra, obra, prisão...); desligado: só dados, caminhada e casa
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

module.exports = { REGRAS_PADRAO, MODOS_DADOS, REACOES, CORES, AVATARES, TIPOS, MAX_LOG, erro };
