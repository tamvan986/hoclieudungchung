// Thống kê nội dung học sinh sai nhiều: tổng hợp tỉ lệ sai theo chương,
// mức độ, dạng câu và từng câu từ bài nộp thật. Hàm thuần để kiểm thử.
import type { ExamParts, StudentAnswers } from "./exam-types";
import { autoTagChapter, autoTagLevel, contentHash, type BankQuestionType } from "./question-bank";
import { shortAnswerCorrect } from "./scoring";

export interface AttemptData { parts: ExamParts; answers: StudentAnswers; className?: string; examTitle?: string; }
export interface TagMap { [hash: string]: { chapter: string; level: string } }
export interface Bucket { name: string; total: number; wrong: number; blank: number; wrongRate: number }
export interface QuestionStat { examTitle: string; part: string; num: number; chapter: string; level: string; text: string; total: number; wrong: number; blank: number; wrongRate: number }

function bucket(map: Map<string, Bucket>, name: string, wrong: boolean, blank: boolean) {
  const b = map.get(name) ?? { name, total: 0, wrong: 0, blank: 0, wrongRate: 0 };
  b.total++; if (wrong) b.wrong++; if (blank) b.blank++;
  b.wrongRate = b.total ? Math.round((b.wrong / b.total) * 1000) / 10 : 0;
  map.set(name, b);
}
const sorted = (m: Map<string, Bucket>) => [...m.values()].sort((a, b) => b.wrongRate - a.wrongRate || b.wrong - a.wrong);

export function aggregateAnalytics(attempts: AttemptData[], tags: TagMap = {}) {
  const byChapter = new Map<string, Bucket>(), byLevel = new Map<string, Bucket>(), byType = new Map<string, Bucket>();
  const qMap = new Map<string, QuestionStat>();
  let totalAnswers = 0, totalWrong = 0;
  const add = (type: BankQuestionType, typeLabel: string, content: never, text: string, wrong: boolean, blank: boolean, examTitle: string, num: number) => {
    const tag = tags[contentHash(type, content)] ?? { chapter: autoTagChapter(text), level: autoTagLevel(text, type) };
    bucket(byChapter, tag.chapter, wrong, blank); bucket(byLevel, tag.level, wrong, blank); bucket(byType, typeLabel, wrong, blank);
    totalAnswers++; if (wrong) totalWrong++;
    const key = `${examTitle}|${typeLabel}|${num}|${text.slice(0, 80)}`;
    const q = qMap.get(key) ?? { examTitle, part: typeLabel, num, chapter: tag.chapter, level: tag.level, text: text.slice(0, 220), total: 0, wrong: 0, blank: 0, wrongRate: 0 };
    q.total++; if (wrong) q.wrong++; if (blank) q.blank++; q.wrongRate = Math.round((q.wrong / q.total) * 1000) / 10;
    qMap.set(key, q);
  };
  for (const a of attempts) {
    const title = a.examTitle ?? "";
    a.parts.mcq.forEach((q, i) => { const g = a.answers.mcq?.[q.id]; add("mcq", "Trắc nghiệm", q as never, q.question, g !== q.answer, g === undefined, title, i + 1); });
    a.parts.tf.forEach((q, i) => { const g = a.answers.tf?.[q.id] ?? []; q.statements.forEach((s, j) => add("tf", "Đúng/Sai", q as never, `${q.question} ${s.text}`, g[j] !== s.answer, g[j] == null, title, i + 1)); });
    a.parts.short.forEach((q, i) => { const g = a.answers.short?.[q.id] ?? ""; add("short", "Trả lời ngắn", q as never, q.question, !shortAnswerCorrect(q.answer, g), !g.trim(), title, i + 1); });
  }
  const chapters = sorted(byChapter), levels = sorted(byLevel), types = sorted(byType);
  const questions = [...qMap.values()].sort((x, y) => y.wrongRate - x.wrongRate || y.wrong - x.wrong).slice(0, 30);
  const weak = chapters.filter(c => c.name !== "Chưa phân loại" && c.total >= 5 && c.wrongRate >= 40);
  const recommendations = weak.slice(0, 5).map(c => `Ôn lại ${c.name}: học sinh sai ${c.wrongRate}% (${c.wrong}/${c.total} lượt trả lời) — nên chữa bài tập mẫu và giao luyện tập chương này.`);
  if (!recommendations.length && chapters.length) recommendations.push("Chưa có chương nào sai từ 40% trở lên; tiếp tục theo dõi sau các đợt kiểm tra tiếp theo.");
  return { attempts: attempts.length, totalAnswers, totalWrong, overallWrongRate: totalAnswers ? Math.round(totalWrong / totalAnswers * 1000) / 10 : 0, chapters, levels, types, questions, recommendations };
}
