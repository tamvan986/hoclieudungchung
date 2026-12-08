import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { classes, exams, rooms } from "@/lib/db/schema";
import {
  errorResponse,
  isErrorResponse,
  requireDb,
  requireTeacher,
} from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** GET — chi tiết 1 phòng thi (chỉ phòng của đề do mình tạo). */
export async function GET(_req: Request, { params }: Ctx) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return errorResponse("Mã phòng không hợp lệ.", 400);
  try {
    const rows = await db
      .select()
      .from(rooms)
      .where(eq(rooms.id, id))
      .limit(1);
    const r = rows[0];
    if (!r) return errorResponse("Không tìm thấy phòng thi.", 404);
    const examRows = await db
      .select()
      .from(exams)
      .where(eq(exams.id, r.examId))
      .limit(1);
    const exam = examRows[0];
    if (!exam || exam.teacherId !== session.id) {
      return errorResponse("Không tìm thấy phòng thi hoặc không phải phòng của bạn.", 404);
    }
    const classRows = await db
      .select()
      .from(classes)
      .where(eq(classes.id, r.classId))
      .limit(1);
    return NextResponse.json({
      room: {
        id: r.id,
        examId: r.examId,
        classId: r.classId,
        name: r.name,
        durationMinutes: r.durationMinutes,
        openAt: r.openAt,
        closeAt: r.closeAt,
        code: r.code,
        shuffleQuestions: r.shuffleQuestions,
        shuffleAnswers: r.shuffleAnswers,
        examTitle: exam.title,
        className: classRows[0]?.name ?? "(lớp đã xóa)",
        createdAt: r.createdAt,
      },
    });
  } catch (e) {
    return errorResponse(
      e instanceof Error ? e.message : "Không tải được phòng thi.",
      500
    );
  }
}

/** DELETE — xóa phòng thi (chỉ phòng của mình). */
export async function DELETE(_req: Request, { params }: Ctx) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return errorResponse("Mã phòng không hợp lệ.", 400);
  try {
    const rows = await db
      .select()
      .from(rooms)
      .where(eq(rooms.id, id))
      .limit(1);
    const r = rows[0];
    if (!r) return errorResponse("Không tìm thấy phòng thi.", 404);
    const examRows = await db
      .select({ teacherId: exams.teacherId })
      .from(exams)
      .where(eq(exams.id, r.examId))
      .limit(1);
    if (!examRows[0] || examRows[0].teacherId !== session.id) {
      return errorResponse("Không tìm thấy phòng thi hoặc không phải phòng của bạn.", 404);
    }
    await db.delete(rooms).where(eq(rooms.id, id));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(
      e instanceof Error ? e.message : "Không xóa được phòng thi.",
      500
    );
  }
}
