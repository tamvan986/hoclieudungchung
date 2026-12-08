import { NextResponse } from "next/server";
import { and, desc, eq, ne } from "drizzle-orm";
import { exams, teachers } from "@/lib/db/schema";
import {
  emptyParts,
  normalizeTfScoring,
  rawTotalPoints,
  type ExamParts,
} from "@/lib/exam-types";
import {
  errorResponse,
  isErrorResponse,
  requireDb,
  requireTeacher,
} from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

function countQuestions(parts: ExamParts): number {
  return (
    parts.mcq.length + parts.tf.length + parts.short.length + parts.essay.length
  );
}

function normalizeParts(input: unknown): ExamParts {
  const p = (input ?? {}) as Partial<ExamParts>;
  const tfScoring = normalizeTfScoring(p.tfScoring);
  return {
    mcq: Array.isArray(p.mcq) ? p.mcq : [],
    tf: Array.isArray(p.tf) ? p.tf : [],
    short: Array.isArray(p.short) ? p.short : [],
    essay: Array.isArray(p.essay) ? p.essay : [],
    ...(tfScoring ? { tfScoring } : {}),
  };
}

/**
 * GET — danh sách đề của giáo viên.
 * Lọc theo query: ?q= (tìm trong tiêu đề) &subject= &grade= &status=draft|published
 */
export async function GET(req: Request) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  const sp = new URL(req.url).searchParams;
  const q = (sp.get("q") ?? "").trim().toLowerCase();
  const subject = sp.get("subject") ?? "";
  const grade = sp.get("grade") ?? "";
  const status = sp.get("status") ?? "";
  // ?scope=shared -> "Đề dùng chung": đề đồng nghiệp đã chia sẻ (không gồm đề của mình).
  const scope = sp.get("scope");
  try {
    const rows =
      scope === "shared"
        ? await db
            .select()
            .from(exams)
            .where(and(eq(exams.shared, true), ne(exams.teacherId, session.id)))
            .orderBy(desc(exams.updatedAt))
        : await db
            .select()
            .from(exams)
            .where(eq(exams.teacherId, session.id))
            .orderBy(desc(exams.updatedAt));
    const teacherRows = await db
      .select({ id: teachers.id, name: teachers.name })
      .from(teachers);
    const nameById = new Map(teacherRows.map((t) => [t.id, t.name]));
    const filtered = rows.filter((e) => {
      if (q && !e.title.toLowerCase().includes(q)) return false;
      if (subject && e.subject !== subject) return false;
      if (grade && e.grade !== grade) return false;
      if (status && e.status !== status) return false;
      return true;
    });
    return NextResponse.json({
      exams: filtered.map((e) => {
        const parts = (e.parts ?? emptyParts()) as ExamParts;
        return {
          id: e.id,
          title: e.title,
          subject: e.subject,
          grade: e.grade,
          durationMinutes: e.durationMinutes,
          totalPoints: Number(e.totalPoints),
          status: e.status,
          shared: e.shared,
          isMine: e.teacherId === session.id,
          ownerName: nameById.get(e.teacherId) ?? "Giáo viên",
          questionCount: countQuestions(parts),
          partCounts: {
            mcq: parts.mcq.length,
            tf: parts.tf.length,
            short: parts.short.length,
            essay: parts.essay.length,
          },
          rawTotalPoints: rawTotalPoints(parts),
          parts,
          createdAt: e.createdAt,
          updatedAt: e.updatedAt,
        };
      }),
    });
  } catch (e) {
    return errorResponse(
      e instanceof Error ? e.message : "Không tải được kho đề thi.",
      500
    );
  }
}

/** POST — tạo đề mới { title, subject, grade, durationMinutes, totalPoints, status, parts }. */
export async function POST(req: Request) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  try {
    const body = await req.json().catch(() => ({}));
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    if (!title) return errorResponse("Vui lòng nhập tên đề thi.", 400);
    const subject =
      typeof body?.subject === "string" && body.subject.trim()
        ? body.subject.trim()
        : "Toán";
    const grade =
      typeof body?.grade === "string" && body.grade.trim()
        ? body.grade.trim()
        : "12";
    const durationMinutes = Number(body?.durationMinutes);
    const totalPoints = Number(body?.totalPoints);
    const status = body?.status === "published" ? "published" : "draft";
    const parts = normalizeParts(body?.parts);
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
        status,
        shared: body?.shared === true,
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
          shared: e.shared,
          isMine: true,
          questionCount: countQuestions(parts),
          parts,
          createdAt: e.createdAt,
          updatedAt: e.updatedAt,
        },
      },
      { status: 201 }
    );
  } catch (e) {
    return errorResponse(
      e instanceof Error ? e.message : "Không tạo được đề thi.",
      500
    );
  }
}
