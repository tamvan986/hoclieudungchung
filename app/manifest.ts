import type { MetadataRoute } from "next";

// PWA: học sinh "Thêm vào màn hình chính" mở như app, vào thẳng trang lớp.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kho Đề Thầy Tâm — Lớp của em",
    short_name: "Lớp của em",
    description:
      "Học sinh nhập mã PIN vào lớp: làm bài thi, xem Cây Hạnh Phúc, nhận xét của thầy và đề ôn luyện.",
    start_url: "/thi",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    lang: "vi",
    background_color: "#eff6ff",
    theme_color: "#2563eb",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
