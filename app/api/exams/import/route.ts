import { NextResponse } from "next/server";
import { exams } from "@/lib/db/schema";
import { normalizeExamParts } from "@/lib/gemini";
import {
  errorResponse,
  isErrorResponse,
  requireDb,
  requireTeacher,
} from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

/**
 * POST — nhập đề từ file JSON (client đọc file rồi gửi nội dung JSON).
 * Chấp nhận { title, subject, grade, durationMinutes, totalPoints, parts }
 * hoặc trực tiếp { mcq, tf, short, essay }. Đề mới thuộc về giáo viên
 * đang đăng nhập, ở trạng thái bản nháp để thầy kiểm tra trước khi dùng.
 */
export async function POST(req: Request) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return errorResponse("File JSON không hợp lệ.", 400);
    }
    const parts = normalizeExamParts(body);
    const questionCount =
      parts.mcq.length + parts.tf.length + parts.short.length + parts.essay.length;
    if (questionCount === 0) {
      return errorResponse(
        "File JSON không có câu hỏi nào (cần các mục mcq/tf/short/essay trong parts).",
        400
      );
    }
    const title =
      typeof body.title === "string" && body.title.trim()
        ? body.title.trim()
        : "Đề nhập từ file JSON";
    const subject =
      typeof body.subject === "string" && body.subject.trim()
        ? body.subject.trim()
        : "Toán";
    const grade =
      typeof body.grade === "string" && body.grade.trim()
        ? body.grade.trim()
        : "12";
    const durationMinutes = Number(body.durationMinutes);
    const totalPoints = Number(body.totalPoints);
    const inserted = await db
      .insert(exams)
      .values({
        teacherId: session.id,
        title,
        subject,
        grade,
        durationMinutes:
          Number.isFinite(durationMinutes) && durationMinutes > 0
            ? Math.round(durationMinutes)
            : 45,
        totalPoints:
          Number.isFinite(totalPoints) && totalPoints > 0
            ? String(totalPoints)
            : "10",
        status: "draft",
        shared: false,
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
          questionCount,
          partCounts: {
            mcq: parts.mcq.length,
            tf: parts.tf.length,
            short: parts.short.length,
            essay: parts.essay.length,
          },
        },
      },
      { status: 201 }
    );
  } catch (e) {
    return errorResponse(
      e instanceof Error ? e.message : "Không nhập được đề từ file JSON.",
      500
    );
  }
}
