// POST /api/materials/upload — cấp token cho trình duyệt tải file thẳng lên
// Vercel Blob (client upload), tránh giới hạn 4,5 MB của request qua server.
// Chỉ giáo viên đã đăng nhập mới được cấp token.
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  BLOB_NOT_CONFIGURED_MESSAGE,
  MATERIAL_ALLOWED_TYPES,
} from "@/lib/material-upload";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// GET — kiểm tra nhanh cấu hình kho Blob để giao diện hiện đúng nguyên
// nhân khi tải thẳng thất bại (thư viện client chỉ báo lỗi chung chung).
export async function GET() {
  const configured = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
  const session = await getSession();
  return NextResponse.json({
    ok: configured && Boolean(session),
    configured,
    loggedIn: Boolean(session),
    error: !configured
      ? BLOB_NOT_CONFIGURED_MESSAGE
      : !session
        ? "Chưa đăng nhập. Vui lòng đăng nhập lại."
        : undefined,
  });
}

export async function POST(req: Request) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json(
      { error: BLOB_NOT_CONFIGURED_MESSAGE },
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
        allowedContentTypes: MATERIAL_ALLOWED_TYPES,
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
