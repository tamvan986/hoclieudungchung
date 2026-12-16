import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { questions } from "@/lib/db/schema";
import {
  errorResponse,
  isErrorResponse,
  requireDb,
  requireTeacher,
} from "@/lib/api-helpers";
import { normalizeExamParts } from "@/lib/gemini";
import { extractQuestions } from "@/lib/question-bank";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST — nhập thẳng câu hỏi từ file JSON vào ngân hàng (không qua Kho đề).
 * Dùng cho bộ câu biên soạn bổ sung gắn sẵn mức độ/chuyên đề: câu đã có
 * trong ngân hàng được sửa đúng nhãn, câu mới được thêm, không nhân đôi.
 */
export async function POST(req: Request) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return errorResponse("File JSON không hợp lệ.", 400);
    }
    const parts = normalizeExamParts(body);
    const title =
      typeof body.title === "string" && body.title.trim()
        ? body.title.trim()
        : "Câu bổ sung ngân hàng";
    const grade = typeof body.grade === "string" ? body.grade : "";
    const items = extractQuestions(parts, title, grade);
    if (items.length === 0) {
      return errorResponse("File JSON không có câu hỏi nào.", 400);
    }
    const existing = await db
      .select({ id: questions.id, contentHash: questions.contentHash })
      .from(questions)
      .where(eq(questions.teacherId, session.id));
    const byHash = new Map(existing.map((r) => [r.contentHash, r.id]));
    let added = 0;
    let retagged = 0;
    const pending: Record<string, unknown>[] = [];
    const updates = new Map<string, number[]>();
    for (const item of items) {
      const oldId = byHash.get(item.contentHash);
      if (oldId) {
        const key = `${item.grade}|${item.chapter}|${item.level}`;
        const ids = updates.get(key) || [];
        ids.push(oldId);
        updates.set(key, ids);
        retagged++;
      } else {
        byHash.set(item.contentHash, -1);
        pending.push({
          teacherId: session.id,
          type: item.type,
          content: item.content,
          grade: item.grade,
          chapter: item.chapter,
          level: item.level,
          sourceTitle: item.sourceTitle.slice(0, 256),
          contentHash: item.contentHash,
        });
      }
    }
    for (let i = 0; i < pending.length; i += 100) {
      const inserted = await db
        .insert(questions)
        .values(pending.slice(i, i + 100) as never[])
        .onConflictDoNothing()
        .returning({ id: questions.id });
      added += inserted.length;
    }
    for (const [key, ids] of updates) {
      const [g, chapter, level] = key.split("|");
      for (let i = 0; i < ids.length; i += 100) {
        await db
          .update(questions)
          .set({ grade: g, chapter, level })
          .where(
            and(
              eq(questions.teacherId, session.id),
              inArray(questions.id, ids.slice(i, i + 100))
            )
          );
      }
    }
    return NextResponse.json({
      ok: true,
      added,
      retagged,
      message: `Đã nhập ${items.length} câu vào ngân hàng: thêm mới ${added} câu, sửa đúng nhãn cho ${retagged} câu đã có.`,
    });
  } catch (e) {
    return errorResponse(
      e instanceof Error ? e.message : "Không nhập được câu vào ngân hàng.",
      500
    );
  }
}
