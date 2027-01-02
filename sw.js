const CACHE='trackandshare-shell-v34';
/* Large OCR files live in their own cache so app updates do not download them again. Rename it when they change. */
const OCR_CACHE='trackandshare-ocr-v1';
const FILES=['./','./index.html','./styles.css','./app.js?v=34','./receipt-image.js?v=34','./paddle-ocr.js?v=34','./receipt-scanner.js?v=34','./manifest.webmanifest','./assets/icon.svg'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('trackandshare-')&&k!==CACHE&&k!==OCR_CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
const store=(request,response)=>{if(response.ok||response.type==='opaque'){const copy=response.clone();caches.open(CACHE).then(c=>c.put(request,copy))}return response};
/* Own files: network first, so new versions load; cache when offline. Libraries from elsewhere: cache first. */
self.addEventListener('fetch',e=>{
 const request=e.request;if(request.method!=='GET')return;
 if(new URL(request.url).origin===self.location.origin&&request.url.includes('/vendor/ocr/')){
  e.respondWith(caches.open(OCR_CACHE).then(c=>c.match(request).then(hit=>hit||fetch(request).then(r=>{if(r.ok)c.put(request,r.clone());return r}))));
 }else if(new URL(request.url).origin===self.location.origin){
  e.respondWith(fetch(request,{cache:'no-cache'}).then(r=>store(request,r)).catch(()=>caches.match(request).then(hit=>hit||(request.mode==='navigate'?caches.match('./index.html'):Response.error()))));
 }else e.respondWith(caches.match(request).then(hit=>hit||fetch(request).then(r=>store(request,r))));
});
