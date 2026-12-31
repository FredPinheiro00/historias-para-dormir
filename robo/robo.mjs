/* Robô: sorteia temas, escreve a conversa, grava as vozes e deixa cada episódio esperando aprovação.
   Usa o mesmo código do aplicativo (robo/app), para a conversa sair igual. */
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { execFileSync } from 'node:child_process';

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
    http(id, m, u, h, b) { (m === 'POST' && u.startsWith('https://generativelanguage.googleapis.com/') ? pedeSom : pede)(m, u, h || '{}', b || '').then(r => responde(id, r.st, r.txt), e => responde(id, 0, String(e?.message || e))) },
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
  vm.runInContext(fonte + '\n;globalThis.X={ALBUM,montaCatalogo,buscaWiki,escreveConversa,gravaGemini,gemini,ouviu,temCota,numeros,longo};', ctx);
  return ctx.X;
}

/* segunda leitura: a IA compara a conversa com o artigo e aponta o que não está lá */
async function confere(X, s, papo) {
  const t = await X.gemini(`Você confere fatos. Compare a CONVERSA com o ARTIGO. Liste só afirmações factuais da conversa sobre o assunto que contrariam o artigo ou que não aparecem nele. Ignore piadas, opiniões, palpites errados que o outro corrige e conversa entre os dois. Responda só com um JSON: uma lista de frases curtas em português, ou [] se estiver tudo certo.\n\nARTIGO:\n${s.paragrafos.join('\n')}\n\nCONVERSA:\n${papo.map(f => f.q + ': ' + f.t).join('\n')}`, 1);
  const m = t.match(/\[[\s\S]*\]/); if (!m) return ['a conferência automática não respondeu']; try { return JSON.parse(m[0]).map(String).slice(0, 6) } catch { return ['a conferência automática não respondeu'] }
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

async function gravar(quantos, longo) {
  const chave = process.env.GEMINI_API_KEY; if (!chave) { console.log('::notice::Falta a chave do Google. Veja o passo a passo no README.'); return }
  const X = app(chave); X.longo(longo); const previa = le('site/previa/lista.json', { v: 1, episodios: [] }), feitos = new Set(estado.feitos), novos = [];
  const esperando = previa.episodios.length; if (esperando >= 30) { console.log('::notice::Já há 30 episódios esperando aprovação.'); return }
  const album = longo ? [] : X.ALBUM.filter(a => !feitos.has(slug(a.wiki)));
  if (!album.length || quantos > album.length) await X.montaCatalogo();
  /* para antes do limite do GitHub, para dar tempo de guardar o que já gravou */
  let falhas = 0; const fim = Date.now() + 135 * 60e3;
  while (novos.length < quantos && falhas < 3 && X.temCota() && Date.now() < fim) {
    let s = album.shift();
    if (!s) try { [s] = await X.buscaWiki({ S: { w: {} }, Q: [...previa.episodios, ...novos], quantos: 1 }) } catch (e) { console.log('busca:', e?.message || e?.code) }
    if (!s) { falhas++; continue }
    const id = slug(s.wiki); X.ouviu(s.wiki); if (feitos.has(id)) continue;
    console.log('•', s.titulo);
    try {
      let papo = s.papo?.length ? s.papo : null, duvidas = [];
      for (let i = 0; !papo || i < 1; i++) {
        const c = papo || await X.escreveConversa(s); duvidas = await confere(X, s, c);
        if (!s.papo?.length && duvidas.length && i < 1) { console.log('  refazendo:', duvidas.join(' | ')); continue }
        papo = c;
      }
      const cru = await X.gravaGemini(papo, s), mp3 = p('site/previa/episodios', id + '.mp3'); fs.mkdirSync(path.dirname(mp3), { recursive: true });
      ff(...(cru.endsWith('.pcm') ? ['-f', 's16le', '-ar', '24000', '-ac', '1'] : []), '-i', cru, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '24000', '-ac', '1', '-b:a', '64k', mp3);
      const seg = Math.round(+execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp3]).toString());
      const palavras = papo.reduce((a, f) => a + f.t.split(/\s+/).length, 0), previsto = palavras / 2.7;
      console.log('  ', papo.length, 'falas,', palavras, 'palavras,', seg, 's');
      if (seg < 20 || !process.env.ROBO_TESTE && (seg < previsto * .6 || seg > previsto * 1.8)) throw Error('duração estranha: ' + seg + ' s, esperava uns ' + Math.round(previsto) + ' s');
      const img = await capa(s, id);
      novos.push({ id, titulo: s.titulo, wiki: s.wiki, url: s.url, tema: s.tema, tags: s.tags || [], img: img ? 'capas/' + id + '.jpg' : '', cred: img ? s.cred : '', audio: 'episodios/' + id + '.mp3', seg, papo: papo.map(f => ({ q: f.q, t: f.t })), quando: new Date().toISOString(), duvidas });
      feitos.add(id); falhas = 0;
      /* grava a cada episódio, para não perder nada se parar no meio */
      previa.episodios.push(novos.at(-1)); previa.atualizado = new Date().toISOString(); grava('site/previa/lista.json', previa); estado.feitos = [...feitos]; salvaEstado();
    } catch (e) { falhas++; console.log('  não deu:', e?.message || e?.code || e) }
  }
  salvaEstado();
  if (!novos.length) { console.log('::notice::Nenhum episódio novo desta vez.'); if (falhas) process.exitCode = 1; return }
  const limpa = t => String(t).replace(/[<>\[\]`*_|\n]/g, ' ').replace(/@/g, '').trim();
  fs.writeFileSync(path.join(process.env.RUNNER_TEMP || TMP, 'aprovar.md'), 'Ouça e marque a caixinha. Só o que você marcar em **Publicar** vai para o aplicativo.\n\n' + novos.map(e =>
    `### ${limpa(e.titulo)}\n[▶ Ouvir](${ENDERECO}?previa=${e.id}) · ${Math.floor(e.seg / 60)} min ${e.seg % 60} s · [Wikipédia](${e.url})\n${e.duvidas.length ? '\n⚠️ Vale conferir: ' + e.duvidas.map(limpa).join('; ') + '\n' : ''}\n- [ ] Publicar <!-- pub:${e.id} -->\n- [ ] Descartar <!-- fora:${e.id} -->\n`).join('\n'));
  console.log('Prontos para aprovar:', novos.map(e => e.titulo).join(', '));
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
    if (vai) { const { duvidas, ...x } = e; lista.episodios = [{ ...x, quando: new Date().toISOString() }, ...lista.episodios.filter(y => y.id !== e.id)]; feito.pub.push(e.titulo) } else feito.fora.push(e.titulo);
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
