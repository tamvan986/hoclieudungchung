// Gửi thông báo đẩy Web Push tới học sinh đã cài app và bấm "Bật thông báo".
// Thiếu biến môi trường VAPID thì tự tắt êm, không lỗi trang.
import webpush from "web-push";
import { eq, inArray } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/lib/db";
import { pushSubscriptions } from "@/lib/db/schema";

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
}

function configured(): boolean {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:giaovien@example.com",
    pub,
    priv
  );
  return true;
}

async function sendTo(
  rows: { id: number; endpoint: string; p256dh: string; auth: string }[],
  payload: PushPayload
) {
  if (!rows.length || !configured()) return;
  const db = getDb();
  const data = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || "/thi",
  });
  await Promise.allSettled(
    rows.map(async (r) => {
      try {
        await webpush.sendNotification(
          { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } },
          data
        );
      } catch (e: unknown) {
        const status = (e as { statusCode?: number })?.statusCode;
        if (status === 404 || status === 410) {
          await db
            .delete(pushSubscriptions)
            .where(eq(pushSubscriptions.id, r.id))
            .catch(() => undefined);
        }
      }
    })
  );
}

/** Báo cho mọi học sinh của các lớp (khi giao đề). Không chặn luồng chính. */
export async function pushToClasses(classIds: number[], payload: PushPayload) {
  try {
    if (!isDbConfigured() || !classIds.length || !configured()) return;
    const db = getDb();
    const rows = await db
      .select()
      .from(pushSubscriptions)
      .where(inArray(pushSubscriptions.classId, classIds));
    await sendTo(rows, payload);
  } catch {
    // Bảng chưa tạo / lỗi mạng: bỏ qua, không làm hỏng việc giao đề.
  }
}

/** Báo cho một học sinh, hoặc cả lớp nếu studentId trống (khi gửi nhận xét). */
export async function pushToStudentOrClass(
  studentId: number | null,
  classId: number,
  payload: PushPayload
) {
  try {
    if (!isDbConfigured() || !configured()) return;
    const db = getDb();
    const rows = studentId
      ? await db
          .select()
          .from(pushSubscriptions)
          .where(eq(pushSubscriptions.studentId, studentId))
      : await db
          .select()
          .from(pushSubscriptions)
          .where(eq(pushSubscriptions.classId, classId));
    await sendTo(rows, payload);
  } catch {
    // Bỏ qua êm.
  }
}
