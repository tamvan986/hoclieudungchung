"use client";

// Học sinh làm đề thi thử: nhập tên + lớp → làm bài tính giờ (giờ bắt đầu
// do server ghi) → nộp → xem điểm, đáp án từng câu và bảng xếp hạng.
import { useEffect, useMemo, useRef, useState } from "react";
import { MathText } from "@/components/Katex";
import {
  PART_TITLES,
  tfScoringLabel,
  type ExamParts,
  type StudentAnswers,
} from "@/lib/exam-types";
import type { LeaderboardRow, ReviewItem } from "@/lib/mock";

interface StartPayload {
  attemptId: number;
  resumed: boolean;
  remainingSeconds: number;
  mock: {
    title: string;
    code: string;
    durationMinutes: number;
    showAnswers: boolean;
    showLeaderboard: boolean;
  };
  exam: {
    title: string;
    subject: string;
    grade: string;
    totalPoints: number;
    parts: ExamParts;
  };
}

interface SubmitResult {
  autoScore: number;
  totalScore: number | null;
  essayPending: boolean;
  durationSeconds: number;
  review: ReviewItem[] | null;
  parts: ExamParts | null;
  leaderboard: LeaderboardRow[] | null;
}

const LETTERS = ["A", "B", "C", "D"];

function fmtClock(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export default function MockExamStudent({ code }: { code: string }) {
  const [step, setStep] = useState<"info" | "exam" | "done">("info");
  const [studentName, setStudentName] = useState("");
  const [className, setClassName] = useState("");
  const [data, setData] = useState<StartPayload | null>(null);
  const [answers, setAnswers] = useState<StudentAnswers>({});
  const [remaining, setRemaining] = useState(0);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const deadlineRef = useRef(0);
  const submittedRef = useRef(false);
  const submitRef = useRef<() => void>(() => {});

  const parts = data?.exam.parts ?? null;
  const totalQuestions = useMemo(
    () =>
      parts
        ? parts.mcq.length + parts.tf.length + parts.short.length + parts.essay.length
        : 0,
    [parts]
  );

  useEffect(() => {
    if (step !== "exam" || !data) return;
    const tick = () => {
      const left = Math.max(
        0,
        Math.ceil((deadlineRef.current - Date.now()) / 1000)
      );
      setRemaining(left);
      if (left <= 0) submitRef.current();
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [step, data]);

  async function start() {
    if (!studentName.trim()) {
      setError("Vui lòng nhập họ tên.");
      return;
    }
    if (!className.trim()) {
      setError("Vui lòng nhập lớp.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`/api/thi-thu/${encodeURIComponent(code)}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: studentName.trim(),
          className: className.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? "Không lấy được đề thi thử. Hãy thử lại.");
        return;
      }
      const payload = json as StartPayload;
      setData(payload);
      deadlineRef.current = Date.now() + payload.remainingSeconds * 1000;
      setRemaining(payload.remainingSeconds);
      setStep("exam");
    } catch {
      setError("Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.");
    } finally {
      setLoading(false);
    }
  }

  async function doSubmit(auto: boolean) {
    if (submittedRef.current || !data) return;
    if (!auto && !window.confirm("Nộp bài ngay?")) return;
    submittedRef.current = true;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`/api/thi-thu/${encodeURIComponent(code)}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attemptId: data.attemptId, answers }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        submittedRef.current = false;
        setError(json.error ?? "Nộp bài thất bại. Hãy thử lại.");
        return;
      }
      setResult(json as SubmitResult);
      setStep("done");
    } catch {
      submittedRef.current = false;
      setError("Không kết nối được máy chủ. Bài làm vẫn còn, hãy nộp lại.");
    } finally {
      setSubmitting(false);
    }
  }
  submitRef.current = () => void doSubmit(true);

  if (step === "info") {
    return (
      <div className="card">
        <h2>Đề thi thử</h2>
        <p className="muted">
          Nhập họ tên và lớp rồi bấm “Bắt đầu làm bài”. Đồng hồ chạy ngay khi đề
          hiện ra; hết giờ hệ thống tự nộp bài.
        </p>
        {error && <p className="alert alert-error">{error}</p>}
        <label className="label" htmlFor="mockName">Họ tên</label>
        <input
          id="mockName"
          className="input"
          value={studentName}
          onChange={(e) => setStudentName(e.target.value)}
          placeholder="VD: Nguyễn Văn A"
          autoComplete="name"
        />
        <label className="label" htmlFor="mockClass">Lớp</label>
        <input
          id="mockClass"
          className="input"
          value={className}
          onChange={(e) => setClassName(e.target.value)}
          placeholder="VD: 12A1"
        />
        <div style={{ marginTop: "1rem" }}>
          <button
            className="btn btn-primary"
            onClick={() => void start()}
            disabled={loading}
          >
            {loading ? "Đang lấy đề…" : "Bắt đầu làm bài"}
          </button>
        </div>
      </div>
    );
  }

  if (step === "done" && result && data) {
    const reviewById = new Map((result.review ?? []).map((r) => [r.id, r]));
    let num = 0;
    const reviewBlock = (
      part: "mcq" | "tf" | "short" | "essay",
      id: string,
      question: string
    ) => {
      const r = reviewById.get(id);
      num += 1;
      if (!r) return null;
      return (
        <div key={id} className="q-block">
          <div className="q-head">
            <strong>Câu {num}.</strong>
            <span
              className={`badge ${
                r.correct === null
                  ? "badge-yellow"
                  : r.correct
                    ? "badge-green"
                    : "badge-red"
              }`}
            >
              {r.correct === null ? "Chờ chấm" : r.correct ? "Đúng" : "Sai"}
            </span>
          </div>
          <p>
            <MathText text={question} />
          </p>
          <p className="muted">{r.correctText}</p>
          {r.explanation && (
            <p>
              <strong>Lời giải:</strong> <MathText text={r.explanation} />
            </p>
          )}
        </div>
      );
    };
    return (
      <div>
        <div className="card">
          <h2>Kết quả thi thử</h2>
          <p>
            Học sinh: <strong>{studentName.trim()}</strong> — Lớp{" "}
            <strong>{className.trim()}</strong> · Đề:{" "}
            <strong>{data.mock.title}</strong>
          </p>
          <div className="stat-grid">
            <div className="stat-card">
              <div className="num">
                {result.autoScore} / {data.exam.totalPoints}
              </div>
              <div className="lbl">Điểm trắc nghiệm (Phần I–III)</div>
            </div>
            <div className="stat-card">
              <div className="num">
                {result.totalScore !== null
                  ? `${result.totalScore} / ${data.exam.totalPoints}`
                  : "—"}
              </div>
              <div className="lbl">Tổng điểm</div>
            </div>
            <div className="stat-card">
              <div className="num">{fmtClock(result.durationSeconds)}</div>
              <div className="lbl">Thời gian làm bài</div>
            </div>
          </div>
          {result.essayPending && (
            <p className="alert alert-warn">
              Phần tự luận đang chờ giáo viên chấm. Tổng điểm sẽ cập nhật sau.
            </p>
          )}
        </div>

        {result.leaderboard && (
          <div className="card">
            <h2>Bảng xếp hạng</h2>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Hạng</th>
                  <th>Họ tên</th>
                  <th>Lớp</th>
                  <th>Điểm</th>
                  <th>Thời gian</th>
                </tr>
              </thead>
              <tbody>
                {result.leaderboard.map((r, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>{r.studentName}</td>
                    <td>{r.className}</td>
                    <td>
                      <strong>{r.score}</strong>
                    </td>
                    <td>
                      {r.durationSeconds !== null
                        ? fmtClock(r.durationSeconds)
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {result.parts && result.review && (
          <div className="card">
            <h2>Đáp án từng câu</h2>
            {result.parts.mcq.map((q) => reviewBlock("mcq", q.id, q.question))}
            {result.parts.tf.map((q) => reviewBlock("tf", q.id, q.question))}
            {result.parts.short.map((q) =>
              reviewBlock("short", q.id, q.question)
            )}
            {result.parts.essay.map((q) =>
              reviewBlock("essay", q.id, q.question)
            )}
          </div>
        )}
      </div>
    );
  }

  if (!data || !parts) return null;
  let running = 0;
  return (
    <div>
      <div
        className="card"
        style={{ position: "sticky", top: "60px", zIndex: 10, background: "#fff" }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: "1rem",
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          <div>
            <strong>{data.mock.title}</strong>
            <div className="muted">
              {studentName.trim()} — Lớp {className.trim()} · {totalQuestions} câu
              {data.resumed ? " · Đang làm tiếp lượt cũ" : ""}
            </div>
          </div>
          <div className={`timer ${remaining > 300 ? "ok" : ""}`}>
            ⏱ {fmtClock(remaining)}
          </div>
        </div>
      </div>
      {error && <p className="alert alert-error">{error}</p>}

      {parts.mcq.length > 0 && (
        <div className="card">
          <h2>{PART_TITLES[0]}</h2>
          {parts.mcq.map((q) => {
            const n = ++running;
            const chosen = answers.mcq?.[q.id];
            return (
              <div key={q.id} className="q-block">
                <div className="q-head">
                  <strong>Câu {n}.</strong>
                  <span className="badge badge-blue">{q.points} điểm</span>
                </div>
                <p>
                  <MathText text={q.question} />
                </p>
                {q.options.map((opt, i) => (
                  <label key={i} className="opt-row">
                    <input
                      type="radio"
                      name={`mcq-${q.id}`}
                      checked={chosen === i}
                      onChange={() =>
                        setAnswers((a) => ({
                          ...a,
                          mcq: { ...(a.mcq ?? {}), [q.id]: i },
                        }))
                      }
                    />
                    <strong>{LETTERS[i]}.</strong>
                    <span>
                      <MathText text={opt} />
                    </span>
                  </label>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {parts.tf.length > 0 && (
        <div className="card">
          <h2>{PART_TITLES[1]}</h2>
          {parts.tf.map((q) => {
            const n = ++running;
            const given = answers.tf?.[q.id] ?? [null, null, null, null];
            return (
              <div key={q.id} className="q-block">
                <div className="q-head">
                  <strong>Câu {n}.</strong>
                  <span className="badge badge-blue">
                    {tfScoringLabel(parts.tfScoring)}
                  </span>
                </div>
                <p>
                  <MathText text={q.question} />
                </p>
                {q.statements.map((s, i) => (
                  <div key={i} className="opt-row">
                    <span style={{ flex: 1 }}>
                      <strong>{String.fromCharCode(97 + i)}) </strong>
                      <MathText text={s.text} />
                    </span>
                    {(["Đúng", "Sai"] as const).map((label, v) => {
                      const val = v === 0;
                      return (
                        <button
                          key={label}
                          type="button"
                          className={`btn btn-sm ${given[i] === val ? "btn-primary" : ""}`}
                          onClick={() =>
                            setAnswers((a) => {
                              const prev = a.tf?.[q.id] ?? [null, null, null, null];
                              const next = [...prev];
                              next[i] = prev[i] === val ? null : val;
                              return { ...a, tf: { ...(a.tf ?? {}), [q.id]: next } };
                            })
                          }
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {parts.short.length > 0 && (
        <div className="card">
          <h2>{PART_TITLES[2]}</h2>
          {parts.short.map((q) => {
            const n = ++running;
            return (
              <div key={q.id} className="q-block">
                <div className="q-head">
                  <strong>Câu {n}.</strong>
                  <span className="badge badge-blue">{q.points} điểm</span>
                </div>
                <p>
                  <MathText text={q.question} />
                </p>
                <input
                  className="input"
                  value={answers.short?.[q.id] ?? ""}
                  onChange={(e) =>
                    setAnswers((a) => ({
                      ...a,
                      short: { ...(a.short ?? {}), [q.id]: e.target.value },
                    }))
                  }
                  placeholder="Nhập đáp số"
                />
              </div>
            );
          })}
        </div>
      )}

      {parts.essay.length > 0 && (
        <div className="card">
          <h2>{PART_TITLES[3]}</h2>
          {parts.essay.map((q) => {
            const n = ++running;
            return (
              <div key={q.id} className="q-block">
                <div className="q-head">
                  <strong>Câu {n}.</strong>
                  <span className="badge badge-blue">{q.points} điểm</span>
                </div>
                <p>
                  <MathText text={q.question} />
                </p>
                <textarea
                  className="textarea"
                  value={answers.essay?.[q.id] ?? ""}
                  onChange={(e) =>
                    setAnswers((a) => ({
                      ...a,
                      essay: { ...(a.essay ?? {}), [q.id]: e.target.value },
                    }))
                  }
                  placeholder="Nhập bài làm tự luận tại đây"
                />
              </div>
            );
          })}
        </div>
      )}

      <div className="card" style={{ textAlign: "center" }}>
        <button
          className="btn btn-success"
          onClick={() => void doSubmit(false)}
          disabled={submitting}
        >
          {submitting ? "Đang nộp bài…" : "Nộp bài"}
        </button>
      </div>
    </div>
  );
}
