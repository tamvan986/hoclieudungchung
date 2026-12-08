import { desc, eq } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/lib/db";
import { materials, teachers } from "@/lib/db/schema";
import MaterialsPublic, {
  type PublicMaterial,
} from "@/components/MaterialsPublic";

export const dynamic = "force-dynamic";

async function getPublicMaterials(): Promise<PublicMaterial[]> {
  if (!isDbConfigured()) return [];
  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(materials)
      .where(eq(materials.visibility, "public"))
      .orderBy(desc(materials.createdAt));
    const teacherRows = await db.select().from(teachers);
    const nameById = new Map(teacherRows.map((t) => [t.id, t.name]));
    return rows.map((m) => ({
      id: m.id,
      title: m.title,
      description: m.description,
      grade: m.grade,
      topic: m.topic,
      fileName: m.fileName,
      fileSize: m.fileSize,
      blobUrl: m.blobUrl,
      teacherName: nameById.get(m.teacherId) ?? "Giáo viên",
      createdAt: m.createdAt.toISOString(),
    }));
  } catch {
    // Bảng materials chưa được tạo (chưa chạy SQL nâng cấp): hiện kho trống.
    return [];
  }
}

export default async function HocLieuPage() {
  const items = await getPublicMaterials();
  return <MaterialsPublic items={items} />;
}
