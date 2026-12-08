"use client";

// Quản lý kho học liệu của giáo viên: tải file thẳng lên Vercel Blob từ
// trình duyệt (không qua server nên file lớn không bị chặn 4,5 MB).
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { upload } from "@vercel/blob/client";
import { GRADES } from "@/lib/exam-types";

interface Material {
  id: number;
  title: string;
  description: string;
  grade: string;
  topic: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  blobUrl: string;
  visibility: string;
  createdAt: string;
}

function fmtSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export default function MaterialsManager() {
  const [items, setItems] = useState<Material[]>([]);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [gradeFilter, setGradeFilter] = useState("");
  const [topicFilter, setTopicFilter] = useState("");

  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [grade, setGrade] = useState("12");
  const [topic, setTopic] = useState("");
  const [visibility, setVisibility] = useState("public");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/materials");
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Không tải được kho học liệu.");
      setItems(json.materials ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được kho học liệu.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const topics = useMemo(
    () => [...new Set(items.map((i) => i.topic).filter(Boolean))].sort(),
    [items]
  );
  const shown = items.filter(
    (i) =>
      (!q ||
        (i.title + " " + i.description + " " + i.fileName)
          .toLowerCase()
          .includes(q.toLowerCase())) &&
      (!gradeFilter || i.grade === gradeFilter) &&
      (!topicFilter || i.topic === topicFilter)
  );

  async function handleUpload() {
    setError("");
    setOk("");
    if (!file) {
      setError("Thầy chọn file trước nhé (Word, PDF, Excel, PowerPoint, ảnh…).");
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setError("File lớn hơn 50 MB. Thầy nén hoặc chia nhỏ file giúp em.");
      return;
    }
    setBusy(true);
    try {
      const blob = await upload(`hoc-lieu/${file.name}`, file, {
        access: "public",
        handleUploadUrl: "/api/materials/upload",
      });
      const res = await fetch("/api/materials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || file.name.replace(/\.[^.]+$/, ""),
          description,
          grade,
          topic,
          visibility,
          blobUrl: blob.url,
          fileName: file.name,
          fileType: file.type,
          fileSize: file.size,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Không lưu được học liệu.");
      setOk("Đã thêm học liệu vào kho.");
      setFile(null);
      setTitle("");
      setDescription("");
      await load();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Tải file thất bại. Thầy kiểm tra đã tạo kho Blob trên Vercel chưa."
      );
    } finally {
      setBusy(false);
    }
  }

  async function patch(id: number, body: Record<string, unknown>) {
    const res = await fetch(`/api/materials/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setError(json.error ?? "Không sửa được học liệu.");
      return;
    }
    await load();
  }

  async function remove(m: Material) {
    if (!window.confirm(`Xóa học liệu "${m.title}"? File trên kho cũng bị xóa.`))
      return;
    const res = await fetch(`/api/materials/${m.id}`, { method: "DELETE" });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setError(json.error ?? "Không xóa được học liệu.");
      return;
    }
    await load();
  }

  return (
    <div>
      <h1>Kho học liệu</h1>
      <p className="muted">
        Tải tài liệu Word, PDF, Excel, PowerPoint, ảnh lên kho. Học liệu{" "}
        <strong>công khai</strong> học sinh xem và tải ở trang{" "}
        <Link href="/hoc-lieu">/hoc-lieu</Link> không cần đăng nhập;{" "}
        <strong>riêng tư</strong> chỉ giáo viên thấy.
      </p>
      {error && <p className="alert alert-error">{error}</p>}
      {ok && <p className="alert alert-ok">{ok}</p>}

      <section className="card">
        <h2>Thêm học liệu</h2>
        <label className="label">File (tối đa 50 MB)</label>
        <input
          className="input"
          type="file"
          accept=".doc,.docx,.pdf,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.gif,.webp,.txt,.zip"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <label className="label">Tên học liệu (để trống sẽ lấy tên file)</label>
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="VD: Chuyên đề hàm số — bài tập tự luyện"
        />
        <label className="label">Mô tả ngắn</label>
        <input
          className="input"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <div className="form-row">
          <div>
            <label className="label">Khối</label>
            <select
              className="select"
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
            >
              {GRADES.map((g) => (
                <option key={g} value={g}>
                  {g === "Khác" ? "Khác" : `Khối ${g}`}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Chương / chủ đề</label>
            <input
              className="input"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="VD: Chương 1 — Hàm số"
            />
          </div>
          <div>
            <label className="label">Hiển thị</label>
            <select
              className="select"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value)}
            >
              <option value="public">Công khai cho học sinh</option>
              <option value="private">Riêng tư (chỉ giáo viên)</option>
            </select>
          </div>
        </div>
        <div style={{ marginTop: "1rem" }}>
          <button
            className="btn btn-primary"
            onClick={() => void handleUpload()}
            disabled={busy}
          >
            {busy ? "Đang tải lên…" : "Tải lên kho học liệu"}
          </button>
        </div>
      </section>

      <section className="card">
        <h2>Học liệu của thầy ({items.length})</h2>
        <div className="form-row">
          <input
            className="input"
            placeholder="Tìm theo tên…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select
            className="select"
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
          >
            <option value="">Mọi khối</option>
            {GRADES.map((g) => (
              <option key={g} value={g}>
                {g === "Khác" ? "Khác" : `Khối ${g}`}
              </option>
            ))}
          </select>
          <select
            className="select"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
          >
            <option value="">Mọi chủ đề</option>
            {topics.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        {shown.length === 0 ? (
          <p className="muted">Chưa có học liệu nào khớp.</p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Học liệu</th>
                <th>Khối / Chủ đề</th>
                <th>Hiển thị</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((m) => (
                <tr key={m.id}>
                  <td>
                    <strong>{m.title}</strong>
                    <br />
                    <span className="muted" style={{ fontSize: "0.85rem" }}>
                      {m.fileName} · {fmtSize(m.fileSize)}
                      {m.description ? ` · ${m.description}` : ""}
                    </span>
                  </td>
                  <td>
                    Khối {m.grade}
                    {m.topic ? (
                      <>
                        <br />
                        <span className="muted">{m.topic}</span>
                      </>
                    ) : null}
                  </td>
                  <td>
                    <span
                      className={`badge ${m.visibility === "public" ? "badge-green" : "badge-gray"}`}
                    >
                      {m.visibility === "public" ? "Công khai" : "Riêng tư"}
                    </span>
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <a
                      className="btn btn-sm"
                      href={m.blobUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Mở file
                    </a>{" "}
                    <button
                      className="btn btn-sm"
                      onClick={() =>
                        void patch(m.id, {
                          visibility:
                            m.visibility === "public" ? "private" : "public",
                        })
                      }
                    >
                      {m.visibility === "public" ? "Ẩn đi" : "Công khai"}
                    </button>{" "}
                    <button
                      className="btn btn-sm btn-danger"
                      onClick={() => void remove(m)}
                    >
                      Xóa
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
