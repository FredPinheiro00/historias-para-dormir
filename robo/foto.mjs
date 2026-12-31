/* Nenhum episódio fica sem imagem. Procura, nesta ordem:
   1. a foto principal do artigo em português; 2. a do artigo em inglês; 3. a do Wikidata; 4. outras fotos dos dois artigos; 5. uma busca no Wikimedia Commons;
   6. uma ilustração feita por IA gratuita; 7. uma lua desenhada aqui mesmo, que não depende de ninguém. */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const UA = 'HistoriasParaDormir/1.0 (https://github.com/FredPinheiro00/historias-para-dormir)';
const LIVRE = /\bCC\b|domínio público|public domain|\bPD\b|GFDL|FAL|livre/i;
/* mapas, bandeiras, brasões, gráficos e ícones não viram uma boa lua */
const FEIA = /\b(map|mapa|locator|location|flag|bandeira|coat|bras[aã]o|logo|icon|icone|symbol|diagram|chart|graph|gr[aá]fico|range|distribution|distribui|signature|assinatura|edit|commons|wiki|question|ambox|stub|audio|sound)/i;
const limpa = h => String(h || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();
const simples = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const json = async u => { const r = await fetch(u, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(40e3) }); if (!r.ok) throw Error('HTTP ' + r.status); return r.json() };
const api = (casa, o) => json(`https://${casa}/w/api.php?` + new URLSearchParams({ format: 'json', formatversion: '2', ...o }));

async function dados(casa, arquivos) {
  if (!arquivos.length) return [];
  const d = await api(casa, { action: 'query', prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiextmetadatafilter: 'LicenseShortName|Artist', iiurlwidth: '880', titles: arquivos.slice(0, 40).map(a => 'File:' + a.replace(/^[^:]+:/, '')).join('|') });
  return (d.query?.pages || []).map(p => ({ nome: p.title.replace(/^[^:]+:/, ''), i: p.imageinfo?.[0] })).filter(x => x.i);
}
const serve = ({ nome, i }) => /^image\/(jpeg|png|webp|tiff|gif|svg)/.test(i.mime) && i.width >= 320 && i.height >= 240 && LIVRE.test(i.extmetadata?.LicenseShortName?.value || '');
const boa = x => serve(x) && /^image\/(jpeg|png|tiff|webp)/.test(x.i.mime) && !FEIA.test(x.nome.replace(/[_-]/g, ' '));
const pega = ({ i }) => ({ url: i.thumburl || i.url, cred: [limpa(i.extmetadata?.Artist?.value).slice(0, 90), i.extmetadata?.LicenseShortName?.value].filter(Boolean).join(', ') });

/* devolve candidatas, uma por vez, da mais certa para a menos certa */
export async function* candidatas(wiki) {
  const tenta = async f => { try { return await f() } catch (e) { console.log('  foto:', e?.message || e); return null } };
  const em = async (casa, titulo) => (await api(casa, { action: 'query', redirects: '1', prop: 'pageimages|pageprops|langlinks|images', piprop: 'name', pilicense: 'any', ppprop: 'wikibase_item', lllang: 'en', imlimit: '60', titles: titulo })).query?.pages?.[0];
  const pt = await tenta(() => em('pt.wikipedia.org', wiki)), ingles = pt?.langlinks?.[0]?.title, en = ingles ? await tenta(() => em('en.wikipedia.org', ingles)) : null;
  for (const a of [pt?.pageimage, en?.pageimage]) if (a) for (const casa of ['commons.wikimedia.org', 'pt.wikipedia.org']) { const x = (await tenta(() => dados(casa, [a])))?.find(serve); if (x) { yield pega(x); break } }
  const q = pt?.pageprops?.wikibase_item || en?.pageprops?.wikibase_item;
  if (q) { const d = await tenta(() => json(`https://www.wikidata.org/w/api.php?` + new URLSearchParams({ action: 'wbgetclaims', entity: q, property: 'P18', format: 'json' }))), a = (d?.claims?.P18 || []).map(c => c.mainsnak?.datavalue?.value).filter(Boolean); for (const x of (await tenta(() => dados('commons.wikimedia.org', a))) || []) if (serve(x)) yield pega(x) }
  /* nas outras fotos do artigo e na busca, o nome do arquivo tem de citar o assunto */
  const chaves = [...new Set([wiki, ingles || ''].flatMap(t => simples(t).match(/[a-z]{4,}/g) || []))], cita = x => { const n = simples(x.nome); return chaves.some(k => n.includes(k.slice(0, 7))) };
  for (const p of [en, pt]) { const l = (await tenta(() => dados('commons.wikimedia.org', (p?.images || []).map(i => i.title).filter(t => /\.(jpe?g|png|tiff?|webp)$/i.test(t))))) || []; for (const x of l.filter(x => boa(x) && cita(x)).slice(0, 3)) yield pega(x) }
  const b = await tenta(() => api('commons.wikimedia.org', { action: 'query', list: 'search', srsearch: `filetype:bitmap ${ingles || wiki}`, srnamespace: '6', srlimit: '15' }));
  for (const x of ((await tenta(() => dados('commons.wikimedia.org', (b?.query?.search || []).map(r => r.title)))) || []).filter(x => boa(x) && cita(x)).slice(0, 3)) yield pega(x);
}

