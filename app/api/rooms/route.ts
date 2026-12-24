import { NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { classes, exams, rooms } from "@/lib/db/schema";
import { pushToClasses } from "@/lib/push";
import type { Db } from "@/lib/db";
import {
  errorResponse,
  isErrorResponse,
  randomCode,
  requireDb,
  requireTeacher,
} from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

function roomJson(
  r: typeof rooms.$inferSelect,
  examTitle: string,
  className: string
) {
  return {
    id: r.id,
    examId: r.examId,
    classId: r.classId,
    name: r.name,
    durationMinutes: r.durationMinutes,
    openAt: r.openAt,
    closeAt: r.closeAt,
    maxAttempts: r.maxAttempts,
    code: r.code,
    shuffleQuestions: r.shuffleQuestions,
    shuffleAnswers: r.shuffleAnswers,
    showAnswers: r.showAnswers,
    examTitle,
    className,
    createdAt: r.createdAt,
  };
}

/**
 * Lấy các phòng thi thuộc giáo viên (phòng của đề do mình tạo).
 * Trả kèm tên đề + tên lớp.
 */
async function listTeacherRooms(db: Db, teacherId: number) {
  const rows = await db
    .select({ room: rooms, examTitle: exams.title, className: classes.name })
    .from(rooms)
    .innerJoin(exams, eq(exams.id, rooms.examId))
    .leftJoin(classes, eq(classes.id, rooms.classId))
    .where(eq(exams.teacherId, teacherId))
    .orderBy(desc(rooms.createdAt));
  return rows.map((r) =>
    roomJson(r.room, r.examTitle, r.className ?? "(lớp đã xóa)")
  );
}

/** GET — danh sách phòng thi của giáo viên (kèm tên đề, tên lớp). */
export async function GET() {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  try {
    const list = await listTeacherRooms(db, session.id);
    return NextResponse.json({ rooms: list });
  } catch (e) {
    return errorResponse(
      e instanceof Error ? e.message : "Không tải được danh sách phòng thi.",
      500
    );
  }
}

/**
 * POST — giao một đề cho một hoặc nhiều lớp trong một lần.
 * Body: { examId, classIds: number[] (hoặc classId cũ), name,
 *         durationMinutes, openAt?, closeAt?,
 *         maxAttempts? (0 = không giới hạn, mặc định 1),
 *         shuffleQuestions?, shuffleAnswers?, showAnswers? }
 * Mỗi lớp vẫn có phòng riêng bên trong (kết quả/thống kê theo lớp không
 * đổi); học sinh nhập PIN là hệ thống tự nhận lớp và hiện đề của lớp mình.
 * Lớp phải có mã PIN vào lớp trước. Mã phòng nội bộ tự sinh.
 */
export async function POST(req: Request) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  try {
    const body = await req.json().catch(() => ({}));
    const examId = Number(body?.examId);
    const rawClassIds: unknown[] = Array.isArray(body?.classIds)
      ? body.classIds
      : body?.classId !== undefined
        ? [body.classId]
        : [];
    const classIds: number[] = [
      ...new Set(
        rawClassIds
          .map((v: unknown) => Number(v))
          .filter((v: number) => Number.isInteger(v))
      ),
    ];
    if (!Number.isInteger(examId) || classIds.length === 0) {
      return errorResponse("Vui lòng chọn đề thi và ít nhất một lớp nhận đề.", 400);
    }
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name) return errorResponse("Vui lòng nhập tên phòng thi.", 400);
    const examRows = await db
      .select()
      .from(exams)
      .where(and(eq(exams.id, examId), eq(exams.teacherId, session.id)))
      .limit(1);
    if (examRows.length === 0) {
      return errorResponse("Đề thi không tồn tại hoặc không phải đề của bạn.", 404);
    }
    const classRows = await db
      .select()
      .from(classes)
      .where(
        and(inArray(classes.id, classIds), eq(classes.teacherId, session.id))
      );
    if (classRows.length !== classIds.length) {
      return errorResponse("Có lớp không tồn tại hoặc không phải lớp của bạn.", 404);
    }
    const noPin = classRows.filter((c) => !c.pinHash);
    if (noPin.length > 0) {
      return errorResponse(
        `Lớp ${noPin.map((c) => `"${c.name}"`).join(", ")} chưa có mã PIN vào lớp. Thầy vào mục Lớp & Học sinh đặt mã PIN cho lớp trước, rồi giao đề.`,
        400
      );
    }
    // Giữ đúng thứ tự lớp thầy đã tích chọn.
    const orderedClasses = classIds.map(
      (id) => classRows.find((c) => c.id === id)!
    );
    const durationMinutes = Number(body?.durationMinutes);
    const openAt = body?.openAt ? new Date(body.openAt) : null;
    const closeAt = body?.closeAt ? new Date(body.closeAt) : null;
    if (openAt && Number.isNaN(openAt.getTime())) {
      return errorResponse("Thời gian mở đề không hợp lệ.", 400);
    }
    if (closeAt && Number.isNaN(closeAt.getTime())) {
      return errorResponse("Thời gian đóng đề không hợp lệ.", 400);
    }
    if (openAt && closeAt && closeAt <= openAt) {
      return errorResponse("Thời gian đóng đề phải sau thời gian mở đề.", 400);
    }
    const maxAttemptsRaw =
      body?.maxAttempts === undefined ? 1 : Number(body.maxAttempts);
    if (!Number.isFinite(maxAttemptsRaw) || maxAttemptsRaw < 0) {
      return errorResponse(
        "Số lần làm tối đa phải từ 0 trở lên (0 = không giới hạn).",
        400
      );
    }
    const duration =
      Number.isFinite(durationMinutes) && durationMinutes > 0
        ? Math.round(durationMinutes)
        : examRows[0].durationMinutes;
    const usedCodes = new Set<string>();
    const values = [];
    for (const cls of orderedClasses) {
      let code = randomCode(8);
      for (let i = 0; i < 10; i++) {
        if (!usedCodes.has(code)) {
          const dup = await db
            .select({ id: rooms.id })
            .from(rooms)
            .where(eq(rooms.code, code))
            .limit(1);
          if (dup.length === 0) break;
        }
        code = randomCode(8);
      }
      usedCodes.add(code);
      values.push({
        examId,
        classId: cls.id,
        name,
        durationMinutes: duration,
        openAt,
        closeAt,
        maxAttempts: Math.round(maxAttemptsRaw),
        code,
        shuffleQuestions: Boolean(body?.shuffleQuestions),
        shuffleAnswers: Boolean(body?.shuffleAnswers),
        showAnswers: Boolean(body?.showAnswers),
      });
    }
    const inserted = await db.insert(rooms).values(values).returning();
    const roomList = inserted.map((r) =>
      roomJson(
        r,
        examRows[0].title,
        orderedClasses.find((c) => c.id === r.classId)?.name ?? ""
      )
    );
    await pushToClasses(classIds, {
      title: "📝 Có đề thi mới",
      body: `Thầy vừa giao đề "${examRows[0].title}" cho lớp em. Bấm để vào lớp làm bài nhé!`,
      url: "/thi",
    });
    return NextResponse.json(
      { room: roomList[0], rooms: roomList },
      { status: 201 }
    );
  } catch (e) {
    return errorResponse(
      e instanceof Error ? e.message : "Không tạo được phòng thi.",
      500
    );
  }
}
