const CACHE='trackandshare-shell-v32';
const FILES=['./','./index.html','./styles.css','./app.js?v=32','./receipt-image.js?v=32','./receipt-scanner.js?v=32','./manifest.webmanifest','./assets/icon.svg'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('trackandshare-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
const store=(request,response)=>{if(response.ok||response.type==='opaque'){const copy=response.clone();caches.open(CACHE).then(c=>c.put(request,copy))}return response};
/* Own files: network first, so new versions load; cache when offline. Libraries from elsewhere: cache first. */
self.addEventListener('fetch',e=>{
 const request=e.request;if(request.method!=='GET')return;
 if(new URL(request.url).origin===self.location.origin){
  e.respondWith(fetch(request,{cache:'no-cache'}).then(r=>store(request,r)).catch(()=>caches.match(request).then(hit=>hit||(request.mode==='navigate'?caches.match('./index.html'):Response.error()))));
 }else e.respondWith(caches.match(request).then(hit=>hit||fetch(request).then(r=>store(request,r))));
});
