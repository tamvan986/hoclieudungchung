// Cấu trúc đề thi: 4 phần cố định theo cấu trúc Bộ GD&ĐT, lưu trong cột parts JSONB.
// KHÔNG thay đổi hình dạng các type này khi chưa thống nhất với cả nhóm:
// lib/scoring.ts, trang tạo đề, trang làm bài và trang kết quả đều dùng chung.

export interface McqQuestion {
  id: string;
  question: string;
  /** Đúng 4 đáp án, đáp án đúng là options[answer]. */
  options: [string, string, string, string];
  answer: number;
  /** Điểm khi trả lời đúng. Mặc định 0.25. */
  points: number;
  explanation?: string;
}

export interface TfStatement {
  text: string;
  answer: boolean;
}

export interface TfQuestion {
  id: string;
  question: string;
  /** Đúng 4 ý. Mỗi ý đúng được 0.25đ (pointsPerStatement). */
  statements: TfStatement[];
  pointsPerStatement: number;
  explanation?: string;
}

export interface ShortQuestion {
  id: string;
  question: string;
  /** Đáp số đúng (dạng số hoặc chuỗi sau chuẩn hoá). */
  answer: string;
  points: number;
  explanation?: string;
}

export interface EssayQuestion {
  id: string;
  question: string;
  /** Hướng dẫn chấm / rubric cho AI và giáo viên. */
  rubric?: string;
  explanation?: string;
  /** Điểm tối đa của câu. Mặc định 1. */
  points: number;
}

export interface ExamParts {
  mcq: McqQuestion[];
  tf: TfQuestion[];
  short: ShortQuestion[];
  essay: EssayQuestion[];
}

export function emptyParts(): ExamParts {
  return { mcq: [], tf: [], short: [], essay: [] };
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

/** Điểm tối đa thô (chưa quy về thang 10) của toàn bộ đề. */
export function rawTotalPoints(parts: ExamParts): number {
  let total = 0;
  for (const q of parts.mcq) total += q.points || 0;
  for (const q of parts.tf)
    total += (q.pointsPerStatement || 0.25) * q.statements.length;
  for (const q of parts.short) total += q.points || 0;
  for (const q of parts.essay) total += q.points || 0;
  return total;
}

/** Đáp án học sinh nộp, lưu trong submissions.answers JSONB. */
export interface StudentAnswers {
  /** Câu trắc nghiệm: id câu -> chỉ số đáp án đã chọn. */
  mcq?: Record<string, number>;
  /** Câu Đúng/Sai: id câu -> mảng 4 giá trị true/false/null. */
  tf?: Record<string, (boolean | null)[]>;
  /** Trả lời ngắn: id câu -> chuỗi đáp số. */
  short?: Record<string, string>;
  /** Tự luận: id câu -> bài làm (text). Ảnh bài viết tay lưu dạng URL nếu có. */
  essay?: Record<string, string>;
  essayImages?: Record<string, string>;
}

/** Điểm tự luận từng câu (chấm tay hoặc chấm AI), lưu trong submissions.essay_scores JSONB. */
export type EssayScores = Record<string, number>;

export const SUBJECTS = [
  "Toán",
  "Hóa",
  "Lý",
  "Sinh",
  "Văn",
  "Anh",
  "Sử",
  "Địa",
  "GDCD",
  "Tin",
  "Khác",
] as const;

export const GRADES = ["10", "11", "12", "Khác"] as const;

export const PART_TITLES = [
  "Phần I — Trắc nghiệm nhiều lựa chọn",
  "Phần II — Đúng/Sai",
  "Phần III — Trả lời ngắn",
  "Phần IV — Tự luận",
] as const;

/**
 * Làm sạch nhãn trùng lặp do AI tự chèn vào nội dung (giao diện và file
 * Word đều tự thêm nhãn "Câu N." / "A." / "a)" nên nội dung không được
 * chứa sẵn các nhãn đó — lỗi thực tế: đáp án hiện "A. B. x = 3").
 * Chỉ bỏ nhãn ở đầu chuỗi khi đúng mẫu nhãn ngắn; không đụng nội dung
 * thật (vd đáp án bắt đầu bằng "A là điểm..." không bị cắt vì sau chữ A
 * không có dấu ./)/:).
 */
export function stripOptionLabel(text: string): string {
  if (typeof text !== "string") return text;
  let out = text;
  // "A. ", "B) ", "C: ", "D - " ở đầu (chữ hoa/thường A–D). Lặp tối đa
  // 3 lần để gỡ cả nhãn chồng nhãn ("A. B. x = 3" trong đề đã lưu).
  for (let i = 0; i < 3; i++) {
    const m = /^\s*[A-Da-d]\s*[.):\-]\s+/.exec(out);
    if (!m) break;
    const rest = out.slice(m[0].length);
    // Chỉ cắt khi phần còn lại vẫn có nội dung.
    if (!rest.trim()) break;
    out = rest;
  }
  return out;
}

/** Bỏ tiền tố "Câu 9." / "Câu 9:" / "Question 9." ở đầu câu hỏi. */
export function stripQuestionPrefix(text: string): string {
  if (typeof text !== "string") return text;
  const m = /^\s*(?:Câu|Cau|Question)\s+\d+\s*[.:)]\s*/i.exec(text);
  if (!m) return text;
  const rest = text.slice(m[0].length);
  return rest.trim() ? rest : text;
}

/** Bỏ nhãn ý "a) " / "b. " ở đầu ý Đúng/Sai (giao diện tự thêm a) b) c) d)). */
export function stripStatementLabel(text: string): string {
  if (typeof text !== "string") return text;
  const m = /^\s*[a-dA-D]\s*[.)]\s+/.exec(text);
  if (!m) return text;
  const rest = text.slice(m[0].length);
  return rest.trim() ? rest : text;
}
