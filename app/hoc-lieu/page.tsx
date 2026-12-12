import { desc, eq } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/lib/db";
import { materials, teachers } from "@/lib/db/schema";
import MaterialsPublic, {
  type PublicMaterial,
} from "@/components/MaterialsPublic";
import { isEcoMode } from "@/lib/eco-mode-server";

export const dynamic = "force-dynamic";

async function getPublicMaterials(): Promise<PublicMaterial[]> {
  if (!isDbConfigured()) return [];
  try {
    const db = getDb();
    const rows = await db
      .select({ m: materials, teacherName: teachers.name })
      .from(materials)
      .leftJoin(teachers, eq(teachers.id, materials.teacherId))
      .where(eq(materials.visibility, "public"))
      .orderBy(desc(materials.createdAt));
    return rows.map(({ m, teacherName }) => ({
      id: m.id,
      title: m.title,
      description: m.description,
      grade: m.grade,
      topic: m.topic,
      fileName: m.fileName,
      fileSize: m.fileSize,
      blobUrl: m.blobUrl,
      teacherName: teacherName ?? "Giáo viên",
      createdAt: m.createdAt.toISOString(),
    }));
  } catch {
    // Bảng materials chưa được tạo (chưa chạy SQL nâng cấp): hiện kho trống.
    return [];
  }
}

export default async function HocLieuPage() {
  if (await isEcoMode()) {
    return (
      <div className="card">
        <h1>Kho học liệu</h1>
        <p>
          🌿 Chế độ tiết kiệm đang bật nên kho học liệu tạm ẩn để giảm dung
          lượng. Học liệu vẫn còn nguyên và sẽ hiện lại khi quản trị viên
          tắt chế độ tiết kiệm.
        </p>
      </div>
    );
  }
  const items = await getPublicMaterials();
  return <MaterialsPublic items={items} />;
}
