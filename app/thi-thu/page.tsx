import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { getDb, isDbConfigured } from "@/lib/db";
import { exams, mockExams } from "@/lib/db/schema";
import { mockWindowState } from "@/lib/mock";

export const dynamic = "force-dynamic";

function fmtTime(d: Date | null): string {
  if (!d) return "—";
  return new Date(d).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface OpenMock {
  id: number;
  title: string;
  code: string;
  subject: string;
  grade: string;
  durationMinutes: number;
  closeAt: Date | null;
}

async function getOpenMocks(): Promise<OpenMock[]> {
  if (!isDbConfigured()) return [];
  try {
    const db = getDb();
    const now = new Date();
    const rows = await db
      .select()
      .from(mockExams)
      .where(eq(mockExams.isPublished, true))
      .orderBy(desc(mockExams.createdAt));
    const examRows = await db.select().from(exams);
    const examById = new Map(examRows.map((e) => [e.id, e]));
    return rows
      .filter((m) => mockWindowState(m.openAt, m.closeAt, now) === "open")
      .map((m) => ({
        id: m.id,
        title: m.title,
        code: m.code,
        subject: examById.get(m.examId)?.subject ?? "—",
        grade: examById.get(m.examId)?.grade ?? "",
        durationMinutes: m.durationMinutes,
        closeAt: m.closeAt,
      }));
  } catch {
    // Bảng mock_exams chưa được tạo (chưa chạy SQL nâng cấp).
    return [];
  }
}

export default async function ThiThuPage() {
  const mocks = await getOpenMocks();
  return (
    <div>
      <h1>Đề thi thử đang mở</h1>
      <p className="muted">
        Chọn đề, nhập họ tên và lớp để làm bài. Nộp xong xem điểm ngay.
      </p>
      <section className="card">
        {mocks.length === 0 ? (
          <p className="muted">Hiện chưa có đề thi thử nào đang mở.</p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Đề thi thử</th>
                <th>Môn</th>
                <th>Thời gian</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {mocks.map((m) => (
                <tr key={m.id}>
                  <td>
                    <strong>{m.title}</strong>
                    <br />
                    <span className="muted" style={{ fontSize: "0.85rem" }}>
                      Mã: {m.code} — {m.durationMinutes} phút
                    </span>
                  </td>
                  <td>
                    {m.subject}
                    {m.grade ? ` — Khối ${m.grade}` : ""}
                  </td>
                  <td>Đóng: {fmtTime(m.closeAt)}</td>
                  <td>
                    <Link
                      href={`/thi-thu/${m.code}`}
                      className="btn btn-sm btn-primary"
                    >
                      Vào thi thử
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
