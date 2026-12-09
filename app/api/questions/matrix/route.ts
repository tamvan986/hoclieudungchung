import { NextResponse } from "next/server";
import { eq, or } from "drizzle-orm";
import { exams, questions } from "@/lib/db/schema";
import {
  errorResponse,
  isErrorResponse,
  requireDb,
  requireTeacher,
} from "@/lib/api-helpers";
import {
  BANK_TYPES,
  buildPartsFromPicked,
  pickMatrix,
  pickReplacement,
  type BankQuestionType,
  type MatrixPoolItem,
} from "@/lib/question-bank";
import { rawTotalPoints } from "@/lib/exam-types";

export const dynamic = "force-dynamic";

/**
 * POST — tạo đề theo ma trận từ ngân hàng câu hỏi.
 * { title, counts:{mcq,tf,short}, chapters:[], levels:[], durationMinutes,
 *   preview:true } chỉ bốc thử xem trước, không lưu.
 * Không preview: lưu thành đề nháp trong Kho đề thi (thang Đúng/Sai Bộ).
 */
export async function POST(req: Request) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  try {
    const body = await req.json().catch(() => ({}));
    const counts = {
      mcq: Math.max(0, Math.floor(Number(body?.counts?.mcq ?? 12)) || 0),
      tf: Math.max(0, Math.floor(Number(body?.counts?.tf ?? 4)) || 0),
      short: Math.max(0, Math.floor(Number(body?.counts?.short ?? 6)) || 0),
    };
    if (counts.mcq + counts.tf + counts.short === 0)
      return errorResponse("Hãy chọn ít nhất một câu cho đề.", 400);
    const chapters = Array.isArray(body?.chapters)
      ? body.chapters.filter((c: unknown) => typeof c === "string")
      : [];
    const levels = Array.isArray(body?.levels)
      ? body.levels.filter((c: unknown) => typeof c === "string")
      : [];

    const rows = await db
      .select()
      .from(questions)
      .where(
        or(eq(questions.teacherId, session.id), eq(questions.shared, true))
      );
    const pool: MatrixPoolItem[] = rows.map((r) => ({
      id: r.id,
      type: r.type as BankQuestionType,
      chapter: r.chapter,
      level: r.level,
      content: r.content,
    }));
    if (body?.replace?.type) {
      const item = pickReplacement(
        pool,
        body.replace.type,
        Array.isArray(body.replace.excludeIds) ? body.replace.excludeIds : [],
        { chapters, levels }
      );
      if (!item)
        return errorResponse("Không còn câu khác cùng dạng khớp bộ lọc để đổi.", 400);
      return NextResponse.json({ ok: true, item });
    }
    let picked: MatrixPoolItem[];
    let shortages: { type: BankQuestionType; need: number; have: number }[] = [];
    if (Array.isArray(body?.pickedIds) && body.pickedIds.length && body?.preview !== true) {
      const byId = new Map(pool.map((x) => [x.id, x]));
      picked = body.pickedIds.map((id: number) => byId.get(id)).filter(Boolean);
      if (picked.length !== body.pickedIds.length)
        return errorResponse("Có câu trong bản xem trước không còn trong ngân hàng. Hãy bốc thử lại.", 400);
    } else {
      ({ picked, shortages } = pickMatrix(pool, counts, { chapters, levels }));
    }
    const shortageText = shortages
      .map((s) => {
        const label =
          BANK_TYPES.find((t) => t.value === s.type)?.label || s.type;
        return `${label}: cần ${s.need}, ngân hàng chỉ có ${s.have} câu khớp lọc`;
      })
      .join("; ");

    if (body?.preview === true) {
      return NextResponse.json({
        ok: shortages.length === 0,
        pickedCount: picked.length,
        shortages,
        warning: shortageText
          ? `Chưa đủ câu — ${shortageText}. Hãy tách thêm đề vào ngân hàng hoặc nới điều kiện lọc.`
          : "",
        picked: picked.map((p) => ({
          id: p.id,
          type: p.type,
          chapter: p.chapter,
          level: p.level,
          content: p.content,
        })),
      });
    }

    if (shortages.length > 0)
      return errorResponse(
        `Chưa đủ câu để tạo đề — ${shortageText}. Hãy tách thêm đề vào ngân hàng hoặc nới điều kiện lọc.`,
        400
      );

    const title =
      typeof body?.title === "string" && body.title.trim()
        ? body.title.trim().slice(0, 256)
        : "Đề tạo theo ma trận từ ngân hàng câu hỏi";
    const durationMinutes = Number(body?.durationMinutes);
    const parts = buildPartsFromPicked(picked);
    const inserted = await db
      .insert(exams)
      .values({
        teacherId: session.id,
        title,
        subject: "Toán",
        grade: "12",
        durationMinutes:
          Number.isFinite(durationMinutes) && durationMinutes > 0
            ? Math.round(durationMinutes)
            : 90,
        totalPoints: "10",
        status: "draft",
        shared: false,
        parts,
      })
      .returning();
    return NextResponse.json(
      {
        ok: true,
        examId: inserted[0].id,
        title,
        pickedCount: picked.length,
        rawTotalPoints: rawTotalPoints(parts),
        message: `Đã tạo đề nháp "${title}" với ${picked.length} câu trong Kho đề thi. Thầy mở đề kiểm tra rồi xuất bản/giao cho lớp.`,
      },
      { status: 201 }
    );
  } catch (e) {
    return errorResponse(
      e instanceof Error
        ? `${e.message} (nếu chưa chạy SQL ngân hàng câu hỏi trong Neon, hãy chạy file chay-trong-neon-ngan-hang-cau-hoi.sql trước)`
        : "Không tạo được đề theo ma trận.",
      500
    );
  }
}
