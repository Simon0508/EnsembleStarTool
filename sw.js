// 有網路時一律拿最新版，沒網路時才用快取
const CACHE='es2-v3',FILES=['./','schedule.json','manifest.webmanifest','icons/192.png?v=2','icons/512.png?v=2','icons/180.png?v=2'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)));self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('es2-')&&x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
const keep=(key,r)=>{if(r.ok){const c=r.clone();caches.open(CACHE).then(x=>x.put(key,c))}return r};
self.addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url);if(q.method!=='GET'||u.pathname.endsWith('/admin.html'))return; // 維護頁不快取，也不能存成離線首頁
 if(q.mode==='navigate')e.respondWith(fetch(q,{cache:'no-cache'}).then(r=>keep('./',r)).catch(()=>caches.match('./')));
 else if(u.origin===location.origin)e.respondWith(fetch(q).then(r=>keep(q,r)).catch(()=>caches.match(q).then(r=>r||Response.error())));
 else if(/^fonts\.(googleapis|gstatic)\.com$/.test(u.host))e.respondWith(caches.match(q).then(h=>h||fetch(q).then(r=>keep(q,r))))});
// 每日任務只列這台裝置還沒打勾的；清單由網頁存在 todo-state，讀不到就照伺服器給的全部列出。收到推播一定要顯示通知，不然瀏覽器會取消訂閱
const mine=async d=>{if(!d.on)return d;try{const s=await(await(await caches.open('todo-state')).match('state')).json(),ev=d.ev||[],
 l=s.items.filter(x=>(x.wk?x.wk.includes(new Date(Date.now()+288e5).getUTCDay()):!x.on||d.on.includes(x.on))&&s.done[x.id]!==Math.floor((Date.now()+(8-(x.h??s.rh))*36e5)/864e5)).map(x=>'・'+x.t+(x.s?`（${x.s} 開始）`:''));
 if(l.length)return{...d,title:ev.length?'今天的提醒':`還有 ${l.length} 項每日任務`,body:[...ev,...(ev.length?['每日任務：']:[]),...l].join('\n')};
 return ev.length?{...d,title:'卡池和活動提醒',body:ev.join('\n')}:{...d,title:'今天的每日任務都完成了',body:'辛苦了！'}}catch{return d}};
self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch{}e.waitUntil(mine(d).then(d=>self.registration.showNotification(d.title||'夢幻祭小幫手',{body:d.body||'打開看看今天的提醒',icon:'icons/192.png?v=2',tag:d.tag||'es2',renotify:true,data:d.hash||''})))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:'window'}).then(l=>l[0]?l[0].focus():self.clients.openWindow('./'+(e.notification.data||''))))});
