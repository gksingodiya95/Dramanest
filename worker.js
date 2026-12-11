const DATA=['titles.json','people.json','news.json','drafts.json'];
const enc=new TextEncoder();
const json=(d,s=200,h={})=>new Response(JSON.stringify(d),{status:s,headers:{'content-type':'application/json','cache-control':'no-store',...h}});
async function sign(env,v){const k=await crypto.subtle.importKey('raw',enc.encode(env.ADMIN_PASSWORD),{name:'HMAC',hash:'SHA-256'},false,['sign']);return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC',k,enc.encode(v)))))}
async function gh(env,path,body,method,raw){
 const r=await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/${path}`,{method:method||(body?'POST':'GET'),body:body&&JSON.stringify(body),headers:{authorization:'Bearer '+env.GITHUB_TOKEN,'user-agent':'dramaupdates-admin',accept:raw?'application/vnd.github.raw+json':'application/vnd.github+json'}});
 if(!r.ok)throw Object.assign(new Error(r.status===403||r.status===429?'GitHub rate limit or permission error. Try later.':'GitHub error '+r.status),{status:r.status});
 return raw?r.text():r.json()}
async function commit(env,head,files){
 const branch=env.GITHUB_BRANCH||'main',tree=[];
 for(const f of files){const e={path:f.path,mode:'100644',type:'blob'};
  if(f.delete)e.sha=null;else if(f.path.startsWith('images/'))e.sha=(await gh(env,'git/blobs',{content:f.content,encoding:'base64'})).sha;else e.content=f.content;
  tree.push(e)}
 const base=(await gh(env,'git/commits/'+head)).tree.sha;
 const t=await gh(env,'git/trees',{base_tree:base,tree});
 const c=await gh(env,'git/commits',{message:'Admin panel update',tree:t.sha,parents:[head]});
 await gh(env,'git/refs/heads/'+branch,{sha:c.sha},'PATCH');
 return c.sha}
async function publishDue(env){
 const head=(await gh(env,'git/ref/heads/'+(env.GITHUB_BRANCH||'main'))).object.sha;
 const read=async f=>JSON.parse(await gh(env,`contents/${f}?ref=${head}`,null,null,true));
 const drafts=await read('drafts.json'),files=[];
 for(const k of ['titles','people','news']){
  const due=drafts[k].filter(x=>x.publishAt&&Date.parse(x.publishAt)<=Date.now());if(!due.length)continue;
  const live=await read(k+'.json'),moved=new Set();
  for(const d of due){const{publishAt,...item}=d;
   if(!live.some(x=>x.slug===item.slug)&&check({path:k+'.json',content:JSON.stringify([item])})){live.unshift(item);moved.add(d)}}
  if(!moved.size)continue;
  drafts[k]=drafts[k].filter(x=>!moved.has(x));
  files.push({path:k+'.json',content:JSON.stringify(live,null,2)+'\n'})}
 if(files.length)await commit(env,head,[...files,{path:'drafts.json',content:JSON.stringify(drafts,null,2)+'\n'}])}
function check(f){
 if(f.delete)return /^images\/[a-z0-9-]+\.jpg$/.test(f.path);
 if(/^images\/[a-z0-9-]+\.jpg$/.test(f.path))return f.content.length<2e6;
 if(!DATA.includes(f.path))return false;
 const d=JSON.parse(f.content);
 if(f.path==='drafts.json')return ['titles','people','news'].every(k=>Array.isArray(d[k]));
 return Array.isArray(d)&&new Set(d.map(x=>x.slug)).size===d.length&&d.every(x=>/^[a-z0-9-]+$/.test(x.slug)&&(f.path!=='titles.json'||(x.title&&x.status&&typeof x.release==='string'&&Array.isArray(x.genres)&&Array.isArray(x.cast)))&&(f.path!=='news.json'||(x.title&&typeof x.body==='string'&&Array.isArray(x.related)))&&(f.path!=='people.json'||x.name))}
export default{async scheduled(e,env){await publishDue(env)},async fetch(req,env){
 const url=new URL(req.url);
 if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(req);
 try{
  if(!env.ADMIN_PASSWORD||!env.GITHUB_TOKEN)return json({error:'Worker secrets are not set'},500);
  if(req.method==='POST'&&req.headers.get('origin')!==url.origin)return json({error:'Forbidden'},403);
  if(url.pathname==='/api/login'){
   const {password}=await req.json();
   if(await sign(env,String(password))!==await sign(env,env.ADMIN_PASSWORD)){await new Promise(r=>setTimeout(r,1500));return json({error:'Wrong password'},401)}
   const exp=String(Date.now()+288e5);
   return json({ok:1},200,{'set-cookie':`s=${exp}.${await sign(env,exp)}; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=28800`})}
  const [,exp,sig]=(req.headers.get('cookie')||'').match(/(?:^|; )s=(\d+)\.([^;]+)/)||[];
  if(!exp||+exp<Date.now()||sig!==await sign(env,exp))return json({error:'Please log in'},401);
  const branch=env.GITHUB_BRANCH||'main';
  const head=(await gh(env,'git/ref/heads/'+branch)).object.sha;
  if(url.pathname==='/api/data'){
   const out={head};
   for(const f of DATA){try{out[f]=JSON.parse(await gh(env,`contents/${f}?ref=${head}`,null,null,true))}catch(e){if(f==='drafts.json'&&e.status===404)out[f]={titles:[],people:[],news:[]};else throw e}}
   return json(out)}
  if(url.pathname==='/api/images')return json((await gh(env,'contents/images?ref='+head).catch(e=>{if(e.status===404)return[];throw e})).map(x=>x.path));
  if(url.pathname==='/api/commit'&&req.method==='POST'){
   const b=await req.json();
   if(b.head!==head)return json({error:'Repository changed elsewhere. Reload the page, then redo your edit.'},409);
   if(!b.files.every(check)||b.files.length>30)return json({error:'Invalid data, or more than 30 files'},400);
   return json({head:await commit(env,head,b.files)})}
  return json({error:'Not found'},404)
 }catch(e){return json({error:e.message},502)}
}};
