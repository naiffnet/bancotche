'use strict';
/**
 * O jogo só atende aparelhos da rede de casa. Mesmo que alguém abra a porta no roteador
 * (ou o computador esteja ligado direto na internet), conexões de fora são derrubadas.
 *
 * Aceita: o próprio computador (127.x, ::1), redes privadas (10.x, 172.16–31.x, 192.168.x),
 * link-local (169.254.x, fe80::) e IPv6 privado (fc00::/7). REDE_LOCAL=0 desliga o filtro.
 */
const net = require('net');

function ipv4Local(ip) {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = p;
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}

function ipLocal(endereco) {
  if (typeof endereco !== 'string' || !endereco) return false;
  let ip = endereco.toLowerCase();
  const zona = ip.indexOf('%'); // fe80::1%12
  if (zona >= 0) ip = ip.slice(0, zona);
  if (net.isIPv4(ip)) return ipv4Local(ip);
  if (!net.isIPv6(ip)) return false;
  if (ip === '::1') return true;
  const mapeado = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/); // IPv4 dentro de IPv6
  if (mapeado) return ipv4Local(mapeado[1]);
  const primeiro = parseInt(ip.split(':')[0] || '0', 16);
  return (primeiro & 0xffc0) === 0xfe80 || (primeiro & 0xfe00) === 0xfc00;
}

module.exports = { ipLocal };
