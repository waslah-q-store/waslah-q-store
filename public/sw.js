// Network-first shell so the clean official URL updates itself on returning
// phones despite GitHub Pages max-age=600. Push handlers below are unchanged.
const WASLAH_CACHE='waslah-shell-20261221-autoupdate1';
self.addEventListener('install',e=>{self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(Promise.all([clients.claim(),caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('waslah-shell-')&&k!==WASLAH_CACHE).map(k=>caches.delete(k))))]))});
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  let url;try{url=new URL(req.url)}catch(_){return}
  if(url.origin!==self.location.origin)return;
  if(url.searchParams.has('waslah-check'))return;
  const isNav=req.mode==='navigate';
  const isShell=/\/(public\/)?(app|config|ad-video)\.js$/.test(url.pathname)||/\/public\/styles\.css$/.test(url.pathname)||url.pathname.endsWith('.html')||url.pathname.endsWith('/');
  if(!isNav&&!isShell)return;
  e.respondWith((async()=>{
    try{
      const fresh=await fetch(req.url,{cache:'no-store',credentials:'same-origin'});
      if(fresh&&fresh.ok){const copy=fresh.clone();caches.open(WASLAH_CACHE).then(c=>c.put(req,copy)).catch(()=>{})}
      return fresh;
    }catch(err){
      const cached=await caches.match(req,{ignoreSearch:isNav});
      if(cached)return cached;
      if(isNav){const home=await caches.match(new URL('/',self.location.origin).href,{ignoreSearch:true});if(home)return home}
      throw err;
    }
  })());
});
self.addEventListener('push',e=>{
  let d={title:'طلب جديد في متجر وصلة Q',body:'وصلك طلب جديد، افتح لوحة التحكم للمتابعة.',url:'/#waslah-control'};
  try{if(e.data){const j=e.data.json();d={...d,...j}}}catch(_){}
  e.waitUntil(self.registration.showNotification(d.title,{body:d.body,icon:'/manifest.json',badge:'/manifest.json',dir:'rtl',lang:'ar',data:{url:d.url||'/#waslah-control'}}));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const url=(e.notification.data&&e.notification.data.url)||'/#waslah-control';
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{
    for(const c of cs){if('focus' in c){c.navigate(url);return c.focus()}}
    return clients.openWindow(url);
  }));
});
