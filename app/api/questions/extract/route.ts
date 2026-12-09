import { NextResponse } from "next/server";
import { and, eq, or } from "drizzle-orm";
import { exams, questions } from "@/lib/db/schema";
import {
  errorResponse,
  isErrorResponse,
  requireDb,
  requireTeacher,
} from "@/lib/api-helpers";
import { canViewExam } from "@/lib/sharing";
import { extractQuestions } from "@/lib/question-bank";
import type { ExamParts } from "@/lib/exam-types";

export const dynamic = "force-dynamic";

/**
 * POST — tách câu vào ngân hàng của mình.
 * { examId } tách một đề (đề của mình hoặc đề dùng chung);
 * { all: true } tách tất cả đề của mình. Câu trùng nội dung tự bỏ qua.
 */
export async function POST(req: Request) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  try {
    const body = await req.json().catch(() => ({}));
    let examRows;
    if (body?.all === true) {
      examRows = await db
        .select()
        .from(exams)
        .where(eq(exams.teacherId, session.id));
    } else {
      const examId = Number(body?.examId);
      if (!Number.isFinite(examId))
        return errorResponse("Thiếu mã đề cần tách câu.", 400);
      examRows = await db
        .select()
        .from(exams)
        .where(
          and(
            eq(exams.id, examId),
            or(eq(exams.teacherId, session.id), eq(exams.shared, true))
          )
        );
      if (examRows.length === 0 || !canViewExam(examRows[0], session.id))
        return errorResponse("Không tìm thấy đề hoặc đề chưa được chia sẻ.", 404);
    }
    if (examRows.length === 0)
      return errorResponse("Chưa có đề nào để tách câu.", 400);

    const existing = await db
      .select({ contentHash: questions.contentHash })
      .from(questions)
      .where(eq(questions.teacherId, session.id));
    const known = new Set(existing.map((r) => r.contentHash));

    let added = 0;
    let skipped = 0;
    const perExam: { title: string; added: number; skipped: number }[] = [];
    for (const exam of examRows) {
      const items = extractQuestions(
        (exam.parts || {}) as ExamParts,
        exam.title
      );
      let a = 0;
      let s = 0;
      for (const item of items) {
        if (known.has(item.contentHash)) {
          s++;
          continue;
        }
        known.add(item.contentHash);
        await db
          .insert(questions)
          .values({
            teacherId: session.id,
            type: item.type,
            content: item.content,
            chapter: item.chapter,
            level: item.level,
            sourceTitle: item.sourceTitle.slice(0, 256),
            contentHash: item.contentHash,
          })
          .onConflictDoNothing();
        a++;
      }
      added += a;
      skipped += s;
      perExam.push({ title: exam.title, added: a, skipped: s });
    }
    return NextResponse.json({
      ok: true,
      added,
      skipped,
      examCount: examRows.length,
      perExam,
      message: `Đã tách ${added} câu mới vào ngân hàng${skipped ? `, bỏ qua ${skipped} câu trùng` : ""}.`,
    });
  } catch (e) {
    return errorResponse(
      e instanceof Error
        ? `${e.message} (nếu chưa chạy SQL ngân hàng câu hỏi trong Neon, hãy chạy file chay-trong-neon-ngan-hang-cau-hoi.sql trước)`
        : "Không tách được câu vào ngân hàng.",
      500
    );
  }
}
