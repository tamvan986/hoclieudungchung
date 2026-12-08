// POST /api/ai/extract — nhận file đề thi (PDF/DOCX/TXT/CSV/MD/ảnh),
// dùng Gemini bóc tách thành ExamParts. Giới hạn file 100MB.
// Thiếu Gemini API Key -> 503; lỗi Gemini -> 502.
import { NextResponse } from "next/server";
import { getSession } from "../../../../lib/auth";
import { extractFileContent } from "../../../../lib/files";
import {
  callGemini,
  extractJson,
  getGeminiKeyForTeacher,
  normalizeExamParts,
} from "../../../../lib/gemini";
import { PROMPT_EXTRACT } from "../../../../lib/ai-prompts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100MB
const MAX_TEXT_CHARS = 150_000;

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "Chưa đăng nhập. Vui lòng đăng nhập lại." },
      { status: 401 }
    );
  }

  const form = await req.formData().catch(() => null);
  if (!form) {
    return NextResponse.json(
      { error: "Dữ liệu gửi lên không hợp lệ." },
      { status: 400 }
    );
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json(
      { error: "Chưa chọn file hoặc file rỗng." },
      { status: 400 }
    );
  }
  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json(
      { error: "File vượt quá giới hạn 100MB." },
      { status: 413 }
    );
  }

  const apiKey = await getGeminiKeyForTeacher(session.id);
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "Chưa cấu hình Gemini API Key. Vào Cài đặt để nhập key hoặc khai báo biến môi trường GEMINI_API_KEY.",
      },
      { status: 503 }
    );
  }

  let content;
  try {
    content = await extractFileContent(file);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Không đọc được nội dung file.",
      },
      { status: 400 }
    );
  }

  let prompt = PROMPT_EXTRACT;
  let images: { mimeType: string; base64: string }[] | undefined;
  if (content.kind === "image") {
    images = [{ mimeType: content.mimeType, base64: content.base64 }];
    prompt +=
      "\n\nĐề thi nằm trong ảnh đính kèm. Hãy đọc kỹ toàn bộ ảnh và bóc tách.";
  } else {
    const text =
      content.text.length > MAX_TEXT_CHARS
        ? content.text.slice(0, MAX_TEXT_CHARS)
        : content.text;
    if (!text.trim()) {
      return NextResponse.json(
        {
          error:
            "Không trích xuất được chữ từ file này. Thử dùng file PDF/ảnh rõ hơn.",
        },
        { status: 400 }
      );
    }
    prompt += `\n\n---\nNỘI DUNG ĐỀ THI:\n${text}`;
  }

  let rawText: string;
  try {
    rawText = await callGemini({ apiKey, prompt, images, jsonMode: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi khi gọi Gemini." },
      { status: 502 }
    );
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = extractJson<Record<string, unknown>>(rawText);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "AI trả về không phải JSON hợp lệ",
      },
      { status: 502 }
    );
  }

  const parts = normalizeExamParts(parsed);
  const title =
    typeof parsed.title === "string" && parsed.title.trim()
      ? parsed.title.trim()
      : undefined;
  const subject =
    typeof parsed.subject === "string" && parsed.subject.trim()
      ? parsed.subject.trim()
      : undefined;
  const grade =
    typeof parsed.grade === "string" && parsed.grade.trim()
      ? parsed.grade.trim()
      : undefined;

  return NextResponse.json({ title, subject, grade, parts });
}
