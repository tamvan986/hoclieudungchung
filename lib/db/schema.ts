import {
  boolean,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import type { ExamParts, EssayScores, StudentAnswers } from "../exam-types";
import type { BankContent } from "../question-bank";

export const teachers = pgTable("teachers", {
  id: serial("id").primaryKey(),
  username: varchar("username", { length: 64 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: varchar("name", { length: 128 }).notNull(),
  role: varchar("role", { length: 16 }).notNull().default("teacher"),
  geminiApiKey: text("gemini_api_key"),
  isActive: boolean("is_active").notNull().default(true),
  /** Lượt dùng AI miễn phí còn lại (giáo viên tự đăng ký được 5 lượt). */
  trialUsesLeft: integer("trial_uses_left").notNull().default(5),
  /** true = đã được quản trị viên kích hoạt, dùng AI không giới hạn. */
  isPro: boolean("is_pro").notNull().default(false),
  /** Email Gmail khi đăng nhập bằng Google; null với tài khoản thường. */
  email: varchar("email", { length: 256 }).unique(),
  /** Mã định danh Google (sub); null nếu chưa liên kết. */
  googleId: text("google_id").unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const classes = pgTable("classes", {
  id: serial("id").primaryKey(),
  teacherId: integer("teacher_id")
    .notNull()
    .references(() => teachers.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 128 }).notNull(),
  accessCode: varchar("access_code", { length: 64 }).notNull(),
  /** Băm bcrypt của mã PIN vào lớp (4–6 số); null = lớp chưa đặt PIN.
   *  PIN là mã duy nhất học sinh nhập để vào lớp (không còn mã lớp). */
  pinHash: text("pin_hash"),
  /** HMAC của PIN để tra cứu lớp theo PIN + đảm bảo PIN không trùng giữa
   *  các lớp (unique; nhiều NULL vẫn được). Không chứa PIN gốc. */
  pinLookup: text("pin_lookup").unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const students = pgTable("students", {
  id: serial("id").primaryKey(),
  classId: integer("class_id")
    .notNull()
    .references(() => classes.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 128 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const exams = pgTable("exams", {
  id: serial("id").primaryKey(),
  teacherId: integer("teacher_id")
    .notNull()
    .references(() => teachers.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 256 }).notNull(),
  subject: varchar("subject", { length: 32 }).notNull().default("Toán"),
  grade: varchar("grade", { length: 16 }).notNull().default("12"),
  durationMinutes: integer("duration_minutes").notNull().default(45),
  totalPoints: numeric("total_points", { precision: 5, scale: 2 })
    .notNull()
    .default("10"),
  status: varchar("status", { length: 16 }).notNull().default("draft"),
  /** true = chia sẻ cho giáo viên khác xem / xuất Word / sao chép về kho của họ. */
  shared: boolean("shared").notNull().default(false),
  parts: jsonb("parts").$type<ExamParts>().notNull().default({
    mcq: [],
    tf: [],
    short: [],
    essay: [],
  }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const rooms = pgTable("rooms", {
  id: serial("id").primaryKey(),
  examId: integer("exam_id")
    .notNull()
    .references(() => exams.id, { onDelete: "cascade" }),
  classId: integer("class_id")
    .notNull()
    .references(() => classes.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 256 }).notNull(),
  durationMinutes: integer("duration_minutes").notNull().default(45),
  openAt: timestamp("open_at"),
  closeAt: timestamp("close_at"),
  /** Số lần làm tối đa cho mỗi học sinh; 0 = không giới hạn. */
  maxAttempts: integer("max_attempts").notNull().default(1),
  code: varchar("code", { length: 32 }).notNull().unique(),
  shuffleQuestions: boolean("shuffle_questions").notNull().default(false),
  shuffleAnswers: boolean("shuffle_answers").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const submissions = pgTable("submissions", {
  id: serial("id").primaryKey(),
  roomId: integer("room_id")
    .notNull()
    .references(() => rooms.id, { onDelete: "cascade" }),
  studentName: varchar("student_name", { length: 128 }).notNull(),
  classId: integer("class_id")
    .notNull()
    .references(() => classes.id, { onDelete: "cascade" }),
  answers: jsonb("answers").$type<StudentAnswers>().notNull().default({}),
  autoScore: numeric("auto_score", { precision: 6, scale: 3 }),
  essayScores: jsonb("essay_scores").$type<EssayScores>().notNull().default({}),
  totalScore: numeric("total_score", { precision: 6, scale: 3 }),
  /** Giờ học sinh bấm "Bắt đầu" lượt này (server ghi); null với bài cũ. */
  startedAt: timestamp("started_at"),
  /** Lượt làm thứ mấy của học sinh trong phòng này (1, 2, ...). */
  attemptNo: integer("attempt_no").notNull().default(1),
  /** Thời gian làm thực tế của lượt (giây), ghi khi nộp. */
  durationSeconds: integer("duration_seconds"),
  /** null = đang làm dở, chưa nộp (không tính vào kết quả). */
  submittedAt: timestamp("submitted_at").defaultNow(),
});

// ---------- Kho học liệu (nâng cấp 12/2026) ----------
export const materials = pgTable("materials", {
  id: serial("id").primaryKey(),
  teacherId: integer("teacher_id")
    .notNull()
    .references(() => teachers.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 256 }).notNull(),
  description: text("description").notNull().default(""),
  grade: varchar("grade", { length: 16 }).notNull().default("12"),
  topic: varchar("topic", { length: 128 }).notNull().default(""),
  fileName: varchar("file_name", { length: 256 }).notNull(),
  fileType: varchar("file_type", { length: 128 }).notNull().default(""),
  fileSize: integer("file_size").notNull().default(0),
  blobUrl: text("blob_url").notNull(),
  /** 'public' = học sinh xem/tải không cần đăng nhập; 'shared' = giáo viên
   *  đã đăng nhập xem/tải; 'private' = chỉ chủ sở hữu. */
  visibility: varchar("visibility", { length: 16 }).notNull().default("public"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ---------- Đề thi thử (nâng cấp 12/2026) ----------
export const mockExams = pgTable("mock_exams", {
  id: serial("id").primaryKey(),
  teacherId: integer("teacher_id")
    .notNull()
    .references(() => teachers.id, { onDelete: "cascade" }),
  examId: integer("exam_id")
    .notNull()
    .references(() => exams.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 256 }).notNull(),
  code: varchar("code", { length: 32 }).notNull().unique(),
  durationMinutes: integer("duration_minutes").notNull().default(45),
  openAt: timestamp("open_at"),
  closeAt: timestamp("close_at"),
  showAnswers: boolean("show_answers").notNull().default(true),
  showLeaderboard: boolean("show_leaderboard").notNull().default(true),
  /** Số lượt làm tối đa cho mỗi học sinh (tên + lớp); 0 = không giới hạn. */
  maxAttempts: integer("max_attempts").notNull().default(1),
  isPublished: boolean("is_published").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const mockAttempts = pgTable("mock_attempts", {
  id: serial("id").primaryKey(),
  mockExamId: integer("mock_exam_id")
    .notNull()
    .references(() => mockExams.id, { onDelete: "cascade" }),
  studentName: varchar("student_name", { length: 128 }).notNull(),
  className: varchar("class_name", { length: 64 }).notNull().default(""),
  startedAt: timestamp("started_at").notNull().defaultNow(),
  submittedAt: timestamp("submitted_at"),
  answers: jsonb("answers").$type<StudentAnswers>().notNull().default({}),
  autoScore: numeric("auto_score", { precision: 6, scale: 3 }),
  totalScore: numeric("total_score", { precision: 6, scale: 3 }),
  essayPending: boolean("essay_pending").notNull().default(false),
  durationSeconds: integer("duration_seconds"),
});

// ---------- Ngân hàng câu hỏi (12/2026) ----------
export const questions = pgTable("questions", {
  id: serial("id").primaryKey(),
  teacherId: integer("teacher_id")
    .notNull()
    .references(() => teachers.id, { onDelete: "cascade" }),
  /** 'mcq' | 'tf' | 'short' */
  type: varchar("type", { length: 16 }).notNull(),
  /** Nội dung câu đúng hình dạng item trong ExamParts. */
  content: jsonb("content").$type<BankContent>().notNull(),
  chapter: varchar("chapter", { length: 128 }).notNull().default("Chưa phân loại"),
  level: varchar("level", { length: 32 }).notNull().default("Chưa phân loại"),
  sourceTitle: varchar("source_title", { length: 256 }).notNull().default(""),
  /** Hash nội dung để chống trùng trong ngân hàng của một giáo viên. */
  contentHash: varchar("content_hash", { length: 64 }).notNull(),
  /** true = đồng nghiệp xem và bốc vào đề của họ được; sửa/xóa chỉ chủ. */
  shared: boolean("shared").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
