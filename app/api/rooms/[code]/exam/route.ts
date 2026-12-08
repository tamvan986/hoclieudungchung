import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/lib/db";
import { classes, exams, rooms } from "@/lib/db/schema";
import { hashString, shuffleExamParts } from "@/lib/shuffle";

export const dynamic = "force-dynamic";

function dbError() {
  return NextResponse.json(
    { error: "DATABASE_URL chưa được cấu hình. Hãy tạo database Neon và khai báo biến môi trường DATABASE_URL." },
    { status: 503 }
  );
}

function isOpen(room: { openAt: Date | null; closeAt: Date | null }, now: Date) {
  if (room.openAt && now < room.openAt) return "not-open" as const;
  if (room.closeAt && now > room.closeAt) return "closed" as const;
  return "open" as const;
}

/**
 * POST /api/rooms/[code]/exam  { studentName, className }
 * Phát đề đã xáo (nếu phòng bật xáo) cho học sinh.
 *
 * LƯU Ý BẢO MẬT (thiết kế hiện tại của dự án): parts trả về VẪN chứa trường
 * answer của câu trắc nghiệm / Đúng-Sai / trả lời ngắn, tức đáp án đi kèm đề
 * ở phía client. Việc chấm chính thức luôn thực hiện ở server khi nộp bài
 * (POST /api/rooms/[code]/submit chấm lại trên đề GỐC), nên điểm hiển thị
 * cho học sinh chỉ lấy từ kết quả server trả về, không tin điểm tính ở client.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  if (!isDbConfigured()) return dbError();
  const { code } = await params;

  let body: { studentName?: string; className?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body JSON không hợp lệ." }, { status: 400 });
  }
  const studentName = (body.studentName ?? "").trim();
  if (!studentName) {
    return NextResponse.json({ error: "Vui lòng nhập họ tên." }, { status: 400 });
  }
  const className = (body.className ?? "").trim();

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

  const classRows = await db
    .select()
    .from(classes)
    .where(eq(classes.id, room.classId))
    .limit(1);
  const roomClass = classRows[0];

  const now = new Date();
  const state = isOpen(room, now);
  if (state === "not-open") {
    return NextResponse.json({ error: "Phòng thi chưa mở." }, { status: 403 });
  }
  if (state === "closed") {
    return NextResponse.json({ error: "Phòng thi đã đóng." }, { status: 403 });
  }

  // Seed riêng cho từng học sinh: cùng tên + cùng phòng -> cùng đề đã xáo,
  // để lúc nộp bài server tính lại cùng seed và gỡ xáo chính xác.
  const seed = hashString(`${room.code}:${studentName}`);
  const parts =
    room.shuffleQuestions || room.shuffleAnswers
      ? shuffleExamParts(exam.parts, seed, room.shuffleQuestions, room.shuffleAnswers)
      : exam.parts;

  return NextResponse.json({
    room: {
      name: room.name,
      code: room.code,
      durationMinutes: room.durationMinutes,
      openAt: room.openAt,
      closeAt: room.closeAt,
      className: roomClass?.name ?? className,
    },
    exam: {
      title: exam.title,
      subject: exam.subject,
      grade: exam.grade,
      durationMinutes: exam.durationMinutes,
      totalPoints: Number(exam.totalPoints),
      parts,
    },
  });
}
