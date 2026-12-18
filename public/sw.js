/* Service worker tối thiểu để trình duyệt (Chrome/Samsung Internet) nhận
 * trang là app cài được vào màn hình chính.
 * Nguyên tắc an toàn: KHÔNG lưu đệm trang/API/dữ liệu học sinh — mọi yêu cầu
 * đều đi thẳng ra mạng như trước, chỉ lưu vài file tĩnh (biểu tượng). */
const CACHE = "lop-cua-em-static-v3";
const BADGE_CACHE = "lop-cua-em-badge";
const BADGE_KEY = "/__badge_count__";
async function badgeCount() { try { const c = await caches.open(BADGE_CACHE); const r = await c.match(BADGE_KEY); return r ? parseInt(await r.text(), 10) || 0 : 0; } catch (e) { return 0; } }
async function setBadge(n) { try { const c = await caches.open(BADGE_CACHE); await c.put(BADGE_KEY, new Response(String(n))); } catch (e) {} try { if (n > 0 && self.navigator && self.navigator.setAppBadge) await self.navigator.setAppBadge(n); else if (self.navigator && self.navigator.clearAppBadge) await self.navigator.clearAppBadge(); } catch (e) {} }
const STATIC_FILES = [
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
  "/apple-touch-icon.png",
  "/manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(STATIC_FILES))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE && k !== BADGE_CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Chỉ xử lý file tĩnh cùng trang; còn lại (trang, API, đăng nhập) để
  // trình duyệt tự tải từ mạng, không can thiệp.
  if (url.origin !== self.location.origin) return;
  if (!STATIC_FILES.includes(url.pathname)) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => undefined);
        return res;
      })
      .catch(() => caches.match(req))
  );
});

// Thông báo đẩy: hiện thông báo, bấm vào mở đúng trang.
self.addEventListener("push", (event) => {
  let data = { title: "Kho Đề Thầy Tâm", body: "Có thông báo mới cho em.", url: "/thi" };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch (e) { /* giữ mặc định */ }
  event.waitUntil(
    badgeCount().then((n) => setBadge(n + 1)).then(() =>
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: data.url || "/thi" },
    }))
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "clear-badge") event.waitUntil(setBadge(0));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/thi";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c) {
          c.navigate(url);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
