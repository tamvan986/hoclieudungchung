// POST /api/push/subscribe { subscription, pin?, studentId? }
// Học sinh: kèm PIN lớp + studentId. Giáo viên: đã đăng nhập thì gắn teacherId.
// DELETE { endpoint } — hủy đăng ký.
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { getDb, isDbConfigured } from "@/lib/db";
import { pushSubscriptions, students } from "@/lib/db/schema";
import { findClassByPin } from "@/lib/room-access";

export const dynamic = "force-dynamic";
const err = (m: string, s: number) => NextResponse.json({ error: m }, { status: s });

export async function POST(req: NextRequest) {
  if (!isDbConfigured()) return err("Chưa cấu hình cơ sở dữ liệu.", 503);
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY)
    return err("Trang chưa bật thông báo đẩy (thiếu khóa VAPID).", 503);
  const body = await req.json().catch(() => ({}));
  const sub = body?.subscription;
  const endpoint = typeof sub?.endpoint === "string" ? sub.endpoint : "";
  const p256dh = typeof sub?.keys?.p256dh === "string" ? sub.keys.p256dh : "";
  const auth = typeof sub?.keys?.auth === "string" ? sub.keys.auth : "";
  if (!endpoint || !p256dh || !auth) return err("Đăng ký thông báo chưa hợp lệ.", 400);

  const db = getDb();
  let studentId: number | null = null;
  let classId: number | null = null;
  let teacherId: number | null = null;

  const session = await getSession().catch(() => null);
  if (session) teacherId = session.id;

  const pin = typeof body?.pin === "string" ? body.pin.trim() : "";
  if (pin) {
    const cls = await findClassByPin(db, pin).catch(() => null);
    if (!cls) return err("Mã PIN chưa đúng.", 401);
    classId = cls.id;
    const sid = Number(body?.studentId) || 0;
    if (sid) {
      const st = (await db.select().from(students).where(eq(students.id, sid)).limit(1))[0];
      if (st && st.classId === cls.id) studentId = st.id;
    }
  }
  if (!teacherId && !classId) return err("Em nhập mã PIN vào lớp trước nhé.", 401);

  try {
    await db
      .insert(pushSubscriptions)
      .values({ endpoint, p256dh, auth, studentId, classId, teacherId })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: { p256dh, auth, studentId, classId, teacherId },
      });
  } catch {
    return err("Chưa dùng được thông báo. Giáo viên chạy file chay-trong-neon-thong-bao-day.sql trong Neon trước nhé.", 503);
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  if (!isDbConfigured()) return err("Chưa cấu hình cơ sở dữ liệu.", 503);
  const body = await req.json().catch(() => ({}));
  const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
  if (!endpoint) return err("Thiếu endpoint.", 400);
  const db = getDb();
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint)).catch(() => undefined);
  return NextResponse.json({ ok: true });
}
