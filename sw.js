// v2.0.10
self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('3dart-'))await caches.delete(k);await self.clients.claim()})()));
