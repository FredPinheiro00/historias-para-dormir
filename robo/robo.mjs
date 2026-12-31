/* Robô: sorteia temas, escreve a conversa, grava as vozes, confere e publica.
   Usa o mesmo código do aplicativo (robo/app), para a conversa sair igual. */
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { garanteFoto } from './foto.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..'), p = (...a) => path.join(RAIZ, ...a);
const le = (f, d) => { try { return JSON.parse(fs.readFileSync(p(f), 'utf8')) } catch { return d } };
const grava = (f, o) => { fs.mkdirSync(path.dirname(p(f)), { recursive: true }); fs.writeFileSync(p(f), JSON.stringify(o)) };
const ENDERECO = process.env.SITE || 'https://fredpinheiro00.github.io/historias-para-dormir/';
const UA = 'HistoriasParaDormir/1.0 (https://github.com/FredPinheiro00/historias-para-dormir)';
const TMP = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || '/tmp', 'robo-'));
const estado = le('robo/estado.json', { ls: {}, feitos: [] });
const salvaEstado = () => { const ls = { ...estado.ls }; delete ls['chave-gemini']; delete ls['cota-som']; grava('robo/estado.json', { ls, feitos: estado.feitos }) };
const slug = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { stdio: ['ignore', 'ignore', 'inherit'] });

