"use client";
import { useEffect, useState } from "react";

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Nút Bật/Tắt thông báo đẩy. Học sinh truyền pin + studentId; giáo viên để trống. */
export default function PushButton({
  pin,
  studentId,
}: {
  pin?: string;
  studentId?: number;
}) {
  const [state, setState] = useState<"loading" | "off" | "on" | "unsupported" | "denied">("loading");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setState("unsupported");
        return;
      }
      if (Notification.permission === "denied") setState("denied");
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        setState(sub ? "on" : Notification.permission === "denied" ? "denied" : "off");
      } catch {
        setState("off");
      }
    })();
  }, []);

  async function enable() {
    setMsg("");
    const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!key) {
      setMsg("Trang chưa bật thông báo đẩy.");
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setState("denied");
        setMsg("Em chưa cho phép thông báo. Vào Cài đặt của máy để bật lại nhé.");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key) as BufferSource,
      });
      const r = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON(), pin, studentId }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setMsg(j?.error ?? "Chưa bật được thông báo.");
        return;
      }
      setState("on");
      setMsg("Đã bật thông báo. Có đề mới hay nhận xét của thầy, máy em sẽ báo ngay.");
    } catch {
      setMsg("Chưa bật được thông báo trên máy này.");
    }
  }

  async function disable() {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => undefined);
        await sub.unsubscribe();
      }
      setState("off");
      setMsg("Đã tắt thông báo.");
    } catch {
      setMsg("Chưa tắt được thông báo.");
    }
  }

  if (state === "loading") return null;
  if (state === "unsupported")
    return (
      <p className="muted" style={{ fontSize: "0.85rem" }}>
        🔔 Máy này chưa hỗ trợ thông báo. Trên iPhone, em thêm trang vào màn hình chính trước rồi mở từ biểu tượng đó nhé.
      </p>
    );
  return (
    <div style={{ marginBottom: "0.75rem" }}>
      {state === "on" ? (
        <button className="btn" type="button" onClick={() => void disable()}>
          🔔 Đang bật thông báo — bấm để tắt
        </button>
      ) : (
        <button className="btn btn-primary" type="button" onClick={() => void enable()}>
          🔔 Bật thông báo khi có đề mới / nhận xét của thầy
        </button>
      )}
      {msg && <p className="muted" style={{ fontSize: "0.85rem", marginTop: "0.35rem" }}>{msg}</p>}
    </div>
  );
}
