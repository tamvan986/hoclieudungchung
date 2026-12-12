import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  errorResponse,
  isErrorResponse,
  requireTeacher,
} from "@/lib/api-helpers";
import { ECO_COOKIE } from "@/lib/eco-mode";
import { isEcoMode } from "@/lib/eco-mode-server";

export const dynamic = "force-dynamic";

/** GET — trạng thái Chế độ tiết kiệm hiện tại (chỉ quản trị viên). */
export async function GET() {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  if (session.role !== "admin")
    return errorResponse("Chỉ quản trị viên xem được chế độ tiết kiệm.", 403);
  return NextResponse.json({ eco: await isEcoMode() });
}

/**
 * POST { eco: boolean } — bật/tắt Chế độ tiết kiệm (chỉ quản trị viên).
 * Lưu bằng cookie eco_mode trên trình duyệt của quản trị viên; người
 * chưa có cookie luôn ở chế độ tiết kiệm (mặc định bật).
 */
export async function POST(req: Request) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  if (session.role !== "admin")
    return errorResponse("Chỉ quản trị viên đổi được chế độ tiết kiệm.", 403);
  const body = await req.json().catch(() => ({}));
  if (typeof body?.eco !== "boolean")
    return errorResponse("Thiếu trạng thái chế độ tiết kiệm.", 400);
  const store = await cookies();
  store.set(ECO_COOKIE, body.eco ? "1" : "0", {
    // Không httpOnly: giao diện phía trình duyệt cần đọc cookie này để
    // ẩn/hiện phần nặng khớp với phía máy chủ. Đây chỉ là tùy chọn
    // hiển thị, không chứa thông tin nhạy cảm.
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    maxAge: 365 * 24 * 3600,
  });
  return NextResponse.json({ eco: body.eco });
}
