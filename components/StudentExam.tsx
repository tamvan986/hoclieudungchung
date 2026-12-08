"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MathText } from "@/components/Katex";
import {
  PART_TITLES,
  tfScoringLabel,
  type ExamParts,
  type StudentAnswers,
} from "@/lib/exam-types";
import {
  fmtDateTimeVN,
  fmtDurationSeconds,
  type AttemptInfo,
} from "@/lib/exam-window";
import ExamAttemptConfirm from "@/components/ExamAttemptConfirm";

interface RoomInfo {
  name: string;
  code: string;
  durationMinutes: number;
  openAt: string | null;
  closeAt: string | null;
  maxAttempts: number;
  className: string;
}

interface ExamPayload {
  submissionId: number;
  resumed: boolean;
  attemptNumber: number;
  attemptsUsed: number;
  maxAttempts: number;
  remainingSeconds: number;
  deadline: string;
  serverNow: string;
  closeAt: string | null;
  warningShortWindow: boolean;
  room: RoomInfo;
  exam: {
    title: string;
    subject: string;
    grade: string;
    durationMinutes: number;
    totalPoints: number;
    parts: ExamParts;
  };
}

interface SubmitResult {
  autoScore: number;
  totalScore: number | null;
  essayPending: boolean;
  attemptNumber: number;
  attemptsUsed: number;
  maxAttempts: number;
  durationSeconds: number | null;
  submittedAt: string;
}

type Step = "info" | "confirm" | "exam" | "done";

type FlatQ =
  | { part: "mcq"; id: string; num: number }
  | { part: "tf"; id: string; num: number }
  | { part: "short"; id: string; num: number }
  | { part: "essay"; id: string; num: number };

const LETTERS = ["A", "B", "C", "D"];

function storageKey(code: string, name: string, attemptNumber: number): string {
  return `pts-answers-${code}-${name.trim().toLowerCase()}-luot-${attemptNumber}`;
}

