"use client";
// Học sinh xem Cây Hạnh Phúc bằng mã PIN lớp (dùng chung PIN vào lớp thi).
// Riêng tư: em chỉ thấy lá/giai đoạn/nhóm của mình và cây lớp ẩn danh —
// không tên, không điểm của bạn khác.
import { useState } from "react";
import { GROUP_COLORS, hasCertificate, STAGES, type GroupName } from "@/lib/cay-hanh-phuc";
import { Scatter, TreeVisual } from "@/components/CayHanhPhucTree";
import { CertificateView, printCertificate } from "@/components/CayHanhPhucCertificate";

interface Roster { id: number; name: string; stt: number }
interface Me {
  id: number; name: string; avg: number | null; latest: number | null;
  attempts: number; points: number; stage: string; stageIcon: string;
  monthPoints?: number; viol?: number; eligible?: boolean; stt?: number;
  promotion?: { month: string; fromStage: number; toStage: number; points: number; eligible: boolean } | null;
  group: GroupName; x: number | null; y: number | null;
}
interface Leaf { id: number; stageIdx: number; group: GroupName; x: number | null; y: number | null; isMe: boolean }

export default function CayHanhPhucStudent() {
  const [pin, setPin] = useState("");
  const [className, setClassName] = useState("");
  const [roster, setRoster] = useState<Roster[] | null>(null);
  const [search, setSearch] = useState("");
  const [me, setMe] = useState<Me | null>(null);
  const [leaves, setLeaves] = useState<Leaf[]>([]);
  const [stageCounts, setStageCounts] = useState<number[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function post(body: object) {
    const res = await fetch("/api/cay-hanh-phuc/student", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j?.error ?? "Chưa vào được. Em thử lại nhé.");
    return j;
  }

  async function enterPin() {
    setLoading(true); setError("");
    try {
      const j = await post({ pin });
      setClassName(j.className ?? "");
      setRoster(j.roster ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Lỗi kết nối."); }
    finally { setLoading(false); }
  }

  async function pick(studentId: number) {
    setLoading(true); setError("");
    try {
      const j = await post({ pin, studentId });
      setMe(j.me); setLeaves(j.classmates ?? []); setStageCounts(j.stageCounts ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Lỗi kết nối."); }
    finally { setLoading(false); }
  }

  if (me) {
    const stageIdx = STAGES.findIndex((x) => x.name === me.stage);
    const certData = {
      name: me.name, className, stt: me.stt ?? 0,
      points: me.eligible ? (me.monthPoints ?? me.points)
        : (me.promotion?.points ?? me.monthPoints ?? me.points),
      month: me.promotion?.month ?? new Date().toISOString().slice(0, 7),
      stageIdx: me.eligible ? STAGES.length - 1 : (me.promotion?.toStage ?? stageIdx),
    };
    const showCertificate = hasCertificate({
      toStage: certData.stageIdx, points: certData.points,
      eligible: (me.promotion?.eligible ?? false) || (me.eligible ?? false),
    });
    return (
      <div>
        <h1>🌳 Cây Hạnh Phúc lớp {className}</h1>
        <div className="card" style={{ textAlign: "center", borderColor: "#86efac" }}>
          <div style={{ fontSize: 44 }}>{me.stageIcon}</div>
          <h2>{me.name} — giai đoạn {me.stage}</h2>
          <p>
            Điểm cây <strong>{me.points}/30</strong>
            {me.avg !== null && <> · điểm trung bình <strong>{me.avg}</strong></>}
            {me.latest !== null && <> · bài gần nhất <strong>{me.latest}</strong></>}
            {typeof me.monthPoints === "number" && <> · điểm tiêu chí tháng này <strong>{me.monthPoints}</strong></>}
            {me.eligible && <> · 🏆 đủ điều kiện thăng hạng</>}
            {" "}· đã làm {me.attempts} bài · nhóm{" "}
            <strong style={{ color: GROUP_COLORS[me.group] }}>{me.group}</strong>
          </p>
          <p className="muted">
            🔒 Trang này chỉ hiện lá của riêng em. Cây của lớp bên dưới là ẩn danh:
            không hiện tên và điểm của bạn nào khác.
          </p>
        </div>
        {(me.eligible || me.promotion) && (
          <div className="card" style={{ textAlign: "center", borderColor: "#facc15", background: "#fefce8" }}>
            <div style={{ fontSize: 40 }}>🎉</div>
            <h2>{showCertificate
              ? "THÔNG BÁO THĂNG HẠNG CÂY HẠNH PHÚC!"
              : "CHÚC MỪNG LÊN GIAI ĐOẠN MỚI!"}</h2>
            <p>Chúc mừng em <strong>{me.name}</strong>
              {me.promotion && <> — {STAGES[me.promotion.fromStage].icon} {STAGES[me.promotion.fromStage].name}
                {" ➜ "}{STAGES[me.promotion.toStage].icon} <strong>{STAGES[me.promotion.toStage].name}</strong></>}
            </p>
            {showCertificate ? (
              <>
                <CertificateView data={certData} />
                <button className="btn btn-primary" style={{ marginTop: 12 }}
                  onClick={() => printCertificate(certData)}>🖨️ In chứng nhận của em</button>
              </>
            ) : (
              <p>🎉 Chúc mừng em đã lên giai đoạn mới! Chứng nhận chỉ cấp khi đạt <strong>Trái (30 điểm)</strong> —
                em cố gắng thêm nhé.</p>
            )}
          </div>
        )}
        <div className="card">
          <h2>Cây của cả lớp (ẩn danh)</h2>
          <TreeVisual stageCounts={stageCounts} total={leaves.length} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center", marginTop: 10 }}>
            {leaves.map((l) => (
              <span key={l.id} title={l.isMe ? "Lá của em" : "Lá ẩn danh"}
                style={{
                  fontSize: l.isMe ? 26 : 19, padding: "2px 5px", borderRadius: 10,
                  background: l.isMe ? "#fef9c3" : "transparent",
                  outline: l.isMe ? "2px solid #eab308" : "none",
                }}>
                {STAGES[l.stageIdx].icon}
              </span>
            ))}
          </div>
          <p className="muted" style={{ textAlign: "center" }}>Lá được viền vàng là lá của em ⭐</p>
        </div>
        <div className="card">
          <h2>Vị trí của em trong lớp</h2>
          <Scatter points={leaves.map((l) => ({
            id: l.id, x: l.x, y: l.y, group: l.group, isMe: l.isMe,
            label: l.isMe ? "Em ở đây" : "Bạn cùng lớp (ẩn danh)",
          }))} />
        </div>
        <button className="btn" onClick={() => { setMe(null); setRoster(null); setPin(""); }}>
          Xem lớp khác
        </button>
      </div>
    );
  }

  if (roster) {
    const list = roster.filter((r) => r.name.toLowerCase().includes(search.trim().toLowerCase()));
    return (
      <div>
        <h1>🌳 Cây Hạnh Phúc lớp {className}</h1>
        <p className="muted">Em chọn đúng tên của mình để xem lá của em trên cây lớp. Trang chỉ hiện thông tin của riêng em, không hiện tên/điểm của bạn khác.</p>
        {error && <p className="alert alert-error">{error}</p>}
        {roster.length === 0 ? (
          <p className="alert alert-warn">Lớp chưa có danh sách học sinh. Em báo giáo viên nhập danh sách lớp nhé.</p>
        ) : (
          <>
            <input className="input" placeholder="Tìm tên của em…" value={search}
              onChange={(e) => setSearch(e.target.value)} style={{ marginBottom: "0.75rem" }} />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(210px,1fr))", gap: 8 }}>
              {list.map((r) => (
                <button key={r.id} className="btn" disabled={loading} onClick={() => void pick(r.id)}
                  style={{ textAlign: "left" }}>
                  {r.stt}. {r.name}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div>
      <h1>🌳 Cây Hạnh Phúc</h1>
      <p className="muted">
        Em nhập <strong>mã PIN vào lớp</strong> (cùng mã PIN vào lớp thi, giáo viên đã cho),
        chọn tên của mình để xem lá của em trên cây hạnh phúc của lớp.
        🔒 Em chỉ thấy thông tin của riêng mình và cây lớp ẩn danh — không thấy tên, điểm của bạn khác.
      </p>
      {error && <p className="alert alert-error">{error}</p>}
      <label className="label" htmlFor="cayPin">Mã PIN vào lớp</label>
      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
        <input id="cayPin" className="input" value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
          onKeyDown={(e) => { if (e.key === "Enter") void enterPin(); }}
          placeholder="Ví dụ: 1234" inputMode="numeric" autoComplete="off"
          style={{ maxWidth: 220, letterSpacing: "0.3em", fontSize: "1.2rem" }} />
        <button className="btn btn-primary" onClick={() => void enterPin()}
          disabled={loading || pin.length < 4}>
          {loading ? "Đang kiểm tra…" : "Xem cây của lớp"}
        </button>
      </div>
    </div>
  );
}
