self.addEventListener('install',e=>{self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(clients.claim())});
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
