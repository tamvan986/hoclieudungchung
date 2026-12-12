"use client";

import { useEffect, useState } from "react";
import { ecoModeFromDocument } from "@/lib/eco-mode";

/**
 * Trạng thái Chế độ tiết kiệm phía trình duyệt.
 * Mặc định bật (true) ngay từ lần render đầu để phần nặng không lóe lên;
 * sau đó đọc cookie eco_mode để khớp với phía máy chủ.
 */
export function useEcoMode(): boolean {
  const [eco, setEco] = useState(true);
  useEffect(() => {
    setEco(ecoModeFromDocument());
  }, []);
  return eco;
}
