// 有網路時一律拿最新版，沒網路時才用快取
const CACHE='es2-v2',FILES=['./','schedule.json','manifest.webmanifest','icons/192.png','icons/512.png','icons/180.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)));self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('es2-')&&x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
const keep=(key,r)=>{if(r.ok){const c=r.clone();caches.open(CACHE).then(x=>x.put(key,c))}return r};
self.addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url);if(q.method!=='GET')return;
 if(q.mode==='navigate')e.respondWith(fetch(q,{cache:'no-cache'}).then(r=>keep('./',r)).catch(()=>caches.match('./')));
 else if(u.origin===location.origin)e.respondWith(fetch(q).then(r=>keep(q,r)).catch(()=>caches.match(q).then(r=>r||Response.error())));
 else if(/^fonts\.(googleapis|gstatic)\.com$/.test(u.host))e.respondWith(caches.match(q).then(h=>h||fetch(q).then(r=>keep(q,r))))});
self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch{}e.waitUntil(self.registration.showNotification(d.title||'夢幻祭小幫手',{body:d.body||'打開看看今天的提醒',icon:'icons/192.png',tag:d.tag||'es2',data:d.hash||''}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:'window'}).then(l=>l[0]?l[0].focus():self.clients.openWindow('./'+(e.notification.data||''))))});
