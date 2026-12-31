/* Ponte com o Android e fontes gratuitas: Wikipédia, Agência Brasil e IA para escrever as conversas */
const N=window.Android,pedidos=new Map();let nped=0,comando=null;
window.__http=(id,st,txt)=>{const p=pedidos.get(id);pedidos.delete(id);if(!p)return;st?p.ok({st,txt}):p.no({code:'rede',message:txt})};
window.__cmd=c=>comando?.(c);const aoComando=f=>{comando=f};
const http=(url,o={})=>N?new Promise((ok,no)=>{const id=++nped;pedidos.set(id,{ok,no});N.http(id,o.method||'GET',url,JSON.stringify(o.headers||{}),o.body||'')}):fetch(url,o).then(async r=>({st:r.status,txt:await r.text()}),e=>{throw{code:'rede',message:String(e)}});
let ultimo='';const midia=(st,t,s)=>{const k=st+t+s;if(k===ultimo)return;ultimo=k;try{N?.estado(st,t,s)}catch{}};
const chave=()=>{try{return localStorage.getItem('chave-gemini')||''}catch{return''}},salvaChave=v=>{try{localStorage.setItem('chave-gemini',v)}catch{}};

/* vozes brasileiras do Android: lista, descobre se é masculina ou feminina medindo o tom, e grava frase a frase */
const chama=(f,...a)=>new Promise((ok,no)=>{const id=++nped;pedidos.set(id,{ok,no});N[f](id,...a)});
let vozesBR=[],ctxOff=null;const VK='vozes-br-2';
let escolhidas={};try{escolhidas=JSON.parse(localStorage.getItem('vozes-lc')||'{}')}catch{}
const escolheVoz=(q,v)=>{escolhidas[q]=v;try{localStorage.setItem('vozes-lc',JSON.stringify(escolhidas))}catch{}};
const nomeVoz=(v,i)=>`${v.g==='f'?'Feminina':v.g==='m'?'Masculina':'Voz'} ${vozesBR.slice(0,i+1).filter(x=>x.g===v.g).length}${v.rede?', pela internet':', sem internet'}`;
/* tira o silêncio das pontas */
function apara(a,sr){let i=0,j=a.length-1;while(i<j&&Math.abs(a[i])<.008)i++;while(j>i&&Math.abs(a[j])<.008)j--;const f=Math.round(sr*.03);return a.slice(Math.max(0,i-f),Math.min(a.length,j+f*2))}
/* deixa todas as vozes no mesmo volume */
function iguala(a){let q=0,n=0,p=0;for(const x of a){const m=Math.abs(x);if(m>.01){q+=x*x;n++}if(m>p)p=m}if(!n)return a;const g=Math.min(.16/Math.sqrt(q/n),.95/p,6);return a.map(x=>x*g)}
async function vozAndroid(texto,voz,vel){
  const r=await Promise.race([chama('sintetiza',texto,voz,vel),new Promise((_,no)=>setTimeout(()=>no({code:'voz',message:'demorou'}),12e3))]);
  const b=await(await fetch(r.txt)).arrayBuffer();try{N.apaga(r.txt)}catch{}
  if(b.byteLength<1000)throw{code:'voz',message:'vazio'};
  ctxOff??=new OfflineAudioContext(1,1,24000);const d=await ctxOff.decodeAudioData(b);
  return{a:apara(d.getChannelData(0),d.sampleRate),sr:d.sampleRate};
}
function tom({a,sr}){ /* frequência fundamental mediana */
  const f=[],N2=Math.round(sr*.04),lo=Math.floor(sr/320),hi=Math.ceil(sr/75);
  for(let s=0;s+N2+hi<a.length;s+=N2){let e=0;for(let i=0;i<N2;i++)e+=a[s+i]*a[s+i];if(e/N2<4e-4)continue;let m=0,k=0;
    for(let l=lo;l<=hi;l++){let c=0,e2=0;for(let i=0;i<N2;i+=2){c+=a[s+i]*a[s+i+l];e2+=a[s+i+l]*a[s+i+l]}c/=Math.sqrt(e*e2/2+1e-9);if(c>m*1.03){m=c;k=l}}if(m>.45)f.push(sr/k)}
  f.sort((x,y)=>x-y);return f.length?f[f.length>>1]:0;
}
let pronto;const vozesOk=new Promise(r=>pronto=r); /* libera assim que houver uma feminina e uma masculina */
const vozesFim=(async()=>{
  if(!N)return;
  try{
    const l=JSON.parse((await Promise.race([chama('vozes'),new Promise((_,no)=>setTimeout(()=>no({code:'voz'}),15e3))])).txt).filter(v=>!v.falta);
    let c={};try{c=JSON.parse(localStorage.getItem(VK)||'{}')}catch{}
    /* a mesma voz aparece em versão local e pela internet; a da internet costuma ser melhor */
    l.sort((a,b)=>b.rede-a.rede||b.q-a.q||a.n.localeCompare(b.n));
    let i=0;const L2=l.slice(0,14);for(const v of L2){i++;if(!c[v.n.replace(/-(network|local)$/,'')])faz('vozes',`Conhecendo as vozes do celular: ${i} de ${L2.length}`);
      const base=v.n.replace(/-(network|local)$/,'');
      if(!c[base])try{const h=tom(await vozAndroid('Boa noite, tudo bem com você? Hoje eu trouxe uma história curiosa.',v.n,1));if(h)c[base]=h>162?'f':'m'}catch(e){console.warn('amostra',v.n,e?.message)}
      if(c[base]||v.n===l[0].n)vozesBR.push({...v,g:c[base]||''});
      if(['f','m'].every(g=>vozesBR.some(x=>x.g===g)))pronto();
    }
    try{localStorage.setItem(VK,JSON.stringify(c))}catch{}
  }catch(e){console.warn('vozes',e?.message||e?.code)}
})().finally(()=>{fim('vozes');anota('vozes: '+vozesBR.map(v=>v.n+' '+v.g).join(', '));pronto()});
const vozDe=q=>{const e=escolhidas[q];if(e==='n'||vozesBR.some(v=>v.n===e))return e;const g=q==='L'?'f':'m',v=vozesBR.find(v=>v.g===g);return v?v.n:q==='L'&&vozesBR.length?vozesBR[0].n:'n'};
const vozReserva=(q,v)=>{const b=v.replace(/-(network|local)$/,''),g=vozesBR.find(x=>x.n===v)?.g;return(vozesBR.find(x=>x.n!==v&&x.n.startsWith(b)&&!x.rede)||vozesBR.find(x=>x.n!==v&&x.g===g&&!x.rede))?.n||'n'};

