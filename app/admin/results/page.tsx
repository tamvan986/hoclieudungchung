import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { getDb, isDbConfigured } from "@/lib/db";
import { classes, exams, rooms, students, submissions } from "@/lib/db/schema";
import { scoreSubmission } from "@/lib/scoring";
import { fmtDateTimeVN, fmtDurationSeconds } from "@/lib/exam-window";
import ResultsExamPicker from "@/components/ResultsExamPicker";

export const dynamic = "force-dynamic";

function fmtDate(d: Date | string): string {
  return fmtDateTimeVN(d);
}

function fmtScore(v: number | null): string {
  return v === null ? "—" : String(v);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Trang Kết quả & Chấm điểm: /admin/results?examId= */
export default async function ResultsPage({
  searchParams,
}: {
  searchParams: Promise<{ examId?: string; classId?: string; status?: string; q?: string; sort?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { examId: examIdParam, classId: classIdParam, status: statusParam, q: qParam, sort: sortParam } = await searchParams;
  const sortScore = sortParam === "desc" || sortParam === "asc" ? sortParam : "";
  const filterClassId = classIdParam ? Number(classIdParam) : null;
  const filterStatus = statusParam === "missing" || statusParam === "done" ? statusParam : "all";
  const filterQ = (qParam || "").trim().toLowerCase();
  const selectedExamId = examIdParam ? Number(examIdParam) : null;

  if (!isDbConfigured()) {
    return (
      <div className="card">
        <h1>Kết quả &amp; Chấm điểm</h1>
        <p className="alert alert-error">
          Chưa cấu hình cơ sở dữ liệu (DATABASE_URL).
        </p>
      </div>
    );
  }

  const db = getDb();
  const myExams = await db
    .select({ id: exams.id, title: exams.title, subject: exams.subject, grade: exams.grade, totalPoints: exams.totalPoints })
    .from(exams)
    .where(eq(exams.teacherId, session.id));
  const selectedExam =
    selectedExamId !== null
      ? myExams.find((e) => e.id === selectedExamId) ?? null
      : null;

  // Chọn nhanh: lớp trước, rồi các đề lớp đó đã được giao/đã làm.
  const pickerClasses = await db.select({ id: classes.id, name: classes.name }).from(classes).where(eq(classes.teacherId, session.id));
  const allRooms = myExams.length
    ? await db.select({ id: rooms.id, examId: rooms.examId, classId: rooms.classId }).from(rooms).where(inArray(rooms.examId, myExams.map((e) => e.id)))
    : [];
  const pickerRooms = filterClassId ? allRooms.filter((r) => r.classId === filterClassId) : allRooms;
  const pickerSubs = pickerRooms.length
    ? await db.select({ roomId: submissions.roomId, studentName: submissions.studentName }).from(submissions).where(and(inArray(submissions.roomId, pickerRooms.map((r) => r.id)), isNotNull(submissions.submittedAt)))
    : [];
  const roomExam = new Map(pickerRooms.map((r) => [r.id, r.examId]));
  const doneByExam = new Map<number, Set<string>>();
  for (const x of pickerSubs) {
    const eid = roomExam.get(x.roomId); if (!eid) continue;
    if (!doneByExam.has(eid)) doneByExam.set(eid, new Set());
    doneByExam.get(eid)!.add(x.studentName.trim().toLowerCase());
  }
  const assignedExamIds = new Set(pickerRooms.map((r) => r.examId));
  const quickExams = myExams
    .filter((e) => assignedExamIds.has(e.id) && (doneByExam.get(e.id)?.size ?? 0) > 0)
    .map((e) => ({ ...e, done: doneByExam.get(e.id)?.size ?? 0 }))
    .sort((a, b) => b.done - a.done || a.title.localeCompare(b.title, "vi"));

  // Bài nộp của đề đã chọn (mọi phòng của đề).
  let roomList: { id: number; name: string }[] = [];
  let classOptions: { id: number; name: string; done: number; missing: number }[] = [];
  let missingRows: { studentName: string; className: string }[] = [];
  let tableRows: {
    id: number;
    studentName: string;
    className: string;
    roomName: string;
    autoScore: number | null;
    essayScore: number | null;
    totalScore: number | null;
    fullyGraded: boolean;
    attemptNo: number;
    durationSeconds: number | null;
    tabExitCount: number;
    submittedAt: Date;
  }[] = [];

  if (selectedExam) {
    const [examRooms, myClasses, partsRows] = await Promise.all([
      db.select({ id: rooms.id, name: rooms.name, classId: rooms.classId }).from(rooms).where(eq(rooms.examId, selectedExam.id)),
      db.select({ id: classes.id, name: classes.name }).from(classes).where(eq(classes.teacherId, session.id)),
      db.select({ parts: exams.parts }).from(exams).where(eq(exams.id, selectedExam.id)).limit(1),
    ]);
    const selectedParts = partsRows[0]?.parts ?? { mcq: [], tf: [], short: [], essay: [] };
    roomList = examRooms.map((r) => ({ id: r.id, name: r.name }));
    const roomMap = new Map(examRooms.map((r) => [r.id, r.name]));
    const roomIds = examRooms.map((r) => r.id);

    const classMap = new Map(myClasses.map((c) => [c.id, c.name]));

    const allSubs =
      roomIds.length === 0
        ? []
        : await db
            .select({ id: submissions.id, studentName: submissions.studentName, classId: submissions.classId, roomId: submissions.roomId, answers: submissions.answers, essayScores: submissions.essayScores, attemptNo: submissions.attemptNo, durationSeconds: submissions.durationSeconds, tabExitCount: submissions.tabExitCount, submittedAt: submissions.submittedAt })
            .from(submissions)
            .where(and(inArray(submissions.roomId, roomIds), isNotNull(submissions.submittedAt)));
    const subs = allSubs.filter(
      (x): x is typeof x & { submittedAt: Date } => x.submittedAt !== null
    );

    const totalPoints = Number(selectedExam.totalPoints) || 10;
    tableRows = subs.map((s) => {
      const sc = scoreSubmission(
        selectedParts,
        s.answers,
        s.essayScores,
        totalPoints
      );
      return {
        id: s.id,
        studentName: s.studentName,
        className: classMap.get(s.classId) ?? "",
        roomName: roomMap.get(s.roomId) ?? "",
        autoScore: sc.autoScaled,
        essayScore:
          sc.essayEarned !== null && sc.rawTotal > 0
            ? round2((sc.essayEarned / sc.rawTotal) * totalPoints)
            : null,
        totalScore: sc.scaledTotal,
        fullyGraded: sc.fullyGraded,
        attemptNo: s.attemptNo,
        durationSeconds: s.durationSeconds,
        tabExitCount: s.tabExitCount ?? 0,
        submittedAt: s.submittedAt,
      };
    });
    tableRows.sort((a, b) => {
      if (sortScore) {
        const av = a.totalScore ?? -Infinity;
        const bv = b.totalScore ?? -Infinity;
        return sortScore === "desc" ? bv - av : av - bv;
      }
      return b.submittedAt.getTime() - a.submittedAt.getTime();
    });
    // Học sinh chưa làm: danh sách lớp được giao đề trừ em đã nộp.
    const assignedClassIds = [...new Set(examRooms.map((r) => r.classId))];
    const roster = assignedClassIds.length
      ? await db.select({ name: students.name, classId: students.classId }).from(students).where(inArray(students.classId, assignedClassIds))
      : [];
    const norm = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().trim().replace(/\s+/g, " ");
    const doneKeys = new Set(subs.map((x) => `${x.classId}|${norm(x.studentName)}`));
    const allMissing = roster
      .filter((st) => !doneKeys.has(`${st.classId}|${norm(st.name)}`))
      .map((st) => ({ studentName: st.name, className: classMap.get(st.classId) ?? "", classId: st.classId }))
      .sort((a, b) => a.className.localeCompare(b.className) || a.studentName.localeCompare(b.studentName, "vi"));
    classOptions = assignedClassIds.map((cid) => ({
      id: cid,
      name: classMap.get(cid) ?? "",
      done: new Set(subs.filter((x) => x.classId === cid).map((x) => norm(x.studentName))).size,
      missing: allMissing.filter((x) => x.classId === cid).length,
    })).sort((a, b) => a.name.localeCompare(b.name));
    if (filterClassId) {
      tableRows = tableRows.filter((r) => r.className === (classMap.get(filterClassId) ?? ""));
    }
    if (filterQ) {
      tableRows = tableRows.filter((r) => norm(r.studentName).includes(norm(filterQ)));
    }
    missingRows = allMissing
      .filter((r) => !filterClassId || r.classId === filterClassId)
      .filter((r) => !filterQ || norm(r.studentName).includes(norm(filterQ)));
  }

  const totals = tableRows
    .map((r) => r.totalScore)
    .filter((v): v is number => v !== null);
  const stats = {
    count: tableRows.length,
    gradedCount: totals.length,
    average:
      totals.length > 0
        ? round2(totals.reduce((a, b) => a + b, 0) / totals.length)
        : null,
    max: totals.length > 0 ? Math.max(...totals) : null,
    min: totals.length > 0 ? Math.min(...totals) : null,
  };

  return (
    <div>
      <h1>Kết quả &amp; Chấm điểm</h1>

      <div className="card">
        <form method="get" style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "end", marginBottom: "0.75rem" }}>
          <label>
            1. Chọn lớp
            <select name="classId" className="select" defaultValue={filterClassId ? String(filterClassId) : ""}>
              <option value="">Tất cả các lớp</option>
              {pickerClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <button className="btn" type="submit">Xem đề của lớp</button>
        </form>
        <p><strong>2. Chọn đề lớp đã làm:</strong></p>
        <ResultsExamPicker
          exams={quickExams.map((e) => ({ id: e.id, title: e.title, subject: e.subject, grade: e.grade, done: e.done }))}
          classId={filterClassId ? String(filterClassId) : ""}
          selectedExamId={selectedExam ? String(selectedExam.id) : ""}
        />
        {myExams.length === 0 && (
          <p className="muted">
            Chưa có đề thi nào. Hãy tạo đề thi trước.
          </p>
        )}
      </div>

      {!selectedExam && (
        <p className="alert alert-info">
          Hãy chọn một đề thi ở trên để xem kết quả.
        </p>
      )}

      {selectedExam && (
        <>
          <div className="card">
            <h2>{selectedExam.title}</h2>
            <p className="muted">
              Phòng thi:{" "}
              {roomList.length > 0
                ? roomList.map((r) => r.name).join(" · ")
                : "Chưa có phòng thi nào"}
            </p>
            <div className="stat-grid">
              <div className="stat-card">
                <div className="num">{stats.count}</div>
                <div className="lbl">Bài đã nộp</div>
              </div>
              <div className="stat-card">
                <div className="num">
                  {stats.average !== null ? stats.average : "—"}
                </div>
                <div className="lbl">Điểm trung bình (đã chấm xong)</div>
              </div>
              <div className="stat-card">
                <div className="num">
                  {stats.max !== null ? stats.max : "—"}
                </div>
                <div className="lbl">Cao nhất</div>
              </div>
              <div className="stat-card">
                <div className="num">
                  {stats.min !== null ? stats.min : "—"}
                </div>
                <div className="lbl">Thấp nhất</div>
              </div>
              <div className="stat-card">
                <div className="num">{stats.gradedCount}</div>
                <div className="lbl">Đã chấm xong (kể cả tự luận)</div>
              </div>
            </div>
            <a
              className="btn"
              href={`/api/results/export?examId=${selectedExam.id}`}
            >
              Xuất Excel
            </a>
            <form method="get" style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginTop: "0.75rem", alignItems: "end" }}>
              <input type="hidden" name="examId" value={selectedExam.id} />
              <label>
                Lọc theo lớp
                <select name="classId" className="select" defaultValue={filterClassId ? String(filterClassId) : ""}>
                  <option value="">Tất cả các lớp</option>
                  {classOptions.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} (đã làm {c.done} · chưa làm {c.missing})</option>
                  ))}
                </select>
              </label>
              <label>
                Trạng thái
                <select name="status" className="select" defaultValue={filterStatus}>
                  <option value="all">Tất cả</option>
                  <option value="done">Đã làm</option>
                  <option value="missing">Chưa kiểm tra</option>
                </select>
              </label>
              <label>
                Sắp xếp điểm
                <select name="sort" className="select" defaultValue={sortScore}>
                  <option value="">Mặc định (mới nộp trước)</option>
                  <option value="desc">Điểm cao → thấp</option>
                  <option value="asc">Điểm thấp → cao</option>
                </select>
              </label>
              <label>
                Tìm học sinh
                <input name="q" className="input" defaultValue={qParam || ""} placeholder="Gõ tên học sinh" />
              </label>
              <button className="btn" type="submit">Lọc</button>
              <a className="btn" href={`/admin/results?examId=${selectedExam.id}`}>Bỏ lọc</a>
            </form>
          </div>

          {filterStatus === "missing" ? null : tableRows.length === 0 ? (
            <p className="alert alert-info">Chưa có dữ liệu kết quả.</p>
          ) : (
            <div className="card">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Học sinh</th>
                    <th>Lớp</th>
                    <th>Phòng</th>
                    <th>Lượt làm</th>
                    <th>Điểm trắc nghiệm</th>
                    <th>Điểm tự luận</th>
                    <th>Tổng điểm</th>
                    <th>Trạng thái chấm</th>
                    <th>Thời gian làm</th>
                    <th>Thoát màn hình</th>
                    <th>Thời gian nộp</th>
                  </tr>
                </thead>
                <tbody>
                  {tableRows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <Link href={`/admin/results/${r.id}`}>
                          {r.studentName}
                        </Link>
                      </td>
                      <td>{r.className}</td>
                      <td>{r.roomName}</td>
                      <td>{r.attemptNo}</td>
                      <td>{fmtScore(r.autoScore)}</td>
                      <td>{fmtScore(r.essayScore)}</td>
                      <td>
                        <strong>{fmtScore(r.totalScore)}</strong>
                      </td>
                      <td>
                        {r.fullyGraded ? (
                          <span className="badge badge-green">Đã chấm xong</span>
                        ) : (
                          <span className="badge badge-yellow">
                            Chờ chấm tự luận
                          </span>
                        )}
                      </td>
                      <td>{fmtDurationSeconds(r.durationSeconds)}</td>
                      <td>{r.tabExitCount > 3 ? `🚩 ${r.tabExitCount} lần` : r.tabExitCount ? `${r.tabExitCount} lần` : "—"}</td>
                      <td>{fmtDate(r.submittedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {filterStatus !== "done" && (
            <div className="card">
              <h2>Chưa kiểm tra ({missingRows.length} em)</h2>
              {missingRows.length === 0 ? (
                <p className="alert alert-ok">Tất cả học sinh được giao đề đã làm bài.</p>
              ) : (
                <table className="tbl">
                  <thead><tr><th>Học sinh</th><th>Lớp</th><th>Trạng thái</th></tr></thead>
                  <tbody>
                    {missingRows.map((r, i) => (
                      <tr key={`${r.className}-${r.studentName}-${i}`}>
                        <td>{r.studentName}</td>
                        <td>{r.className}</td>
                        <td><span className="badge badge-yellow">Chưa kiểm tra</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
