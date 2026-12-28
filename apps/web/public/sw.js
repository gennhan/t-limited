// Minimal Service Worker để Chrome Android cho phép cài đặt /parent thành ứng dụng PWA (WebAPK)
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  // Pass-through mặc định qua mạng để dữ liệu Supabase & Worker luôn mới nhất
});