/* ---- tudo que o app faz ou espera passa por aqui, para aparecer na tela e no diagnóstico ---- */
const Ativ=new Map(),etapas=new Map(),diario=[];let aoAtiv=()=>{};
const anota=t=>{diario.push(new Date().toLocaleTimeString('pt-BR')+' '+t);if(diario.length>120)diario.shift()};
const faz=(k,t)=>{const v=Ativ.get(k);if(v?.t!==t){anota(t);Ativ.set(k,{t,d:Date.now()});aoAtiv()}};
const fim=k=>{if(Ativ.delete(k))aoAtiv()};
const etapa=(s,n,t,est)=>{if(!s)return;const v=etapas.get(s.url);if(v?.t!==t){anota(s.titulo+': '+t);etapas.set(s.url,{n,t,est,d:Date.now()});aoAtiv()}};
{const w=console.warn;console.warn=(...a)=>{anota('! '+a.map(x=>typeof x==='string'?x:x?.message||x?.code||JSON.stringify(x)).join(' ').slice(0,300));w(...a)}}
addEventListener('error',e=>anota('!! '+e.message+' '+(e.filename||'').split('/').pop()+':'+e.lineno));addEventListener('unhandledrejection',e=>anota('!! '+(e.reason?.message||e.reason?.code||e.reason)));
const semTag=h=>{const d=new DOMParser().parseFromString(h||'','text/html');return d.body.textContent.replace(/\s+/g,' ').trim()};
/* corta em parágrafos curtos, até cerca de 430 palavras */
function trechos(ps,max=430){
  const out=[];let n=0;
  for(const p of ps){
    if(n>=max)break;let b='';
    for(const f of p.match(/[^.!?]+(?:[.!?]+(?=\s|$|["”»)])["”»)]*|[.!?](?=\S)|$)+\s*/g)||[p]){
      if(b&&(b+f).split(' ').length>75){out.push(b.trim());n+=b.split(' ').length;b=''}b+=f}
    if(b.trim()){out.push(b.trim());n+=b.split(' ').length}
  }
  return out;
}