function fmtClock(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export default function StudentExam({
  code,
  defaultClassName = "",
}: {
  code: string;
  defaultClassName?: string;
}) {
  const [step, setStep] = useState<Step>("info");
  const [info, setInfo] = useState<AttemptInfo | null>(null);
  const [studentName, setStudentName] = useState("");
  const [className, setClassName] = useState(defaultClassName);
  const [data, setData] = useState<ExamPayload | null>(null);
  const [answers, setAnswers] = useState<StudentAnswers>({});
  const [current, setCurrent] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const deadlineRef = useRef(0);
  const submittedRef = useRef(false);
  const autoSubmitFailedRef = useRef(false);
  const submitRef = useRef<() => void>(() => {});

  const parts: ExamParts | null = data?.exam.parts ?? null;

  // Danh sách câu hỏi phẳng (đánh số liên tục qua 4 phần) để điều hướng.
  const flat: FlatQ[] = useMemo(() => {
    if (!parts) return [];
    const list: FlatQ[] = [];
    let n = 0;
    for (const q of parts.mcq) list.push({ part: "mcq", id: q.id, num: ++n });
    for (const q of parts.tf) list.push({ part: "tf", id: q.id, num: ++n });
    for (const q of parts.short) list.push({ part: "short", id: q.id, num: ++n });
    for (const q of parts.essay) list.push({ part: "essay", id: q.id, num: ++n });
    return list;
  }, [parts]);

  function isAnswered(q: FlatQ, a: StudentAnswers): boolean {
    if (q.part === "mcq") return typeof a.mcq?.[q.id] === "number";
    if (q.part === "tf") return (a.tf?.[q.id] ?? []).some((v) => v !== null);
    if (q.part === "short") return (a.short?.[q.id] ?? "").trim() !== "";
    return (a.essay?.[q.id] ?? "").trim() !== "";
  }

  const answeredCount = flat.filter((q) => isAnswered(q, answers)).length;

  // Nhớ họ tên/lớp trong phiên để tải lại trang khỏi nhập lại.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(`room-student-${code}`);
      if (raw) {
        const saved = JSON.parse(raw) as { studentName?: string; className?: string };
        if (saved.studentName) setStudentName(saved.studentName);
        if (saved.className) setClassName(saved.className);
      }
    } catch {
      // Bỏ qua.
    }
  }, [code]);

  // Tự lưu đáp án vào localStorage mỗi khi thay đổi (theo từng lượt làm).
  useEffect(() => {
    if (step !== "exam" || !data) return;
    try {
      localStorage.setItem(
        storageKey(code, studentName, data.attemptNumber),
        JSON.stringify(answers)
      );
    } catch {
      // Bộ nhớ trình duyệt đầy / bị chặn: bỏ qua, bài vẫn nằm trong state.
    }
  }, [answers, step, data, code, studentName]);

  // Đồng hồ đếm ngược; hết giờ tự nộp.
  useEffect(() => {
    if (step !== "exam" || !data) return;
    const tick = () => {
      const left = Math.max(
        0,
        Math.ceil((deadlineRef.current - Date.now()) / 1000)
      );
      setRemaining(left);
      if (left <= 0 && !autoSubmitFailedRef.current) submitRef.current();
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [step, data]);

  /** Bước 1: xem thông tin lượt làm — chưa tính giờ. */
  async function fetchInfo() {
    const name = studentName.trim();
    if (!name) {
      setError("Vui lòng nhập họ tên.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      sessionStorage.setItem(
        `room-student-${code}`,
        JSON.stringify({ studentName: name, className: className.trim() })
      );
    } catch {
      // Bỏ qua.
    }
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/info`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentName: name }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          (json as { error?: string }).error ??
            "Không lấy được thông tin phòng thi. Hãy thử lại."
        );
        return;
      }
      const inf = (json as { info: AttemptInfo & { className?: string } }).info;
      if (!className.trim() && inf.className) setClassName(inf.className);
      setInfo(inf);
      setStep("confirm");
    } catch {
      setError("Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.");
    } finally {
      setLoading(false);
    }
  }

  /** Bước 2: bấm Bắt đầu — server ghi giờ bắt đầu, đồng hồ chạy từ đây. */
  async function startExam() {
    const name = studentName.trim();
    if (!name) {
      setError("Vui lòng nhập họ tên.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/exam`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentName: name, className: className.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          (json as { error?: string }).error ??
            "Không lấy được đề thi. Hãy thử lại."
        );
        return;
      }
      const payload = json as ExamPayload;
      setData(payload);
      // Khôi phục đáp án đã lưu dở của đúng lượt này (cùng mã phòng + tên +
      // số lượt); lượt mới thì bắt đầu trống.
      let restored: StudentAnswers = {};
      try {
        const raw = localStorage.getItem(
          storageKey(code, name, payload.attemptNumber)
        );
        if (raw) restored = JSON.parse(raw) as StudentAnswers;
      } catch {
        restored = {};
      }
      setAnswers(restored);
      submittedRef.current = false;
      autoSubmitFailedRef.current = false;
      // Mốc hạn nộp theo đồng hồ server: min(bắt đầu + thời hạn, giờ đóng).
      deadlineRef.current =
        Date.now() +
        (new Date(payload.deadline).getTime() -
          new Date(payload.serverNow).getTime());
      setRemaining(payload.remainingSeconds);
      setCurrent(0);
      setStep("exam");
    } catch {
      setError("Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.");
    } finally {
      setLoading(false);
    }
  }

  async function doSubmit(auto: boolean) {
    if (submittedRef.current || !data) return;
    if (!auto) {
      const unanswered = flat.length - answeredCount;
      const msg =
        unanswered > 0
          ? `Bạn còn ${unanswered} câu chưa trả lời. Nộp bài ngay?`
          : "Nộp bài ngay?";
      if (!window.confirm(msg)) return;
    }
    submittedRef.current = true;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: studentName.trim(),
          className: className.trim(),
          answers,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        submittedRef.current = false;
        if (auto) autoSubmitFailedRef.current = true;
        setError(
          (json as { error?: string }).error ?? "Nộp bài thất bại. Hãy thử lại."
        );
        return;
      }
      try {
        localStorage.removeItem(
          storageKey(code, studentName, data.attemptNumber)
        );
      } catch {
        // Bỏ qua.
      }
      setResult(json as SubmitResult);
      setStep("done");
    } catch {
      submittedRef.current = false;
      if (auto) autoSubmitFailedRef.current = true;
      setError("Không kết nối được máy chủ. Bài làm vẫn còn, hãy nộp lại.");
    } finally {
      setSubmitting(false);
    }
  }
  submitRef.current = () => void doSubmit(true);

  function scrollToQuestion(num: number) {
    setCurrent(num);
    document
      .getElementById(`q-${num}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ---------- Màn hình kết quả (sau khi nộp: khóa làm lại) ----------
  if (step === "done" && result && data) {
    return (
      <div className="card">
        <h2>Đã nộp bài thành công</h2>
        <p>
          Học sinh: <strong>{studentName.trim()}</strong> — Lớp{" "}
          <strong>{className.trim() || data.room.className}</strong>
        </p>
        <p>
          Đề: <strong>{data.exam.title}</strong>
          <br />
          Lượt làm thứ <strong>{result.attemptNumber}</strong>
          {result.maxAttempts > 0
            ? ` / tối đa ${result.maxAttempts} lượt`
            : " (không giới hạn lượt)"}
          {result.durationSeconds !== null
            ? ` · Thời gian làm: ${fmtDurationSeconds(result.durationSeconds)}`
            : ""}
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
        </div>
        {result.essayPending && (
          <p className="alert alert-warn">
            Phần tự luận đang chờ chấm. Tổng điểm sẽ được cập nhật sau khi giáo
            viên chấm xong.
          </p>
        )}
        {!result.essayPending && result.totalScore !== null && (
          <p className="alert alert-ok">
            Bài đã được chấm xong. Tổng điểm:{" "}
            <strong>
              {result.totalScore} / {data.exam.totalPoints}
            </strong>
          </p>
        )}
        <p className="muted">
          Thời gian nộp:{" "}
          {new Date(result.submittedAt).toLocaleString("vi-VN", {
            timeZone: "Asia/Saigon",
          })}
        </p>
        <p className="muted">
          {result.maxAttempts === 0 || result.attemptsUsed < result.maxAttempts
            ? "Em còn lượt làm nữa trong khung giờ mở (vào lại phòng thi để làm lượt tiếp theo)."
            : "Em đã dùng hết số lượt làm cho phòng thi này."}
        </p>
      </div>
    );
  }

  // ---------- Xác nhận thông tin lượt làm (chưa tính giờ) ----------
  if (step === "confirm" && info) {
    return (
      <ExamAttemptConfirm
        info={info}
        studentName={studentName.trim()}
        className={className.trim()}
        starting={loading}
        error={error}
        onStart={() => void startExam()}
        onBack={() => {
          setError("");
          setStep("info");
        }}
      />
    );
  }

  // ---------- Form nhập tên / lớp ----------
  if (step === "info") {
    return (
      <div className="card">
        <h2>Vào phòng thi</h2>
        <p className="muted">
          Nhập họ tên và lớp để xem thời hạn làm bài, khung giờ mở/đóng và số
          lần làm. Đồng hồ chỉ chạy khi em bấm “Bắt đầu làm bài”.
        </p>
        {error && <p className="alert alert-error">{error}</p>}
        <label className="label" htmlFor="studentName">
          Họ tên
        </label>
        <input
          id="studentName"
          className="input"
          value={studentName}
          onChange={(e) => setStudentName(e.target.value)}
          placeholder="VD: Nguyễn Văn A"
          autoComplete="name"
        />
        <label className="label" htmlFor="className">
          Lớp
        </label>
        <input
          id="className"
          className="input"
          value={className}
          onChange={(e) => setClassName(e.target.value)}
          placeholder="VD: 12A1"
        />
        <div style={{ marginTop: "1rem" }}>
          <button
            className="btn btn-primary"
            onClick={() => void fetchInfo()}
            disabled={loading}
          >
            {loading ? "Đang kiểm tra…" : "Xem thông tin lượt làm"}
          </button>
        </div>
      </div>
    );
  }

  // ---------- Màn hình làm bài ----------
  if (!data || !parts) return null;
  const totalPoints = data.exam.totalPoints;
  let running = 0;

  return (
    <div>
      <div
        className="card"
        style={{
          position: "sticky",
          top: "60px",
          zIndex: 10,
          background: "#fff",
        }}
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
            <strong>{data.exam.title}</strong>
            <div className="muted">
              {studentName.trim()} — Lớp {className.trim() || data.room.className}{" "}
              · Đã trả lời {answeredCount}/{flat.length} câu · Lượt{" "}
              {data.attemptNumber}
              {data.maxAttempts > 0 ? `/${data.maxAttempts}` : ""}
              {data.resumed ? " · Đang làm tiếp lượt cũ" : ""}
              {data.closeAt ? ` · Đóng lúc ${fmtDateTimeVN(data.closeAt)}` : ""}
            </div>
          </div>
          <div className={`timer ${remaining > 300 ? "ok" : ""}`}>
            ⏱ {fmtClock(remaining)}
          </div>
        </div>
        <div className="exam-nav">
          {flat.map((q) => (
            <button
              key={q.num}
              type="button"
              className={`${isAnswered(q, answers) ? "answered" : ""} ${
                current === q.num - 1 ? "current" : ""
              }`}
              onClick={() => scrollToQuestion(q.num - 1)}
              aria-label={`Câu ${q.num}`}
            >
              {q.num}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="alert alert-error">{error}</p>}
      {data.warningShortWindow && (
        <p className="alert alert-warn">
          Phòng thi đóng lúc {fmtDateTimeVN(data.closeAt)} — bài sẽ tự nộp lúc
          đó, sớm hơn thời hạn {data.room.durationMinutes} phút.
        </p>
      )}

      {/* Phần I — Trắc nghiệm */}
      {parts.mcq.length > 0 && (
        <div className="card">
          <h2>{PART_TITLES[0]}</h2>
          {parts.mcq.map((q) => {
            const num = ++running;
            const chosen = answers.mcq?.[q.id];
            return (
              <div key={q.id} id={`q-${num - 1}`} className="q-block">
                <div className="q-head">
                  <strong>Câu {num}.</strong>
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

      {/* Phần II — Đúng/Sai */}
      {parts.tf.length > 0 && (
        <div className="card">
          <h2>{PART_TITLES[1]}</h2>
          {parts.tf.map((q) => {
            const num = ++running;
            const given = answers.tf?.[q.id] ?? [null, null, null, null];
            return (
              <div key={q.id} id={`q-${num - 1}`} className="q-block">
                <div className="q-head">
                  <strong>Câu {num}.</strong>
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
                      const active = given[i] === val;
                      return (
                        <button
                          key={label}
                          type="button"
                          className={`btn btn-sm ${active ? "btn-primary" : ""}`}
                          onClick={() =>
                            setAnswers((a) => {
                              const prev = a.tf?.[q.id] ?? [
                                null,
                                null,
                                null,
                                null,
                              ];
                              const next = [...prev];
                              // Bấm lại lựa chọn đang chọn thì bỏ chọn.
                              next[i] = prev[i] === val ? null : val;
                              return {
                                ...a,
                                tf: { ...(a.tf ?? {}), [q.id]: next },
                              };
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

      {/* Phần III — Trả lời ngắn */}
      {parts.short.length > 0 && (
        <div className="card">
          <h2>{PART_TITLES[2]}</h2>
          {parts.short.map((q) => {
            const num = ++running;
            return (
              <div key={q.id} id={`q-${num - 1}`} className="q-block">
                <div className="q-head">
                  <strong>Câu {num}.</strong>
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

      {/* Phần IV — Tự luận */}
      {parts.essay.length > 0 && (
        <div className="card">
          <h2>{PART_TITLES[3]}</h2>
          {parts.essay.map((q) => {
            const num = ++running;
            return (
              <div key={q.id} id={`q-${num - 1}`} className="q-block">
                <div className="q-head">
                  <strong>Câu {num}.</strong>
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
        <p className="muted">
          Đã trả lời {answeredCount}/{flat.length} câu · Thang điểm {totalPoints}
        </p>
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
