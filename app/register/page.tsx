import Link from "next/link";
import { redirect } from "next/navigation";
import { count } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { getDb, isDbConfigured } from "@/lib/db";
import { teachers } from "@/lib/db/schema";
import RegisterForm from "./RegisterForm";

export const dynamic = "force-dynamic";

/**
 * Trang tạo tài khoản quản trị đầu tiên.
 * Đã có teacher trong DB thì chuyển về /login; đã đăng nhập thì về trang chủ.
 */
export default async function RegisterPage() {
  const session = await getSession();
  if (session) redirect("/");

  let dbError = false;
  if (!isDbConfigured()) {
    dbError = true;
  } else {
    try {
      const db = getDb();
      const [{ n }] = await db.select({ n: count() }).from(teachers);
      if (n > 0) redirect("/login");
    } catch {
      dbError = true;
    }
  }

  return (
    <div style={{ maxWidth: 480, margin: "0 auto" }}>
      <h1>Tạo tài khoản quản trị đầu tiên</h1>
      <p className="muted">
        Tài khoản này có quyền quản trị toàn bộ hệ thống: tạo tài khoản giáo
        viên, quản lý lớp, đề thi và phòng thi. Chỉ tạo được khi hệ thống chưa
        có tài khoản nào.
      </p>

      {dbError && (
        <div className="alert alert-error">
          Cơ sở dữ liệu chưa được cấu hình (thiếu DATABASE_URL). Hãy tạo
          database Neon và khai báo biến môi trường DATABASE_URL trước khi tạo
          tài khoản.
        </div>
      )}

      <div className="card">
        <RegisterForm />
      </div>

      <p>
        <Link href="/login">← Quay lại Đăng nhập</Link>
      </p>
    </div>
  );
}
