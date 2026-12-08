-- Kho Đề Thầy Tâm: mã PIN vào lớp (mã DUY NHẤT học sinh nhập để vào lớp,
-- không còn mã lớp). Dán vào Neon SQL Editor -> Run.
-- Chạy lại nhiều lần vẫn an toàn.
-- QUAN TRỌNG: chạy file này TRƯỚC khi tải gói code mới lên GitHub.
--
-- - classes.pin_hash: băm bcrypt của mã PIN 4-6 số giáo viên đặt cho lớp.
--   NULL = lớp chưa đặt PIN (học sinh chưa vào thi được, trang sẽ báo
--   em nhờ giáo viên đặt PIN).
-- - classes.pin_lookup: khóa tra cứu HMAC của PIN để hệ thống tự tìm lớp
--   theo PIN học sinh nhập + chặn hai lớp dùng trùng một PIN (unique;
--   nhiều lớp chưa đặt PIN = NULL vẫn được).

ALTER TABLE "classes" ADD COLUMN IF NOT EXISTS "pin_hash" text;

ALTER TABLE "classes" ADD COLUMN IF NOT EXISTS "pin_lookup" text;

CREATE UNIQUE INDEX IF NOT EXISTS "classes_pin_lookup_unique"
  ON "classes" ("pin_lookup");
