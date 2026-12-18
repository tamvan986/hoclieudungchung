/* Service worker tối thiểu để trình duyệt (Chrome/Samsung Internet) nhận
 * trang là app cài được vào màn hình chính.
 * Nguyên tắc an toàn: KHÔNG lưu đệm trang/API/dữ liệu học sinh — mọi yêu cầu
 * đều đi thẳng ra mạng như trước, chỉ lưu vài file tĩnh (biểu tượng). */
const CACHE = "lop-cua-em-static-v2";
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
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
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
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: data.url || "/thi" },
    })
  );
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
