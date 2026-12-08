"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { MathText } from "./Katex";
import { GRADES, PART_TITLES, SUBJECTS, type ExamParts } from "@/lib/exam-types";

interface ExamItem {
  id: number;
  title: string;
  subject: string;
  grade: string;
  durationMinutes: number;
  totalPoints: number;
  status: string;
  questionCount: number;
  parts: ExamParts;
  createdAt: string;
  updatedAt: string;
}

export default function ExamsManager() {
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [q, setQ] = useState("");
  const [subject, setSubject] = useState("");
  const [grade, setGrade] = useState("");
  const [status, setStatus] = useState("");
  const [viewing, setViewing] = useState<ExamItem | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const sp = new URLSearchParams();
      if (q.trim()) sp.set("q", q.trim());
      if (subject) sp.set("subject", subject);
      if (grade) sp.set("grade", grade);
      if (status) sp.set("status", status);
      const res = await fetch(`/api/exams?${sp.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Không tải được kho đề thi.");
        return;
      }
      setExams(data.exams ?? []);
    } catch {
      setError("Không kết nối được máy chủ.");
    } finally {
      setLoading(false);
    }
  }, [q, subject, grade, status]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  async function callApi(
    id: number,
    fn: () => Promise<Response>,
    okMsg: string
  ) {
    setBusyId(id);
    setError("");
    try {
      const res = await fn();
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Thao tác thất bại.");
        return;
      }
      setNotice(okMsg);
      await load();
    } catch {
      setError("Không kết nối được máy chủ.");
    } finally {
      setBusyId(null);
    }
  }

  async function duplicateExam(e: ExamItem) {
    await callApi(
      e.id,
      () => fetch(`/api/exams/${e.id}/duplicate`, { method: "POST" }),
      `Đã nhân bản đề "${e.title}".`
    );
  }

  async function similarExam(e: ExamItem) {
    if (!confirm(`Sinh đề tương tự từ đề "${e.title}" bằng AI? Đề mới sẽ ở dạng bản nháp.`)) return;
    await callApi(
      e.id,
      () => fetch(`/api/ai/similar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ examId: e.id }) }),
      `Đã sinh đề tương tự từ "${e.title}".`
    );
  }

  async function togglePublish(e: ExamItem) {
    const next = e.status === "published" ? "draft" : "published";
    await callApi(
      e.id,
      () =>
        fetch(`/api/exams/${e.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: next }),
        }),
      next === "published"
        ? `Đã xuất bản đề "${e.title}".`
        : `Đã chuyển đề "${e.title}" về bản nháp.`
    );
  }

  async function deleteExam(e: ExamItem) {
    if (!confirm(`Xóa đề thi "${e.title}"? Thao tác này không thể hoàn tác.`)) return;
    await callApi(
      e.id,
      () => fetch(`/api/exams/${e.id}`, { method: "DELETE" }),
      `Đã xóa đề "${e.title}".`
    );
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
        <h1>Kho đề thi</h1>
        <Link href="/admin/exams/create" className="btn btn-primary">
          + Tạo đề thi mới
        </Link>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-ok">{notice}</div>}

      <div className="card">
        <div className="form-row">
          <input
            className="input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm kiếm theo tên đề thi..."
          />
          <select className="select" value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value="">Tất cả môn</option>
            {SUBJECTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select className="select" value={grade} onChange={(e) => setGrade(e.target.value)}>
            <option value="">Tất cả khối</option>
            {GRADES.map((g) => (
              <option key={g} value={g}>
                Khối {g}
              </option>
            ))}
          </select>
          <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Tất cả trạng thái</option>
            <option value="draft">Bản nháp</option>
            <option value="published">Đã xuất bản</option>
          </select>
        </div>
      </div>

      {loading ? (
        <p className="muted">Đang tải...</p>
      ) : exams.length === 0 ? (
        <div className="card" style={{ textAlign: "center", padding: "2rem" }}>
          <p style={{ fontSize: "1.1rem" }}>Chưa có đề thi nào</p>
          <p className="muted">
            Hãy tạo đề thi đầu tiên bằng AI hoặc soạn thủ công.
          </p>
          <Link href="/admin/exams/create" className="btn btn-primary">
            Tạo đề thi mới
          </Link>
        </div>
      ) : (
        <div className="card" style={{ padding: "0.25rem 1.25rem" }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Đề thi</th>
                <th>Môn</th>
                <th>Khối</th>
                <th>Thời gian</th>
                <th>Số câu</th>
                <th>Trạng thái</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {exams.map((e) => (
                <tr key={e.id}>
                  <td>
                    <strong>{e.title}</strong>
                    <br />
                    <span className="muted" style={{ fontSize: "0.85rem" }}>
                      Thang {e.totalPoints} điểm
                    </span>
                  </td>
                  <td>{e.subject}</td>
                  <td>{e.grade}</td>
                  <td>{e.durationMinutes} phút</td>
                  <td>{e.questionCount}</td>
                  <td>
                    {e.status === "published" ? (
                      <span className="badge badge-green">Đã xuất bản</span>
                    ) : (
                      <span className="badge badge-gray">Bản nháp</span>
                    )}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <button className="btn btn-sm" onClick={() => setViewing(e)}>
                      Xem
                    </button>{" "}
                    <Link href={`/admin/exams/${e.id}/edit`} className="btn btn-sm">
                      Sửa
                    </Link>{" "}
                    <button
                      className="btn btn-sm"
                      disabled={busyId === e.id}
                      onClick={() => duplicateExam(e)}
                    >
                      Nhân bản
                    </button>{" "}
                    <button
                      className="btn btn-sm"
                      disabled={busyId === e.id}
                      onClick={() => similarExam(e)}
                    >
                      Đề tương tự AI
                    </button>{" "}
                    <a className="btn btn-sm" href={`/api/exams/${e.id}/export-word`}>
                      Xuất Word
                    </a>{" "}
                    <button
                      className="btn btn-sm"
                      disabled={busyId === e.id}
                      onClick={() => togglePublish(e)}
                    >
                      {e.status === "published" ? "Hủy xuất bản" : "Xuất bản"}
                    </button>{" "}
                    <button
                      className="btn btn-sm btn-danger"
                      disabled={busyId === e.id}
                      onClick={() => deleteExam(e)}
                    >
                      Xóa
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {viewing && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.45)",
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "center",
            padding: "2rem 1rem",
            overflowY: "auto",
            zIndex: 100,
          }}
          onClick={() => setViewing(null)}
        >
          <div
            className="card"
            style={{ maxWidth: "800px", width: "100%", margin: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
              <h2 style={{ margin: 0 }}>{viewing.title}</h2>
              <button className="btn btn-sm" onClick={() => setViewing(null)}>
                Đóng
              </button>
            </div>
            <p className="muted">
              Môn {viewing.subject} — Khối {viewing.grade} — {viewing.durationMinutes} phút —
              Thang {viewing.totalPoints} điểm — {viewing.questionCount} câu
            </p>
            {viewing.parts.mcq.length > 0 && (
              <section>
                <h3>{PART_TITLES[0]}</h3>
                {viewing.parts.mcq.map((qq, i) => (
                  <div key={qq.id} className="q-block">
                    <p>
                      <strong>Câu {i + 1}.</strong> <MathText text={qq.question} />{" "}
                      <span className="muted">({qq.points}đ)</span>
                    </p>
                    {qq.options.map((o, oi) => (
                      <p key={oi} style={{ marginLeft: "1rem" }}>
                        {String.fromCharCode(65 + oi)}. <MathText text={o} />
                        {oi === qq.answer && (
                          <span className="badge badge-green" style={{ marginLeft: "0.5rem" }}>
                            Đáp án đúng
                          </span>
                        )}
                      </p>
                    ))}
                  </div>
                ))}
              </section>
            )}
            {viewing.parts.tf.length > 0 && (
              <section>
                <h3>{PART_TITLES[1]}</h3>
                {viewing.parts.tf.map((qq, i) => (
                  <div key={qq.id} className="q-block">
                    <p>
                      <strong>Câu {i + 1}.</strong> <MathText text={qq.question} />{" "}
                      <span className="muted">({qq.pointsPerStatement}đ/ý)</span>
                    </p>
                    {qq.statements.map((s, si) => (
                      <p key={si} style={{ marginLeft: "1rem" }}>
                        {String.fromCharCode(97 + si)}) <MathText text={s.text} /> —{" "}
                        <strong>{s.answer ? "Đúng" : "Sai"}</strong>
                      </p>
                    ))}
                  </div>
                ))}
              </section>
            )}
            {viewing.parts.short.length > 0 && (
              <section>
                <h3>{PART_TITLES[2]}</h3>
                {viewing.parts.short.map((qq, i) => (
                  <div key={qq.id} className="q-block">
                    <p>
                      <strong>Câu {i + 1}.</strong> <MathText text={qq.question} />{" "}
                      <span className="muted">({qq.points}đ)</span>
                    </p>
                    <p className="muted" style={{ marginLeft: "1rem" }}>
                      Đáp số: {qq.answer}
                    </p>
                  </div>
                ))}
              </section>
            )}
            {viewing.parts.essay.length > 0 && (
              <section>
                <h3>{PART_TITLES[3]}</h3>
                {viewing.parts.essay.map((qq, i) => (
                  <div key={qq.id} className="q-block">
                    <p>
                      <strong>Câu {i + 1}.</strong> <MathText text={qq.question} />{" "}
                      <span className="muted">({qq.points}đ)</span>
                    </p>
                    {qq.rubric && (
                      <p className="muted" style={{ marginLeft: "1rem" }}>
                        Rubric: {qq.rubric}
                      </p>
                    )}
                  </div>
                ))}
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
