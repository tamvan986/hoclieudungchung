// Hằng số dùng chung cho hai đường tải học liệu lên Vercel Blob:
// tải thẳng từ trình duyệt (client token) và tải dự phòng qua máy chủ.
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
  "Chưa cấu hình kho lưu trữ file (BLOB_READ_WRITE_TOKEN). Thầy vào Vercel → Storage → Create Database → Blob để tạo, biến môi trường sẽ tự được thêm, rồi Redeploy.";

// Đường dự phòng qua máy chủ bị giới hạn bởi trần request 4,5 MB của Vercel.
export const SERVER_UPLOAD_MAX_BYTES = 4 * 1024 * 1024;
