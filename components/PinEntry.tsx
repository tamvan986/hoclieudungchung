"use client";
import Link from "next/link";

// Cửa vào duy nhất của học sinh: nhập mã PIN vào lớp, hệ thống tự tìm lớp
// và các phòng thi đang mở của lớp đó. Một phòng -> vào thẳng; nhiều phòng
// -> em chọn phòng. Sau đó chọn tên trong danh sách lớp ở trang phòng thi.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { fmtDateTimeVN, maxAttemptsLabel } from "@/lib/exam-window";

interface OpenRoom {
  code: string;
  name: string;
  examTitle: string;
  subject: string;
  grade: string;
  durationMinutes: number;
  maxAttempts: number;
  openAt: string | null;
  closeAt: string | null;
  state: "not-open" | "open" | "closed";
}

export default function PinEntry() {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [className, setClassName] = useState("");
  const [rooms, setRooms] = useState<OpenRoom[] | null>(null);
  const [roster, setRoster] = useState<{ id: number; name: string; stt: number }[]>([]);
  const [unread, setUnread] = useState<number | null>(null);

  async function enter() {
    if (pin.length < 4) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/vao-lop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json?.error ?? "Mã PIN chưa đúng. Em thử lại nhé.");
        return;
      }
      const list = (json.rooms ?? []) as OpenRoom[];
      setClassName(json.className ?? "");
      setRoster(json.roster ?? []);
      setRooms(list);
    } catch {
      setError("Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.");
    } finally {
      setLoading(false);
    }
  }

  if (rooms !== null) {
    return (
      <div>
        <h2>
          Lớp {className} — chọn phòng thi
        </h2>
        {rooms.length === 0 ? (
          <p className="alert alert-warn">
            Lớp {className} hiện chưa có phòng thi nào đang mở. Em chờ giáo
            viên giao đề, hoặc kiểm tra lại khung giờ mở nhé.
          </p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Phòng thi</th>
                <th>Thời gian</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rooms.map((r) => (
                <tr key={r.code}>
                  <td>
                    <strong>{r.name}</strong>
                    <br />
                    <span className="muted" style={{ fontSize: "0.85rem" }}>
                      {r.examTitle}
                      {r.subject ? ` — ${r.subject}` : ""}
                      {r.grade ? ` lớp ${r.grade}` : ""} · thời hạn{" "}
                      {r.durationMinutes} phút · tối đa{" "}
                      {maxAttemptsLabel(r.maxAttempts)}
                    </span>
                  </td>
                  <td>
                    {r.state === "not-open" ? (
                      <>Mở lúc: {fmtDateTimeVN(r.openAt)}</>
                    ) : (
                      <>
                        Đang mở
                        {r.closeAt ? (
                          <>
                            <br />
                            Đóng lúc: {fmtDateTimeVN(r.closeAt)}
                          </>
                        ) : null}
                      </>
                    )}
                  </td>
                  <td>
                    <button
                      className="btn btn-sm btn-primary"
                      onClick={() =>
                        router.push(`/thi/${encodeURIComponent(r.code)}`)
                      }
                    >
                      Vào thi
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="card" style={{ marginTop: "0.75rem" }}>
          <strong>💬 Hộp thư phản hồi của thầy</strong>
          <p className="muted">Chọn tên của em để xem có nhận xét mới không, rồi vào xem chương cần ôn, câu sai và đề luyện gợi ý.</p>
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
            <select className="select" defaultValue="" onChange={async (e) => {
              const id = Number(e.target.value); if (!id) return;
              sessionStorage.setItem("pts-feedback-pin", pin);
              sessionStorage.setItem("pts-feedback-student", String(id));
              try {
                const r = await fetch("/api/feedback/student", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin, studentId: id }) });
                const j = await r.json().catch(() => ({}));
                setUnread(typeof j.unread === "number" ? j.unread : null);
              } catch { setUnread(null); }
            }}>
              <option value="">— Chọn tên của em —</option>
              {roster.map((s) => <option key={s.id} value={s.id}>{s.stt}. {s.name}</option>)}
            </select>
            <Link className="btn btn-primary" href="/phan-hoi">
              Xem phản hồi{unread !== null && unread > 0 ? ` (${unread} mới 🔴)` : unread === 0 ? " (không có mới)" : ""}
            </Link>
            <Link className="btn" href="/cay-hanh-phuc">🌳 Cây Hạnh Phúc</Link>
          </div>
        </div>
        <div style={{ marginTop: "0.75rem" }}>
          <button
            className="btn"
            onClick={() => {
              setRooms(null);
              setPin("");
              setClassName("");
              setError("");
            }}
          >
            Nhập mã PIN lớp khác
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h2>Vào lớp thi</h2>
      <p className="muted">
        Em chỉ cần nhập <strong>mã PIN vào lớp</strong> giáo viên đã cho.
        Hệ thống tự tìm đúng lớp và phòng thi của em, rồi em chọn tên của
        mình trong danh sách lớp.
      </p>
      {error && <p className="alert alert-error">{error}</p>}
      <label className="label" htmlFor="pinEntry">
        Mã PIN vào lớp
      </label>
      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
        <input
          id="pinEntry"
          className="input"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
          onKeyDown={(e) => {
            if (e.key === "Enter") void enter();
          }}
          placeholder="Ví dụ: 1234"
          inputMode="numeric"
          autoComplete="off"
          style={{
            maxWidth: "220px",
            letterSpacing: "0.3em",
            fontSize: "1.2rem",
          }}
        />
        <button
          className="btn btn-primary"
          onClick={() => void enter()}
          disabled={loading || pin.length < 4}
        >
          {loading ? "Đang kiểm tra…" : "Vào lớp"}
        </button>
      </div>
      <p style={{ marginTop: "1rem" }}>
        <Link className="btn" href="/cay-hanh-phuc">
          🌳 Xem Cây Hạnh Phúc của lớp (cùng mã PIN này)
        </Link>{" "}
        <Link className="btn" href="/phan-hoi">
          💬 Hộp thư phản hồi của thầy (cùng mã PIN này)
        </Link>
      </p>
    </div>
  );
}
