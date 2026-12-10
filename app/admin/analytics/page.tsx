"use client";
import { useCallback, useEffect, useState } from "react";
interface Bucket { name: string; total: number; wrong: number; blank: number; wrongRate: number }
interface Data { attempts: number; totalAnswers: number; overallWrongRate: number; chapters: Bucket[]; levels: Bucket[]; types: Bucket[]; questions: { examTitle: string; part: string; num: number; chapter: string; level: string; text: string; total: number; wrong: number; wrongRate: number }[]; recommendations: string[]; classes: { id: number; name: string }[]; exams: { id: number; title: string }[]; tabFlags: { studentName: string; className: string; examTitle: string; count: number }[] }
function Table({ title, rows }: { title: string; rows: Bucket[] }) {
  return <div className="card"><h2>{title}</h2><table><thead><tr><th>Nội dung</th><th>Lượt trả lời</th><th>Sai</th><th>Bỏ trống</th><th>Tỉ lệ sai</th></tr></thead>
  <tbody>{rows.map(r => <tr key={r.name}><td>{r.name}</td><td>{r.total}</td><td>{r.wrong}</td><td>{r.blank}</td><td><strong style={{ color: r.wrongRate >= 60 ? "#dc2626" : r.wrongRate >= 40 ? "#d97706" : undefined }}>{r.wrongRate}%</strong></td></tr>)}</tbody></table></div>;
}
export default function AnalyticsPage() {
  const [data, setData] = useState<Data | null>(null); const [classId, setClassId] = useState(""); const [examId, setExamId] = useState(""); const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const q = new URLSearchParams(); if (classId) q.set("classId", classId); if (examId) q.set("examId", examId);
    const r = await fetch(`/api/analytics?${q}`); const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(j.error ?? "Không tải được thống kê."); return; } setErr(""); setData(j);
  }, [classId, examId]);
  useEffect(() => { void load(); }, [load]);
  return <div>
    <h1>📊 Thống kê nội dung học sinh sai nhiều</h1>
    <p>Tổng hợp từ bài nộp phòng thi và thi thử. Nhãn chương/mức độ lấy từ ngân hàng câu hỏi, câu chưa gắn nhãn hệ thống tự đoán theo nội dung — thầy rà lại trước khi kết luận.</p>
    <div className="card" style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
      <label>Lớp <select value={classId} onChange={e => setClassId(e.target.value)}><option value="">Tất cả lớp</option>{data?.classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Đề <select value={examId} onChange={e => setExamId(e.target.value)}><option value="">Tất cả đề</option>{data?.exams.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}</select></label>
      <button onClick={() => window.print()}>🖨 In / Lưu PDF thống kê</button>
    </div>
    {err && <p className="alert alert-error">{err}</p>}
    {data && <>
      <div className="card"><strong>{data.attempts}</strong> bài nộp · <strong>{data.totalAnswers}</strong> lượt trả lời · tỉ lệ sai chung <strong>{data.overallWrongRate}%</strong>
        <h2>🎯 Nội dung cần ôn trong lớp</h2><ul>{data.recommendations.map((r, i) => <li key={i}>{r}</li>)}</ul></div>
      <Table title="Sai nhiều theo chương/nội dung" rows={data.chapters} />
      <Table title="Sai nhiều theo mức độ" rows={data.levels} />
      <Table title="Sai nhiều theo dạng câu" rows={data.types} />
      <div className="card"><h2>Câu sai nhiều nhất</h2><table><thead><tr><th>Câu</th><th>Chương</th><th>Mức</th><th>Sai/Tổng</th><th>Tỉ lệ</th></tr></thead>
        <tbody>{data.questions.map((q, i) => <tr key={i}><td>{q.part} câu {q.num} — {q.text}</td><td>{q.chapter}</td><td>{q.level}</td><td>{q.wrong}/{q.total}</td><td><strong>{q.wrongRate}%</strong></td></tr>)}</tbody></table></div>
      <div className="card"><h2>📱 Thoát màn hình khi làm bài</h2>
        {data.tabFlags.length ? <table><thead><tr><th>Học sinh</th><th>Lớp</th><th>Đề</th><th>Số lần thoát</th></tr></thead><tbody>
          {data.tabFlags.map((f, i) => <tr key={i}><td>{f.studentName}</td><td>{f.className}</td><td>{f.examTitle}</td><td>{f.count > 3 ? `🚩 ${f.count}` : f.count}</td></tr>)}</tbody></table>
        : <p>Chưa ghi nhận lượt thoát màn hình nào.</p>}
        <p><em>Lưu ý điện thoại: hệ thống ghi nhận khi học sinh chuyển ứng dụng, khóa màn hình hoặc thoát toàn màn hình; không chặn tuyệt đối được việc dùng máy khác.</em></p></div>
    </>}
  </div>;
}
