const $=(s,e=document)=>e.querySelector(s),db=supabase.createClient(CFG.url,CFG.key);
const S={user:null,role:'guest',floors:[],locs:[],staff:[],cps:[],nodes:[],edges:[],from:null,to:null,tab:'locations'};
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const DAYS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const toast=(m,bad)=>{const t=$('#toast');t.textContent=m;t.className='show'+(bad?' bad':'');clearTimeout(toast.t);toast.t=setTimeout(()=>t.className='',3200)};
const main=h=>$('#main').innerHTML=h;
const go2=h=>location.hash==='#'+h?go():location.hash=h;
const fl=id=>S.floors.find(f=>f.id==id),loc=id=>S.locs.find(l=>l.id==id);
const opts=(a,sel)=>a.map(([v,t])=>`<option value="${esc(v)}"${v==sel?' selected':''}>${esc(t)}</option>`).join('');
const locOpts=sel=>opts(S.locs.map(l=>[l.id,`${l.name_en} (${l.room_code||l.block})`]),sel);
const log=(t,q)=>S.to&&db.from('navigation_logs').insert({destination_location_id:S.to.id,activity_type:t,user_type:S.role,search_query:q||null,start_method:t==='navigation'?S.start:null}).then(()=>{});

const NAV={guest:[['home','Search'],['scan','My location'],['login','Log in']],
student:[['home','Search'],['scan','My location']],
lecturer:[['home','Search'],['scan','My location'],['schedule','Schedule'],['report','Report']],
admin:[['home','Search'],['scan','My location'],['admin','Admin']]};
function nav(){const h=location.hash.slice(1).split('/')[0]||'home';
$('#nav').innerHTML=`<div class="brand">FTMK WayFinder</div>`+NAV[S.role].map(([k,t])=>`<a href="#${k}" class="${h===k||(h==='route'&&k==='home')?'on':''}">${t}</a>`).join('')+(S.user?`<button data-a="out">Log out</button>`:'')}

async function load(){
const r=await Promise.all(['floors','locations','staff_members','qr_checkpoints','route_nodes','route_edges'].map(t=>db.from(t).select('*')));
const d=i=>r[i].data||[];if(r[0].error)toast('Cannot reach the database. Check js/config.js',1);
S.floors=d(0).sort((a,b)=>a.level_no-b.level_no);S.locs=d(1).filter(l=>S.role==='admin'||l.is_accessible);S.staff=d(2);
S.cps=d(3).filter(x=>x.is_active||S.role==='admin');S.nodes=d(4);S.edges=d(5)}
async function who(){const{data:{session}}=await db.auth.getSession();S.user=session?.user||null;S.role='guest';
if(S.user){const{data}=await db.from('profiles').select('*').eq('id',S.user.id).maybeSingle();S.prof=data;S.role=data?.role||'student'}}

function dijkstra(a,b){const adj={};S.edges.filter(e=>e.is_active).forEach(e=>{(adj[e.from_node_id]??=[]).push([e.to_node_id,+e.distance]);(adj[e.to_node_id]??=[]).push([e.from_node_id,+e.distance])});
const d={[a]:0},p={},seen=new Set();
for(;;){let u=null;for(const k in d)if(!seen.has(k)&&(u===null||d[k]<d[u]))u=k;if(u===null)return null;if(u==b)break;seen.add(u);
for(const[v,w]of adj[u]||[])if(d[u]+w<(d[v]??1e18)){d[v]=d[u]+w;p[v]=u}}
const path=[];for(let k=String(b);k!==undefined;k=p[k])path.unshift(+k);return{path,dist:d[b]}}

const here=()=>S.from?`<div class="here"><span>You are at <b>${esc(S.from.label||'checkpoint')}</b></span><button data-a="clear">Change</button></div>`:`<div class="here"><span>Your location is not set</span><a href="#scan">Set location</a></div>`;
const R={};
R.home=()=>{main(`<h1>Find a place</h1>${here()}<input id="q" type="search" placeholder="Room, lab, lecturer or facility" autocomplete="off" aria-label="Search"><div id="res" class="list"></div>`);
$('#q').oninput=hits;hits()};
function hits(){const q=$('#q').value.trim().toLowerCase();let rs=S.locs.map(l=>({l,s:''}));
if(q){rs=[];S.locs.forEach(l=>{if([l.name_en,l.name_ms,l.room_code].some(x=>(x||'').toLowerCase().includes(q)))rs.push({l,s:''})});
S.staff.filter(s=>(s.full_name||'').toLowerCase().includes(q)&&loc(s.office_location_id)).forEach(s=>rs.push({l:loc(s.office_location_id),s:s.full_name}))}
if(q)db.from('navigation_logs').insert({activity_type:'search',user_type:S.role,search_query:q}).then(()=>{});
$('#res').innerHTML=rs.slice(0,40).map(({l,s})=>`<button class="item" data-a="pick" data-id="${l.id}"><span>${esc(s||l.name_en)}<br><small>${esc(s?l.name_en+', ':'')}${esc(l.room_code||'Block '+l.block)}, ${esc(fl(l.floor_id)?.name||'')}</small></span><span class="tag">Go</span></button>`).join('')||`<p class="note">No place matches "${esc(q)}". Try a room code such as B/1-12.</p>`}

