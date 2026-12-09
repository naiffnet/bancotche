'use strict';
/**
 * Consultor inteligente: recomenda comprar ou não uma propriedade
 * conforme o perfil do jogador (manual ou detectado pelo comportamento).
 */

const PERFIS = {
  conservador: { nome: 'Conservador', reserva: 0.35, limiar: 2 },
  equilibrado: { nome: 'Equilibrado', reserva: 0.2, limiar: 0 },
  agressivo: { nome: 'Agressivo', reserva: 0.08, limiar: -2 },
};

const fmt = (v) => '$ ' + Math.round(v).toLocaleString('pt-BR');

/** Detecta o perfil pelo histórico de decisões de compra. */
function detectarPerfil(p) {
  const st = p.stats || {};
  if (!st.ofertas || st.ofertas < 3) return 'equilibrado';
  const taxa = st.compras / st.ofertas;
  const reservaMedia = st.somaReserva / st.ofertas;
  if (taxa >= 0.75 && reservaMedia < 0.6) return 'agressivo';
  if (taxa <= 0.4 || reservaMedia > 0.85) return 'conservador';
  return 'equilibrado';
}

function perfilDe(p) {
  return p.perfilModo === 'manual' && PERFIS[p.perfil] ? p.perfil : detectarPerfil(p);
}

function recomendar(s, p, i, h) {
  const c = h.casa(s, i);
  const perfil = perfilDe(p);
  const cfg = PERFIS[perfil];
  const motivos = [];
  let pontos = 0;
  const saldoApos = p.saldo - c.preco;
  const reservaMin = Math.round(cfg.reserva * s.regras.saldoInicial);

  if (saldoApos < 0) {
    return { acao: 'nao', perfil, pontos: -99, motivos: [`Saldo insuficiente: faltam ${fmt(-saldoApos)}.`] };
  }

  if (c.tipo === 'propriedade') {
    const grupo = h.indicesDoGrupo(s, c.grupo);
    const meus = grupo.filter((g) => s.props[g].dono === p.id).length;
    const donosOutros = {};
    for (const g of grupo) {
      const d = s.props[g].dono;
      if (d && d !== p.id) donosOutros[d] = (donosOutros[d] || 0) + 1;
    }
    const outros = Object.values(donosOutros).reduce((a, b) => a + b, 0);
    if (meus + 1 === grupo.length) {
      pontos += 5;
      motivos.push('Completa o grupo de cor: libera construir casas e dobra o aluguel.');
    } else if (meus > 0 && outros === 0) {
      pontos += 2;
      motivos.push(`Você já tem ${meus} de ${grupo.length} do grupo.`);
    }
    const ameaca = Object.entries(donosOutros).find(([, qtd]) => qtd === grupo.length - 1);
    if (ameaca) {
      pontos += 3;
      motivos.push(`Bloqueia o grupo completo de ${h.jogador(s, ameaca[0])?.nome}.`);
    } else if (outros > 0 && meus === 0) {
      pontos -= 1;
      motivos.push('Grupo já dividido com adversários: difícil completar.');
    }
    const retorno = c.aluguel[3] / Math.max(1, c.preco + 3 * c.precoCasa);
    if (retorno >= 0.8) {
      pontos += 1;
      motivos.push('Ótimo retorno quando tiver casas.');
    }
  } else if (c.tipo === 'empresa') {
    const minhas = h.empresasDe(s, p.id, true);
    const porQtd = Boolean(s.regras.empresaPorQuantidade);
    pontos += 1 + (porQtd ? minhas : 0);
    motivos.push(`Rende ${fmt(c.multiplicador || 0)} × a soma dos dados de quem cair nela.`);
    if (porQtd && minhas) motivos.push(`Você já tem ${minhas} empresa(s): cada nova multiplica o aluguel de todas.`);
  }

  if (saldoApos < reservaMin) {
    pontos -= 3;
    motivos.push(`Seu saldo ficaria em ${fmt(saldoApos)}, abaixo da reserva de segurança do perfil ${cfg.nome} (${fmt(reservaMin)}).`);
  } else {
    pontos += 1;
    motivos.push(`Sobra ${fmt(saldoApos)} em caixa.`);
  }

  // Risco: maior aluguel de adversário nas próximas 12 casas
  let maiorRisco = 0;
  let ondeRisco = null;
  const total = h.N(s);
  for (let k = 2; k <= 12; k++) {
    const j = (p.posicao + k) % total;
    const pr = s.props[j];
    if (!pr || !pr.dono || pr.dono === p.id || pr.hipotecada) continue;
    const v = h.calcularAluguel(s, j, 7);
    if (v > maiorRisco) {
      maiorRisco = v;
      ondeRisco = h.casa(s, j).nome;
    }
  }
  if (maiorRisco > 0 && saldoApos < maiorRisco) {
    pontos -= 2;
    motivos.push(`Risco: aluguel de até ${fmt(maiorRisco)} em ${ondeRisco} nas próximas jogadas.`);
  }

  return { acao: pontos >= cfg.limiar ? 'comprar' : 'nao', perfil, pontos, motivos };
}

module.exports = { PERFIS, detectarPerfil, perfilDe, recomendar };
