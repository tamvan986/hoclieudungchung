// Sửa cài đặt / xóa một đề thi thử (chỉ chủ sở hữu).
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { mockExams } from "@/lib/db/schema";
import {
  errorResponse,
  isErrorResponse,
  requireDb,
  requireTeacher,
} from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return errorResponse("Đề thi thử không hợp lệ.", 400);
  const rows = await db
    .select()
    .from(mockExams)
    .where(and(eq(mockExams.id, id), eq(mockExams.teacherId, session.id)))
    .limit(1);
  if (!rows[0])
    return errorResponse("Không tìm thấy đề thi thử hoặc không phải của bạn.", 404);
  const body = await req.json().catch(() => ({}));
  const patch: Partial<typeof mockExams.$inferInsert> = {};
  if (typeof body?.title === "string" && body.title.trim())
    patch.title = body.title.trim();
  if (typeof body?.isPublished === "boolean") patch.isPublished = body.isPublished;
  if (typeof body?.showAnswers === "boolean") patch.showAnswers = body.showAnswers;
  if (typeof body?.showLeaderboard === "boolean")
    patch.showLeaderboard = body.showLeaderboard;
  if (Number.isFinite(Number(body?.durationMinutes)) && Number(body.durationMinutes) > 0)
    patch.durationMinutes = Math.round(Number(body.durationMinutes));
  if (Number.isFinite(Number(body?.maxAttempts)))
    patch.maxAttempts = Math.max(0, Math.round(Number(body.maxAttempts)));
  if ("openAt" in body) patch.openAt = body.openAt ? new Date(body.openAt) : null;
  if ("closeAt" in body) patch.closeAt = body.closeAt ? new Date(body.closeAt) : null;
  const updated = await db
    .update(mockExams)
    .set(patch)
    .where(eq(mockExams.id, id))
    .returning();
  return NextResponse.json({ mockExam: updated[0] });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return errorResponse("Đề thi thử không hợp lệ.", 400);
  const rows = await db
    .select()
    .from(mockExams)
    .where(and(eq(mockExams.id, id), eq(mockExams.teacherId, session.id)))
    .limit(1);
  if (!rows[0])
    return errorResponse("Không tìm thấy đề thi thử hoặc không phải của bạn.", 404);
  await db.delete(mockExams).where(eq(mockExams.id, id));
  return NextResponse.json({ ok: true });
}
