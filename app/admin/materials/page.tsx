import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { isEcoMode } from "@/lib/eco-mode-server";
import MaterialsManager from "@/components/MaterialsManager";

export const dynamic = "force-dynamic";

export default async function MaterialsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (await isEcoMode()) {
    return (
      <div className="card">
        <h1>Học liệu của tôi</h1>
        <p>
          🌿 Chế độ tiết kiệm đang bật nên kho học liệu tạm ẩn để giảm dung
          lượng. Dữ liệu học liệu vẫn còn nguyên; quản trị viên tắt chế độ
          tiết kiệm trong Quản lý → Dung lượng hệ thống khi cần dùng lại.
        </p>
      </div>
    );
  }
  return <MaterialsManager />;
}
