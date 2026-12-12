import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ECO_BLOCKED_MESSAGE, ECO_COOKIE, ecoModeFromCookieValue } from "./eco-mode";

/** Chế độ tiết kiệm có đang bật cho request hiện tại không (mặc định bật). */
export async function isEcoMode(): Promise<boolean> {
  const store = await cookies();
  return ecoModeFromCookieValue(store.get(ECO_COOKIE)?.value);
}

/**
 * Chặn tính năng nặng khi chế độ tiết kiệm đang bật.
 * Trả về response 403 nếu bị chặn, null nếu được phép chạy tiếp.
 */
export async function ecoGuard(): Promise<NextResponse | null> {
  if (await isEcoMode()) {
    return NextResponse.json({ error: ECO_BLOCKED_MESSAGE }, { status: 403 });
  }
  return null;
}
