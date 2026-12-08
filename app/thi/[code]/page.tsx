import { eq } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/lib/db";
import { classes, exams, rooms } from "@/lib/db/schema";
import StudentExam from "@/components/StudentExam";

export const dynamic = "force-dynamic";

function fmtDate(d: Date | null): string {
  if (!d) return "—";
  return new Date(d).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
}

/** Trang vào phòng thi: /thi/[code] */
export default async function ThiPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;

  if (!isDbConfigured()) {
    return (
      <div className="card">
        <h1>Kho Đề Thầy Tâm</h1>
        <p className="alert alert-error">
          Chưa cấu hình cơ sở dữ liệu (DATABASE_URL). Vui lòng liên hệ giáo viên.
        </p>
      </div>
    );
  }

  let db;
  try {
    db = getDb();
  } catch {
    return (
      <div className="card">
        <h1>Kho Đề Thầy Tâm</h1>
        <p className="alert alert-error">
          Chưa cấu hình cơ sở dữ liệu (DATABASE_URL). Vui lòng liên hệ giáo viên.
        </p>
      </div>
    );
  }

  const roomRows = await db
    .select()
    .from(rooms)
    .where(eq(rooms.code, code))
    .limit(1);
  const room = roomRows[0];
  if (!room) {
    return (
      <div className="card">
        <h1>Kho Đề Thầy Tâm</h1>
        <p className="alert alert-error">Không tìm thấy phòng thi.</p>
        <p className="muted">
          Mã phòng không đúng hoặc phòng thi đã bị xóa. Hãy kiểm tra lại mã
          phòng giáo viên đã gửi.
        </p>
      </div>
    );
  }

  const examRows = await db
    .select()
    .from(exams)
    .where(eq(exams.id, room.examId))
    .limit(1);
  const exam = examRows[0];
  if (!exam || exam.status !== "published") {
    return (
      <div className="card">
        <h1>{room.name}</h1>
        <p className="alert alert-error">Đề thi chưa được phát hành.</p>
      </div>
    );
  }

  const classRows = await db
    .select()
    .from(classes)
    .where(eq(classes.id, room.classId))
    .limit(1);
  const roomClass = classRows[0];

  const now = new Date();
  if (room.openAt && now < room.openAt) {
    return (
      <div className="card">
        <h1>{room.name}</h1>
        <p className="alert alert-warn">Phòng thi chưa mở.</p>
        <p>
          Phòng thi mở lúc: <strong>{fmtDate(room.openAt)}</strong>
        </p>
        <p>
          Đóng lúc: <strong>{fmtDate(room.closeAt)}</strong>
        </p>
        <p className="muted">Hãy quay lại đúng giờ mở phòng.</p>
      </div>
    );
  }
  if (room.closeAt && now > room.closeAt) {
    return (
      <div className="card">
        <h1>{room.name}</h1>
        <p className="alert alert-error">Phòng thi đã đóng.</p>
        <p>
          Phòng thi đã đóng lúc: <strong>{fmtDate(room.closeAt)}</strong>
        </p>
        <p className="muted">Bài làm đã nộp sẽ được giáo viên chấm và công bố.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="card">
        <h1>{room.name}</h1>
        <p>
          Đề: <strong>{exam.title}</strong> — {exam.subject} lớp {exam.grade}
        </p>
        <p className="muted">
          Thời gian làm bài: {room.durationMinutes} phút
          {room.closeAt ? ` · Đóng lúc ${fmtDate(room.closeAt)}` : ""}
        </p>
      </div>
      <StudentExam code={code} defaultClassName={roomClass?.name ?? ""} />
    </div>
  );
}
