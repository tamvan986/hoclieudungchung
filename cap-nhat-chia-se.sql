-- Cập nhật chia sẻ giáo viên (chạy trong Neon SQL Editor -> Run).
-- CHỈ chạy file này nếu thầy ĐÃ chạy chay-trong-neon.sql trước đó.
-- Nếu chưa chạy file nào, chỉ cần chạy chay-trong-neon.sql (đã gồm sẵn phần này).
-- Chạy lại nhiều lần vẫn an toàn.
ALTER TABLE "exams" ADD COLUMN IF NOT EXISTS "shared" boolean DEFAULT false NOT NULL;

CREATE INDEX IF NOT EXISTS "exams_shared_idx" ON "exams" ("shared");
