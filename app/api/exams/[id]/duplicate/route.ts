import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { exams } from "@/lib/db/schema";
import { emptyParts, type ExamParts } from "@/lib/exam-types";
import {
  errorResponse,
  isErrorResponse,
  requireDb,
  requireTeacher,
} from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

/** POST — nhân bản đề: tiêu đề thêm " (bản sao)", trạng thái về draft. */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return errorResponse("Mã đề không hợp lệ.", 400);
  try {
    const rows = await db
      .select()
      .from(exams)
      .where(and(eq(exams.id, id), eq(exams.teacherId, session.id)))
      .limit(1);
    const src = rows[0];
    if (!src) {
      return errorResponse("Không tìm thấy đề thi hoặc không phải đề của bạn.", 404);
    }
    const parts = (src.parts ?? emptyParts()) as ExamParts;
    const inserted = await db
      .insert(exams)
      .values({
        teacherId: session.id,
        title: `${src.title} (bản sao)`,
        subject: src.subject,
        grade: src.grade,
        durationMinutes: src.durationMinutes,
        totalPoints: src.totalPoints,
        status: "draft",
        parts,
      })
      .returning();
    const e = inserted[0];
    return NextResponse.json(
      {
        exam: {
          id: e.id,
          title: e.title,
          subject: e.subject,
          grade: e.grade,
          durationMinutes: e.durationMinutes,
          totalPoints: Number(e.totalPoints),
          status: e.status,
          questionCount:
            parts.mcq.length +
            parts.tf.length +
            parts.short.length +
            parts.essay.length,
          parts,
          createdAt: e.createdAt,
          updatedAt: e.updatedAt,
        },
      },
      { status: 201 }
    );
  } catch (e) {
    return errorResponse(
      e instanceof Error ? e.message : "Không nhân bản được đề thi.",
      500
    );
  }
}