let scanner;
R.scan=()=>{main(`<h1>Where are you?</h1>${S.to?`<p class="note">Destination: <b>${esc(S.to.name_en)}</b></p>`:''}
<div class="glass"><div id="reader"></div><button class="btn" data-a="cam">Scan QR code</button></div>
<div class="glass"><label for="man">No QR code nearby? Pick the closest place</label><select id="man"><option value="">Choose a place</option>${opts(S.cps.filter(c=>c.is_active).map(c=>[c.id,c.label||'Checkpoint '+c.id]))}</select><button class="btn2" data-a="manual">Use this location</button></div>`)};
async function stopCam(){try{await scanner?.stop()}catch{}}
function setFrom(c,m){S.from=c;S.start=m;stopCam();toast('Location set');go2(S.to?'route':'home')}

R.route=(keep)=>{if(!S.from||!S.to)return go2(S.to?'scan':'home');
const r=dijkstra(S.from.node_id,S.to.node_id);
if(!r)return main(`<h1>No route yet</h1><p class="note">${esc(S.to.name_en)} is not connected to your location in the route data. Ask an administrator to check the routes.</p><a class="btn" href="#home">Back to search</a>`);
const k=S.to.id+'/'+S.from.id;if(!keep&&S.logged!==k){S.logged=k;log('navigation')}
const N=Object.fromEntries(S.nodes.map(n=>[n.id,n])),steps=[];let cur=null;
for(let i=0;i<r.path.length-1;i++){const a=N[r.path[i]],b=N[r.path[i+1]],e=S.edges.find(e=>(e.from_node_id==a.id&&e.to_node_id==b.id)||(e.to_node_id==a.id&&e.from_node_id==b.id));
if(e&&e.edge_type!=='walkway'){steps.push(`Take the ${e.edge_type==='lift'?'lift':'stairs'} to ${fl(b.floor_id)?.name}`);cur=null}
else{if(!cur){cur={t:0,f:fl(a.floor_id)?.name};steps.push(cur)}cur.t+=+(e?.distance||0)}}
steps.push(`Arrive at ${S.to.name_en}`);
const ids=[...new Set(r.path.map(id=>N[id].floor_id))];if(!ids.includes(S.floor))S.floor=ids[0];
const W=Math.max(...S.nodes.map(n=>+n.x))+40,H=Math.max(...S.nodes.map(n=>+n.y))+40,f=fl(S.floor),on=r.path.filter(id=>N[id].floor_id==S.floor);
let ln='';for(let i=0;i<r.path.length-1;i++){const a=N[r.path[i]],b=N[r.path[i+1]];if(a.floor_id==S.floor&&b.floor_id==S.floor)ln+=`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#1F3556" stroke-width="6" stroke-linecap="round"/>`}
const dot=(id,c,rad)=>on.includes(id)?`<circle cx="${N[id].x}" cy="${N[id].y}" r="${rad}" fill="${c}" stroke="#1F3556" stroke-width="3"/>`:'';
main(`<h1>To ${esc(S.to.name_en)}</h1>${here()}
<div class="tabs">${ids.map(i=>`<button class="${i==S.floor?'on':''}" data-a="floor" data-id="${i}">${esc(fl(i)?.name)}</button>`).join('')}</div>
<div class="glass"><svg class="plan" viewBox="0 0 ${W} ${H}" role="img" aria-label="Route on ${esc(f?.name)}">${f?.plan_svg?`<image href="${esc(f.plan_svg)}" width="${W}" height="${H}" preserveAspectRatio="xMinYMin meet"/>`:''}${ln}${dot(r.path[0],'#8EC8EA',12)}${dot(r.path.at(-1),'#FFD43B',14)}</svg></div>
<div class="glass"><h2>Directions</h2><ol class="steps">${steps.map(s=>`<li>${typeof s==='string'?esc(s):`Walk about ${Math.round(s.t)} m on ${esc(s.f)}`}</li>`).join('')}</ol></div>`)};

