import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { classes, students } from "@/lib/db/schema";
import {
  errorResponse,
  isErrorResponse,
  randomCode,
  requireDb,
  requireTeacher,
} from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

/** GET — danh sách lớp của giáo viên, kèm số học sinh mỗi lớp. */
export async function GET() {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  try {
    const rows = await db
      .select()
      .from(classes)
      .where(eq(classes.teacherId, session.id))
      .orderBy(desc(classes.createdAt));
    const counts = await db.select().from(students);
    const countByClass = new Map<number, number>();
    for (const s of counts) {
      countByClass.set(s.classId, (countByClass.get(s.classId) ?? 0) + 1);
    }
    return NextResponse.json({
      classes: rows.map((c) => ({
        id: c.id,
        name: c.name,
        accessCode: c.accessCode,
        studentCount: countByClass.get(c.id) ?? 0,
        createdAt: c.createdAt,
      })),
    });
  } catch (e) {
    return errorResponse(
      e instanceof Error ? e.message : "Không tải được danh sách lớp.",
      500
    );
  }
}

/** POST { name, accessCode? } — tạo lớp mới. */
export async function POST(req: Request) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  try {
    const body = await req.json().catch(() => ({}));
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name) return errorResponse("Vui lòng nhập tên lớp.", 400);
    let accessCode =
      typeof body?.accessCode === "string"
        ? body.accessCode.trim().toUpperCase()
        : "";
    if (!accessCode) accessCode = randomCode(6);
    if (accessCode.length < 3 || accessCode.length > 64) {
      return errorResponse("Mã truy cập lớp phải từ 3 đến 64 ký tự.", 400);
    }
    // Kiểm tra trùng mã (trong toàn hệ thống vì mã dùng để học sinh tìm lớp).
    const dup = await db
      .select({ id: classes.id })
      .from(classes)
      .where(eq(classes.accessCode, accessCode))
      .limit(1);
    if (dup.length > 0) {
      return errorResponse(
        `Mã truy cập "${accessCode}" đã được dùng. Vui lòng chọn mã khác.`,
        409
      );
    }
    const inserted = await db
      .insert(classes)
      .values({ teacherId: session.id, name, accessCode })
      .returning();
    const c = inserted[0];
    return NextResponse.json(
      {
        class: {
          id: c.id,
          name: c.name,
          accessCode: c.accessCode,
          studentCount: 0,
          createdAt: c.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (e) {
    return errorResponse(
      e instanceof Error ? e.message : "Không tạo được lớp.",
      500
    );
  }
}
