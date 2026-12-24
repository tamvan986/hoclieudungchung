"use client";
import Link from "next/link";
// Hộp thư phản hồi của học sinh: PIN lớp -> chọn tên -> nhận xét của thầy,
// chương yếu, đề luyện gợi ý, kết quả gần đây kèm câu sai + lời giải.
import { useEffect, useState } from "react";
import { MathText } from "@/components/Katex";

interface ReviewItem {
  part: string; num: number; question: string;
  options?: string[]; yoursIndex?: number | null; correctIndex?: number | null;
  statements?: { text: string; yours: boolean | null; correct: boolean | null }[];
  yours: string; correct: string; explanation: string;
  status: "correct" | "wrong" | "blank" | "partial" | "pending" | null;
  earned: number | null; maxPoints: number;
}
interface ReviewData { id: number; showAnswers: boolean; items: ReviewItem[] }
const fmtScore = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
const STATUS_LABEL: Record<string, { text: string; color: string }> = {
  correct: { text: "✅ Đúng", color: "#16a34a" },
  wrong: { text: "❌ Sai", color: "#dc2626" },
  blank: { text: "⬜ Bỏ trống", color: "#6b7280" },
  partial: { text: "🟡 Đúng một phần", color: "#d97706" },
  pending: { text: "⏳ Chờ thầy chấm", color: "#6b7280" },
};
interface Rec { examId: number; title: string; mockCode: string | null; roomCode: string | null; reason?: string; matchCount?: number }
interface Data {
  className: string; studentName: string; unread: number;
  feedback: { id: number; message: string; examTitle: string; weakChapters: string; toClass: boolean; read: boolean; createdAt: string; recommended: Rec | null }[];
  weakChapters: { name: string; wrongRate: number; wrong: number; total: number; suggestion: string }[];
  suggestedExams: Rec[];
  recentResults: { id: number; examTitle: string; roomName: string; attemptNo: number; submittedAt: string; totalScore: number | null; autoScore: number | null; totalPoints: number; showAnswers: boolean }[];
}

export function PracticeButton({ rec, pin, studentId }: { rec: Rec; pin: string; studentId: number }) {
  if (rec.mockCode) return <Link className="btn btn-sm btn-primary" href={`/thi-thu/${encodeURIComponent(rec.mockCode)}`}>⏱️ Vào thi thử: {rec.title}</Link>;
  if (rec.roomCode) return <Link className="btn btn-sm btn-primary" href={`/thi/${encodeURIComponent(rec.roomCode)}`}>🚪 Vào phòng thi: {rec.title}</Link>;
  return (
    <button className="btn btn-sm btn-primary" onClick={() => {
      sessionStorage.setItem("pts-feedback-pin", pin);
      sessionStorage.setItem("pts-feedback-student", String(studentId));
      location.href = `/luyen-tap?examId=${rec.examId}`;
    }}>📚 Luyện tập ngay: {rec.title}</button>
  );
}