/* confere se é imagem de verdade e guarda em JPEG, sobre fundo branco */
export function converte(entrada, saida) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', entrada, '-filter_complex', "[0]scale='min(720,iw)':-2,format=rgba,split[a][b];[a]drawbox=c=white:t=fill:replace=1[c];[c][b]overlay,format=yuvj420p", '-frames:v', '1', '-q:v', '4', saida], { stdio: ['ignore', 'ignore', 'pipe'] });
  if (fs.statSync(saida).size < 3000) throw Error('imagem vazia');
}
async function baixa(url, saida) {
  const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(90e3) }); if (!r.ok) throw Error('HTTP ' + r.status);
  const t = saida + '.tmp'; try { fs.writeFileSync(t, Buffer.from(await r.arrayBuffer())); converte(t, saida) } finally { fs.rmSync(t, { force: true }) }
}

/* uma lua com crateras sobre o céu do aplicativo; cada episódio ganha a sua */
export function desenha(semente, saida) {
  let h = 2166136261; for (const c of semente) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const ale = () => { h = Math.imul(h ^ h >>> 15, 2246822507) >>> 0; h = Math.imul(h ^ h >>> 13, 3266489909) >>> 0; return ((h ^= h >>> 16) >>> 0) / 4294967296 };
  const W = 720, b = Buffer.alloc(W * W * 3), tons = [[239, 230, 203], [226, 214, 236], [204, 224, 236], [240, 214, 196], [212, 232, 214]][Math.floor(ale() * 5)];
  const cr = Array.from({ length: 16 }, () => { const a = ale() * 6.283, r = Math.sqrt(ale()) * 330; return [360 + Math.cos(a) * r, 360 + Math.sin(a) * r, 16 + ale() ** 2 * 90] });
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    let l = 1.02 - .3 * Math.hypot(x - 250, y - 230) / W;
    for (const [cx, cy, r] of cr) { const d = Math.hypot(x - cx, y - cy) / r; if (d < 1.12) l -= d < 1 ? .1 * Math.min(1, (1 - d) * 8) : 0; if (d > .92 && d < 1.12) l += .05 * (1 - Math.abs(d - 1.02) / .1) }
    for (let k = 0; k < 3; k++) b[(y * W + x) * 3 + k] = Math.max(0, Math.min(255, tons[k] * l));
  }
  const t = saida + '.ppm'; fs.writeFileSync(t, Buffer.concat([Buffer.from(`P6\n${W} ${W}\n255\n`), b])); try { converte(t, saida) } finally { fs.rmSync(t, { force: true }) }
}

/* sempre deixa uma imagem em "saida" e devolve o crédito; "descreve" pede à IA uma cena em inglês, para a ilustração */
export async function garanteFoto(wiki, saida, descreve) {
  const vistas = new Set();
  try { for await (const c of candidatas(wiki)) { if (vistas.has(c.url)) continue; vistas.add(c.url); try { await baixa(c.url, saida); console.log('   foto:', c.cred.slice(0, 80)); return c.cred } catch (e) { console.log('   foto não serviu:', e.message.split('\n')[0]) } } } catch (e) { console.log('   busca de foto:', e?.message) }
  let cena = wiki; try { cena = (await descreve?.(wiki)) || wiki } catch { }
  const pede = `Soft painterly illustration of ${cena}. Calm, dreamy, gentle light, centered subject, plain background, no text, no letters, no people`;
  for (let i = 0; i < 2; i++) try { await baixa(`https://image.pollinations.ai/prompt/${encodeURIComponent(pede.slice(0, 500))}?width=720&height=720&nologo=true&safe=true&seed=${7 + i}`, saida); console.log('   ilustração feita por IA'); return 'Ilustração feita por IA' } catch (e) { console.log('   ilustração:', e.message.split('\n')[0]) }
  desenha(wiki, saida); console.log('   lua desenhada'); return 'Desenho do aplicativo';
}
