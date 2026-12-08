// GET /api/exams/[id]/export-word — xuất đề ra .docx (Equation + hình vẽ;
// MathType theo cờ MATHTYPE_EXPORT_DEFAULT trong lib/word-export.ts).
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getSession } from "../../../../../lib/auth";
import { getDb } from "../../../../../lib/db";
import { exams } from "../../../../../lib/db/schema";
import { buildExamDocx } from "../../../../../lib/word-export";
import { canViewExam } from "../../../../../lib/sharing";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Mã đề không hợp lệ." }, { status: 400 });
  const db = getDb();
  const [exam] = await db.select().from(exams).where(eq(exams.id, id)).limit(1);
  // Chủ sở hữu hoặc đề đã chia sẻ cho giáo viên đều xuất Word được.
  if (!exam || !canViewExam(exam, session.id)) return NextResponse.json({ error: "Không tìm thấy đề." }, { status: 404 });
  const buf = await buildExamDocx({
    title: exam.title, subject: exam.subject, grade: exam.grade,
    durationMinutes: exam.durationMinutes, parts: exam.parts, includeSolutions: true,
  });
  const fileName = exam.title.replace(/[^\p{L}\p{N} _-]+/gu, "").trim().replace(/\s+/g, "-") || "de-thi";
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${fileName}.docx"`,
    },
  });
}
