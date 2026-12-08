import Link from "next/link";
import { and, desc, eq, gte, isNull, lte, or } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { getDb, isDbConfigured } from "@/lib/db";
import { classes, exams, rooms, students, submissions, teachers } from "@/lib/db/schema";
import GeminiKeyForm from "@/components/GeminiKeyForm";
import { fmtDateTimeVN, maxAttemptsLabel } from "@/lib/exam-window";

export const dynamic = "force-dynamic";

function fmtTime(d: Date | null): string {
  return fmtDateTimeVN(d);
}

interface OpenRoom {
  id: number;
  name: string;
  code: string;
  subject: string;
  grade: string;
  durationMinutes: number;
  maxAttempts: number;
  openAt: Date | null;
  closeAt: Date | null;
}

async function getOpenRooms(): Promise<OpenRoom[]> {
  if (!isDbConfigured()) return [];
  try {
    const db = getDb();
    const now = new Date();
    const rows = await db
      .select()
      .from(rooms)
      .where(
        and(
          or(isNull(rooms.openAt), lte(rooms.openAt, now)),
          or(isNull(rooms.closeAt), gte(rooms.closeAt, now))
        )
      )
      .orderBy(desc(rooms.openAt));
    const examRows = await db.select().from(exams);
    const examById = new Map(examRows.map((e) => [e.id, e]));
    return rows.map((r) => {
      const e = examById.get(r.examId);
      return {
        id: r.id,
        name: r.name,
        code: r.code,
        subject: e?.subject ?? "—",
        grade: e?.grade ?? "",
        durationMinutes: r.durationMinutes,
        maxAttempts: r.maxAttempts,
        openAt: r.openAt,
        closeAt: r.closeAt,
      };
    });
  } catch {
    return [];
  }
}

