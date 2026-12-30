/*
 * 서비스 워커 — 오프라인에서도 화면이 뜨게 하고, 다시 들어올 때 빠르게 열리게 합니다.
 *
 * ★ 파일을 고쳐 배포할 때마다 아래 VERSION 을 반드시 올리세요.
 *   올리지 않으면 사용자 기기에 예전 화면이 남아 있을 수 있습니다.
 *
 * 저장하지 않는 것
 *   - Firebase 실시간 데이터( *.firebaseio.com ) : 항상 실시간으로 주고받아야 함
 *   - FT-200 PDF (13MB) : 용량이 커서 제외
 */
const VERSION = "v20261231-1";
const CACHE = "board-" + VERSION;

/* 처음 설치할 때 미리 받아 두는 화면들 (쿼리 ?v= 없이 적습니다) */
const SHELL = [
  "./",
  "index.html",
  "auth.html",
  "admin.html",
  "logs.html",
  "duty_roster.html",
  "remove_list.html",
  "material_request.html",
  "order.html",
  "order-core.js",
  "order-art.js",
  "order-demo.js",
  "divider.html",
  "info.html",
  "gantt.html",
  "tools.html",
  "people.html",
  "nsn.html",
  "nsn-config.js",
  "nsn-api.js",
  "work-pages.css",
  "takryu.html",
  "ladder.html",
  "pdf_viewer.html",
  "stats_test.html",
  "analytics.html",
  "schedule-ai.html",
  "tokens.css",
  "style.css",
  "pages.css",
  "header.css",
  "app.js",
  "session-guard.js",
  "auth-ready.js",
  "matreq-notify.js",
  "stats-keys.js",
  "stats-test-gen.js",
  "analytics-calc.js",
  "analytics-ledger.js",
  "analytics-tabs.js",
  "analytics-motion.js",
  "analytics-insight.js",
  "analytics-diagnose.js",
  "work-nav.js",
  "gantt-engine.js",
  "work-schedule.js",
  "test-gen-crew.js",
  "tool-analysis.js",
  "crew-calc.js",
  "status-hub.js",
  "analytics-schedule.js",
  "stats-write.js",
  "stats-backfill.js",
  "notice.js",
  "links.js",
  "pwa.js",
  "manifest.json",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "assets/apple-touch-icon.png"
];

/* 저장해도 되는 바깥 주소 (글꼴 · Firebase SDK 파일) */
const CDN = ["fonts.googleapis.com", "fonts.gstatic.com", "www.gstatic.com"];

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // 하나가 실패해도 설치 자체는 되도록 개별 처리합니다.
    await Promise.all(SHELL.map(u => c.add(new Request(u, { cache: "reload" })).catch(err => console.warn("[sw] 미리받기 실패:", u, err))));
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith("board-") && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

/* 새 버전을 바로 적용하라는 신호 (pwa.js 의 '새로고침' 단추) */
self.addEventListener("message", e => {
  if (e.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;

  // 실시간 데이터·PDF·범위 요청은 손대지 않습니다.
  if (!sameOrigin && !CDN.includes(url.hostname)) return;
  if (url.pathname.endsWith(".pdf")) return;
  if (req.headers.has("range")) return;

  // 화면 이동: 네트워크 우선 (항상 최신), 안 되면 저장본
  if (req.mode === "navigate") {
    e.respondWith((async () => {
      try {
        // 브라우저 HTTP 캐시(깃허브 페이지는 최대 10분)를 건너뛰고 서버에 새 판인지 물어봄
        const fresh = await fetch(req.url, { cache: "no-cache", credentials: "same-origin" });
        if (!fresh.ok) throw new Error("HTTP " + fresh.status);
        const c = await caches.open(CACHE);
        c.put(req, fresh.clone());
        return fresh;
      } catch (err) {
        const c = await caches.open(CACHE);
        return (await c.match(req, { ignoreSearch: true })) ||
               (await c.match("index.html")) ||
               new Response("오프라인입니다. 연결되면 다시 열어 주세요.",
                 { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }
    })());
    return;
  }

  // 우리 파일(js·css·그림): 네트워크 우선 — 배포 직후에도 화면과 코드가 어긋나지 않게. 안 되면 저장본.
  //   (예전에는 저장본을 먼저 써서, 새 화면이 옛 js 를 불러와 기능이 안 나오는 일이 있었음)
  if (sameOrigin) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try {
        const fresh = await fetch(req.url, { cache: "no-cache", credentials: "same-origin" });
        if (!fresh.ok) throw new Error("HTTP " + fresh.status);
        c.put(req, fresh.clone());
        return fresh;
      } catch (err) {
        return (await c.match(req, { ignoreSearch: true })) || new Response("", { status: 504, statusText: "오프라인" });
      }
    })());
    return;
  }

  // 바깥 파일(글꼴 · Firebase SDK): 저장본을 먼저 보여 주고 뒤에서 새로 받아 둡니다.
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then(res => {
      if (res && (res.ok || res.type === "opaque")) c.put(req, res.clone());
      return res;
    }).catch(() => null);
    return hit || (await net) ||
      new Response("", { status: 504, statusText: "오프라인" });
  })());
});

/* 알림을 누르면 해당 화면(자재청구)으로 — 이미 열린 창이 있으면 그 창을 씁니다 */
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope) && "focus" in w) {
        await w.focus();
        if ("navigate" in w) return w.navigate(url);
        return;
      }
    }
    return self.clients.openWindow(url);
  })());
});
