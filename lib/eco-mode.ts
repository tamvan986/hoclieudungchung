// Chế độ tiết kiệm (eco mode): ẩn/chặn các tính năng nặng trước báo cáo
// để giảm truyền dữ liệu Neon. BẬT mặc định; quản trị viên tắt trong
// Quản lý → Dung lượng hệ thống. Trạng thái lưu bằng cookie eco_mode
// (1 = bật, 0 = tắt) nên không cần sửa cơ sở dữ liệu. Người chưa có
// cookie (giáo viên/học sinh khác) luôn ở chế độ tiết kiệm.

export const ECO_COOKIE = "eco_mode";

export const ECO_BLOCKED_MESSAGE =
  "Chế độ tiết kiệm đang bật nên tính năng này tạm ẩn để giảm dung lượng. Quản trị viên tắt trong Quản lý → Dung lượng hệ thống khi cần dùng lại.";

/** Chỉ cookie eco_mode=0 mới tắt; thiếu cookie = bật (mặc định). */
export function ecoModeFromCookieValue(value: string | undefined | null): boolean {
  return value !== "0";
}

/** Đọc trạng thái từ document.cookie (phía trình duyệt). */
export function ecoModeFromDocument(): boolean {
  if (typeof document === "undefined") return true;
  const match = document.cookie
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(`${ECO_COOKIE}=`));
  return ecoModeFromCookieValue(match?.slice(ECO_COOKIE.length + 1));
}