R.login=(m)=>{if(S.user)return go2('home');const reg=m==='register';
main(`<h1>${reg?'Create account':'Log in'}</h1><form class="glass" data-f="auth" data-m="${reg?'r':'l'}">
${reg?`<label>Full name<input name="n" required></label><label>I am a<select name="r"><option value="student">Student</option><option value="lecturer">Lecturer</option></select></label>`:''}
<label>Email<input name="e" type="email" required autocomplete="email"></label><label>Password<input name="p" type="password" minlength="6" required autocomplete="${reg?'new':'current'}-password"></label>
<button class="btn">${reg?'Create account':'Log in'}</button><button type="button" class="btn2" data-a="${reg?'toLogin':'toReg'}">${reg?'I already have an account':'Create an account'}</button><a class="note" href="#home">Continue as guest</a></form>`)};

R.schedule=async()=>{if(S.role!=='lecturer')return go2('login');
const{data}=await db.from('schedules').select('*').eq('profile_id',S.user.id).order('day_of_week').order('start_time');const e=S.edit||{};
main(`<h1>My schedule</h1><form class="glass" data-f="sch"><input type="hidden" name="id" value="${e.id||''}">
<label>Title<input name="title" required value="${esc(e.title)}"></label><div class="grid2"><label>Type<select name="schedule_type">${opts(['class','meeting','consultation','other'].map(x=>[x,x]),e.schedule_type)}</select></label>
<label>Day<select name="day_of_week">${opts(DAYS.map((d,i)=>[i+1,d]),e.day_of_week)}</select></label>
<label>Start<input type="time" name="start_time" required value="${(e.start_time||'').slice(0,5)}"></label><label>End<input type="time" name="end_time" required value="${(e.end_time||'').slice(0,5)}"></label></div>
<label>Location<select name="location_id"><option value="">No location</option>${locOpts(e.location_id)}</select></label><label>Notes<textarea name="notes">${esc(e.notes)}</textarea></label>
<button class="btn">${e.id?'Save changes':'Add to schedule'}</button></form>
<div class="list">${(data||[]).map(s=>`<div class="item"><span>${esc(s.title)}<br><small>${DAYS[s.day_of_week-1]}, ${s.start_time.slice(0,5)} to ${s.end_time.slice(0,5)}${s.location_id?', '+esc(loc(s.location_id)?.name_en):''}</small></span><span class="row">${s.location_id?`<button class="btn sm" data-a="schGo" data-id="${s.location_id}">Navigate</button>`:''}<button class="btn2 sm" data-a="schEdit" data-row='${esc(JSON.stringify(s))}'>Edit</button><button class="danger sm" data-a="schDel" data-id="${s.id}">Delete</button></span></div>`).join('')||'<p class="note">Nothing scheduled. Add your first class or meeting above.</p>'}</div>`)};

R.report=async()=>{if(S.role!=='lecturer')return go2('login');
const{data}=await db.from('issue_reports').select('*').eq('reporter_id',S.user.id).order('created_at',{ascending:false});
main(`<h1>Report a location issue</h1><form class="glass" data-f="rep"><label>Location<select name="location_id" required><option value="">Choose a location</option>${locOpts()}</select></label>
<label>What is wrong?<textarea name="description" required></textarea></label><label>Suggested correction<textarea name="suggested_correction"></textarea></label><button class="btn">Send report</button></form>
<div class="list">${(data||[]).map(r=>`<div class="item"><span>${esc(loc(r.location_id)?.name_en)}<br><small>${esc(r.description)}${r.admin_remarks?'. Admin: '+esc(r.admin_remarks):''}</small></span><span class="tag ${r.status==='rejected'?'bad':''}">${r.status}</span></div>`).join('')}</div>`)};