export default async function HomePage() {
  const session = await getSession();
  const openRooms = await getOpenRooms();

  const roomsSection = (
    <section className="card">
      <h2>Phòng thi dành cho Học sinh</h2>
      {openRooms.length === 0 ? (
        <p className="muted">Hiện chưa có phòng thi nào đang mở.</p>
      ) : (
        <table className="tbl">
          <thead>
            <tr>
              <th>Phòng thi</th>
              <th>Môn</th>
              <th>Thời gian</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {openRooms.map((r) => (
              <tr key={r.id}>
                <td>
                  <strong>{r.name}</strong>
                  <br />
                  <span className="muted" style={{ fontSize: "0.85rem" }}>
                    Mã: {r.code} — thời hạn {r.durationMinutes} phút · tối đa{" "}
                    {maxAttemptsLabel(r.maxAttempts)}
                  </span>
                </td>
                <td>
                  {r.subject}
                  {r.grade ? ` — Khối ${r.grade}` : ""}
                </td>
                <td>
                  Mở từ: {fmtTime(r.openAt)}
                  <br />
                  Đóng lúc: {fmtTime(r.closeAt)}
                </td>
                <td>
                  <Link href={`/thi/${r.code}`} className="btn btn-sm btn-primary">
                    Vào thi
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );

  // ---------- Chưa đăng nhập: landing công khai ----------
  if (!session) {
    return (
      <div>
        <section className="card" style={{ textAlign: "center", padding: "2rem 1.5rem" }}>
          <h1>Hệ thống Kiểm tra &amp; Chấm tự luận AI</h1>
          <p style={{ maxWidth: "640px", margin: "0.5rem auto" }}>
            Số hóa đề thi Toán từ PDF, Ảnh, Word bằng AI; tổ chức phòng thi trực
            tuyến cho học sinh và chấm tự luận tự động — theo đúng cấu trúc 4 phần
            của Bộ GD&amp;ĐT.
          </p>
          <div style={{ marginTop: "1rem", display: "flex", gap: "0.5rem", justifyContent: "center", flexWrap: "wrap" }}>
            <Link href="/login" className="btn btn-primary">
              Đăng nhập giáo viên
            </Link>
            <a href="#phong-thi" className="btn">
              Xem phòng thi đang mở
            </a>
            <Link href="/thi-thu" className="btn">
              Đề thi thử
            </Link>
            <Link href="/hoc-lieu" className="btn">
              Kho học liệu
            </Link>
          </div>
        </section>
        <div id="phong-thi">{roomsSection}</div>
      </div>
    );
  }

  // ---------- Đã đăng nhập: dashboard giáo viên ----------
  let hasKey = false;
  let stats = { classCount: 0, studentCount: 0, examCount: 0, submissionCount: 0 };
  let dbError = "";
  if (!isDbConfigured()) {
    dbError =
      "Chưa cấu hình DATABASE_URL nên chưa tải được dữ liệu. Hãy khai báo biến môi trường DATABASE_URL rồi tải lại trang.";
  } else {
    try {
      const db = getDb();
      const [keyRows, myClasses, myExams] = await Promise.all([
        db
          .select({ geminiApiKey: teachers.geminiApiKey })
          .from(teachers)
          .where(eq(teachers.id, session.id))
          .limit(1),
        db.select().from(classes).where(eq(classes.teacherId, session.id)),
        db.select().from(exams).where(eq(exams.teacherId, session.id)),
      ]);
      hasKey = Boolean(keyRows[0]?.geminiApiKey);
      const classIds = new Set(myClasses.map((c) => c.id));
      const examIds = new Set(myExams.map((e) => e.id));
      const [allStudents, myRooms] = await Promise.all([
        db.select().from(students),
        db.select().from(rooms),
      ]);
      const myRoomIds = new Set(
        myRooms.filter((r) => examIds.has(r.examId)).map((r) => r.id)
      );
      const allSubs = await db.select().from(submissions);
      stats = {
        classCount: myClasses.length,
        studentCount: allStudents.filter((s) => classIds.has(s.classId)).length,
        examCount: myExams.length,
        // Chỉ đếm bài đã nộp, không đếm lượt đang làm dở.
        submissionCount: allSubs.filter(
          (s) => myRoomIds.has(s.roomId) && s.submittedAt
        ).length,
      };
    } catch (e) {
      dbError =
        e instanceof Error ? e.message : "Không tải được dữ liệu từ database.";
    }
  }

  return (
    <div>
      <h1>Xin chào, {session.name}</h1>
      <p className="muted">
        Trang quản trị giáo viên — tạo đề bằng AI, giao đề cho lớp và theo dõi kết quả.
      </p>
      {dbError && <div className="alert alert-error">{dbError}</div>}

      <section className="card">
        <h2>Cấu hình Gemini API Key</h2>
        <GeminiKeyForm initialHasKey={hasKey} />
      </section>

      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1rem" }}>
        <Link href="/admin/exams/create" className="btn btn-primary">
          Tạo đề thi từ PDF / Ảnh / Word
        </Link>
        <Link href="/admin/classes" className="btn">
          Quản lý lớp học
        </Link>
      </div>

      <div className="stat-grid">
        <div className="stat-card">
          <div className="num">{stats.classCount}</div>
          <div className="lbl">Lớp học</div>
        </div>
        <div className="stat-card">
          <div className="num">{stats.studentCount}</div>
          <div className="lbl">Học sinh</div>
        </div>
        <div className="stat-card">
          <div className="num">{stats.examCount}</div>
          <div className="lbl">Đề thi đã tạo</div>
        </div>
        <div className="stat-card">
          <div className="num">{stats.submissionCount}</div>
          <div className="lbl">Lượt nộp bài</div>
        </div>
      </div>

      <div className="func-grid">
        <Link href="/admin/exams/create" className="func-card">
          <div className="t">Tạo đề thi bằng AI</div>
          <div className="d">Bóc tách đề từ PDF/Ảnh/Word hoặc sinh đề theo mô tả, ma trận.</div>
        </Link>
        <Link href="/admin/exams" className="func-card">
          <div className="t">Kho đề thi</div>
          <div className="d">Xem, sửa, nhân bản và xuất bản các đề thi đã tạo.</div>
        </Link>
        <Link href="/admin/exams/assign" className="func-card">
          <div className="t">Giao đề &amp; Phòng thi</div>
          <div className="d">Chọn đề, chọn lớp, cài đặt thời gian và mã phòng thi.</div>
        </Link>
        <Link href="/admin/materials" className="func-card">
          <div className="t">Kho học liệu</div>
          <div className="d">Tải tài liệu Word/PDF lên kho, học sinh xem và tải ở trang /hoc-lieu.</div>
        </Link>
        <Link href="/admin/mock-exams" className="func-card">
          <div className="t">Đề thi thử</div>
          <div className="d">Mở đề cho học sinh tự luyện tính giờ, chấm tự động, bảng xếp hạng.</div>
        </Link>
        <Link href="/admin/results" className="func-card">
          <div className="t">Kết quả &amp; Chấm điểm</div>
          <div className="d">Xem bài nộp, chấm tự luận bằng AI và xuất kết quả.</div>
        </Link>
      </div>

      {roomsSection}
    </div>
  );
}
