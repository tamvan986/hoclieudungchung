"use client";
// Nút "Thêm vào màn hình chính": Android/Chrome có hộp cài đặt sẵn thì bấm
// là cài; iPhone Safari không cho cài tự động nên hiện hướng dẫn từng bước.
import { useEffect, useState } from "react";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

export default function InstallGuide() {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as InstallPromptEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;

  async function install() {
    if (promptEvent) {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice.catch(() => null);
      if (choice?.outcome === "accepted") setInstalled(true);
      setPromptEvent(null);
    } else {
      setShowGuide((v) => !v);
    }
  }

  return (
    <span style={{ display: "inline-block" }}>
      <button className="btn" onClick={() => void install()}>
        📲 Thêm vào màn hình chính
      </button>
      {showGuide && (
        <span
          className="card"
          style={{ display: "block", marginTop: "0.5rem", textAlign: "left", maxWidth: 520 }}
        >
          <strong>Đặt biểu tượng lớp học lên màn hình điện thoại:</strong>
          <br />
          📱 <strong>Android (Chrome):</strong> bấm nút <strong>⋮</strong> góc
          trên bên phải → <strong>Thêm vào Màn hình chính</strong> (hoặc{" "}
          <strong>Cài đặt ứng dụng</strong>) → <strong>Thêm</strong>.
          <br />
          🍎 <strong>iPhone (Safari):</strong> bấm nút <strong>Chia sẻ</strong>{" "}
          (hình vuông có mũi tên lên) → kéo xuống chọn{" "}
          <strong>Thêm vào MH chính</strong> → <strong>Thêm</strong>.
          <br />
          <span className="muted">
            Xong rồi, lần sau em chỉ bấm biểu tượng “Lớp của em” là vào thẳng,
            không cần gõ địa chỉ nữa.
          </span>
        </span>
      )}
    </span>
  );
}
