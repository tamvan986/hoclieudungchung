// Hằng số dùng chung cho hai đường tải học liệu lên Vercel Blob:
// tải thẳng từ trình duyệt (presigned URL) và tải dự phòng qua máy chủ.
export const MATERIAL_ALLOWED_TYPES = [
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

export const BLOB_NOT_CONFIGURED_MESSAGE =
  "Chưa cấu hình kho lưu trữ file. Thầy vào Vercel → Storage, tạo kho Blob rồi kết nối (Connect) kho với project hoclieudungchung, sau đó Redeploy. Kho kết nối kiểu OIDC (có BLOB_STORE_ID) hoặc có BLOB_READ_WRITE_TOKEN đều dùng được.";

// Kho Blob coi như đã cấu hình khi có một trong hai cách xác thực:
// - OIDC: kho được kết nối với project, Vercel cấp BLOB_STORE_ID và
//   token OIDC ngắn hạn cho mỗi request (không có read-write token).
// - Token tĩnh BLOB_READ_WRITE_TOKEN (cách cũ).
export type BlobAuthMode = "oidc" | "token" | "none";

export function blobAuthMode(): BlobAuthMode {
  if (process.env.BLOB_STORE_ID) return "oidc";
  if (process.env.BLOB_READ_WRITE_TOKEN) return "token";
  return "none";
}

export function blobConfigured(): boolean {
  return blobAuthMode() !== "none";
}

// Đường dự phòng qua máy chủ bị giới hạn bởi trần request 4,5 MB của Vercel.
export const SERVER_UPLOAD_MAX_BYTES = 4 * 1024 * 1024;

export const MATERIAL_MAX_BYTES = 50 * 1024 * 1024;