/* Admin */
const T={locations:['Locations','name_en',['floor_id:n','node_id:n','block:s:A|B|C|D|E','room_code','name_ms','name_en','location_type:s:lecture_room|laboratory|office|facility|common_area','is_accessible:b']],
route_nodes:['Route nodes','label',['floor_id:n','node_type:s:corridor|junction|room_entrance|staircase|lift','x:n','y:n','label','is_active:b']],
route_edges:['Route edges','id',['from_node_id:n','to_node_id:n','distance:n','edge_type:s:walkway|stairs|lift','is_active:b']],
qr_checkpoints:['QR codes','label',['node_id:n','qr_code','label','is_active:b']],
staff_members:['Staff','full_name',['full_name','title','department','email','office_location_id:n']],
floors:['Floors','name',['level_no:n','name','plan_svg']]};
const TABS={...Object.fromEntries(Object.entries(T).map(([k,v])=>[k,v[0]])),reports:'Issue reports',users:'Users',usage:'Usage'};
R.admin=async()=>{if(S.role!=='admin')return go2('login');const t=S.tab;let body='';
if(T[t]){const[,key,fs]=T[t],{data}=await db.from(t).select('*').order('id'),e=S.edit||{};
const f=fs.map(x=>{const[n,ty,o]=x.split(':');const v=e[n];
if(ty==='b')return`<label class="chk"><input type="checkbox" name="${n}" ${(e.id?v:true)?'checked':''}>${n}</label>`;
if(ty==='s')return`<label>${n}<select name="${n}">${opts(o.split('|').map(x=>[x,x]),v)}</select></label>`;
return`<label>${n}<input name="${n}" ${ty==='n'?'type="number" step="any"':''} value="${esc(v)}"></label>`}).join('');
body=`<form class="glass" data-f="crud"><h2>${e.id?'Edit':'Add'} ${TABS[t].toLowerCase()}</h2><input type="hidden" name="id" value="${e.id||''}"><div class="grid2">${f}</div><button class="btn">Save</button>${e.id?'<button type="button" class="btn2" data-a="cancel">Cancel</button>':''}</form>
<div class="list">${(data||[]).map(r=>`<div class="item"><span>${esc(r[key]??'#'+r.id)}<br><small>${esc(fs.slice(0,3).map(x=>r[x.split(':')[0]]).join(', '))}</small></span><span class="row">${t==='qr_checkpoints'?`<button class="btn sm" data-a="qr" data-id="${esc(r.qr_code)}" data-l="${esc(r.label)}">QR</button>`:''}<button class="btn2 sm" data-a="edit" data-row='${esc(JSON.stringify(r))}'>Edit</button><button class="danger sm" data-a="del" data-id="${r.id}">Delete</button></span></div>`).join('')}</div>`}
else if(t==='reports'){const{data}=await db.from('issue_reports').select('*').order('created_at',{ascending:false});
body=`<div class="list">${(data||[]).map(r=>`<div class="glass"><b>${esc(loc(r.location_id)?.name_en)}</b> <span class="tag ${r.status==='rejected'?'bad':''}">${r.status}</span><p>${esc(r.description)}</p>${r.suggested_correction?`<p class="note">Suggested: ${esc(r.suggested_correction)}</p>`:''}${r.status==='pending'?`<div class="grid2"><button class="btn sm" data-a="rev" data-id="${r.id}" data-s="approved">Approve</button><button class="danger sm" data-a="rev" data-id="${r.id}" data-s="rejected">Reject</button></div>`:''}</div>`).join('')||'<p class="note">No reports yet.</p>'}</div>`}
else if(t==='users'){const{data}=await db.from('profiles').select('*').order('created_at');
body=`<div class="list">${(data||[]).map(u=>`<div class="item"><span>${esc(u.full_name)}<br><small>${esc(u.email)}</small></span><select data-a="role" data-id="${u.id}" style="width:auto" ${u.id===S.user.id?'disabled':''}>${opts(['student','lecturer','admin'].map(x=>[x,x]),u.role)}</select></div>`).join('')}</div>`}
else{const{data}=await db.from('navigation_logs').select('*');const L=data||[],c={};L.forEach(x=>{if(x.destination_location_id)c[x.destination_location_id]=(c[x.destination_location_id]||0)+1});
const top=Object.entries(c).sort((a,b)=>b[1]-a[1]).slice(0,8);
body=`<div class="glass"><h2>${L.filter(x=>x.activity_type==='search').length} searches, ${L.filter(x=>x.activity_type==='navigation').length} navigations</h2><p class="note">Started with QR: ${L.filter(x=>x.start_method==='qr').length}. Started manually: ${L.filter(x=>x.start_method==='manual').length}.</p><canvas id="ch" height="220"></canvas></div>`;
setTimeout(()=>new Chart($('#ch'),{type:'bar',data:{labels:top.map(([i])=>loc(i)?.name_en||i),datasets:[{label:'Visits',data:top.map(x=>x[1]),backgroundColor:'#1F3556'}]},options:{plugins:{legend:{display:false}}}}),0)}
main(`<h1>Admin</h1><div class="tabs">${Object.entries(TABS).map(([k,v])=>`<button class="${k===t?'on':''}" data-a="tab" data-id="${k}">${v}</button>`).join('')}</div>${body}`)};

