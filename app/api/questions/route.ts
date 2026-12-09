import { NextResponse } from "next/server";
import { and, desc, eq, ne, or } from "drizzle-orm";
import { questions, teachers } from "@/lib/db/schema";
import {
  errorResponse,
  isErrorResponse,
  requireDb,
  requireTeacher,
} from "@/lib/api-helpers";
import { normalizeText } from "@/lib/question-bank";

export const dynamic = "force-dynamic";

/**
 * GET — ngân hàng câu hỏi thấy được: câu của mình + câu đồng nghiệp chia sẻ.
 * Lọc: ?type=mcq|tf|short &chapter= &level= &q= &scope=mine|shared|all
 */
export async function GET(req: Request) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  const sp = new URL(req.url).searchParams;
  const type = sp.get("type") || "";
  const chapter = sp.get("chapter") || "";
  const level = sp.get("level") || "";
  const q = normalizeText(sp.get("q") || "");
  const scope = sp.get("scope") || "all";
  try {
    const visible =
      scope === "mine"
        ? eq(questions.teacherId, session.id)
        : scope === "shared"
          ? and(eq(questions.shared, true), ne(questions.teacherId, session.id))
          : or(
              eq(questions.teacherId, session.id),
              eq(questions.shared, true)
            );
    const rows = await db
      .select()
      .from(questions)
      .where(visible)
      .orderBy(desc(questions.createdAt));
    const teacherRows = await db
      .select({ id: teachers.id, name: teachers.name })
      .from(teachers);
    const nameById = new Map(teacherRows.map((t) => [t.id, t.name]));
    const filtered = rows.filter((r) => {
      if (type && r.type !== type) return false;
      if (chapter && r.chapter !== chapter) return false;
      if (level && r.level !== level) return false;
      if (q) {
        const text = normalizeText(
          `${JSON.stringify(r.content)} ${r.sourceTitle} ${r.chapter}`
        );
        if (!text.includes(q)) return false;
      }
      return true;
    });
    const stats = {
      total: rows.length,
      mine: rows.filter((r) => r.teacherId === session.id).length,
      mcq: rows.filter((r) => r.type === "mcq").length,
      tf: rows.filter((r) => r.type === "tf").length,
      short: rows.filter((r) => r.type === "short").length,
      unclassified: rows.filter(
        (r) => r.chapter === "Chưa phân loại" || r.level === "Chưa phân loại"
      ).length,
    };
    return NextResponse.json({
      stats,
      questions: filtered.map((r) => ({
        id: r.id,
        type: r.type,
        content: r.content,
        chapter: r.chapter,
        level: r.level,
        sourceTitle: r.sourceTitle,
        shared: r.shared,
        isMine: r.teacherId === session.id,
        ownerName: nameById.get(r.teacherId) ?? "Giáo viên",
        createdAt: r.createdAt,
      })),
    });
  } catch (e) {
    return errorResponse(
      e instanceof Error
        ? `${e.message} (nếu chưa chạy SQL ngân hàng câu hỏi trong Neon, hãy chạy file chay-trong-neon-ngan-hang-cau-hoi.sql trước)`
        : "Không tải được ngân hàng câu hỏi.",
      500
    );
  }
}
