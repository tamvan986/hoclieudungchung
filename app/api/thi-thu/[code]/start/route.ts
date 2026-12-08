// POST /api/thi-thu/[code]/start { studentName, className }
// Học sinh nhập tên + lớp (không cần tài khoản). Server ghi giờ bắt đầu,
// phát đề ĐÃ GỠ ĐÁP ÁN. Đang làm dở (chưa nộp) thì vào lại đúng lượt cũ.
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/lib/db";
import { exams, mockAttempts, mockExams } from "@/lib/db/schema";
import {
  canStartAttempt,
  mockWindowState,
  stripAnswers,
  studentKey,
} from "@/lib/mock";

export const dynamic = "force-dynamic";

function err(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  if (!isDbConfigured()) return err("Hệ thống chưa cấu hình cơ sở dữ liệu.", 503);
  const { code } = await params;
  const body = await req.json().catch(() => ({}));
  const studentName =
    typeof body?.studentName === "string" ? body.studentName.trim() : "";
  const className =
    typeof body?.className === "string" ? body.className.trim() : "";
  if (!studentName) return err("Vui lòng nhập họ tên.", 400);
  if (!className) return err("Vui lòng nhập lớp.", 400);

  const db = getDb();
  let mock;
  try {
    const rows = await db
      .select()
      .from(mockExams)
      .where(eq(mockExams.code, code.toUpperCase()))
      .limit(1);
    mock = rows[0];
  } catch {
    return err(
      "Chưa dùng được thi thử. Giáo viên cần chạy file chay-trong-neon.sql trong Neon trước.",
      503
    );
  }
  if (!mock || !mock.isPublished)
    return err("Không tìm thấy đề thi thử hoặc đề chưa được mở.", 404);
  const state = mockWindowState(mock.openAt, mock.closeAt, new Date());
  if (state === "not-open") return err("Đề thi thử chưa đến giờ mở.", 403);
  if (state === "closed") return err("Đề thi thử đã đóng.", 403);

  const examRows = await db
    .select()
    .from(exams)
    .where(eq(exams.id, mock.examId))
    .limit(1);
  const exam = examRows[0];
  if (!exam) return err("Không tìm thấy đề thi.", 404);

  const key = studentKey(studentName, className);
  const all = await db
    .select()
    .from(mockAttempts)
    .where(eq(mockAttempts.mockExamId, mock.id));
  const mine = all.filter(
    (a) => studentKey(a.studentName, a.className) === key
  );
  const submittedCount = mine.filter((a) => a.submittedAt).length;
  const inProgress = mine.find((a) => !a.submittedAt);
  const now = new Date();

  let attempt = inProgress;
  if (!attempt) {
    if (!canStartAttempt(submittedCount, mock.maxAttempts)) {
      return err(
        `Bạn đã làm đủ ${mock.maxAttempts} lượt cho đề này.`,
        403
      );
    }
    const inserted = await db
      .insert(mockAttempts)
      .values({
        mockExamId: mock.id,
        studentName,
        className,
        startedAt: now,
      })
      .returning();
    attempt = inserted[0];
  }

  const deadline = new Date(
    attempt.startedAt.getTime() + mock.durationMinutes * 60 * 1000
  );
  const remainingSeconds = Math.max(
    0,
    Math.floor((deadline.getTime() - now.getTime()) / 1000)
  );
  return NextResponse.json({
    attemptId: attempt.id,
    resumed: Boolean(inProgress),
    remainingSeconds,
    mock: {
      title: mock.title,
      code: mock.code,
      durationMinutes: mock.durationMinutes,
      showAnswers: mock.showAnswers,
      showLeaderboard: mock.showLeaderboard,
    },
    exam: {
      title: exam.title,
      subject: exam.subject,
      grade: exam.grade,
      totalPoints: Number(exam.totalPoints),
      parts: stripAnswers(exam.parts),
    },
  });
}