/* ---------- Wikipédia ---------- */
const API='https://pt.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&action=query&';
const wq=async q=>{const r=await http(API+q);if(r.st!==200)throw{code:'rede'};return JSON.parse(r.txt).query?.pages||[]};
const SEMENTE={Natureza:'Ornitorrinco','Espaço':'Voyager Golden Record',Enigmas:'Manuscrito Voynich',Arqueologia:'Göbekli Tepe',Lugares:'Salar de Uyuni','Invenções':'Máquina de Anticítera',Oceanos:'Fossa das Marianas','Ciência':'Sinestesia',Arte:'Arte rupestre','Línguas':'Pedra de Roseta','Música':'Theremin',Brasil:'Parque Nacional dos Lençóis Maranhenses'};
const TEMA={'Biblioteca de Alexandria':'Arqueologia','Turritopsis dohrnii':'Natureza','Relâmpago do Catatumbo':'Lugares','Voyager Golden Record':'Espaço','Paradoxo de Fermi':'Espaço','Rio Hamza':'Brasil','Pando (árvore)':'Natureza','Fossa das Marianas':'Oceanos','Linhas de Nasca':'Arqueologia','Sinal Wow!':'Espaço','Salar de Uyuni':'Lugares','Banco Mundial de Sementes de Esvalbarde':'Lugares','Ilha de Páscoa':'Arqueologia','Sinestesia':'Ciência','Efeito borboleta':'Ciência','Bioluminescência':'Oceanos','Polvo':'Oceanos'};
const PESADO=/\b(guerra|massacre|genoc[ií]dio|assassin|homic[ií]dio|suic[ií]dio|estupro|terroris|nazis|holocausto|atentado|tortura|execuç|serial|doença|síndrome|câncer|desastre|acidente)/i;
function limpaWiki(t){
  t=t.split(/\n=+\s*(?:Ver também|Referências|Notas|Bibliografia|Ligações externas|Leitura adicional|Galeria)[^\n]*/i)[0];
  return t.split('\n').filter(l=>!/^=+/.test(l)).map(l=>{let a;do{a=l;l=l.replace(/\s*[(\[][^()\[\]]*[)\]]/g,'')}while(a!==l);
    return l.replace(/[\u00a0\u202f\u2009]/g,' ').replace(/(\d) (?=\d{3}(?!\d))/g,'$1.').replace(/\s+([,.;:])/g,'$1').replace(/\s+/g,' ').trim()}).filter(l=>l.length>90&&/[.!?]["”»]?$/.test(l));
}
async function faixaWiki(titulo,tema){
  faz('busca','Lendo “'+titulo+'” na Wikipédia');
  const[p]=await wq('redirects=1&prop=extracts|info|langlinkscount|pageviews|pageimages&explaintext=1&exsectionformat=wiki&pvipdays=8&piprop=thumbnail|name&pithumbsize=880&titles='+encodeURIComponent(titulo));
  if(!p||p.missing)return null;const paragrafos=trechos(limpaWiki(p.extract||''),LONGO?1500:430);if(paragrafos.join(' ').length<(LONGO?2500:500))return null;
  let cred='';if(p.pageimage)try{const[i]=await wq('prop=imageinfo&iiprop=extmetadata&iiextmetadatafilter=LicenseShortName|Artist&titles='+encodeURIComponent('Ficheiro:'+p.pageimage));const m=i?.imageinfo?.[0]?.extmetadata;if(m)cred=[semTag(m.Artist?.value).slice(0,90),m.LicenseShortName?.value].filter(Boolean).join(', ')}catch{}
  const v=Object.values(p.pageviews||{}).filter(x=>x!=null).slice(-7).reduce((a,b)=>a+b,0),med=DADOS[titulo]?DADOS[titulo].map((x,i)=>i===1&&x==null?v||null:x):[p.langlinkscount||1,v,p.length,null,null];
  return{wiki:DADOS[titulo]?titulo:p.title,titulo:p.title,url:'https://pt.wikipedia.org/wiki/'+encodeURIComponent(p.title.replace(/ /g,'_')),tema,tags:[p.title.toLowerCase()],img:cred?p.thumbnail?.source:'',cred,med,paragrafos,motivo:''};
}
/* ---------- catálogo: os melhores verbetes, em levas de 500 ----------
   Candidatos: lista de artigos incomuns da Wikipédia em inglês que existem em português,
   mais os artigos destacados e os artigos bons da Wikipédia em português. */
const LEVA=500,CK='catalogo-1';
const BLOQ=/\b(fálic\w*|falo|erótic\w*|erotismo|genit\w*|nudez|nudismo|orgasmo|prostitu\w*|bordel|castração|vibrador|masturb\w*|filmes?|álbu[mn]s?|canç(ão|ões)|singles?|telenovelas?|minissérie|séries? de|sitcom|temporada|epis[óo]dios?|jogos? eletr|videojogos?|futebol\w*|futsal|basquete\w*|clube|campeonato|copa d|liga|edição d|fórmula 1|piloto|lutador\w*|wrest\w*|at(or|riz)|cantor\w*|rapper|girl group|boy band|banda|modelo|apresentador\w*|youtuber|polític[oa]s?|presidente|ministr[oa]|senador\w*|deputad\w*|eleiç\w+|partido|militar\w*|general|almirante|coronel|batalhas?|guerras?|conflito|cerco|bombard\w*|massacre\w*|homic\w*|famil?ic\w*|assassin\w*|assass\w*|crimes?|criminos\w*|suic\w*|terror\w*|estupr\w*|abuso|sexo|sexua\w*|porn\w*|petplay|bdsm|pênis|vagina|vulgar|palavrão|drogas?|psicoativ\w*|cannabis|câncer|cancro|tumor\w*|doenças?|síndrome|transtorno|infecç\w*|pandemia|epidemia|munic[íi]pio|unidade federativa|rodovia|autoestrada|estação d[eoa] (metr|trem)\w*|ironclad|encouraçado|cruzador|contratorpedeiro|destr[óo]ier|porta-aviões|caça|fuzil|metralhadora|míssil|regimento|brigada|infantaria|nazi\w*|holocausto|genoc\w*|escravi\w*|racis\w*|aborto|execuç\w*|tortura\w*|canibal\w*|necrof\w*|zoof\w*|acidente|desastre|naufrágio|atentado|seita|caralho|merda|foda|boceta|buceta|puta|cu)\b/i;
const NOBRE=/\b(rei|rainha|imperador|imperatriz|príncipe|princesa|duque|duquesa|conde|condessa|marquês|papa|cardeal|bispo|filh[oa] de|esposa de|nobre)\b/i;
const GENTE=/\b(escritor\w*|poeta|pintor\w*|compositor\w*|músic[oa]|escultor\w*|arquitet[oa]|filósof[oa]|historiador\w*|cientista|físic[oa]|matemátic[oa]|engenheir[oa]|jornalista|empres[áa]ri[oa]|médic[oa]|advogad[oa]|economista|botânic[oa]|zoólog[oa]|professor\w*)\b/i;
const TIPOS=[
  ['Espaço',.8,/\b(planetas?|satélite natural|lua d|estrelas?|galáxias?|nebulosa|cometas?|asteroides?|sonda|constelaç\w+|buraco negro|sistema solar|espacial|astron\w+|exoplaneta|supernova|telescópio)\b/i],
  ['Oceanos',.8,/\b(oceano\w*|marinh[oa]s?|mar|baleias?|tubar\w+|golfinhos?|polvos?|lulas?|medusas?|recife|corais|abissal|peixes?|cetáceos?|crustáceos?|moluscos?)\b/i],
  ['Natureza',.75,/\b(espécies?|gênero de|género de|famíli?a de|aves?|mamífer\w+|répte?is?|anfíbios?|insetos?|aranhas?|dinossauros?|fóssil|fósseis|árvores?|plantas?|fungos?|cogumelos?|animal|animais|primatas?|felin\w+|raça de|flores?|orquídeas?|extint[oa]s?|fenômeno|meteorológic\w+|atmosféric\w+)\b/i],
  ['Arqueologia',.85,/\b(arqueológic\w+|ruínas?|pirâmides?|megal\w+|templo|tumba|necrópole|múmias?|artefato|civilização|antig[oa] (egito|roma|grécia|cidade)|maias?|astecas?|incas?|pré-históric\w+|neolític\w+|sumér\w+)\b/i],
  ['Línguas',.7,/\b(línguas?|idiomas?|dialeto|alfabeto|escrita|palavras?|gramática|linguíst\w+|pangrama|provérbio|palíndromo)\b/i],
  ['Enigmas',.85,/\b(mist[ée]rio\w*|enigma\w*|lend(a|ário)\w*|mit(o|ologia|ológic\w+)|folclor\w+|criatura|fantasma|manuscrito|código|criptogra\w+|hipótese|paradoxos?|ilusão|não identificad\w+|embuste|fraude|farsa)\b/i],
  ['Invenções',.7,/\b(invenç\w+|máquinas?|dispositivos?|instrumentos?|aparelhos?|tecnologia|relógios?|aeronave|computador\w*|robôs?|motor|locomotiva|dirigível|protótipo)\b/i],
  ['Lugares',.7,/\b(ilhas?|vulc\w+|cavernas?|grutas?|desertos?|montanhas?|montes?|lagos?|rios?|cataratas?|cachoeiras?|parques?|florestas?|geleiras?|cânion|vale|cidades?|vilas?|aldeia|pontes?|torres?|castelos?|palácios?|farol|edifícios?|estruturas?|jardins?|micronação|enclave)\b/i],
  ['Música',.5,/\b(music\w+|ópera|sinfonia|concerto|melodia|gênero musical|instrumento musical)\b/i],
  ['Arte',.6,/\b(pintura|quadro|escultura|obra|romance|livro|poema|conto|artístic\w+|arte|museu|estilo arquitet\w+)\b/i],
  ['Comida',.6,/\b(comida|prato|queijos?|bebidas?|frut[oa]s?|pão|culinári\w+|gastron\w+|doce|bolo|café|chocolate|especiaria)\b/i],
  ['Ciência',.7,/\b(efeito|teoria|teorema|física|químic\w+|elemento|partículas?|matemátic\w+|números?|experimentos?|biológic\w+|cérebro|psicol\w+|cognitiv\w+|genétic\w+|geológic\w+|mineral|unidade de|fóssil)\b/i],
  ['História',.55,/\b(históri\w+|império|século|dinastia|expedição|exploraç\w+|viagem|evento|tradição|costume|festival)\b/i]];
function avalia(titulo,desc,base,qual){
  const t=titulo+' '+(desc||'');if(BLOQ.test(t)||/^(Lista|Anexo|Ficheiro|Categoria|\d{1,4}$)/.test(titulo))return null;
  const h=TIPOS.find(x=>x[2].test(t));let e=h?h[1]:.35,tema=h?h[0]:base||'História';
  if(/\b(país|estado d|província|capital d|continente|região)\b/i.test(desc||''))e=Math.min(e,.35);
  if(NOBRE.test(t)||GENTE.test(desc||''))e=Math.min(e,.3);
  if(/brasil/i.test(t)&&e>.3)tema='Brasil';
  if(base){e=1;if(!h||!['Espaço','Oceanos','Natureza','Arqueologia'].includes(tema))tema=tema==='Brasil'?tema:base}
  return{e:Math.round(e*10),tema,q:qual};
}
let cat=null,catPct=0,catFaz=null,aoCatalogo=()=>{};
try{cat=JSON.parse(localStorage.getItem(CK)||'null')}catch{}
if(cat)cat.o=new Set(cat.o);
const gravaCat=()=>{try{localStorage.setItem(CK,JSON.stringify({...cat,o:[...cat.o]}))}catch(e){console.warn('catálogo',e?.message)}};
const INCOMUNS=[['Science','Ciência'],['Places and infrastructure','Lugares'],['History','História'],['Language','Línguas'],['Mathematics and numbers','Ciência'],['Technology, inventions and products','Invenções'],['Folklore','Enigmas'],['Food','Comida'],['Popular culture, entertainment and the arts','Arte'],['Religion and spirituality','Enigmas'],['Society, economy and law','História']];
const pega=async u=>{for(let i=0;i<3;i++){try{const r=await http(u);if(r.st===200)return JSON.parse(r.txt)}catch(e){if(i===2)throw e}await new Promise(r=>setTimeout(r,1500*(i+1)))}throw{code:'rede'}};
const lotes=(a,n=50)=>Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,i*n+n));
const notaCat=(l,b,e,q)=>30*e/10+20*lgc(l,5,150)+10*lgc(b,2000,160000)+(q==='d'?6:q==='b'?3:0);
const lgc=(x,a,b)=>Math.max(0,Math.min(1,Math.log(x/a)/Math.log(b/a)));
/* monta em segundo plano, um pedido por vez, uma única vez */
function montaCatalogo(){
  if(cat?.pronto||catFaz)return catFaz||Promise.resolve();
  catFaz=(async()=>{
    const m=new Map(),EN='https://en.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&',PT='https://pt.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&';
    const poe=(p,base,q)=>{if(!p||p.missing||(p.length||0)<5000||(p.langlinkscount||0)<4)return;const a=avalia(p.title,p.description,base,q);if(!a)return;
      const l=p.langlinkscount,n=notaCat(l,p.length,a.e,q),v=m.get(p.title);if(!v||v[2]<n)m.set(p.title,[p.title,a.tema,Math.round(n*10)/10,l,p.length,a.e])};
    const passo=(v)=>{catPct=Math.min(99,Math.round(v));Ativ.set('catalogo',{t:'Montando a lista dos 500 melhores artigos: '+catPct+'%',d:Date.now()});aoAtiv();aoCatalogo()};
    /* incomuns */
    const en=new Map();let i=0;
    for(const[sub,tema]of INCOMUNS){try{const j=await pega(EN+'action=parse&prop=wikitext&page='+encodeURIComponent('Wikipedia:Unusual articles/'+sub));for(const x of(j.parse?.wikitext||'').matchAll(/'''\s*\[\[([^\]|#]+)/g))if(!en.has(x[1]))en.set(x[1],tema)}catch(e){if(e?.code==='rede'&&!i)throw e}passo(++i/INCOMUNS.length*8)}
    const pt=new Map(),L=lotes([...en.keys()]);i=0;
    for(const b of L){try{const j=await pega(EN+'action=query&redirects=1&prop=langlinks&lllang=pt&lllimit=max&titles='+encodeURIComponent(b.join('|')));
      const volta=new Map();for(const r of[...(j.query?.normalized||[]),...(j.query?.redirects||[])])volta.set(r.to,volta.get(r.from)||r.from);
      for(const p of j.query?.pages||[])if(p.langlinks?.[0])pt.set(p.langlinks[0].title,en.get(p.title)||en.get(volta.get(p.title))||'Ciência')}catch{}passo(8+ ++i/L.length*32)}
    const M=lotes([...pt.keys()]);i=0;
    for(const b of M){try{const j=await pega(PT+'action=query&redirects=1&prop=info|langlinkscount|description&titles='+encodeURIComponent(b.join('|')));const de=new Map((j.query?.redirects||[]).map(r=>[r.to,r.from]));for(const p of j.query?.pages||[])poe(p,pt.get(p.title)||pt.get(de.get(p.title))||'Ciência','')}catch{}passo(40+ ++i/M.length*20)}
    /* destacados e bons */
    i=0;for(const[c,q]of[['!Artigos destacados','d'],['!Artigos bons','b']]){let cont='';do{let j;try{j=await pega(PT+'action=query&generator=categorymembers&gcmtype=page&gcmlimit=50&prop=info|langlinkscount|description&gcmtitle='+encodeURIComponent('Categoria:'+c)+(cont?'&gcmcontinue='+encodeURIComponent(cont):''))}catch{break}for(const p of j.query?.pages||[])poe(p,'',q);cont=j.continue?.gcmcontinue||'';passo(60+ ++i/75*39)}while(cont&&i<120)}
    if(m.size<100)throw{code:'rede'};
    cat={pronto:Date.now(),n:LEVA,lista:[...m.values()].sort((a,b)=>b[2]-a[2]),o:cat?.o||new Set()};gravaCat();catPct=100;anota('lista pronta: '+m.size);aoCatalogo();
  })().catch(e=>{console.warn('catálogo',e?.message||e?.code||e)}).finally(()=>{catFaz=null;fim('catalogo')});
  return catFaz;
}
const ouviu=t=>{if(!t)return;if(!cat)cat={n:LEVA,lista:[],o:new Set()};if(!cat.o.has(t)){cat.o.add(t);gravaCat()}};
const levaAtual=()=>cat?.pronto?cat.lista.slice(0,cat.n):[];
const contagem=()=>{const l=levaAtual();return{total:l.length,ouvidas:l.filter(x=>cat.o.has(x[0])).length,leva:Math.ceil((cat?.n||LEVA)/LEVA)}};
const livres=Q=>{const f=new Set(Q.map(q=>q.wiki));return levaAtual().filter(x=>!cat.o.has(x[0])&&!f.has(x[0]))};
/* acabou a leva: entra a próxima; se o catálogo todo acabou, procura parecidos com os já ouvidos */
let novaLeva=false;
async function garanteLeva(Q){
  if(!cat?.pronto||livres(Q).length)return;
  cat.n+=LEVA;novaLeva=true;
  if(cat.lista.length<cat.n-LEVA+50){
    const tem=new Set(cat.lista.map(x=>x[0])),base=cat.lista.slice().sort(()=>Math.random()-.5),novos=[];
    for(const s of base.slice(0,40)){if(novos.length>=LEVA)break;try{const ps=await wq('generator=search&gsrlimit=50&prop=info|langlinkscount|description&gsrsearch='+encodeURIComponent('morelike:'+s[0]));
      for(const p of ps){if(tem.has(p.title)||(p.length||0)<5000||(p.langlinkscount||0)<8)continue;const a=avalia(p.title,p.description,'','');if(a){tem.add(p.title);novos.push([p.title,a.tema,Math.round(notaCat(p.langlinkscount,p.length,a.e,'')*10)/10,p.langlinkscount,p.length,a.e])}}}catch{}}
    cat.lista.push(...novos.sort((a,b)=>b[2]-a[2]));
  }
  gravaCat();
}
/* sorteio sem repetir, alternando os temas; tema recusado aparece menos, tema marcado um pouco mais */
function sorteia(Q,S,k,ultimoTema){
  let l=livres(Q);const out=[];
  while(out.length<k&&l.length){
    const p=l.map(x=>(x[1]===ultimoTema?.15:1)*((S.w[x[1]]||0)<=-2?.2:1));let r=Math.random()*p.reduce((a,b)=>a+b,0),i=0;while(i<l.length-1&&(r-=p[i])>0)i++;
    out.push(l[i]);ultimoTema=l[i][1];l=l.filter((_,j)=>j!==i);
  }
  for(const x of out)DADOS[x[0]]??=[x[3],null,x[4],x[5],null];
  return out;
}
async function buscaWiki(o){faz('busca',o.want?'Procurando o artigo':'Sorteando artigos da Wikipédia');try{return await buscaWiki0(o)}finally{fim('busca')}}
async function buscaWiki0({want,S,Q,quantos=3}){
  const tema=t=>cat?.lista?.find(x=>x[0]===t)?.[1]||TEMA[t]||'Ciência';
  if(want){const f=await faixaWiki(want,tema(want));return f?[f]:[]}
  if(!cat?.pronto)await Promise.race([montaCatalogo(),new Promise(r=>setTimeout(r,90e3))]);
  let cand;
  if(cat?.pronto){await garanteLeva(Q);cand=sorteia(Q,S,8,Q.at(-1)?.tema).map(x=>[x[0],x[1]])}
  else cand=Object.keys(DADOS).filter(t=>!Q.some(q=>q.wiki===t)&&!cat?.o.has(t)).sort(()=>Math.random()-.5).slice(0,8).map(t=>[t,tema(t)]);
  const out=[];let erro;for(const[t,g]of cand){if(out.length>=quantos)break;try{const f=await faixaWiki(t,g);if(f)out.push(f);else ouviu(t)}catch(e){erro=e}}
  if(!out.length&&erro)throw erro;return out;
}

/* ---------- conversa de podcast ---------- */
const numeros=t=>(t.replace(/(\d)[.\s](?=\d{3}(?!\d))/g,'$1').match(/\d+(?:,\d+)?/g)||[]);
/* ---- Gemini, com a chave gratuita da pessoa ---- */
const GEM='https://generativelanguage.googleapis.com/v1beta/models/';
const hoje=()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/Los_Angeles'}); /* a cota do Google vira à meia-noite do Pacífico */
let cotaSom='';try{cotaSom=localStorage.getItem('cota-som')||''}catch{}
const liberaGemini=()=>{cotaSom='';try{localStorage.removeItem('cota-som')}catch{}};
const lsg=(k,d)=>{try{return localStorage.getItem(k)??d}catch{return d}},lss=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
const soWifi=()=>lsg('estudio-wifi','1')==='1';let forcaRede=false;
const temCota=()=>!!(N&&chave()&&cotaSom!==hoje());
const geminiLivre=()=>temCota()&&(forcaRede||!soWifi()||N.wifi());
const cabG=()=>({'content-type':'application/json','x-goog-api-key':chave()});
async function gemini(prompt,rapido){
  let erro;for(const mod of rapido?['gemini-3.5-flash-lite','gemini-3.8-flash']:['gemini-3.8-flash','gemini-3.5-flash-lite'])try{
    const r=await http(GEM+mod+':generateContent',{method:'POST',headers:cabG(),body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}]})});
    if(r.st===200){const t=(JSON.parse(r.txt).candidates?.[0]?.content?.parts||[]).filter(p=>!p.thought).map(p=>p.text||'').join('');if(t)return t}
    erro={code:'ia',message:mod+' '+r.st,aviso:/API key not valid|API_KEY_INVALID/.test(r.txt)?'O Google não reconheceu a chave. Confira se copiou o código inteiro.':r.st===429?'A cota gratuita de texto acabou por agora.':r.st===403?'O Google recusou a chave. Crie outra na página de chaves.':''};
    if(/API key/.test(r.txt))break;
  }catch(e){erro={code:'rede',message:e?.message,aviso:'Sem conexão com o Google agora.'}}
  throw erro;
}
const filaSom=[];let gravandoSom=null;
function proximoSom(){if(gravandoSom||!filaSom.length)return;const i=Math.max(0,filaSom.findIndex(x=>x.prio())),j=filaSom.splice(i,1)[0];gravandoSom=j;j.faz().then(j.ok,j.no).finally(()=>{gravandoSom=null;proximoSom()});for(const x of filaSom)etapa(x.s,2,'Na fila: terminando de gravar outro episódio',90)}
/* grava o episódio inteiro de uma vez, com as duas vozes na mesma sala */
function gravaGemini(fs,s,prio=()=>false){
  return new Promise((ok,no)=>{if(gravandoSom)etapa(s,2,'Na fila: terminando de gravar outro episódio',120);filaSom.push({s,prio,ok,no,faz:async()=>{
    etapa(s,2,'Gravando as vozes no Google',90);
    const papo=fs.some(f=>f.q==='C'),n=fs.length;
    /* mesmo tom do começo ao fim: o ouvinte estranha quando a voz tenta dar sono */
    const jeito=q=>papo?(q==='L'?'brasileira, conversando com um amigo num podcast, voz próxima e calorosa, fala devagar, sem pressa, com pausas naturais entre as frases':'brasileiro, curioso, atento e divertido, conversando com uma amiga num podcast, voz próxima e calma, fala devagar, sem pressa, sem exagero'):'brasileira, contando uma história, voz calma e próxima, ritmo natural';
    const V={L:'Aoede',C:'Puck'},NM={L:'Lia',C:'Caio'};
    const parts=fs.map((f,i)=>({text:f.g||f.t,speech_metadata:{...(papo?{speaker:NM[f.q]}:{}),style:jeito(f.q)}}));
    const speechConfig=papo?{multiSpeakerVoiceConfig:{speakerVoiceConfigs:['L','C'].map(q=>({speaker:NM[q],voiceConfig:{prebuiltVoiceConfig:{voiceName:V[q]}}}))}}:{voiceConfig:{prebuiltVoiceConfig:{voiceName:V.L}}};
    const corpo=JSON.stringify({contents:[{role:'user',parts}],generationConfig:{responseModalities:['AUDIO'],speechConfig}});
    let r,cheias=0;for(let vez=0;vez<2;vez++){cheias=0;for(const mod of['gemini-3.8-flash-tts','gemini-3.8-flash-lite-tts']){
      anota('pedindo '+mod);r=await chama('grava',GEM+mod+':generateContent',JSON.stringify(cabG()),corpo,'g_'+Date.now().toString(36));
      if(r.st===200)return r.txt;console.warn(mod,r.st,r.txt.slice(0,200));if(r.st===429)cheias++;
    }if(cheias<2||/PerDay|per day/i.test(r.txt))break;if(!vez){etapa(s,2,'O Google pediu para esperar meio minuto',35);await new Promise(k=>setTimeout(k,32e3));etapa(s,2,'Gravando as vozes no Google de novo',90)}}
    if(cheias===2){if(/PerDay|per day/i.test(r.txt)){cotaSom=hoje();try{localStorage.setItem('cota-som',cotaSom)}catch{}}throw{code:'cota',message:'429',aviso:'A cota gratuita de gravação acabou por hoje. Lia e Caio usam as vozes do celular até ela voltar.'}}
    throw{code:'som',message:r.st+' '+r.txt.slice(0,120),aviso:/API key/.test(r.txt)?'O Google não reconheceu a chave.':''};
  }});proximoSom()});
}

/* ---- roteiro ---- */
let ultimaIA=0;
async function ia(prompt,s){
  let erro;if(chave())try{return{t:await gemini(prompt),g:true}}catch(e){erro=e}
  const falta=ultimaIA+46e3-Date.now();if(falta>0)etapa(s,1,'Esperando a vez na IA gratuita',Math.ceil(falta/1000)+30);if(falta>0)await new Promise(r=>setTimeout(r,falta));ultimaIA=Date.now();
  const r=await http('https://text.pollinations.ai/openai',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'openai',temperature:1,messages:[{role:'system',content:'Você é roteirista de podcast brasileiro. Escreve diálogos falados, naturais e engraçados, em português do Brasil.'},{role:'user',content:prompt}]})});
  if(r.st!==200)throw erro||{code:'ia',message:'gratuita '+r.st};
  return{t:JSON.parse(r.txt).choices?.[0]?.message?.content||'',g:false};
}
const EXEMPLO=`L: Caio, eu estava vendo um negócio sobre a formiga-cortadeira.
C: Cortadeira? Essa eu não conheço pelo nome.
L: Conhece sim. É aquela que passa em fila no jardim, cada uma com um pedacinho de folha nas costas.
C: Ah, a que acaba com a roseira da minha mãe!
L: Essa mesma. Só que ela cria fungo. Tipo fazenda.
C: Peraí. Formiga fazendeira?
L: Fazendeira. Ela corta a folha, leva tudo lá pra dentro, mastiga, faz uma pastinha e espalha numa câmara debaixo da terra. Aí nasce um fungo em cima daquilo, branquinho, fofo. É desse fungo que o formigueiro vive.
C: Então ela nem come a folha?
L: Nem come! Todo mundo acha que come.
C: Eu achava também. E quem cuida desse fungo?
L: Elas mesmas. Tem formiga que passa o dia só limpando a plantação, tirando sujeira, vendo se não entrou outro mofo. Porque se entra um diferente, estraga a horta inteira, e aí falta comida pra todo mundo.
C: Olha só. Igual horta, tem que ficar de olho.
L: Bem isso.
C: E sabe que a rainha leva um pedacinho do fungo quando vai fundar outro formigueiro?
L: Sério? Essa eu não sabia!
C: Leva na boca. Tipo muda de planta da casa da mãe.
L: Que coisa linda. Então toda horta dessas veio de outra horta.
C: Nossa, é verdade. Uma horta que é neta da outra.
L: E tá lá agora, embaixo da terra, no escurinho, com um monte delas cuidando.`;
/* cada episódio começa de um jeito, sorteado sem repetir o anterior */
const PUXA=['Lia pergunta se o Caio já ouviu falar disso (algo como "Caio, você já ouviu falar de...?")','Lia conta que estava vendo ou lendo sobre isso e ficou com aquilo na cabeça (algo como "Olha, eu estava vendo uma coisa sobre...")','Caio diz que viu esse nome em algum lugar e pergunta para a Lia o que é','Lia lembra de repente e muda de assunto (algo como "Ah, deixa eu te contar, você conhece...?")','Caio conta que esbarrou nisso e não entendeu nada (algo como "Lia, me explica uma coisa, o que é...?")','Lia pergunta o que vem na cabeça do Caio quando ela fala esse nome','Lia diz que descobriu uma coisa sobre isso e que precisava contar para alguém'];
/* episódio longo: uns 5 minutos. O robô liga; o padrão é o curto */
let LONGO=false;const longo=v=>{LONGO=v};
/* o tamanho acompanha o tema; as vozes ficam em umas 2,17 palavras por segundo; o teto é 5 minutos */
const TAMANHOS={P:{min:'2 minutos',falas:[18,26],pal:[250,320],cur:'2 ou 3 curiosidades',lia:'De 3 a 4 vezes',lg:2},M:{min:'3 minutos e meio',falas:[28,36],pal:[390,470],cur:'3 ou 4 curiosidades',lia:'De 5 a 6 vezes',lg:3},G:{min:'4 minutos e meio',falas:[38,48],pal:[510,590],cur:'4 ou 5 curiosidades',lia:'De 7 a 9 vezes',lg:5}};
let TAM=TAMANHOS.G;const tamanho=k=>{TAM=TAMANHOS[k]||TAMANHOS.M};
let ultPuxa=-1;const puxa=()=>{let i;do i=Math.floor(Math.random()*PUXA.length);while(i===ultPuxa);ultPuxa=i;return PUXA[i]};
const roteiro=(s,fonte,tags)=>`Escreva um episódio ${LONGO?'de uns '+TAM.min:'curto'} de um podcast brasileiro de curiosidades, sobre o texto abaixo. Duas pessoas que são amigas de verdade e estão CONVERSANDO, não lendo.

QUEM SÃO
Lia (L): é quem conta, do começo ao fim. Leu sobre o assunto e está doida para dividir. Fala simples, usa comparações do dia a dia, tem humor seco. É carinhosa com o Caio: gosta dos palpites dele, mesmo quando erram, e corrige como quem se diverte junto. Nunca dá bronca nem chama de bobagem.
Caio (C): inteligente, curioso e engraçado. Ouve com atenção, comenta, pergunta o que ficou com vontade de saber, imagina a cena, repete do jeito dele o que acabou de aprender. É divertido pelo jeito de se espantar e de pensar em voz alta, não por contar piada.

COMO CONVERSAM
- Uma fala puxa a outra. Quem ouve reage ao que acabou de ser dito antes de seguir.
- TAMANHO DAS FALAS: varia bastante. ${LONGO?TAM.lia+' no episódio, a Lia fala mais longamente, de 30 a 60 palavras seguidas, contando uma parte com calma, como quem conta um caso, em frases curtas. No resto, ela fala de 8 a 25 palavras':'Duas ou três vezes a Lia fala de 25 a 40 palavras seguidas'}. As falas do Caio são curtas, de 2 a 18 palavras.
- O CAIO NÃO ENTRA A CADA FRASE. Ele deixa a Lia terminar a ideia e só então comenta ou pergunta. Quando ela está contando algo mais comprido, ele não interrompe.
- Português do Brasil falado: "tá", "pra", "né", "peraí", "sério?", "olha só", "a gente". Nunca "por meio de", "segundo a publicação", "além disso", "de acordo com", "informou que".
- UM FIO SÓ: o episódio gira em volta de UMA pergunta leve e concreta, que aparece até a quinta fala ("de onde vieram esses cavalos?"). Ela é respondida com calma perto da METADE. Depois da resposta não abra outro mistério: os dois só passeiam pelo que ela revelou. Fato que não conversa com a pergunta fica de fora, mesmo sendo curioso.${s.gancho?'\n- A PERGUNTA DESTE EPISÓDIO é: "'+s.gancho+'" Diga do jeito de vocês. Se o texto não trouxer a resposta, troque por outra pergunta leve que o texto responda; nunca invente a resposta.':''}
- MAIS CENA, MENOS NÚMERO: a Lia faz a gente ver o lugar, a luz, o bicho, a textura, o som, com o que o texto dá. No episódio inteiro, no MÁXIMO 3 números, contando datas e medidas, e só os que espantam. Os outros viram comparação ou jeito de falar: "há uns duzentos anos", "do tamanho de um bairro", "pesa menos que uma carta". Nada de listar países, subespécies, nomes de cientistas ou datas.
- O PESADO FICA DE FORA, mesmo estando no texto: morte, naufrágio, guerra, briga, doença, sofrimento, perigo, extinção. Conte a parte boa e siga, sem avisar que pulou.
- NÃO REPITA MULETA: "pois é", "peraí", "imagina", "exato", "olha só", "nossa", "sério?", "bem isso", "nada a ver" aparecem no máximo UMA vez cada um no episódio inteiro. Varie ou vá direto ao ponto.
- A LIA CONDUZ SEMPRE. O Caio nunca assume a história nem explica por várias falas seguidas.
- AS FALAS DO CAIO VARIAM O TEMPO TODO: uma pergunta sincera, um comentário, um "ah, então é por isso que...", uma lembrança da vida dele, um palpite (que às vezes erra e às vezes acerta), uma reação curta, uma graça. Nunca duas graças seguidas, e a maioria das falas dele não é graça. Dá para sentir que ele está aprendendo e gostando.
- DE VEZ EM QUANDO, no meio do que a Lia está contando, o Caio solta, numa fala ou duas, alguma coisa que ela não sabia. Ela se surpreende, gosta, e segue contando a partir dali. É natural e sem aviso, no ponto em que couber. Essa informação também tem de estar no texto.
- PROIBIDO para o Caio: comparar tudo com objeto ou bicho engraçado ("parece nome de remédio", "nome de feitiço", "blindado por quem?"), comentário espirituoso depois de cada informação, trocadilho, exagero, frase de efeito e gíria forçada ("raiz demais", "viajar na maionese").
- PROIBIDO copiar frases do texto ou dividir o artigo em pedaços lidos em voz alta. Conte com outras palavras.
- ABERTURA: um amigo puxando papo com o outro, como quem lembrou de uma coisa. Desta vez, ${puxa()}. A primeira fala já diz o nome do assunto, dentro da conversa. Até a terceira fala, fica claro numa frase simples o que é aquilo, e onde ou quando, se o texto disser.  PROIBIDO "o assunto de hoje", "hoje a gente vai falar", "hoje eu trouxe", "no episódio de hoje" ou qualquer jeito de apresentar programa. Sem "olá" e sem despedida.
- Todo fato, nome e número sobre o assunto tem de estar no texto. As brincadeiras são só entre eles dois.
- O tom é o mesmo do começo ao fim: leve e próximo, sem gritaria nem euforia. O final segue no mesmo ritmo. PROIBIDO falar em sono, dormir, descansar, bocejar, fechar os olhos, apagar a luz ou respirar fundo como convite a quem ouve, e PROIBIDO deixar os dois sonolentos, sussurrando ou devaneando.
- Nada de suspense, susto, morte violenta ou alarme. FINAL QUE POUSA: as duas ou três últimas falas deixam uma imagem tranquila e concreta do assunto, algo que está lá acontecendo agora, dita com palavras simples ("e eles tão lá agora, comendo grama no meio da neblina"). A última fala é da Lia, uma frase inteira. Sem piada, sem moral, sem resumo, sem pergunta e sem despedida.
${tags?'- Você pode pôr no máximo duas vezes <laugh>, espalhadas pela conversa, e até quatro reações curtas de quem ouve entre barras dentro da fala do outro, assim: "ela corta a folha |aham| e leva pra casa".\n':''}
EXEMPLO DO JEITO (outro assunto, não use o conteúdo):
${EXEMPLO}

${LONGO?`RITMO DO EPISÓDIO LONGO
- Escolha ${TAM.cur} do texto, as mais surpreendentes, e conte uma de cada vez. Não tente cobrir o artigo inteiro nem estique assunto: quando a parte boa acabou, acabou.
- Uma curiosidade puxa a outra por uma pergunta, um comentário ou uma dúvida do Caio, como em conversa de verdade. PROIBIDO "outra curiosidade é", "próximo ponto", "e tem mais" repetido ou qualquer jeito de lista.
- Dê tempo para cada uma: o Caio reage, pergunta ou comenta, a Lia explica com uma comparação do dia a dia, e só então seguem.
- Uma brincadeira do começo pode voltar mais tarde, uma vez só. Não repita piada, bordão nem informação.

`:''}ANTES DE RESPONDER, releia só as falas do Caio. Se parecerem uma sequência de piadas, troque parte delas por curiosidade e comentário sincero. Se parecerem só perguntas de entrevista, ponha mais comentário e graça.

FORMATO: ${LONGO?`primeiro, três linhas de plano, que não vão ao ar:
FIO: a pergunta leve do episódio, e a resposta em poucas palavras
CENA: a imagem que a Lia vai fazer a gente ver
POUSO: a imagem tranquila do final
Depois as falas: `:''}de ${LONGO?TAM.falas.join(' a ')+' falas, entre '+TAM.pal.join(' e ')+' palavras no total. Nunca passe de '+TAM.pal[1]:'22 a 30 falas'}, uma por linha, começando com "L: " ou "C: ". Nada além disso.

ASSUNTO: ${s.assunto||s.titulo}
TEXTO:
${fonte}`;
const semSinal=t=>t.replace(/<[^<>]{1,20}>/g,' ').replace(/\|[^|]{0,40}\|/g,' ').replace(/\s+/g,' ').replace(/\s+([,.!?])/g,'$1').trim();
/* ninguém chama a si mesmo pelo nome: ou a fala é do outro, ou o nome está trocado */
function acertaNomes(papo){
  const chama=n=>new RegExp('(^|[,.!?…]\\s*)'+n+'(?=\\s*(?:[,.!?…]|$))','g');
  papo.forEach((f,i)=>{const eu=f.q==='L'?'Lia':'Caio',o=f.q==='L'?'Caio':'Lia';if(!chama(eu).test(f.t))return;
    if(i===0&&papo[1]?.q===f.q){f.q=f.q==='L'?'C':'L';return}
    f.t=f.t.replace(chama(eu),'$1'+o);if(f.g)f.g=f.g.replace(chama(eu),'$1'+o)});return papo;
}
function leRoteiro(t){
  return acertaNomes(lerPapo(t.replace(/^\W*(FIO|CENA|POUSO)\W*:.*$/gmi,'').replace(/\*\*|__/g,'').replace(/^\s*[-•]\s*/gm,'').replace(/^\s*(Lia|Caio)\s*(\([^)]*\))?\s*:/gmi,(m,n)=>n[0].toUpperCase()+':')).map(f=>{const g=f.t.replace(/\((?:risos?|ri|rindo)\)/gi,'').trim(),c=semSinal(g);return g===c?{q:f.q,t:c}:{q:f.q,t:c,g}}).filter(f=>f.t));
}
/* confere se é conversa de verdade: falas curtas, perguntas, nada copiado da fonte */
const NUMERAL=/(?:\b(?:\d[\d.,]*|onze|doze|treze|catorze|quatorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|(?:duz|trez)ent[oa]s|(?:quatro|quinh|seis|sete|oito|nove)(?:c?ent[oa]s)|mil|milhao|milhoes|bilhao|bilhoes)\b(?: e | de |,? )?(?:(?:um|dois|duas|tres|quatro|cinco|seis|sete|oito|nove)\b ?)?)+/g;
const MULETAS=['pois é','peraí','imagina','exato','olha só','nossa','sério','bem isso','nada a ver','credo','total'];
/* o que o Fred pediu para o roteiro: poucos números, sem peso, sem bronca, sem muleta e um final que pousa */
function estilo(f){
  const r=[],z=t=>t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''),tudo=f.map(x=>x.t).join('\n'),baixo=tudo.toLowerCase(),liso=z(tudo),fim=f.at(-1);
  const ns=liso.match(NUMERAL)||[];if(ns.length>4)r.push('números demais ('+ns.length+'): deixe no máximo 3 no episódio inteiro e troque os outros por comparação ou por "há uns cem anos". Os de agora: '+ns.map(x=>x.trim()).join(', '));
  const m=MULETAS.filter(k=>baixo.split(new RegExp('(?<![\\p{L}])'+k+'(?![\\p{L}])','u')).length>3);if(m.length)r.push('muletas repetidas: '+m.join(', ')+'. No máximo uma vez cada');
  const p=[...new Set(liso.match(/\b(mort[eo]s?|morre\w*|morri\w*|matar\w*|matou|falec\w+|naufrag\w+|guerras?|assassin\w+|sangue|vitimas?|tragedia\w*|cemiterio\w*|extin[tc]\w+|doencas?|massacre\w*|bombarde\w*)\b/g)||[])];if(p.length)r.push('assunto pesado para a hora de dormir ('+p.join(', ')+'): deixe essa parte de fora, sem avisar');
  if(/nome de (remedio|feitico|perfume|doenca|banda|marca)/.test(liso))r.push('o Caio comparou o nome com outra coisa ("parece nome de..."): tire');
  if(/\b(bobagem|errou feio|tenha do|que burr\w+|deixa de ser)\b/.test(liso))r.push('a Lia dá bronca no Caio: troque por carinho');
  if(f[0].q==='L'&&/me explica|o que e (isso|um|uma|o |a |aquel)|o que e [A-Z]?\w+\?/.test(z(f[0].t)))r.push('a Lia abriu perguntando o que é: quem conta é ela, então ela abre contando, ou é o Caio quem pergunta');
  if(fim.q!=='L'||fim.t.split(/\s+/).length<8||/\?/.test(fim.t))r.push('o final não pousa: a última fala é da Lia, uma frase inteira com uma imagem tranquila do assunto, sem pergunta nem piada');
  return r;
}
function criticas(f,fonte,s){
  const w=f.map(x=>x.t.split(/\s+/).length),r=[];if(LONGO){const t=w.reduce((a,b)=>a+b,0);const pede='escreva de '+TAM.falas.join(' a ')+' falas, entre '+TAM.pal.join(' e ')+' palavras';if(f.length<TAM.falas[0]*.75||t<TAM.pal[0]*.88)r.push('curto demais ('+f.length+' falas, '+t+' palavras): '+pede);if(t>TAM.pal[1]*1.05)r.push('longo demais ('+t+' palavras): '+pede);const lg=f.filter((x,i)=>x.q==='L'&&w[i]>=26).length;if(lg<TAM.lg)r.push('a Lia quase não desenvolve: ela precisa de pelo menos '+(TAM.lg+1)+' falas de 30 a 60 palavras, e o Caio não pode interromper a cada frase')}else if(f.length<12)r.push('poucas falas: escreva de 22 a 30');
  if(w.reduce((a,b)=>a+b,0)/w.length>(LONGO?24:19))r.push('falas longas demais: varie mais, com falas curtas no meio');
  if(w.filter(n=>n<=6).length<4)r.push('faltam reações curtas, de até 6 palavras');
  if(f.filter(x=>/\?/.test(x.t)).length<4)r.push('faltam perguntas de quem está ouvindo');
  if(s){const z=t=>t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''),k=(z(s.titulo+' '+(s.wiki||'')).match(/[a-z]{4,}/g)||[]).map(x=>x.slice(0,5)),ini=z(f.slice(0,3).map(x=>x.t).join(' '));if(k.length&&!k.some(x=>ini.includes(x)))r.push('a abertura não diz qual é o assunto: cite “'+s.titulo+'” na primeira fala e explique o que é até a terceira');if(/\b(assunto|tema|epis[oó]dio) de hoje|\bhoje (a gente|eu|n[oó]s|vamos|[eé] dia)\b/i.test(f.slice(0,3).map(x=>x.t).join(' ')))r.push('a abertura apresenta um programa: comece como amigo puxando papo, sem "hoje"')}
  if(f.slice(-8).some(x=>/\b(sono|sonolent\w+|bocej\w+|boa noite|cochil\w+|hora de dormir|vou dormir|dorme bem|durma|descans[ae]\w*|fech[ae]\w* os olhos|apag\w+ a luz|bons sonhos|sussurr\w+)\b/i.test(x.t))&&!/\b(sono|dormir|hiberna\w*)\b/i.test(fonte))r.push('o final fala de sono ou descanso: termine como conversa normal, com uma curiosidade ou brincadeira');
  const n=t=>(t.toLowerCase().match(/[\p{L}\d]+/gu)||[]),a=n(fonte),g=new Set();for(let i=0;i+7<=a.length;i++)g.add(a.slice(i,i+7).join(' '));
  let c=0;for(const x of f){const b=n(x.t);for(let i=0;i+7<=b.length;i++)if(g.has(b.slice(i,i+7).join(' '))){c++;break}}
  if(c>(LONGO?3:1))r.push(c+' falas copiam frases do texto: conte com palavras de conversa');if(LONGO)r.push(...estilo(f));return r;
}
async function escreveConversa(s,pressa=()=>false){
  etapa(s,1,'Escrevendo a conversa da Lia e do Caio',50);
  const fonte=(s.paragrafos.join('\n')||s.papo?.map(x=>x.t).join(' ')||'').slice(0,LONGO?14000:6500),tem=new Set(numeros(fonte+' '+s.titulo));let melhor=null,erro;
  const nota=r=>r.reduce((a,x)=>a+(/pesado|comparou o nome|dá bronca|não pousa|longo demais|números demais|abertura|abriu perguntando/.test(x)?3:1),0);
  /* em vez de recomeçar do zero, devolve a versão anterior com os pedidos do editor */
  const refaz=(f,r)=>roteiro(s,fonte,!!chave())+'\n\nVERSÃO ANTERIOR:\n'+f.map(x=>x.q+': '+(x.g||x.t)).join('\n')+'\n\nO EDITOR LEU E PEDIU:\n- '+r.join('\n- ')+'\nReescreva o episódio inteiro atendendo a todos os pedidos, sem perder o que já estava bom e solto.';
  let p=s.corrige?refaz(s.corrige.papo,s.corrige.pede):roteiro(s,fonte,!!chave());
  for(let i=0;i<(LONGO?4:2);i++){
    let f,g;try{const r=await ia(p,s);f=leRoteiro(r.t);g=r.g}catch(e){erro=e;break}
    if(f.length<8||new Set(f.map(x=>x.q)).size<2){erro={code:'ia',message:'formato inesperado'};p+='\n\nATENÇÃO: responda só com as falas, uma por linha, começando com "L: " ou "C: ".';continue}
    const fora=numeros(f.map(x=>x.t).join(' ')).filter(n=>n.length>1&&!tem.has(n)),r=criticas(f,fonte,s);if(fora.length)r.unshift('estes números não estão no texto, tire: '+fora.join(', '));
    if(!fora.length&&(!melhor||nota(r)<melhor.r)){melhor={f,r:nota(r)};s.restou=r.slice();if(g)s.g3=1}
    if(!r.length||melhor&&pressa()&&melhor.r<2)break;etapa(s,1,'Reescrevendo para soar mais natural',50);erro={code:'ia',message:r.join('; ')};
p=refaz(f,r);
  }
  if(!melhor)throw erro;return melhor.f;
}