export default function StudentFeedback() {
  const [pin, setPin] = useState(""); const [roster, setRoster] = useState<{ id: number; name: string; stt: number }[] | null>(null);
  const [className, setClassName] = useState(""); const [studentId, setStudentId] = useState(0);
  const [data, setData] = useState<Data | null>(null); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [openReview, setOpenReview] = useState(0);
  const [reviews, setReviews] = useState<Record<number, ReviewData>>({});
  const [reviewBusy, setReviewBusy] = useState(0); const [reviewErr, setReviewErr] = useState("");

  async function toggleReview(id: number) {
    if (openReview === id) { setOpenReview(0); return; }
    setOpenReview(id); setReviewErr("");
    if (reviews[id]) return;
    setReviewBusy(id);
    try {
      const j = await call({ pin, studentId, action: "review", submissionId: id });
      setReviews((prev) => ({ ...prev, [id]: j as ReviewData }));
    } catch (e) { setReviewErr(e instanceof Error ? e.message : "Không tải được bài làm."); }
    finally { setReviewBusy(0); }
  }

  async function call(body: object) {
    const r = await fetch("/api/feedback/student", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? "Không kết nối được máy chủ.");
    return j;
  }
  async function enterPin(p = pin) {
    setBusy(true); setErr("");
    try { const j = await call({ pin: p }); setClassName(j.className); setRoster(j.roster); }
    catch (e) { setErr(e instanceof Error ? e.message : "Lỗi."); } finally { setBusy(false); }
  }
  async function pick(id: number, p = pin) {
    setBusy(true); setErr(""); setStudentId(id);
    try {
      const j = await call({ pin: p, studentId: id }); setData(j);
      sessionStorage.setItem("pts-feedback-pin", p);
      sessionStorage.setItem("pts-feedback-student", String(id));
      if (j.unread > 0) void call({ pin: p, studentId: id, action: "markRead" }).catch(() => undefined);
    } catch (e) { setErr(e instanceof Error ? e.message : "Lỗi."); } finally { setBusy(false); }
  }
  useEffect(() => {
    const p = sessionStorage.getItem("pts-feedback-pin"); const s = Number(sessionStorage.getItem("pts-feedback-student"));
    if (p && s) { setPin(p); void enterPin(p).then(() => pick(s, p)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (data && (location.hash === "#de-on-luyen" || location.hash === "#bai-lam-cua-em"))
      document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "smooth" });
  }, [data]);

  if (!data) return (
    <div>
      <h2>💬 Hộp thư phản hồi của thầy</h2>
      <p className="muted">Em nhập mã PIN vào lớp, chọn tên của mình để xem nhận xét của thầy, phần cần ôn và đề luyện tập dành cho em.</p>
      {err && <p className="alert alert-error">{err}</p>}
      {!roster ? (
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          <input className="input" value={pin} inputMode="numeric" autoComplete="off" placeholder="Mã PIN lớp"
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
            onKeyDown={(e) => { if (e.key === "Enter" && pin.length >= 4) void enterPin(); }}
            style={{ maxWidth: 220, letterSpacing: "0.3em", fontSize: "1.2rem" }} />
          <button className="btn btn-primary" disabled={busy || pin.length < 4} onClick={() => void enterPin()}>Vào xem</button>
        </div>
      ) : (
        <div>
          <p>Lớp <strong>{className}</strong> — em chọn tên của mình:</p>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {roster.map((s) => <button key={s.id} className="btn btn-sm" disabled={busy} onClick={() => void pick(s.id)}>{s.stt}. {s.name}</button>)}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div>
      <h2>💬 Phản hồi của thầy dành cho {data.studentName} (lớp {data.className})
        {data.unread > 0 && <span className="badge" style={{ marginLeft: 8, background: "#dc2626", color: "#fff", borderRadius: 999, padding: "2px 10px", fontSize: "0.85rem" }}>{data.unread} mới</span>}
      </h2>
      {data.feedback.length === 0 && <p className="alert alert-info">Thầy chưa gửi nhận xét nào. Em xem phần cần ôn và bài làm của em bên dưới để tự luyện nhé!</p>}
      {data.feedback.map((f) => (
        <div key={f.id} className="card" style={{ borderLeft: f.read ? undefined : "5px solid #dc2626" }}>
          <p style={{ margin: 0 }}>{f.message}</p>
          <p className="muted" style={{ marginBottom: 0 }}>
            {f.toClass ? "📢 Gửi cả lớp" : "✉️ Gửi riêng cho em"}
            {f.examTitle ? ` · Đề: ${f.examTitle}` : ""}
            {f.weakChapters ? ` · Cần ôn: ${f.weakChapters}` : ""}
            {" · "}{new Date(f.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Saigon" })}
          </p>
          {f.recommended && <p style={{ marginBottom: 0 }}><PracticeButton rec={f.recommended} pin={pin} studentId={studentId} /></p>}
        </div>
      ))}

      <h3>🎯 Phần em cần ôn</h3>
      {data.weakChapters.length === 0
        ? <p className="muted">Chưa có chương nào em sai nhiều. Cố gắng giữ phong độ nhé!</p>
        : <ul>{data.weakChapters.map((w) => <li key={w.name}><strong>{w.name}</strong> — sai {w.wrongRate}% ({w.wrong}/{w.total} lượt). {w.suggestion}</li>)}</ul>}

      <h3 id="de-on-luyen">📚 Đề ôn luyện gợi ý cho em</h3>
      {data.suggestedExams.length === 0
        ? <p className="muted">Chưa có đề nào khớp chương cần ôn. Em hỏi thầy để được giao đề luyện nhé.</p>
        : data.suggestedExams.map((e) => (
          <p key={e.examId}><PracticeButton rec={e} pin={pin} studentId={studentId} />
            {e.reason && <span className="muted"> — {e.reason}</span>}</p>
        ))}

      <h3 id="bai-lam-cua-em">📋 Bài làm của em — xem lại bài đã nộp</h3>
      <p className="muted">Em xem lại được câu hỏi và lựa chọn của mình trong từng bài đã nộp. Đáp án đúng, lời giải và câu đúng/sai chỉ hiện khi thầy đã mở xem đáp án cho phòng thi đó.</p>
      {reviewErr && <p className="alert alert-error">{reviewErr}</p>}
      {data.recentResults.length === 0 && <p className="muted">Em chưa có bài nộp nào trong lớp.</p>}
      {data.recentResults.map((r) => {
        const review = reviews[r.id];
        const score = r.totalScore ?? r.autoScore;
        return (
        <div key={r.id} className="card">
          <strong>{r.examTitle || r.roomName}</strong>
          {score !== null && <> — {fmtScore(score)}/{fmtScore(r.totalPoints)} điểm{r.totalScore === null ? " (chưa tính tự luận)" : ""}</>}
          <div className="muted" style={{ fontSize: "0.9rem" }}>
            {r.roomName && r.roomName !== r.examTitle ? `${r.roomName} · ` : ""}Lượt {r.attemptNo} · {new Date(r.submittedAt).toLocaleString("vi-VN", { timeZone: "Asia/Saigon" })}
            {" · "}{r.showAnswers ? "🔓 Thầy đã mở xem đáp án" : "🔒 Thầy chưa mở xem đáp án"}
          </div>
          <p style={{ marginBottom: 0 }}>
            <button className="btn btn-sm btn-primary" disabled={reviewBusy === r.id} onClick={() => void toggleReview(r.id)}>
              {reviewBusy === r.id ? "Đang tải bài làm…" : openReview === r.id ? "Đóng bài làm" : "📋 Xem lại bài"}
            </button>
          </p>
          {openReview === r.id && review && (
            <div style={{ marginTop: "0.5rem" }}>
              {!review.showAnswers && (
                <p className="alert alert-info">Thầy chưa mở xem đáp án cho phòng này nên em chỉ xem lại câu hỏi và lựa chọn của mình. Khi thầy mở, đáp án đúng, lời giải và câu đúng/sai sẽ hiện ở đây.</p>
              )}
              {review.items.map((it, i) => (
                <div key={i} style={{ borderTop: "1px solid #e5e7eb", padding: "0.6rem 0" }}>
                  <strong>{it.part} — Câu {it.num}</strong>
                  {it.status && <span style={{ color: STATUS_LABEL[it.status].color, fontWeight: 700 }}> {STATUS_LABEL[it.status].text}</span>}
                  {it.earned !== null && <span className="muted"> · {fmtScore(it.earned)}/{fmtScore(it.maxPoints)} điểm</span>}
                  <MathText text={it.question} />
                  {it.options && it.options.length > 0 ? (
                    <div>
                      {it.options.map((opt, oi) => {
                        const mine = it.yoursIndex === oi;
                        const right = it.correctIndex === oi;
                        return (
                          <div key={oi} style={{
                            padding: "0.25rem 0.5rem", borderRadius: 6, margin: "0.2rem 0",
                            border: mine ? "2px solid #2563eb" : "1px solid #e5e7eb",
                            background: right ? "#dcfce7" : mine ? "#eff6ff" : undefined,
                          }}>
                            <strong>{"ABCD"[oi]}.</strong> <MathText text={opt} />
                            {mine && <strong style={{ color: "#2563eb" }}> 👈 Em chọn</strong>}
                            {right && <strong style={{ color: "#16a34a" }}> ✓ Đáp án đúng</strong>}
                          </div>
                        );
                      })}
                      {it.yoursIndex == null && <div className="muted">Em bỏ trống câu này.</div>}
                    </div>
                  ) : it.statements ? (
                    <div>
                      {it.statements.map((st, si) => (
                        <div key={si} style={{ padding: "0.25rem 0.5rem", border: "1px solid #e5e7eb", borderRadius: 6, margin: "0.2rem 0" }}>
                          <strong>{"abcd"[si]})</strong> <MathText text={st.text} />
                          <div>Em chọn: <strong>{st.yours == null ? "(bỏ trống)" : st.yours ? "Đúng" : "Sai"}</strong>
                            {st.correct !== null && <> · Đáp án đúng: <strong style={{ color: "#16a34a" }}>{st.correct ? "Đúng" : "Sai"}</strong>
                              {st.yours === st.correct ? " ✅" : " ❌"}</>}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div>Bài làm của em: <strong><MathText text={it.yours} /></strong></div>
                  )}
                  {it.correct && !it.options?.length && !it.statements && (
                    <div>Đáp án đúng: <strong style={{ color: "#16a34a" }}><MathText text={it.correct} /></strong></div>
                  )}
                  {it.explanation && <div className="muted">Lời giải: <MathText text={it.explanation} /></div>}
                </div>
              ))}
            </div>
          )}
        </div>
        );
      })}
      <p><Link className="btn" href="/thi">🔑 Về trang Vào lớp của em</Link>{" "}
        <Link className="btn" href="/cay-hanh-phuc">🌳 Cây Hạnh Phúc của em</Link></p>
    </div>
  );
}
