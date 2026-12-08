-- Kho Đề Thầy Tâm: tạo toàn bộ bảng (9 bảng). Dán vào Neon SQL Editor -> Run. Chạy lại vẫn an toàn.

CREATE TABLE IF NOT EXISTS "classes" (
	"id" serial PRIMARY KEY NOT NULL,
	"teacher_id" integer NOT NULL,
	"name" varchar(128) NOT NULL,
	"access_code" varchar(64) NOT NULL,
	"pin_hash" text,
	"pin_lookup" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "exams" (
	"id" serial PRIMARY KEY NOT NULL,
	"teacher_id" integer NOT NULL,
	"title" varchar(256) NOT NULL,
	"subject" varchar(32) DEFAULT 'Toán' NOT NULL,
	"grade" varchar(16) DEFAULT '12' NOT NULL,
	"duration_minutes" integer DEFAULT 45 NOT NULL,
	"total_points" numeric(5, 2) DEFAULT '10' NOT NULL,
	"status" varchar(16) DEFAULT 'draft' NOT NULL,
	"shared" boolean DEFAULT false NOT NULL,
	"parts" jsonb DEFAULT '{"mcq":[],"tf":[],"short":[],"essay":[]}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "rooms" (
	"id" serial PRIMARY KEY NOT NULL,
	"exam_id" integer NOT NULL,
	"class_id" integer NOT NULL,
	"name" varchar(256) NOT NULL,
	"duration_minutes" integer DEFAULT 45 NOT NULL,
	"open_at" timestamp,
	"close_at" timestamp,
	"code" varchar(32) NOT NULL,
	"shuffle_questions" boolean DEFAULT false NOT NULL,
	"shuffle_answers" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "rooms_code_unique" UNIQUE("code")
);

CREATE TABLE IF NOT EXISTS "students" (
	"id" serial PRIMARY KEY NOT NULL,
	"class_id" integer NOT NULL,
	"name" varchar(128) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "submissions" (
	"id" serial PRIMARY KEY NOT NULL,
	"room_id" integer NOT NULL,
	"student_name" varchar(128) NOT NULL,
	"class_id" integer NOT NULL,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"auto_score" numeric(6, 3),
	"essay_scores" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"total_score" numeric(6, 3),
	"submitted_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "teachers" (
	"id" serial PRIMARY KEY NOT NULL,
	"username" varchar(64) NOT NULL,
	"password_hash" text NOT NULL,
	"name" varchar(128) NOT NULL,
	"role" varchar(16) DEFAULT 'teacher' NOT NULL,
	"gemini_api_key" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "teachers_username_unique" UNIQUE("username")
);

DO $$ BEGIN
 ALTER TABLE "classes" ADD CONSTRAINT "classes_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 ALTER TABLE "exams" ADD CONSTRAINT "exams_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 ALTER TABLE "rooms" ADD CONSTRAINT "rooms_exam_id_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."exams"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 ALTER TABLE "rooms" ADD CONSTRAINT "rooms_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 ALTER TABLE "students" ADD CONSTRAINT "students_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 ALTER TABLE "submissions" ADD CONSTRAINT "submissions_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 ALTER TABLE "submissions" ADD CONSTRAINT "submissions_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

-- Nâng cấp: Kho học liệu + Đề thi thử (12/2026)
-- Chỉ THÊM bảng mới, không sửa 6 bảng cũ. Chạy lại nhiều lần vẫn an toàn
-- (CREATE TABLE IF NOT EXISTS). Dán toàn bộ vào Neon SQL Editor rồi Run.

CREATE TABLE IF NOT EXISTS "materials" (
	"id" serial PRIMARY KEY NOT NULL,
	"teacher_id" integer NOT NULL REFERENCES "teachers"("id") ON DELETE CASCADE,
	"title" varchar(256) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"grade" varchar(16) DEFAULT '12' NOT NULL,
	"topic" varchar(128) DEFAULT '' NOT NULL,
	"file_name" varchar(256) NOT NULL,
	"file_type" varchar(128) DEFAULT '' NOT NULL,
	"file_size" integer DEFAULT 0 NOT NULL,
	"blob_url" text NOT NULL,
	"visibility" varchar(16) DEFAULT 'public' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "mock_exams" (
	"id" serial PRIMARY KEY NOT NULL,
	"teacher_id" integer NOT NULL REFERENCES "teachers"("id") ON DELETE CASCADE,
	"exam_id" integer NOT NULL REFERENCES "exams"("id") ON DELETE CASCADE,
	"title" varchar(256) NOT NULL,
	"code" varchar(32) NOT NULL UNIQUE,
	"duration_minutes" integer DEFAULT 45 NOT NULL,
	"open_at" timestamp,
	"close_at" timestamp,
	"show_answers" boolean DEFAULT true NOT NULL,
	"show_leaderboard" boolean DEFAULT true NOT NULL,
	"max_attempts" integer DEFAULT 1 NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "mock_attempts" (
	"id" serial PRIMARY KEY NOT NULL,
	"mock_exam_id" integer NOT NULL REFERENCES "mock_exams"("id") ON DELETE CASCADE,
	"student_name" varchar(128) NOT NULL,
	"class_name" varchar(64) DEFAULT '' NOT NULL,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"submitted_at" timestamp,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"auto_score" numeric(6, 3),
	"total_score" numeric(6, 3),
	"essay_pending" boolean DEFAULT false NOT NULL,
	"duration_seconds" integer
);

CREATE INDEX IF NOT EXISTS "materials_teacher_idx" ON "materials" ("teacher_id");

CREATE INDEX IF NOT EXISTS "materials_visibility_idx" ON "materials" ("visibility");

CREATE INDEX IF NOT EXISTS "mock_attempts_exam_idx" ON "mock_attempts" ("mock_exam_id");


-- Chia sẻ giáo viên (12/2026): đề dùng chung + học liệu mức 'shared'.
-- visibility là varchar không có check constraint nên 'shared' dùng được ngay;
-- chỉ cần thêm cột shared cho exams. Chạy lại vẫn an toàn.
ALTER TABLE "exams" ADD COLUMN IF NOT EXISTS "shared" boolean DEFAULT false NOT NULL;

CREATE INDEX IF NOT EXISTS "exams_shared_idx" ON "exams" ("shared");


-- Thời hạn làm bài + khung giờ + số lần làm cho Phòng thi (12/2026).
-- Cùng nội dung file chay-trong-neon-thoi-gian-lam-bai.sql; chạy lại vẫn an toàn.
-- rooms.max_attempts: số lần làm tối đa mỗi học sinh (0 = không giới hạn).
-- submissions.started_at/attempt_no/duration_seconds: giờ bắt đầu lượt,
-- lượt thứ mấy, thời gian làm thực tế. submitted_at NULL = đang làm dở.
ALTER TABLE "rooms" ADD COLUMN IF NOT EXISTS "max_attempts" integer DEFAULT 1 NOT NULL;

ALTER TABLE "submissions" ADD COLUMN IF NOT EXISTS "started_at" timestamp;
ALTER TABLE "submissions" ADD COLUMN IF NOT EXISTS "attempt_no" integer DEFAULT 1 NOT NULL;
ALTER TABLE "submissions" ADD COLUMN IF NOT EXISTS "duration_seconds" integer;
ALTER TABLE "submissions" ALTER COLUMN "submitted_at" DROP NOT NULL;

CREATE INDEX IF NOT EXISTS "submissions_room_student_idx" ON "submissions" ("room_id", "student_name");

-- Mã PIN vào lớp (mã duy nhất học sinh nhập; băm bcrypt + khóa tra cứu
-- HMAC pin_lookup unique để tìm lớp theo PIN và chặn PIN trùng).
ALTER TABLE "classes" ADD COLUMN IF NOT EXISTS "pin_hash" text;

ALTER TABLE "classes" ADD COLUMN IF NOT EXISTS "pin_lookup" text;

CREATE UNIQUE INDEX IF NOT EXISTS "classes_pin_lookup_unique"
  ON "classes" ("pin_lookup");
