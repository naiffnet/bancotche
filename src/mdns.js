'use strict';
/**
 * Anunciante mDNS mínimo (sem dependências): faz "<nome>.local" apontar para o IP
 * deste computador na rede Wi-Fi, para os celulares abrirem http://bancotche.local
 * em vez de http://192.168.x.x:porta.
 *
 * Responde só a perguntas do tipo A (IPv4) para o nome configurado.
 * Funciona em iPhone, Mac, Windows 10+ e Android 12+; aparelhos antigos
 * continuam podendo usar o IP (o QR Code usa o IP para nunca falhar).
 */
const dgram = require('dgram');

const GRUPO = '224.0.0.251';
const PORTA = 5353;
const TIPO_A = 1;
const TIPO_ANY = 255;

function codificarNome(nome) {
  const partes = nome.split('.').filter(Boolean);
  const bufs = partes.map((p) => {
    const b = Buffer.from(p, 'utf8');
    return Buffer.concat([Buffer.from([b.length]), b]);
  });
  return Buffer.concat([...bufs, Buffer.from([0])]);
}

/** Lê um nome DNS (com ponteiros de compressão). Devolve { nome, fim }. */
function lerNome(buf, pos) {
  const partes = [];
  let fim = -1;
  let saltos = 0;
  while (pos < buf.length) {
    const len = buf[pos];
    if (len === 0) {
      pos += 1;
      break;
    }
    if ((len & 0xc0) === 0xc0) {
      if (fim < 0) fim = pos + 2;
      pos = ((len & 0x3f) << 8) | buf[pos + 1];
      if (++saltos > 20) throw new Error('loop');
      continue;
    }
    partes.push(buf.toString('utf8', pos + 1, pos + 1 + len));
    pos += 1 + len;
  }
  return { nome: partes.join('.').toLowerCase(), fim: fim < 0 ? pos : fim };
}

function lerPerguntas(buf) {
  if (buf.length < 12) return null;
  const flags = buf.readUInt16BE(2);
  if (flags & 0x8000) return null; // é resposta, não pergunta
  const qd = buf.readUInt16BE(4);
  const perguntas = [];
  let pos = 12;
  for (let i = 0; i < qd; i++) {
    const { nome, fim } = lerNome(buf, pos);
    const tipo = buf.readUInt16BE(fim);
    const classe = buf.readUInt16BE(fim + 2);
    perguntas.push({ nome, tipo, unicast: Boolean(classe & 0x8000), bruto: buf.subarray(pos, fim + 4) });
    pos = fim + 4;
  }
  return { id: buf.readUInt16BE(0), perguntas };
}

function montarResposta(nomeCompleto, ip, { id = 0, pergunta = null } = {}) {
  const cab = Buffer.alloc(12);
  cab.writeUInt16BE(id, 0);
  cab.writeUInt16BE(0x8400, 2); // resposta autoritativa
  cab.writeUInt16BE(pergunta ? 1 : 0, 4);
  cab.writeUInt16BE(1, 6);
  const nome = codificarNome(nomeCompleto);
  const resto = Buffer.alloc(10);
  resto.writeUInt16BE(TIPO_A, 0);
  resto.writeUInt16BE(pergunta ? 0x0001 : 0x8001, 2); // IN (+ cache-flush no multicast)
  resto.writeUInt32BE(120, 4); // TTL 2 min
  resto.writeUInt16BE(4, 8);
  const ipBuf = Buffer.from(ip.split('.').map(Number));
  const partes = [cab];
  if (pergunta) partes.push(codificarNome(nomeCompleto), Buffer.from([0, TIPO_A, 0, 1]));
  partes.push(nome, resto, ipBuf);
  return Buffer.concat(partes);
}

/**
 * Começa a anunciar "<nome>.local" -> ip. Devolve { parar }.
 * aoErro recebe a mensagem quando não for possível (ex.: porta 5353 bloqueada).
 */
function anunciar(nome, ip, aoErro = () => {}) {
  const alvo = `${nome}.local`.toLowerCase();
  const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  let ativo = true;

  const responder = (destino, porta, extra) => {
    if (!ativo) return;
    const pacote = montarResposta(alvo, ip, extra);
    sock.send(pacote, porta, destino, () => {});
  };

  sock.on('message', (msg, rinfo) => {
    let q;
    try {
      q = lerPerguntas(msg);
    } catch {
      return;
    }
    if (!q) return;
    for (const p of q.perguntas) {
      if (p.nome !== alvo || (p.tipo !== TIPO_A && p.tipo !== TIPO_ANY)) continue;
      if (rinfo.port !== PORTA) {
        // Pergunta "legada" (resolvedor comum): responde direto para quem perguntou
        responder(rinfo.address, rinfo.port, { id: q.id, pergunta: p });
      } else if (p.unicast) {
        responder(rinfo.address, rinfo.port);
      } else {
        responder(GRUPO, PORTA);
      }
    }
  });
  sock.on('error', (e) => {
    ativo = false;
    aoErro(e.message);
    try { sock.close(); } catch { /* já fechado */ }
  });
  sock.bind(PORTA, '0.0.0.0', () => {
    try {
      sock.addMembership(GRUPO, ip);
      sock.setMulticastInterface(ip);
      sock.setMulticastTTL(255);
    } catch (e) {
      aoErro(e.message);
    }
    // Anúncio inicial (ajuda celulares que já estavam procurando)
    responder(GRUPO, PORTA);
    setTimeout(() => responder(GRUPO, PORTA), 1000);
  });

  return {
    parar() {
      ativo = false;
      try { sock.close(); } catch { /* já fechado */ }
    },
  };
}

module.exports = { anunciar, lerPerguntas, montarResposta, codificarNome };
