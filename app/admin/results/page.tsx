import Link from "next/link";
import { redirect } from "next/navigation";
import { eq, inArray } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { getDb, isDbConfigured } from "@/lib/db";
import { classes, exams, rooms, submissions } from "@/lib/db/schema";
import { scoreSubmission } from "@/lib/scoring";
import { fmtDateTimeVN, fmtDurationSeconds } from "@/lib/exam-window";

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
  searchParams: Promise<{ examId?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { examId: examIdParam } = await searchParams;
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
    .select()
    .from(exams)
    .where(eq(exams.teacherId, session.id));
  const selectedExam =
    selectedExamId !== null
      ? myExams.find((e) => e.id === selectedExamId) ?? null
      : null;

  // Bài nộp của đề đã chọn (mọi phòng của đề).
  let roomList: { id: number; name: string }[] = [];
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
    const examRooms = await db
      .select()
      .from(rooms)
      .where(eq(rooms.examId, selectedExam.id));
    roomList = examRooms.map((r) => ({ id: r.id, name: r.name }));
    const roomMap = new Map(examRooms.map((r) => [r.id, r.name]));
    const roomIds = examRooms.map((r) => r.id);

    const myClasses = await db
      .select()
      .from(classes)
      .where(eq(classes.teacherId, session.id));
    const classMap = new Map(myClasses.map((c) => [c.id, c.name]));

    const allSubs =
      roomIds.length === 0
        ? []
        : await db
            .select()
            .from(submissions)
            .where(inArray(submissions.roomId, roomIds));
    // Chỉ bài ĐÃ NỘP mới là kết quả; lượt đang làm dở bỏ qua.
    const subs = allSubs.filter(
      (x): x is typeof x & { submittedAt: Date } => x.submittedAt !== null
    );

    const totalPoints = Number(selectedExam.totalPoints) || 10;
    tableRows = subs.map((s) => {
      const sc = scoreSubmission(
        selectedExam.parts,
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
    tableRows.sort(
      (a, b) => b.submittedAt.getTime() - a.submittedAt.getTime()
    );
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
        <form method="get" action="/admin/results">
          <label className="label" htmlFor="examId">
            Chọn đề thi để xem kết quả
          </label>
          <div className="form-row">
            <select
              id="examId"
              name="examId"
              className="select"
              defaultValue={selectedExam ? String(selectedExam.id) : ""}
            >
              <option value="">— Chọn đề thi —</option>
              {myExams.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title} ({e.subject} lớp {e.grade})
                </option>
              ))}
            </select>
            <button className="btn btn-primary" type="submit">
              Xem kết quả
            </button>
          </div>
        </form>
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
          </div>

          {tableRows.length === 0 ? (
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
        </>
      )}
    </div>
  );
}