/* Actions */
const A={
pick(d){S.to=loc(d.id);log('search');go2(S.from?'route':'scan')},
clear(){S.from=null;go2('scan')},
async cam(){await stopCam();scanner=new Html5Qrcode('reader');
scanner.start({facingMode:'environment'},{fps:10,qrbox:220},t=>{const c=S.cps.find(x=>x.is_active&&x.qr_code===t.trim());c?setFrom(c,'qr'):toast('QR code not recognised. Pick a place instead.',1)}).catch(()=>toast('Camera unavailable. Pick a place instead.',1))},
manual(){const c=S.cps.find(x=>x.id==$('#man').value);c?setFrom(c,'manual'):toast('Choose a place first',1)},
floor(d){S.floor=+d.id;R.route(true)},
toReg(){R.login('register')},toLogin(){R.login()},
async out(){await db.auth.signOut();S.from=S.to=null;location.hash='home'},
schGo(d){S.to=loc(d.id);go2(S.from?'route':'scan')},
schEdit(d){S.edit=JSON.parse(d.row);R.schedule()},
async schDel(d){if(!confirm('Delete this schedule item?'))return;await db.from('schedules').delete().eq('id',d.id);R.schedule()},
tab(d){S.tab=d.id;S.edit=null;R.admin()},cancel(){S.edit=null;R.admin()},
edit(d){S.edit=JSON.parse(d.row);R.admin();scrollTo(0,0)},
async del(d){if(!confirm('Delete this record? This cannot be undone.'))return;const{error}=await db.from(S.tab).delete().eq('id',d.id);error?toast(error.message,1):(toast('Deleted'),await load(),R.admin())},
qr(d){$('#dlg').innerHTML=`<h2>${esc(d.l)}</h2><div id="qr"></div><button class="btn" onclick="print()">Print</button> <button class="btn2" onclick="this.closest('dialog').close()">Close</button>`;$('#dlg').showModal();new QRCode($('#qr'),{text:d.id,width:220,height:220})},
async rev(d){const remarks=prompt('Remarks for this report (optional)')??null;if(remarks===null)return;
await db.from('issue_reports').update({status:d.s,admin_remarks:remarks,reviewed_by:S.user.id,reviewed_at:new Date().toISOString()}).eq('id',d.id);R.admin()},
async role(d,el){if(!confirm('Change this role?'))return R.admin();const{error}=await db.rpc('set_user_role',{target_user:d.id,new_role:el.value});toast(error?error.message:'Role updated',!!error)}};
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b&&b.tagName!=='SELECT')A[b.dataset.a]?.(b.dataset,b)});
document.addEventListener('change',e=>{if(e.target.dataset.a==='role')A.role(e.target.dataset,e.target)});

const F={
async auth(f){const v=Object.fromEntries(new FormData(f)),reg=f.dataset.m==='r';
const x=reg?await db.auth.signUp({email:v.e,password:v.p,options:{data:{full_name:v.n,role:v.r}}}):await db.auth.signInWithPassword({email:v.e,password:v.p});
if(x.error)return toast(x.error.message,1);
if(reg&&!x.data.session){toast('Check your email to confirm your account');return R.login()}go2('home')},
async sch(f){const v=Object.fromEntries(new FormData(f)),id=v.id;delete v.id;v.location_id=v.location_id||null;v.profile_id=S.user.id;
const{error}=id?await db.from('schedules').update(v).eq('id',id):await db.from('schedules').insert(v);
error?toast(error.message,1):(S.edit=null,toast('Saved'),R.schedule())},
async rep(f){const v=Object.fromEntries(new FormData(f));v.reporter_id=S.user.id;const{error}=await db.from('issue_reports').insert(v);
error?toast(error.message,1):(toast('Report sent'),R.report())},
async crud(f){const fd=new FormData(f),id=fd.get('id'),o={};
T[S.tab][2].forEach(x=>{const[n,ty]=x.split(':');o[n]=ty==='b'?fd.has(n):ty==='n'?(fd.get(n)===''?null:+fd.get(n)):(fd.get(n)||null)});
const{error}=id?await db.from(S.tab).update(o).eq('id',id):await db.from(S.tab).insert(o);
if(error)return toast(error.message,1);S.edit=null;toast('Saved');await load();R.admin()}};
document.addEventListener('submit',e=>{e.preventDefault();F[e.target.dataset.f]?.(e.target)});

async function go(){await stopCam();const[v,m]=(location.hash.slice(1)||'home').split('/');nav();scrollTo(0,0);(R[v]||R.home)(m)}
addEventListener('hashchange',go);
db.auth.onAuthStateChange((ev)=>{if(ev==='SIGNED_IN'||ev==='SIGNED_OUT')who().then(load).then(go)});
(async()=>{await who();await load();go()})();