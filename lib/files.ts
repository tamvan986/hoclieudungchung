// Trích xuất nội dung file đề thi: PDF / DOCX / TXT / CSV / MD -> text,
// ảnh (JPG/PNG/WebP/BMP) -> base64 để gửi kèm cho Gemini.
// pdf-parse không kèm type (xem lib/pdf-parse.d.ts), và file index.js của
// nó chạy code test khi được load làm module chính (lỗi trong Next.js),
// nên import thẳng core lib "pdf-parse/lib/pdf-parse.js" thay vì "pdf-parse".

import mammoth from "mammoth";
import pdfParse from "pdf-parse/lib/pdf-parse.js";

export type ExtractedFileContent =
  | { kind: "text"; text: string }
  | { kind: "image"; mimeType: string; base64: string };

const IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "webp", "bmp"]);
const TEXT_EXTS = new Set(["txt", "csv", "md"]);

export function getFileExt(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : "";
}

/**
 * Đọc file thành text (PDF/DOCX/TXT/CSV/MD) hoặc base64 (ảnh).
 * Loại file khác ném Error với thông báo rõ ràng.
 */
export async function extractFileContent(
  file: File
): Promise<ExtractedFileContent> {
  const ext = getFileExt(file.name);
  const buffer = Buffer.from(await file.arrayBuffer());

  if (IMAGE_EXTS.has(ext)) {
    const mimeType =
      file.type || `image/${ext === "jpg" ? "jpeg" : ext}`;
    return { kind: "image", mimeType, base64: buffer.toString("base64") };
  }

  if (ext === "pdf") {
    const data = (await pdfParse(buffer)) as { text?: string };
    return { kind: "text", text: (data.text ?? "").trim() };
  }

  if (ext === "docx") {
    // Đọc cục bộ bằng bộ đọc MathType/OMML (lib/docx-math.ts) để công
    // thức MathType thành LaTeX $...$; lỗi/rỗng thì dự phòng mammoth.
    try {
      const { extractDocxWithMath } = await import("./docx-math");
      const result = await extractDocxWithMath(buffer);
      if (result.text.trim()) return { kind: "text", text: result.text.trim() };
    } catch { /* dự phòng bên dưới */ }
    const result = await mammoth.extractRawText({ buffer });
    return { kind: "text", text: result.value.trim() };
  }

  if (TEXT_EXTS.has(ext)) {
    return { kind: "text", text: buffer.toString("utf8") };
  }

  throw new Error(
    `Định dạng file .${ext || "?"} chưa được hỗ trợ. Hỗ trợ: PDF, DOCX, TXT, CSV, MD và ảnh (JPG, PNG, WebP, BMP).`
  );
}
