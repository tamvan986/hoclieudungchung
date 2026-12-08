// POST /api/materials/upload — cấp token cho trình duyệt tải file thẳng lên
// Vercel Blob (client upload), tránh giới hạn 4,5 MB của request qua server.
// Chỉ giáo viên đã đăng nhập mới được cấp token.
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ALLOWED_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "text/plain",
  "application/zip",
];

export async function POST(req: Request) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json(
      {
        error:
          "Chưa cấu hình kho lưu trữ file (BLOB_READ_WRITE_TOKEN). Thầy vào Vercel → Storage → Create Database → Blob để tạo, biến môi trường sẽ tự được thêm, rồi Redeploy.",
      },
      { status: 503 }
    );
  }
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "Chưa đăng nhập. Vui lòng đăng nhập lại." },
      { status: 401 }
    );
  }
  const body = (await req.json().catch(() => null)) as HandleUploadBody | null;
  if (!body) {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }
  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async () => ({
        allowedContentTypes: ALLOWED_TYPES,
        maximumSizeInBytes: 50 * 1024 * 1024,
        addRandomSuffix: true,
        tokenPayload: JSON.stringify({ teacherId: session.id }),
      }),
      onUploadCompleted: async () => {
        // Bản ghi học liệu được tạo ở POST /api/materials sau khi tải xong.
      },
    });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Không cấp được quyền tải file." },
      { status: 400 }
    );
  }
}
