import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { classes, students } from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import {
  errorResponse,
  isErrorResponse,
  requireDb,
  requireTeacher,
} from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

async function ownClass(db: Db, teacherId: number, id: number) {
  const rows = await db
    .select()
    .from(classes)
    .where(and(eq(classes.id, id), eq(classes.teacherId, teacherId)))
    .limit(1);
  return rows[0] ?? null;
}

/** GET — chi tiết lớp + danh sách học sinh. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return errorResponse("Mã lớp không hợp lệ.", 400);
  try {
    const cls = await ownClass(db, session.id, id);
    if (!cls) return errorResponse("Không tìm thấy lớp hoặc không phải lớp của bạn.", 404);
    const list = await db
      .select()
      .from(students)
      .where(eq(students.classId, id))
      .orderBy(asc(students.id));
    return NextResponse.json({
      class: {
        id: cls.id,
        name: cls.name,
        accessCode: cls.accessCode,
        createdAt: cls.createdAt,
      },
      students: list.map((s) => ({ id: s.id, name: s.name })),
    });
  } catch (e) {
    return errorResponse(
      e instanceof Error ? e.message : "Không tải được lớp.",
      500
    );
  }
}

/** DELETE — xóa lớp (chỉ lớp của mình). Học sinh trong lớp bị xóa theo (cascade). */
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return errorResponse("Mã lớp không hợp lệ.", 400);
  try {
    const cls = await ownClass(db, session.id, id);
    if (!cls) return errorResponse("Không tìm thấy lớp hoặc không phải lớp của bạn.", 404);
    await db.delete(classes).where(eq(classes.id, id));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(
      e instanceof Error ? e.message : "Không xóa được lớp.",
      500
    );
  }
}
