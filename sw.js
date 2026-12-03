/* 폭스시그널 1초 체커 — 서비스워커 (네트워크 직통판 v6, 2026-12-03)
   규칙 — 스튜디오 v2·관제탑과 같은 방식
   · 화면(HTML)은 절대 캐시에서 먼저 주지 않는다. navigate / .html 요청은
     `fetch(req, { cache: 'no-store' })` 로 네트워크에서 바로 가져오고,
     오프라인일 때만 마지막으로 받아 둔 화면(비상 폴백)을 준다.
   · install 단계에서 .html 을 미리 캐시하지 않는다(옛 화면이 설치 시점에 굳는 것을 막는다).
   · `/api/*` · `/data/*` 는 가로채지 않고 브라우저에 그대로 맡긴다 — 시세·스냅샷은 언제나 실측/최신.
   · 스크립트·스타일은 네트워크 직통(no-store), 실패 시 캐시 — 배포 직후 옛 JS 가 섞이지 않게.
   · 아이콘·manifest 는 캐시 우선(거의 안 바뀐다). 캐시 버전이 올라가면 activate 에서 전부 지운다.
   · 다른 도메인의 실측 API(stock-dashboard-live-bice.vercel.app)는 오리진이 달라 손대지 않는다. */
var VER = 'foxsignal-checker-v6';
var PREFIX = 'foxsignal-checker-';
/* install 에서 미리 담는 것 — 화면(HTML)은 넣지 않는다. */
var CORE = [
  './manifest.json',
  './checker-icon-192.png',
  './checker-icon-512.png',
  './checker-icon-maskable-512.png',
  './checker-apple-180.png'
];

self.addEventListener('install', function(e){
  e.waitUntil(
    caches.open(VER).then(function(c){
      return Promise.all(CORE.map(function(u){
        return c.add(new Request(u, { cache: 'reload' })).catch(function(){});
      }));
    }).then(function(){ return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.filter(function(k){
        return k.indexOf(PREFIX) === 0 && k !== VER;
      }).map(function(k){ return caches.delete(k); }));
    }).then(function(){ return self.clients.claim(); })
  );
});

function offlinePage(){
  return new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>오프라인</title><body style="margin:0;font-family:system-ui,-apple-system,\'Malgun Gothic\',sans-serif;' +
    'background:#0f1117;color:#e8ecf4;display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center">' +
    '<div style="padding:24px;line-height:1.7"><div style="font-size:40px">🦊</div>' +
    '<h1 style="font-size:17px;margin:10px 0 6px">오프라인 상태입니다</h1>' +
    '<p style="font-size:13px;color:#9aa7bd;margin:0">네트워크에 연결한 뒤 다시 열어 주세요.<br>시세는 실측 데이터라 오프라인에서는 볼 수 없습니다.</p>' +
    '</div></body>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  );
}

self.addEventListener('fetch', function(e){
  var req = e.request;
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch(err){ return; }
  if (url.origin !== self.location.origin) return;      // 실측 API·외부 CDN 은 그대로 통과

  /* 실시간 데이터·API 는 절대 가로채지 않는다 */
  if (/(^|\/)api\//.test(url.pathname)) return;
  if (/(^|\/)data\//.test(url.pathname)) return;

  /* 화면 — 무조건 네트워크 직통(no-store), 오프라인일 때만 비상 폴백 */
  if (req.mode === 'navigate' || /\/index\.html$/.test(url.pathname) || url.pathname.slice(-1) === '/'){
    e.respondWith((async function(){
      try {
        var fresh = await fetch(req, { cache: 'no-store' });
        if (fresh && fresh.ok) {
          var copy = fresh.clone();
          caches.open(VER).then(function(c){ c.put('./index.html', copy).catch(function(){}); });
        }
        return fresh;
      } catch (_) {
        var hit = (await caches.match('./index.html')) || (await caches.match(req));
        return hit || offlinePage();
      }
    })());
    return;
  }

  /* 스크립트·스타일 — 네트워크 직통(no-store) → 실패 시 캐시 */
  if (/\.(?:js|mjs|css)$/.test(url.pathname)){
    e.respondWith((async function(){
      var cache = await caches.open(VER);
      try {
        var fresh = await fetch(req, { cache: 'no-store' });
        if (fresh && fresh.ok) cache.put(req, fresh.clone()).catch(function(){});
        return fresh;
      } catch (_) {
        var cached = await cache.match(req);
        return cached || Response.error();
      }
    })());
    return;
  }

  /* 아이콘·manifest 등 — 캐시 우선 */
  e.respondWith(
    caches.match(req).then(function(hit){
      return hit || fetch(req).then(function(r){
        if (r && r.ok && r.type === 'basic'){
          var copy = r.clone();
          caches.open(VER).then(function(c){ c.put(req, copy).catch(function(){}); });
        }
        return r;
      });
    })
  );
});