/* ---- faz de conta que é o Android, para o código do aplicativo rodar aqui ---- */
function app(chave) {
  const ls = estado.ls; let ctx;
  const responde = (id, st, txt) => ctx.window.__http(id, st, txt);
  const pede = async (metodo, url, cab, corpo) => {
    if (!/^https:\/\/([a-z]+\.wikipedia\.org|generativelanguage\.googleapis\.com)\//.test(url)) return { st: 503, txt: 'não usado aqui' };
    const h = { ...JSON.parse(cab || '{}'), 'user-agent': UA };
    const r = await fetch(url, { method: metodo, headers: h, body: corpo || undefined, signal: AbortSignal.timeout(300e3) });
    return { st: r.status, txt: await r.text() };
  };
  /* texto e gravação longos podem levar mais de 5 minutos para responder, e o fetch do Node desiste antes */
  const pedeSom = process.env.ROBO_TESTE ? pede : (metodo, url, cab, corpo) => new Promise((ok, no) => {
    const q = https.request(url, { method: metodo, headers: { ...JSON.parse(cab), 'user-agent': UA, 'content-length': Buffer.byteLength(corpo) }, timeout: 900e3 }, r => { const b = []; r.on('data', x => b.push(x)); r.on('end', () => ok({ st: r.statusCode, txt: Buffer.concat(b).toString() })); r.on('error', no) });
    q.on('timeout', () => q.destroy(Error('demorou mais de 15 minutos'))); q.on('error', no); q.end(corpo);
  });
  const som = o => { if (o && typeof o === 'object') { if (typeof o.data === 'string' && o.data.length > 1000) return o.data; for (const v of Object.values(o)) { const x = som(v); if (x) return x } } return null };
  const Android = {
    /* limite por minuto do Google: espera e tenta de novo, em vez de perder o tema */
    http(id, m, u, h, b) { (m === 'POST' && u.startsWith('https://generativelanguage.googleapis.com/') ? pedeSom : pede)(m, u, h || '{}', b || '').then(async r => { for (let k = 0; k < 2 && r.st === 429 && !/PerDay|per day/i.test(r.txt) && !process.env.ROBO_TESTE; k++) { await new Promise(z => setTimeout(z, 40e3)); r = await pedeSom(m, u, h || '{}', b || '') } responde(id, r.st, r.txt) }, e => responde(id, 0, String(e?.message || e))) },
    grava(id, u, h, b, nome) {
      pedeSom('POST', u, h, b).then(r => {
        if (r.st !== 200) return responde(id, r.st, r.txt.slice(0, 600));
        const d = som(JSON.parse(r.txt)); if (!d) return responde(id, 502, 'resposta sem áudio');
        const x = Buffer.from(d, 'base64'), wav = x.subarray(0, 4).toString() === 'RIFF', f = path.join(TMP, nome + (wav ? '.wav' : '.pcm'));
        fs.writeFileSync(f, x); responde(id, 200, f);
      }).catch(e => responde(id, 0, String(e?.message || e)));
    },
    vozes(id) { setTimeout(() => responde(id, 200, '[]')) }, wifi: () => true, estado() { }, apaga() { }
  };
  const localStorage = { getItem: k => ls[k] ?? null, setItem: (k, v) => { ls[k] = String(v) }, removeItem: k => { delete ls[k] } };
  ls['chave-gemini'] = chave; ls['estudio-wifi'] = '0';
  class DOMParser { parseFromString(h) { return { body: { textContent: h.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&[a-z#0-9]+;/g, ' ') } } } }
  ctx = vm.createContext({ window: { Android }, localStorage, DOMParser, setTimeout, clearTimeout, URL, addEventListener() { }, console: { log: console.log, warn: (...a) => console.log('  !', ...a), error: console.error } });
  const fonte = ['faixas', 'papo', 'ponte'].map(f => fs.readFileSync(p('robo/app', f + '.js'), 'utf8')).join('\n');
  vm.runInContext(fonte + '\n;globalThis.X={ALBUM,montaCatalogo,buscaWiki,escreveConversa,gravaGemini,gemini,ouviu,temCota,numeros,longo,garanteLeva,sorteia,faixaWiki,PESADO,tamanho,leRoteiro};', ctx);
  return ctx.X;
}

/* segunda leitura: a IA compara a conversa com o artigo e aponta o que não está lá */
async function confere(X, s, papo) {
  const t = await X.gemini(`Você confere fatos. Compare a CONVERSA com o ARTIGO. Liste só afirmações factuais da conversa sobre o assunto que contrariam o artigo ou que não aparecem nele. Ignore piadas, opiniões, palpites errados que o outro corrige, conversa entre os dois, arredondamentos ("há uns cem anos") e imagens de cena que só descrevem no presente o que o artigo já conta ("tá lá agora, no meio da areia"). Responda só com um JSON: uma lista de frases curtas em português, ou [] se estiver tudo certo.\n\nARTIGO:\n${s.paragrafos.join('\n')}\n\nCONVERSA:\n${papo.map(f => f.q + ': ' + f.t).join('\n')}`, 1);
  const m = t.match(/\[[\s\S]*\]/); if (!m) return ['a conferência automática não respondeu']; try { return JSON.parse(m[0]).map(String).slice(0, 6) } catch { return ['a conferência automática não respondeu'] }
}

/* última leitura: só conserta palavra trocada, letra comida e concordância; se mudar mais que isso, fica a original */
async function revisa(X, papo) {
  try {
    const t = await X.gemini(`Revise a ESCRITA das falas abaixo, que vão ser lidas em voz alta. Conserte só erro de digitação, palavra que não existe, letra faltando e concordância errada. Mantenha o jeito falado ("tá", "pra", "né"), as palavras, a ordem e o número de falas. Não melhore nem encurte nada. Devolva todas as ${papo.length} falas, uma por linha, começando com "L: " ou "C: ".\n\n${papo.map(f => f.q + ': ' + (f.g || f.t)).join('\n')}`, 1);
    const n = X.leRoteiro(t), tam = x => x.t.split(/\s+/).length;
    if (n.length !== papo.length || n.some((f, i) => f.q !== papo[i].q || Math.abs(tam(f) - tam(papo[i])) > 3)) { console.log('   revisão ignorada: mexeu demais'); return papo }
    const m = n.filter((f, i) => f.t !== papo[i].t); if (m.length) console.log('   revisão:', m.map(f => f.t).join(' | ').slice(0, 300)); return n;
  } catch (e) { console.log('   sem revisão:', e?.message || e?.code); return papo }
}

/* porteiro: só passa tema que combina com a hora de dormir. A IA lê uma leva de títulos de uma vez; se ela não responder, nada é gravado dessa leva */
const NADA_A_VER = /\((?:[^)]*\b)?(álbum|canção|single|EP|filme|série|minissérie|telenovela|novela|programa|reality|jogo|banda|cantora?|atriz|ator|rapper|futebolista|jogadora?|clube|empresa|revista|personagem|mangá|anime|quadrinhos|político|partido)[^)]*\)|\b(temporada|campeonato|discografia|videografia|copa do mundo|eleiç)/i;
/* a lista escolhida a dedo vem primeiro: cada tema já traz um título amigável e a pergunta do episódio */
function escolhidos(feitos, Q) {
  const ja = new Set(le('site/lista.json', { v: 1, episodios: [] }).episodios.map(e => slug(e.wiki))), sobra = le('robo/temas.json', []).filter(t => !feitos.has(slug(t.wiki)) && !ja.has(slug(t.wiki)));
  for (let i = sobra.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[sobra[i], sobra[j]] = [sobra[j], sobra[i]] }
  const saida = [], ult = Q.slice(-2).map(e => e.tema);
  while (sobra.length) { let i = sobra.findIndex(t => !ult.includes(t.tema)); if (i < 0) i = 0; const t = sobra.splice(i, 1)[0]; saida.push(t); ult.push(t.tema); if (ult.length > 2) ult.shift() }
  return saida;
}
/* luas, asteroides e planetas-anões que ninguém conhece não rendem conversa */
const ASTRO = /\((?:satélite|lua|asteroide|planeta anão|planeta-anão|estrela|cratera|exoplaneta)[^)]*\)|\b(satélites de|luas de|asteroide|planeta anão|exoplaneta|objeto transnetuniano|cratera)\b|^\(?\d+\)? [A-Z]|^(NGC|HD|Kepler|Gliese|Messier|PSR|TRAPPIST)\b/i;
async function temasCalmos(X, Q) {
  await X.montaCatalogo(); await X.garanteLeva(Q);
  const c = X.sorteia(Q, { w: {} }, 40, Q.at(-1)?.tema).map(x => [x[0], x[1]]).filter(x => !(NADA_A_VER.test(x[0]) || ASTRO.test(x[0])) || (X.ouviu(x[0]), false)); if (!c.length) return [];
  try {
    const t = await X.gemini(`Você escolhe os temas de um podcast brasileiro para ouvir na cama, pegando no sono. Duas pessoas amigas conversam uns 5 minutos sobre um artigo da Wikipédia.

APROVE temas leves, curiosos e tranquilos: natureza, céu, mar, lugares, invenções, línguas, arte, comida, costumes, mistérios sem medo.
RECUSE qualquer tema cujo centro seja: morte, crime, guerra, violência, tortura, escravidão, preconceito; doença, cirurgia, deformação do corpo; acidente ou desastre; sexo; drogas; política atual, ideologia ou briga religiosa; terror, fantasma ou coisa que dê medo ou nojo; sofrimento de uma pessoa ou de um bicho; crise, dívida, prazo ou preocupação com o futuro.
RECUSE cultura pop e gente famosa: disco, música, banda, cantor, filme, série, novela, jogo de videogame, personagem, celebridade, atleta, time, marca. A exceção é arte antiga ou um objeto com história curiosa.
RECUSE também o que é amplo ou seco demais para virar conversa gostosa: países, estados, cidades comuns, empresas, edições de campeonatos, conceitos de manual.
RECUSE aves e também bichos e plantas comuns, sem nada de extraordinário. Um bicho só passa se tiver uma história que qualquer pessoa contaria para um amigo (como o tardígrado, que sobrevive no espaço, ou o ornitorrinco). Nome científico em latim, recuse, a não ser que o bicho seja mesmo espantoso.
RECUSE luas, asteroides, planetas-anões, crateras, estrelas e outros astros que uma pessoa comum não conhece pelo nome (Oberon, Calisto, Makemake). Do céu, só passa o que todo mundo já olhou ou já sonhou em ver: a Lua, os anéis de Saturno, um eclipse, uma aurora.
PERGUNTA QUE DECIDE: alguém diria "sério? me conta mais"? Se não, recuse.
Se o título não diz nada para uma pessoa comum e você não sabe o que é, recuse. Na dúvida, recuse.

TÍTULOS:
${c.map((x, i) => i + 1 + '. ' + x[0]).join('\n')}

Responda só com um JSON: a lista dos números aprovados, do mais gostoso para o menos.`, 1);
    const l = JSON.parse(t.match(/\[[\d\s,]*\]/)[0]).map(n => c[n - 1]).filter(Boolean), ok = [...new Set(l)];
    const fora = c.filter(x => !ok.includes(x)); for (const x of fora) X.ouviu(x[0]);
    console.log('temas aprovados:', ok.map(x => x[0]).join(', ') || 'nenhum'); console.log('temas recusados:', fora.map(x => x[0]).join(', ') || 'nenhum');
    return ok;
  } catch (e) { console.log('porteiro não respondeu, nada passa:', e?.message || e?.code); return [] }
}
/* segunda peneira, no texto do artigo: assunto pesado que o título não mostra */
const pesado = (X, s) => (s.paragrafos.join(' ').match(new RegExp(X.PESADO.source + '|\\b(mort[eo]s? (por|em|de)|matou|matar|cadáver|sangue|escraviz|violência|abuso|epidemia|bombarde)', 'gi')) || []).length;

/* quanto assunto bom o artigo rende: P uns 2 minutos, M uns 3 e meio, G até 5 */
async function medida(X, s) {
  const n = s.paragrafos.join(' ').length; let k = n < 4500 ? 'P' : n < 8500 ? 'M' : 'G', por = 'pelo tamanho do artigo';
  try {
    const t = await X.gemini(`Um podcast leve vai contar o artigo abaixo para quem está na cama. Quanto assunto REALMENTE curioso ele rende, sem esticar?
P = pouca coisa, 3 curiosidades boas, 2 minutos.
M = rende bem, 4 ou 5 curiosidades boas, 3 minutos e meio.
G = muito rico e variado, 6 ou mais curiosidades diferentes entre si, até 5 minutos. Reserve G para poucos temas.
Na dúvida entre dois, escolha o menor. Responda só com a letra.

ARTIGO: ${s.wiki}
${s.paragrafos.join('\n').slice(0, 12000)}`, 1);
    const m = t.trim().match(/^\W*([PMG])\b/); if (m) { k = m[1] === 'G' && n < 4500 ? 'M' : m[1]; por = 'pela IA' }
  } catch (e) { console.log('  medida:', e?.message || e?.code) }
  console.log('   tamanho', k, por); return k;
}

const LIVRE = /\bCC\b|domínio público|public domain|\bPD\b|GFDL|FAL|livre/i;
async function capa(s, id) {
  const f = p('site/previa/capas', id + '.jpg'); fs.mkdirSync(path.dirname(f), { recursive: true });
  if (s.img?.startsWith('capas/')) { fs.copyFileSync(p('robo', s.img), f); return true }
  if (!s.img || !LIVRE.test(s.cred || '')) return false;
  try {
    const r = await fetch(s.img, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(60e3) }); if (!r.ok) return false;
    const o = path.join(TMP, id + '.img'); fs.writeFileSync(o, Buffer.from(await r.arrayBuffer()));
    ff('-i', o, '-filter_complex', "[0]scale='min(720,iw)':-2,format=rgba,split[a][b];[a]drawbox=c=white:t=fill:replace=1[c];[c][b]overlay,format=yuvj420p", '-frames:v', '1', '-q:v', '4', f); return true;
  } catch (e) { console.log('  sem imagem:', e.message.split('\n')[0]); return false }
}

const mede = f => Math.round(+execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString());
/* a dupla fala a 85% do ritmo natural dela, umas 2,17 palavras por segundo; o que a voz já fizer devagar não é esticado de novo */
const RITMO = 2.17;
const calma = (papo, seg) => Math.min(1, Math.max(.85, RITMO / (papo.reduce((a, f) => a + f.t.split(/\s+/).length, 0) / seg)));
/* os que já estavam no ar ganham o mesmo ritmo, uma vez só; o arquivo muda de nome para o aplicativo baixar de novo */
function acalma() {
  const lista = le('site/lista.json', { v: 1, episodios: [] }); let n = 0;
  for (const e of lista.episodios) {
    if (e.ritmo) continue;
    try {
      const v = calma(e.papo, e.seg); if (v < .97) { const novo = e.audio.replace(/\.mp3$/, '-calma.mp3'); ff('-i', p('site', e.audio), '-af', 'atempo=' + v.toFixed(3), '-b:a', '64k', p('site', novo)); fs.rmSync(p('site', e.audio)); const antes = e.seg; e.audio = novo; e.seg = mede(p('site', novo)); console.log('mais calmo:', e.titulo, antes, '->', e.seg, 's') }
      e.ritmo = 85; n++;
    } catch (x) { console.log('não acalmei', e.titulo, x?.message) }
  }
  if (n) grava('site/lista.json', lista);
}
/* publica direto; com AUTO=false volta a pedir aprovação */
const AUTO = process.env.AUTO !== 'false';
const REGRAVA = (process.env.REGRAVA || '').split(',').map(x => x.trim()).filter(Boolean);
async function gravar(quantos, longo) {
  const chave = process.env.GEMINI_API_KEY; if (!chave) { console.log('::notice::Falta a chave do Google. Veja o passo a passo no README.'); return }
  if (AUTO && !REGRAVA.length) acalma();
  const X = app(chave); X.longo(longo); if (AUTO && !REGRAVA.length) await semFoto(X); const LISTA = REGRAVA.length ? 'site/previa/regrava.json' : 'site/previa/lista.json', previa = REGRAVA.length ? { v: 1, episodios: [] } : le(LISTA, { v: 1, episodios: [] }), feitos = new Set(estado.feitos), novos = [];
  /* só espera quem ainda tem o áudio na prévia; os publicados já saíram de lá */
  previa.episodios = previa.episodios.filter(e => fs.existsSync(p('site/previa', e.audio)));
  const esperando = AUTO ? 0 : previa.episodios.length; if (esperando >= 30) { console.log('::notice::Já há 30 episódios esperando aprovação.'); return }
  const album = longo ? [] : X.ALBUM.filter(a => !feitos.has(slug(a.wiki)));
  /* os que o dono pediu para regravar */
  const curtos = REGRAVA.map(id => le('site/lista.json', { v: 1, episodios: [] }).episodios.find(e => e.id === id)).filter(Boolean); if (REGRAVA.length) quantos = curtos.length;
  let temas = [], levas = 0; const mao = REGRAVA.length ? [] : escolhidos(feitos, le('site/lista.json', { v: 1, episodios: [] }).episodios.slice(0, 2).reverse()); if (!REGRAVA.length) console.log('temas escolhidos a dedo que faltam:', mao.length);
  /* para antes do limite do GitHub, para dar tempo de guardar o que já gravou */
  let falhas = 0; const fim = Date.now() + 135 * 60e3;
  while (novos.length < quantos && falhas < 3 && X.temCota() && Date.now() < fim) {
    let s = album.shift(), velho = null;
    if (!s) try {
      if (REGRAVA.length) {
        if (!curtos.length) break;
        velho = curtos.shift(); s = await X.faixaWiki(velho.wiki, velho.tema);
        if (!s) { console.log('artigo não abriu:', velho.titulo); falhas++; continue }
        Object.assign(s, { titulo: velho.titulo, wiki: velho.wiki, url: velho.url, tags: velho.tags });
      } else if (mao.length) {
        const t = mao.shift(); s = await X.faixaWiki(t.wiki, t.tema); if (!s) { console.log('sem artigo ou curto demais:', t.wiki); continue }
        if (feitos.has(slug(s.wiki))) continue;
        Object.assign(s, { titulo: t.titulo, assunto: s.wiki, gancho: t.gancho, daLista: true }); feitos.add(slug(t.wiki));
      } else {
        const Q = [...le('site/lista.json', { v: 1, episodios: [] }).episodios.slice(0, 12).reverse(), ...novos]; if (!temas.length && levas++ < 4) temas = await temasCalmos(X, Q);
        const t = temas.shift(); if (t) { s = await X.faixaWiki(t[0], t[1]); if (!s) { X.ouviu(t[0]); continue } }
      }
    } catch (e) { console.log('busca:', e?.message || e?.code) }
    if (!s) { falhas++; continue }
    const id = velho ? velho.id.replace(/-(longo|v\d+)$/, '') + '-v' + (1 + +(velho.id.match(/-v(\d+)$/)?.[1] || 1)) : slug(s.wiki); X.ouviu(s.wiki); if (!velho && !s.daLista && feitos.has(id)) continue;
    const peso = velho || s.daLista || s.papo?.length ? 0 : pesado(X, s); if (peso > 5) { console.log('pesado demais para dormir:', s.titulo, '(' + peso + ' palavras)'); continue }
    console.log('•', s.titulo, velho ? '(regravação)' : s.daLista ? '(' + s.wiki + ')' : '');
    try {
      if (longo) X.tamanho(await medida(X, s));
      let papo = s.papo?.length ? s.papo : null, duvidas = [];
      for (let i = 0; !papo; i++) {
        const c = await revisa(X, await X.escreveConversa(s)); duvidas = await confere(X, s, c); s.corrige = duvidas.length ? { papo: c, pede: duvidas.map(d => 'isto não está no artigo ou está errado, tire ou corrija: ' + d) } : null;
        if (duvidas.length && i < 2) { console.log('  refazendo:', duvidas.join(' | ')); continue }
        /* sem ninguém para conferir depois, só entra o que passou limpo na conferência */
        if (duvidas.length && AUTO) { console.log('  pulei, ainda com dúvida:', duvidas.join(' | ')); break }
        papo = c;
      }
      if (!papo) continue;
      /* texto que não caberia em 5 minutos nem é gravado */
      if (longo && papo.reduce((a, f) => a + f.t.split(/\s+/).length, 0) > 635) { console.log('  pulei, texto longo demais para 5 minutos'); continue }
      if (s.restou?.length) console.log('   ficou assim mesmo:', s.restou.map(x => x.slice(0, 90)).join(' | '));
      const cru = await X.gravaGemini(papo, s), mp3 = p('site/previa/episodios', id + '.mp3'), wav = path.join(TMP, id + '.norm.wav'); fs.mkdirSync(path.dirname(mp3), { recursive: true });
      ff(...(cru.endsWith('.pcm') ? ['-f', 's16le', '-ar', '24000', '-ac', '1'] : []), '-i', cru, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '24000', '-ac', '1', wav);
      /* fala calma; se passar de 5 minutos, abre mão de parte da calma e, no limite, acelera até 4% */
      const bruto = mede(wav), ritmo = Math.min(1.04, Math.max(calma(papo, bruto), bruto / 298));
      ff('-i', wav, '-af', 'atempo=' + ritmo.toFixed(3), '-b:a', '64k', mp3); const seg = mede(mp3); console.log('   ritmo', ritmo.toFixed(2), '|', bruto, 's viraram', seg, 's');
      const palavras = papo.reduce((a, f) => a + f.t.split(/\s+/).length, 0), previsto = palavras / 2.3;
      console.log('  ', papo.length, 'falas,', palavras, 'palavras,', seg, 's');
      if (seg < 20 || !process.env.ROBO_TESTE && (seg < previsto * .6 || seg > previsto * 1.8)) throw Error('duração estranha: ' + seg + ' s, esperava uns ' + Math.round(previsto) + ' s');
      let img; if (velho?.img && fs.existsSync(p('site', velho.img))) { const f = p('site/previa/capas', id + '.jpg'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.copyFileSync(p('site', velho.img), f); s.cred = velho.cred; img = true } else { img = await capa(s, id); if (!img) { s.cred = await garanteFoto(s.wiki, p('site/previa/capas', id + '.jpg'), cena(X)); img = true } }
      novos.push({ id, titulo: s.titulo, wiki: s.wiki, url: s.url, tema: s.tema, tags: s.tags || [], img: img ? 'capas/' + id + '.jpg' : '', cred: img ? s.cred : '', audio: 'episodios/' + id + '.mp3', seg, ritmo: 85, papo: papo.map(f => ({ q: f.q, t: f.t })), quando: new Date().toISOString(), duvidas, ...(velho ? { troca: velho.id } : {}) });
      feitos.add(id); falhas = 0;
      /* grava a cada episódio, para não perder nada se parar no meio */
      previa.episodios.push(novos.at(-1)); previa.atualizado = new Date().toISOString(); grava(LISTA, previa); if (REGRAVA.length) continue; estado.feitos = [...feitos]; salvaEstado(); if (AUTO) { publica(id); previa.episodios = le(LISTA, { v: 1, episodios: [] }).episodios }
    } catch (e) { falhas++; console.log('  não deu:', e?.message || e?.code || e) }
  }
  if (REGRAVA.length) { console.log('Regravados, esperando o dono ouvir:', novos.map(e => e.titulo).join(', ') || 'nenhum'); if (!novos.length) process.exitCode = 1; return }
  salvaEstado();
  const mais = AUTO && novos.length > 0 && total() < META && X.temCota(); if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `mais=${mais}\n`);
  console.log('no ar:', total(), 'de', META, '| cota de hoje:', X.temCota() ? 'ainda tem' : 'acabou', '| continua agora:', mais);
  if (!novos.length) { console.log('::notice::Nenhum episódio novo desta vez.'); if (falhas) process.exitCode = 1; return }
  if (AUTO) { console.log('Publicados:', novos.map(e => e.titulo).join(', ')); return }
  const limpa = t => String(t).replace(/[<>\[\]`*_|\n]/g, ' ').replace(/@/g, '').trim();
  fs.writeFileSync(path.join(process.env.RUNNER_TEMP || TMP, 'aprovar.md'), 'Ouça e marque a caixinha. Só o que você marcar em **Publicar** vai para o aplicativo.\n\n' + novos.map(e =>
    `### ${limpa(e.titulo)}\n[▶ Ouvir](${ENDERECO}?previa=${e.id}) · ${Math.floor(e.seg / 60)} min ${e.seg % 60} s · [Wikipédia](${e.url})\n${e.troca ? '\nEntra no lugar da versão curta.\n' : ''}${e.duvidas.length ? '\n⚠️ Vale conferir: ' + e.duvidas.map(limpa).join('; ') + '\n' : ''}\n- [ ] Publicar <!-- pub:${e.id} -->\n- [ ] Descartar <!-- fora:${e.id} -->\n`).join('\n'));
  console.log('Prontos para aprovar:', novos.map(e => e.titulo).join(', '));
}

/* o que desenhar quando não existe foto livre do assunto */
const cena = X => async wiki => (await X.gemini(`Descreva em inglês, em até 15 palavras, uma cena simples e concreta que represente "${wiki}" numa ilustração calma. Só a descrição, sem aspas.`, 1)).trim().split('\n')[0].slice(0, 160);
/* os que já estão no ar sem imagem ganham uma */
async function semFoto(X) {
  const falta = le('site/lista.json', { v: 1, episodios: [] }).episodios.filter(e => !e.img || !fs.existsSync(p('site', e.img)));
  for (const e of falta) try {
    console.log('sem foto:', e.titulo); const img = 'capas/' + e.id + '.jpg'; fs.mkdirSync(p('site/capas'), { recursive: true }); const cred = await garanteFoto(e.wiki, p('site', img), cena(X));
    const lista = le('site/lista.json', { v: 1, episodios: [] }), x = lista.episodios.find(y => y.id === e.id); if (x) { x.img = img; x.cred = cred; lista.atualizado = new Date().toISOString(); grava('site/lista.json', lista) }
  } catch (x) { console.log('  não consegui:', x?.message) }
}

/* a coleção: até aqui o robô grava o quanto a cota deixar; depois, cada episódio novo tira o mais antigo */
const META = 200;
const total = () => le('site/lista.json', { v: 1, episodios: [] }).episodios.length;
function publica(id) {
  aprovar(`- [x] Publicar <!-- pub:${id} -->`);
  const lista = le('site/lista.json', { v: 1, episodios: [] }), sai = lista.episodios.slice(META); if (!sai.length) return;
  for (const e of sai) { for (const f of [e.audio, e.img].filter(Boolean)) fs.rmSync(p('site', f), { force: true }); console.log('saiu para dar lugar:', e.titulo) }
  lista.episodios = lista.episodios.slice(0, META); grava('site/lista.json', lista);
}

/* lê as caixinhas marcadas no pedido de aprovação */
function aprovar(texto) {
  const previa = le('site/previa/lista.json', { v: 1, episodios: [] }), lista = le('site/lista.json', { v: 1, episodios: [] });
  const marca = q => new Set([...texto.matchAll(/^- \[[xX]\] .*?<!-- (pub|fora):([a-z0-9-]+) -->/gm)].filter(m => m[1] === q).map(m => m[2]));
  const pub = marca('pub'), fora = marca('fora'), feito = { pub: [], fora: [] };
  previa.episodios = previa.episodios.filter(e => {
    if (!pub.has(e.id) && !fora.has(e.id)) return true;
    const vai = !fora.has(e.id);
    for (const f of [e.audio, e.img].filter(Boolean)) { const de = p('site/previa', f), para = p('site', f); if (vai) { fs.mkdirSync(path.dirname(para), { recursive: true }); fs.renameSync(de, para) } else fs.rmSync(de, { force: true }) }
    if (vai) { const { duvidas, troca, ...x } = e;
      const velho = troca && lista.episodios.find(y => y.id === troca); if (velho) { for (const f of [velho.audio, velho.img].filter(Boolean)) fs.rmSync(p('site', f), { force: true }); lista.episodios = lista.episodios.filter(y => y !== velho) }
      lista.episodios = [{ ...x, quando: new Date().toISOString() }, ...lista.episodios.filter(y => y.id !== e.id)]; feito.pub.push(e.titulo) } else feito.fora.push(e.titulo);
    return false;
  });
  previa.atualizado = lista.atualizado = new Date().toISOString(); grava('site/previa/lista.json', previa); grava('site/lista.json', lista);
  const ids = [...texto.matchAll(/<!-- pub:([a-z0-9-]+) -->/g)].map(m => m[1]), falta = ids.filter(i => previa.episodios.some(e => e.id === i)).length;
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `mudou=${feito.pub.length + feito.fora.length > 0}\nfalta=${falta}\n`);
  console.log('publicados:', feito.pub.join(', ') || 'nenhum', '| descartados:', feito.fora.join(', ') || 'nenhum', '| faltam:', falta);
}

function tirar(id) {
  const lista = le('site/lista.json', { v: 1, episodios: [] }), e = lista.episodios.find(e => e.id === id || e.titulo === id); if (!e) { console.log('::error::Não achei esse episódio.'); process.exitCode = 1; return }
  for (const f of [e.audio, e.img].filter(Boolean)) fs.rmSync(p('site', f), { force: true });
  lista.episodios = lista.episodios.filter(x => x !== e); lista.atualizado = new Date().toISOString(); grava('site/lista.json', lista); console.log('Saiu do ar:', e.titulo);
}

const [acao, arg] = process.argv.slice(2);
if (acao === 'gravar') await gravar(Math.max(1, Math.min(12, +arg || 6)), process.env.LONGO === 'true');
else if (acao === 'aprovar') aprovar(process.env.TEXTO || '');
else if (acao === 'tirar') tirar(process.env.EPISODIO || '');
fs.rmSync(TMP, { recursive: true, force: true });
