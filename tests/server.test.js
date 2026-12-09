'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const PORT = 3399;
const PIN = '4321';
const BASE = `http://127.0.0.1:${PORT}`;
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bi-test-'));

async function post(corpo) {
  const res = await fetch(`${BASE}/api/acao`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  return { status: res.status, data: await res.json() };
}

test('fluxo completo no servidor local (HTTP + fotos + banco + partida)', async (t) => {
  const proc = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), PIN, DADOS_DIR: TMP_DIR, MDNS: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  t.after(() => {
    proc.kill();
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  });

  // Aguarda servidor subir
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timeout ao iniciar servidor')), 5000);
    proc.stdout.on('data', (d) => {
      if (d.toString().includes('BANCO TCHÊ')) {
        clearTimeout(timer);
        resolve();
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Servidor saiu com código ${code}`));
    });
  });

  // 1. Páginas estáticas e avatares caricatos
  for (const rota of [
    '/', '/jogador', '/tv', '/banco', '/app.css', '/common.js', '/manifest.webmanifest',
    '/js/jogador.js', '/js/banco.js', '/js/tv.js', '/js/inicio.js',
    '/avatares/policial.jpg', '/avatares/medica.jpg', '/avatares/chef.jpg',
    '/avatares/engenheira.jpg', '/avatares/empresario.jpg', '/avatares/piloto.jpg',
  ]) {
    const r = await fetch(`${BASE}${rota}`);
    assert.strictEqual(r.status, 200, `Rota ${rota} deve retornar 200`);
  }

  // 1.5. Endereço único: a página inicial oferece os 3 papéis
  const paginaInicio = await (await fetch(`${BASE}/`)).text();
  assert.ok(paginaInicio.includes('src="/js/inicio.js"'), 'início carrega js/inicio.js');
  const inicio = paginaInicio + await (await fetch(`${BASE}/js/inicio.js`)).text(); // os botões são montados pelo script
  for (const link of ['href="/jogador"', 'href="/banco"', 'href="/tv"']) assert.ok(inicio.includes(link), `início deve ter ${link}`);

  // 2. Login do banqueiro
  assert.strictEqual((await post({ tipo: 'loginBanco', pin: '0000' })).status, 403);
  assert.strictEqual((await post({ tipo: 'loginBanco', pin: PIN })).status, 200);

  // 3. Jogadores entram (um deles com foto PNG 1x1)
  const png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const j1 = await post({ tipo: 'entrar', nome: 'Ana', cor: '#e53935', foto: png1x1 });
  assert.strictEqual(j1.status, 200);
  const j2 = await post({ tipo: 'entrar', nome: 'Bruno', cor: '#1e88e5' });
  assert.strictEqual(j2.status, 200);

  // Foto disponível via GET
  const fotoRes = await fetch(`${BASE}/api/foto/${j1.data.id}`);
  assert.strictEqual(fotoRes.status, 200);
  assert.strictEqual(fotoRes.headers.get('content-type'), 'image/png');

  // 4. Banqueiro inicia a partida
  const ini = await post({ tipo: 'iniciar', pin: PIN, sortear: false });
  assert.strictEqual(ini.status, 200);

  // 5. Modo banqueiro (padrão): Ana não pode registrar o próprio movimento;
  //    o banqueiro informa 3 casas (-> Ações do Banco) e Ana decide comprar
  assert.strictEqual((await post({ tipo: 'dados', token: j1.data.token, d1: 6, d2: 6 })).status, 400);
  const jog = await post({ tipo: 'dados', pin: PIN, total: 3, dupla: false });
  assert.strictEqual(jog.status, 200);
  const comp = await post({ tipo: 'comprar', token: j1.data.token });
  assert.strictEqual(comp.status, 200);

  // 6. Verifica estado público (sem tokens!)
  const est = await (await fetch(`${BASE}/api/estado`)).json();
  assert.strictEqual(est.fase, 'jogando');
  assert.strictEqual(est.props[3].dono, j1.data.id);
  assert.strictEqual(est.jogadores[0].saldo, 25000 - 2000);
  assert.strictEqual('token' in est.jogadores[0], false);

  // 7. Banqueiro desfaz a compra
  const desf = await post({ tipo: 'desfazer', pin: PIN });
  assert.strictEqual(desf.status, 200);
  const est2 = await (await fetch(`${BASE}/api/estado`)).json();
  assert.strictEqual(est2.props[3].dono, null);
  assert.strictEqual(est2.jogadores[0].saldo, 25000);

  // 7.5. PIX autenticado por selfie salva e serve comprovante
  const pixRes = await post({
    tipo: 'transferir',
    token: j1.data.token,
    para: j2.data.id,
    valor: 500,
    motivo: 'PIX teste',
    authModo: 'selfie',
    selfie: png1x1,
  });
  assert.strictEqual(pixRes.status, 200);
  assert.ok(pixRes.data.pixId.startsWith('PIX-'));
  const urlComp = `${BASE}/api/comprovante/${pixRes.data.pixId}`;
  // Sem credencial, ou com token de quem não participou: recusado
  assert.strictEqual((await fetch(urlComp)).status, 403);
  assert.strictEqual((await fetch(urlComp, { headers: { 'X-Token': 'token-inventado' } })).status, 403);
  // Quem enviou, quem recebeu e o banqueiro: liberado, sem cache
  for (const headers of [{ 'X-Token': j1.data.token }, { 'X-Token': j2.data.token }, { 'X-Pin': PIN }]) {
    const compRes = await fetch(urlComp, { headers });
    assert.strictEqual(compRes.status, 200, `comprovante com ${Object.keys(headers)[0]}`);
    assert.strictEqual(compRes.headers.get('content-type'), 'image/png');
    assert.strictEqual(compRes.headers.get('cache-control'), 'private, no-store');
  }

  // 8. SSE entrega estado inicial em tempo real
  const ac = new AbortController();
  const sseRes = await fetch(`${BASE}/api/eventos`, { signal: ac.signal });
  assert.strictEqual(sseRes.status, 200);
  assert.ok(sseRes.headers.get('content-type').includes('text/event-stream'));
  const reader = sseRes.body.getReader();
  const { value } = await reader.read();
  const textoSse = new TextDecoder().decode(value);
  assert.ok(textoSse.includes('data: {'), 'SSE deve enviar evento inicial');
  ac.abort();

  // 9. QR Code coerente com est2.temQr
  const qrRes = await fetch(`${BASE}/api/qr.svg`);
  if (est2.temQr) {
    assert.strictEqual(qrRes.status, 200);
    assert.ok((await qrRes.text()).includes('<svg'));
  } else {
    assert.strictEqual(qrRes.status, 404);
  }

  // 10. Nova partida mantendo jogadores vs sala vazia
  const npManter = await post({ tipo: 'novaPartida', pin: PIN, manterJogadores: true });
  assert.strictEqual(npManter.status, 200);
  assert.strictEqual((await post({ tipo: 'eu', token: j1.data.token })).status, 200);

  const npVazia = await post({ tipo: 'novaPartida', pin: PIN, manterJogadores: false });
  assert.strictEqual(npVazia.status, 200);
  assert.strictEqual((await post({ tipo: 'eu', token: j1.data.token })).status, 404);

  // 11. Persistência atômica (aguarda debounce de 300ms)
  await new Promise((r) => setTimeout(r, 450));
  const arqs = fs.readdirSync(TMP_DIR);
  assert.ok(arqs.includes('partida.json'), 'partida.json deve ser salvo em disco');
  assert.strictEqual(arqs.some((f) => f.endsWith('.tmp')), false, 'não deve sobrar arquivo .tmp');

  // 11.5. Inventário: catálogo de tabuleiros, troca e restauração (só banqueiro, só no lobby)
  const cat = await (await fetch(`${BASE}/api/edicoes`)).json();
  const ids = cat.map((e) => e.id).sort();
  assert.deepStrictEqual(ids, ['banco-tche', 'classico-provisorio', 'super-120160']);
  const tche = cat.find((e) => e.id === 'banco-tche');
  assert.strictEqual(tche.emUso, true, 'Banco Tchê é o tabuleiro padrão');
  assert.strictEqual(tche.imoveis, 22);
  assert.strictEqual(tche.empresas, 6);
  assert.strictEqual(tche.nomeCartas, 'Notícias');
  const sup = cat.find((e) => e.id === 'super-120160');
  assert.strictEqual(sup.imoveis, 22);
  const edClassico = await (await fetch(`${BASE}/api/edicoes/classico-provisorio`)).json();
  assert.strictEqual(edClassico.casas[1].nome, 'Leblon');
  assert.strictEqual((await fetch(`${BASE}/api/edicoes/..%2F..%2Fpackage`)).status, 404);

  assert.strictEqual((await post({ tipo: 'trocarEdicao', edicaoId: 'classico-provisorio' })).status, 403);
  assert.strictEqual((await post({ tipo: 'trocarEdicao', pin: PIN, edicaoId: 'nao-existe' })).status, 404);
  assert.strictEqual((await post({ tipo: 'trocarEdicao', pin: PIN, edicaoId: 'classico-provisorio' })).status, 200);
  let estTroca = await (await fetch(`${BASE}/api/estado`)).json();
  assert.strictEqual(estTroca.edicao.id, 'classico-provisorio');
  assert.strictEqual(estTroca.edicao.casas[1].nome, 'Leblon');
  // Edição salva por tabuleiro: corrigir o Super não afeta o clássico, e "restaurar" desfaz
  assert.strictEqual((await post({ tipo: 'trocarEdicao', pin: PIN, edicaoId: 'super-120160' })).status, 200);
  estTroca = await (await fetch(`${BASE}/api/estado`)).json();
  const casasEditadas = estTroca.edicao.casas.map((c, i) => (i === 1 ? { ...c, nome: 'Av. Nove de Julho' } : c));
  assert.strictEqual((await post({ tipo: 'editarTabuleiro', pin: PIN, casas: casasEditadas })).status, 200);
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(fs.existsSync(path.join(TMP_DIR, 'edicao-editada-super-120160.json')));
  assert.strictEqual((await (await fetch(`${BASE}/api/edicoes`)).json()).find((e) => e.id === 'super-120160').editada, true);
  assert.strictEqual((await post({ tipo: 'restaurarEdicao', pin: PIN })).status, 200);
  estTroca = await (await fetch(`${BASE}/api/estado`)).json();
  assert.strictEqual(estTroca.edicao.casas[1].nome, 'Av. 9 de Julho');

  // 12. Senha PIX: 5 erros bloqueiam novas tentativas por senha (inclusive a correta)
  const c1 = await post({ tipo: 'entrar', nome: 'Caio', senhaPix: '2468' });
  const c2 = await post({ tipo: 'entrar', nome: 'Duda' });
  assert.strictEqual((await post({ tipo: 'regras', pin: PIN, regras: { pixAuth: true } })).status, 200);
  assert.strictEqual((await post({ tipo: 'iniciar', pin: PIN })).status, 200);
  const pix = (senha) => post({ tipo: 'transferir', token: c1.data.token, para: c2.data.id, valor: 10, authModo: 'senha', senhaPix: senha });
  for (let k = 0; k < 5; k++) assert.strictEqual((await pix('0000')).status, 400);
  const bloqPix = await pix('2468');
  assert.strictEqual(bloqPix.status, 429);
  assert.match(bloqPix.data.erro, /Aguarde/);

  // 12.5. Encerrar a partida zera o servidor: derruba conexões, apaga jogadores, jogadas e arquivos
  const acFim = new AbortController();
  const sseFim = await fetch(`${BASE}/api/eventos`, { signal: acFim.signal });
  const leitorFim = sseFim.body.getReader();
  await leitorFim.read(); // estado inicial
  const versaoAntes = (await (await fetch(`${BASE}/api/estado`)).json()).versaoServidor;
  const fim = await post({ tipo: 'encerrarPartida', pin: PIN });
  assert.strictEqual(fim.status, 200);
  assert.strictEqual(fim.data.encerrada, true);
  let fechou = false;
  for (let k = 0; k < 5 && !fechou; k++) fechou = (await leitorFim.read()).done;
  assert.ok(fechou, 'a conexão em tempo real deve ser encerrada pelo servidor');
  acFim.abort();
  const estFim = await (await fetch(`${BASE}/api/estado`)).json();
  assert.strictEqual(estFim.fase, 'lobby');
  assert.strictEqual(estFim.jogadores.length, 0);
  assert.strictEqual(estFim.log.length, 0);
  assert.strictEqual(estFim.podeDesfazer, false);
  assert.notStrictEqual(estFim.versaoServidor, versaoAntes, 'versão nova: as telas recarregam');
  assert.deepStrictEqual(estFim.podio.lista.map((j) => j.nome).sort(), ['Caio', 'Duda']);
  assert.strictEqual((await post({ tipo: 'eu', token: c1.data.token })).status, 404);
  assert.strictEqual((await fetch(`${BASE}/api/comprovante/${pixRes.data.pixId}`)).status, 404);
  await new Promise((r) => setTimeout(r, 450));
  const salvo = JSON.parse(fs.readFileSync(path.join(TMP_DIR, 'partida.json'), 'utf8'));
  assert.strictEqual(salvo.jogadores.length, 0);
  assert.strictEqual(JSON.stringify(JSON.parse(fs.readFileSync(path.join(TMP_DIR, 'fotos.json'), 'utf8'))), '{}');
  // O pódio sai quando o banqueiro fecha (ou quando a próxima partida começa)
  assert.strictEqual((await post({ tipo: 'fecharPodio', pin: PIN })).status, 200);
  assert.strictEqual((await (await fetch(`${BASE}/api/estado`)).json()).podio, null);

  // 13. PIN do banqueiro: 5 erros bloqueiam o aparelho, mesmo acertando depois
  //     (fica por último porque bloqueia o banqueiro deste IP no restante do teste)
  for (let k = 0; k < 5; k++) assert.strictEqual((await post({ tipo: 'loginBanco', pin: '0000' })).status, 403);
  const bloqPin = await post({ tipo: 'loginBanco', pin: PIN });
  assert.strictEqual(bloqPin.status, 429, 'após 5 erros, até o PIN certo fica bloqueado');
  assert.match(bloqPin.data.erro, /Aguarde/);
});
