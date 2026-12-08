import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/lib/db";
import { exams, rooms, submissions } from "@/lib/db/schema";
import { hashString, unshuffleStudentAnswers } from "@/lib/shuffle";
import { scoreSubmission } from "@/lib/scoring";
import type { StudentAnswers } from "@/lib/exam-types";

export const dynamic = "force-dynamic";

/** Cho phép nộp trễ tối đa 2 phút sau giờ đóng để chống kẹt mạng. */
const LATE_GRACE_MS = 2 * 60 * 1000;

function dbError() {
  return NextResponse.json(
    { error: "DATABASE_URL chưa được cấu hình. Hãy tạo database Neon và khai báo biến môi trường DATABASE_URL." },
    { status: 503 }
  );
}

/**
 * POST /api/rooms/[code]/submit  { studentName, className, answers }
 * Chấm chính thức ở server: tính lại cùng seed như lúc phát đề để "gỡ xáo"
 * đáp án về thứ tự gốc, rồi chấm bằng scoreSubmission() trên đề GỐC.
 * Đáp án lưu trong DB luôn ở khung đề gốc để trang kết quả so sánh trực tiếp.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  if (!isDbConfigured()) return dbError();
  const { code } = await params;

  let body: { studentName?: string; className?: string; answers?: StudentAnswers };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body JSON không hợp lệ." }, { status: 400 });
  }
  const studentName = (body.studentName ?? "").trim();
  if (!studentName) {
    return NextResponse.json({ error: "Vui lòng nhập họ tên." }, { status: 400 });
  }
  const answers: StudentAnswers = body.answers ?? {};

  let db;
  try {
    db = getDb();
  } catch {
    return dbError();
  }

  const roomRows = await db
    .select()
    .from(rooms)
    .where(eq(rooms.code, code))
    .limit(1);
  const room = roomRows[0];
  if (!room) {
    return NextResponse.json({ error: "Không tìm thấy phòng thi." }, { status: 404 });
  }

  const examRows = await db
    .select()
    .from(exams)
    .where(eq(exams.id, room.examId))
    .limit(1);
  const exam = examRows[0];
  if (!exam) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }
  if (exam.status !== "published") {
    return NextResponse.json({ error: "Đề thi chưa được phát hành." }, { status: 403 });
  }

  const now = new Date();
  if (room.openAt && now < room.openAt) {
    return NextResponse.json({ error: "Phòng thi chưa mở." }, { status: 403 });
  }
  if (room.closeAt && now.getTime() > room.closeAt.getTime() + LATE_GRACE_MS) {
    return NextResponse.json({ error: "Phòng thi đã đóng." }, { status: 403 });
  }

  // Gỡ xáo: cùng seed như lúc phát đề (hash theo code phòng + tên đã trim).
  const seed = hashString(`${room.code}:${studentName}`);
  const originalAnswers = unshuffleStudentAnswers(
    exam.parts,
    answers,
    seed,
    room.shuffleQuestions,
    room.shuffleAnswers
  );

  const totalPoints = Number(exam.totalPoints) || 10;
  const result = scoreSubmission(exam.parts, originalAnswers, {}, totalPoints);

  // totalScore chỉ có khi đã chấm xong (không còn tự luận chờ chấm);
  // ngược lại để null chờ giáo viên chấm tự luận.
  // Nộp lại (cùng tên trong cùng phòng) thì cập nhật bài cũ thay vì tạo dòng
  // mới — điểm tự luận đã chấm trước đó bị reset vì bài làm đã đổi.
  const newScores = {
    answers: originalAnswers,
    autoScore: String(result.autoScaled),
    essayScores: {},
    totalScore: result.scaledTotal !== null ? String(result.scaledTotal) : null,
  };
  const existing = await db
    .select()
    .from(submissions)
    .where(
      and(
        eq(submissions.roomId, room.id),
        eq(submissions.studentName, studentName)
      )
    )
    .limit(1);
  const row = existing[0]
    ? (
        await db
          .update(submissions)
          .set(newScores)
          .where(eq(submissions.id, existing[0].id))
          .returning()
      )[0]
    : (
        await db
          .insert(submissions)
          .values({
            roomId: room.id,
            studentName,
            classId: room.classId,
            ...newScores,
          })
          .returning()
      )[0];

  return NextResponse.json({
    autoScore: result.autoScaled,
    totalScore: result.scaledTotal,
    essayPending: !result.fullyGraded,
    submittedAt: row?.submittedAt ?? now,
  });
}
