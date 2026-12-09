import Link from "next/link";
import { getSession } from "@/lib/auth";
import { getTrialState, trialBadgeText } from "@/lib/trial";

export default async function Header() {
  const session = await getSession();
  const trial = session ? await getTrialState(session.id) : null;
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link href="/" className="brand">
          📝 Kho Đề Thầy Tâm
        </Link>
        <nav className="main-nav">
          <Link href="/">Trang chủ</Link>
          <Link href="/hoc-lieu">Kho học liệu</Link>
          <Link href="/thi">Vào lớp thi</Link>
          <Link href="/thi-thu">Thi thử</Link>
          {session && (
            <>
              <Link href="/admin/classes">Lớp &amp; Học sinh</Link>
              <Link href="/admin/exams/create">Tạo đề AI</Link>
              <Link href="/admin/exams">Kho đề thi</Link>
              <Link href="/admin/questions">Ngân hàng câu hỏi</Link>
              <Link href="/admin/materials">Học liệu của tôi</Link>
              <Link href="/admin/mock-exams">Đề thi thử</Link>
              <Link href="/admin/exams/assign">Giao đề &amp; Phòng thi</Link>
              <Link href="/admin/results">Kết quả &amp; Chấm điểm</Link>
              {session.role === "admin" && (
                <Link href="/admin/accounts">Quản lý tài khoản</Link>
              )}
            </>
          )}
        </nav>
        <div className="header-user">
          {session ? (
            <>
              <span>
                Kiểm tra &amp; Chấm tự luận AI — {session.name},{" "}
                {session.role === "admin" ? "Quản trị viên" : "Giáo viên"}
              </span>
              {trial && (
                <span
                  className={`badge ${trial.isPro || trial.role === "admin" ? "badge-green" : trial.trialUsesLeft > 0 ? "badge-blue" : "badge-gray"}`}
                >
                  {trialBadgeText(trial)}
                </span>
              )}
              <form action="/api/auth/logout" method="post">
                <button className="btn btn-sm" type="submit">
                  Đăng xuất
                </button>
              </form>
            </>
          ) : (
            <Link href="/login" className="btn btn-sm btn-primary">
              Đăng nhập
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
