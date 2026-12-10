import type { Metadata, Viewport } from "next";
import Header from "@/components/Header";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kho Đề Thầy Tâm — Kiểm tra & Chấm tự luận AI",
  description:
    "Số hóa đề thi Toán từ PDF, Ảnh, Word; tổ chức kho đề thầy Tâm cho học sinh và chấm tự luận bằng AI.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Lớp của em", statusBarStyle: "default" },
  icons: { apple: "/icon-192.png" },
};

export const viewport: Viewport = { themeColor: "#2563eb" };

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css"
        />
      </head>
      <body>
        <Header />
        <main className="container">{children}</main>
        <footer className="footer">
          Powered by Gemini Free Tier &amp; KaTeX Math Engine
        </footer>
      </body>
    </html>
  );
}
