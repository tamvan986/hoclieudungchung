// POST /api/materials/upload — cấp presigned URL cho trình duyệt tải file
// thẳng lên Vercel Blob (uploadPresigned), tránh giới hạn 4,5 MB của
// request qua server. Đường presigned dùng được với cả kho kết nối OIDC
// (BLOB_STORE_ID, không có read-write token) lẫn token tĩnh, khác với
// handleUpload cũ bắt buộc BLOB_READ_WRITE_TOKEN.
// Chỉ giáo viên đã đăng nhập mới được cấp quyền tải.
import {
  handleUploadPresigned,
  type HandleUploadPresignedBody,
} from "@vercel/blob/client";
import { issueSignedToken } from "@vercel/blob";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  BLOB_NOT_CONFIGURED_MESSAGE,
  MATERIAL_ALLOWED_TYPES,
  MATERIAL_MAX_BYTES,
  blobAuthMode,
  blobConfigured,
} from "@/lib/material-upload";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// GET — kiểm tra nhanh cấu hình kho Blob để giao diện hiện đúng nguyên
// nhân khi tải thẳng thất bại (thư viện client chỉ báo lỗi chung chung).
export async function GET() {
  const mode = blobAuthMode();
  const configured = mode !== "none";
  const session = await getSession();
  return NextResponse.json({
    ok: configured && Boolean(session),
    configured,
    mode,
    // Presigned cần khóa công khai webhook do Vercel cấp khi kết nối kho.
    presignedReady: configured && Boolean(process.env.BLOB_WEBHOOK_PUBLIC_KEY),
    loggedIn: Boolean(session),
    error: !configured
      ? BLOB_NOT_CONFIGURED_MESSAGE
      : !session
        ? "Chưa đăng nhập. Vui lòng đăng nhập lại."
        : undefined,
  });
}

export async function POST(req: Request) {
  if (!blobConfigured()) {
    return NextResponse.json(
      { error: BLOB_NOT_CONFIGURED_MESSAGE },
      { status: 503 }
    );
  }
  const body = (await req
    .json()
    .catch(() => null)) as HandleUploadPresignedBody | null;
  if (!body || typeof body.type !== "string") {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }
  // Callback "upload-completed" do Vercel gọi, không có cookie đăng nhập;
  // handleUploadPresigned tự xác thực chữ ký webhook. Bản ghi học liệu
  // được tạo ở POST /api/materials nên callback chỉ cần xác thực rồi bỏ qua.
  const isCallback = body.type === "blob.upload-completed";
  const session = isCallback ? null : await getSession();
  if (!isCallback && !session) {
    return NextResponse.json(
      { error: "Chưa đăng nhập. Vui lòng đăng nhập lại." },
      { status: 401 }
    );
  }
  if (!process.env.BLOB_WEBHOOK_PUBLIC_KEY) {
    return NextResponse.json(
      {
        error:
          "Kho Blob chưa có khóa webhook (BLOB_WEBHOOK_PUBLIC_KEY) nên chưa tải thẳng file lớn được. Thầy vào Vercel → Storage, kết nối lại kho Blob với project hoclieudungchung rồi Redeploy; file từ 4 MB trở xuống vẫn tải qua đường dự phòng của máy chủ.",
      },
      { status: 503 }
    );
  }
  try {
    const result = await handleUploadPresigned({
      body,
      request: req,
      getSignedToken: async (pathname) => {
        const token = await issueSignedToken({
          pathname,
          operations: ["put"],
          allowedContentTypes: MATERIAL_ALLOWED_TYPES,
          maximumSizeInBytes: MATERIAL_MAX_BYTES,
          validUntil: Date.now() + 60 * 60 * 1000,
        });
        return {
          token,
          urlOptions: {
            allowedContentTypes: MATERIAL_ALLOWED_TYPES,
            maximumSizeInBytes: MATERIAL_MAX_BYTES,
            addRandomSuffix: true,
            tokenPayload: JSON.stringify({ teacherId: session?.id }),
          },
        };
      },
      // Không đặt onUploadCompleted: không cần callback, tránh phụ thuộc
      // URL callback; giao diện tự lưu bản ghi sau khi tải xong.
    });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Không cấp được quyền tải file." },
      { status: 400 }
    );
  }
}
