"use client";

import { useCallback, useEffect, useState } from "react";
import {
  fmtDateTimeVN,
  maxAttemptsLabel,
  toDatetimeLocalValue,
} from "@/lib/exam-window";
import { matchesSearch } from "@/lib/search-text";

interface ExamItem {
  id: number;
  title: string;
  subject: string;
  grade: string;
  durationMinutes: number;
  questionCount: number;
}

interface ClassItem {
  id: number;
  name: string;
  hasPin: boolean;
  studentCount: number;
}

interface RoomItem {
  id: number;
  examId: number;
  classId: number;
  name: string;
  durationMinutes: number;
  openAt: string | null;
  closeAt: string | null;
  maxAttempts: number;
  code: string;
  shuffleQuestions: boolean;
  shuffleAnswers: boolean;
  showAnswers: boolean;
  examTitle: string;
  className: string;
}

function roomStatus(r: RoomItem): { label: string; cls: string } {
  const now = Date.now();
  const open = r.openAt ? new Date(r.openAt).getTime() : null;
  const close = r.closeAt ? new Date(r.closeAt).getTime() : null;
  if (close !== null && now > close) return { label: "Đã đóng", cls: "badge-gray" };
  if (open !== null && now < open) return { label: "Sắp mở", cls: "badge-yellow" };
  return { label: "Đang mở", cls: "badge-green" };
}

interface RoomGroup {
  key: string;
  rooms: RoomItem[];
  first: RoomItem;
}

/** Gộp các phòng cùng đề + cùng cài đặt thành một dòng (nhiều lớp). */
function groupRooms(list: RoomItem[]): RoomGroup[] {
  const map = new Map<string, RoomGroup>();
  for (const r of list) {
    const key = [
      r.examId, r.name, r.durationMinutes, r.openAt ?? "", r.closeAt ?? "",
      r.maxAttempts, r.shuffleQuestions, r.shuffleAnswers, r.showAnswers,
    ].join("|");
    const g = map.get(key);
    if (g) g.rooms.push(r);
    else map.set(key, { key, rooms: [r], first: r });
  }
  for (const g of map.values())
    g.rooms.sort((a, b) => a.className.localeCompare(b.className, "vi"));
  return [...map.values()];
}

function fmtTime(v: string | null): string {
  return fmtDateTimeVN(v);
}

export default function AssignManager() {
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [roomsList, setRoomsList] = useState<RoomItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [examSearch, setExamSearch] = useState("");
  const [selectedExamId, setSelectedExamId] = useState<number | null>(null);
  const [selectedClassIds, setSelectedClassIds] = useState<number[]>([]);

  const [roomName, setRoomName] = useState("");
  const [duration, setDuration] = useState(45);
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [openAt, setOpenAt] = useState("");
  const [closeAt, setCloseAt] = useState("");
  const [shuffleQ, setShuffleQ] = useState(false);
  const [shuffleA, setShuffleA] = useState(false);
  const [showAnswers, setShowAnswers] = useState(false);
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState<string>("");

  // Sửa cài đặt một phòng đã tạo (thời hạn / khung giờ / số lần làm...).
  const [editing, setEditing] = useState<RoomGroup | null>(null);
  const [editName, setEditName] = useState("");
  const [editDuration, setEditDuration] = useState(45);
  const [editMaxAttempts, setEditMaxAttempts] = useState(1);
  const [editOpenAt, setEditOpenAt] = useState("");
  const [editCloseAt, setEditCloseAt] = useState("");
  const [editShuffleQ, setEditShuffleQ] = useState(false);
  const [editShuffleA, setEditShuffleA] = useState(false);
  const [editShowAnswers, setEditShowAnswers] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadRooms = useCallback(async () => {
    try {
      const res = await fetch("/api/rooms");
      const data = await res.json().catch(() => ({}));
      if (res.ok) setRoomsList(data.rooms ?? []);
    } catch {
      /* giữ danh sách cũ */
    }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError("");
      try {
        const [er, cr] = await Promise.all([
          fetch("/api/exams?status=published"),
          fetch("/api/classes"),
        ]);
        const ed = await er.json().catch(() => ({}));
        const cd = await cr.json().catch(() => ({}));
        if (!er.ok) {
          setError(ed?.error || "Không tải được danh sách đề thi.");
        } else {
          setExams(ed.exams ?? []);
        }
        if (!cr.ok) {
          setError(cd?.error || "Không tải được danh sách lớp.");
        } else {
          setClasses(cd.classes ?? []);
        }
        await loadRooms();
      } catch {
        setError("Không kết nối được máy chủ.");
      } finally {
        setLoading(false);
      }
    })();
  }, [loadRooms]);

  const selectedExam = exams.find((e) => e.id === selectedExamId) ?? null;
  const selectedClasses = classes.filter((c) => selectedClassIds.includes(c.id));
  const classesWithPin = classes.filter((c) => c.hasPin);
  const roomGroups = groupRooms(roomsList);

  function toggleClass(id: number) {
    setSelectedClassIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }
  const filteredExams = exams.filter((e) => matchesSearch(e.title, examSearch));

  function pickExam(e: ExamItem) {
    setSelectedExamId(e.id);
    setDuration(e.durationMinutes);
    if (!roomName.trim()) setRoomName(e.title);
  }

  async function createRoom() {
    if (!selectedExamId || selectedClassIds.length === 0) {
      setError("Vui lòng chọn đề thi và tích ít nhất một lớp nhận đề.");
      return;
    }
    if (!roomName.trim()) {
      setError("Vui lòng nhập tên phòng thi.");
      return;
    }
    setCreating(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examId: selectedExamId,
          classIds: selectedClassIds,
          name: roomName.trim(),
          durationMinutes: duration,
          maxAttempts,
          openAt: openAt ? new Date(openAt).toISOString() : null,
          closeAt: closeAt ? new Date(closeAt).toISOString() : null,
          shuffleQuestions: shuffleQ,
          shuffleAnswers: shuffleA,
          showAnswers,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Không tạo được phòng thi.");
        return;
      }
      const names = selectedClasses.map((c) => c.name).join(", ");
      setNotice(
        `Đã giao đề "${roomName.trim()}" cho ${selectedClasses.length} lớp: ${names}. Học sinh nhập mã PIN của lớp mình là hệ thống tự nhận lớp và hiện đề này.`
      );
      await loadRooms();
    } catch {
      setError("Không kết nối được máy chủ.");
    } finally {
      setCreating(false);
    }
  }

  function startEdit(g: RoomGroup) {
    const r = g.first;
    setEditing(g);
    setEditName(r.name);
    setEditDuration(r.durationMinutes);
    setEditMaxAttempts(r.maxAttempts ?? 1);
    setEditOpenAt(toDatetimeLocalValue(r.openAt));
    setEditCloseAt(toDatetimeLocalValue(r.closeAt));
    setEditShuffleQ(r.shuffleQuestions);
    setEditShuffleA(r.shuffleAnswers);
    setEditShowAnswers(r.showAnswers);
    setError("");
    setNotice("");
  }

  async function saveEdit() {
    if (!editing) return;
    setSavingEdit(true);
    setError("");
    setNotice("");
    try {
      const payload = JSON.stringify({
        name: editName.trim(),
        durationMinutes: editDuration,
        maxAttempts: editMaxAttempts,
        openAt: editOpenAt ? new Date(editOpenAt).toISOString() : null,
        closeAt: editCloseAt ? new Date(editCloseAt).toISOString() : null,
        shuffleQuestions: editShuffleQ,
        shuffleAnswers: editShuffleA,
        showAnswers: editShowAnswers,
      });
      for (const r of editing.rooms) {
        const res = await fetch(`/api/rooms/by-id/${r.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: payload,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data?.error || "Không sửa được phòng thi.");
          await loadRooms();
          return;
        }
      }
      setNotice(
        `Đã sửa cài đặt "${editName.trim()}" cho ${editing.rooms.length} lớp: ${editing.rooms.map((r) => r.className).join(", ")}.`
      );
      setEditing(null);
      await loadRooms();
    } catch {
      setError("Không kết nối được máy chủ.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function deleteRooms(list: RoomItem[], label: string) {
    if (!confirm(`Xóa ${label}? Bài làm của học sinh trong phòng này cũng bị xóa.`))
      return;
    try {
      for (const r of list) {
        const res = await fetch(`/api/rooms/by-id/${r.id}`, { method: "DELETE" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data?.error || "Không xóa được phòng thi.");
          await loadRooms();
          return;
        }
      }
      setNotice(`Đã xóa ${label}.`);
      await loadRooms();
    } catch {
      setError("Không kết nối được máy chủ.");
    }
  }

  async function copyLink(r: RoomItem) {
    const url = `${window.location.origin}/thi`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(r.code);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      setError("Không sao chép được link. Link thi: " + url);
    }
  }

  return (
    <div>
      <h1>Giao đề &amp; Phòng thi</h1>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-ok">{notice}</div>}
      {loading && <p className="muted">Đang tải...</p>}

      {/* Bước 1 */}
      <div className="card">
        <h2>Bước 1 — Chọn đề thi (chỉ đề đã xuất bản)</h2>
        <input
          className="input"
          value={examSearch}
          onChange={(e) => setExamSearch(e.target.value)}
          placeholder="🔍 Gõ tên đề để tìm nhanh (không dấu cũng được)..."
        />
        {exams.length === 0 && !loading ? (
          <p className="muted" style={{ marginTop: "0.5rem" }}>
            Chưa có đề thi nào đã xuất bản. Hãy vào Kho đề thi để xuất bản một đề.
          </p>
        ) : (
          <div style={{ marginTop: "0.5rem", maxHeight: "260px", overflowY: "auto" }}>
            {filteredExams.map((e) => (
              <label
                key={e.id}
                className="checkbox-row"
                style={{
                  border: selectedExamId === e.id ? "1px solid #2563eb" : "1px solid #e5e7eb",
                  borderRadius: "0.5rem",
                  padding: "0.5rem 0.75rem",
                  background: selectedExamId === e.id ? "#eff6ff" : "#fff",
                  cursor: "pointer",
                }}
              >
                <input
                  type="radio"
                  name="exam"
                  checked={selectedExamId === e.id}
                  onChange={() => pickExam(e)}
                />
                <span>
                  <strong>{e.title}</strong>{" "}
                  <span className="muted">
                    — {e.subject} · Khối {e.grade} · {e.durationMinutes} phút · {e.questionCount} câu
                  </span>
                </span>
              </label>
            ))}
            {filteredExams.length === 0 && (
              <p className="muted">Không tìm thấy đề thi phù hợp.</p>
            )}
          </div>
        )}
      </div>

      {/* Bước 2 */}
      <div className="card">
        <h2>Bước 2 — Tích chọn lớp nhận đề (giao một lần cho nhiều lớp)</h2>
        <p className="muted">
          Thầy chỉ giao đề một lần. Học sinh nhập mã PIN của lớp mình, hệ
          thống tự nhận đúng lớp và hiện đề đã giao cho lớp đó.
        </p>
        {classes.length === 0 && !loading ? (
          <p className="muted">
            Chưa có lớp nào. Hãy tạo lớp ở mục Quản lý lớp học trước.
          </p>
        ) : (
          <>
            <label className="checkbox-row" style={{ fontWeight: 700 }}>
              <input
                type="checkbox"
                checked={
                  classesWithPin.length > 0 &&
                  classesWithPin.every((c) => selectedClassIds.includes(c.id))
                }
                onChange={(e) =>
                  setSelectedClassIds(
                    e.target.checked ? classesWithPin.map((c) => c.id) : []
                  )
                }
              />
              Chọn tất cả các lớp đã có PIN ({classesWithPin.length} lớp)
            </label>
            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginTop: "0.5rem" }}>
              {classes.map((c) => (
                <label
                  key={c.id}
                  className="checkbox-row"
                  style={{
                    border: selectedClassIds.includes(c.id)
                      ? "1px solid #2563eb"
                      : "1px solid #e5e7eb",
                    borderRadius: "0.5rem",
                    padding: "0.5rem 0.75rem",
                    background: selectedClassIds.includes(c.id) ? "#eff6ff" : "#fff",
                    cursor: c.hasPin ? "pointer" : "not-allowed",
                    opacity: c.hasPin ? 1 : 0.55,
                    fontWeight: selectedClassIds.includes(c.id) ? 700 : undefined,
                  }}
                >
                  <input
                    type="checkbox"
                    disabled={!c.hasPin}
                    checked={selectedClassIds.includes(c.id)}
                    onChange={() => toggleClass(c.id)}
                  />
                  <span>
                    {c.name} ({c.studentCount} HS)
                    {c.hasPin ? "" : " — chưa có PIN"}
                  </span>
                </label>
              ))}
            </div>
          </>
        )}
        {selectedClasses.length > 0 && (
          <p style={{ marginTop: "0.5rem" }}>
            Đã chọn {selectedClasses.length} lớp:{" "}
            <strong>{selectedClasses.map((c) => c.name).join(", ")}</strong>
          </p>
        )}
        {classes.some((c) => !c.hasPin) && (
          <p className="alert alert-warn">
            Lớp chưa có PIN thì chưa tích chọn được. Thầy vào mục{" "}
            <a href="/admin/classes">Lớp &amp; Học sinh</a> đặt mã PIN cho lớp
            trước, rồi quay lại giao đề.
          </p>
        )}
      </div>

      {/* Bước 3 */}
      <div className="card">
        <h2>Bước 3 — Cài đặt phòng thi</h2>
        <label className="label">Tên phòng thi</label>
        <input
          className="input"
          value={roomName}
          onChange={(e) => setRoomName(e.target.value)}
          placeholder="Ví dụ: Kiểm tra 45 phút — 12A1"
        />
        <p className="muted">
          Học sinh bắt đầu bất cứ lúc nào trong khung giờ mở; đồng hồ chỉ chạy
          khi học sinh bấm “Bắt đầu”. Hạn nộp của mỗi lượt là lúc sớm hơn trong
          hai mốc: bắt đầu + thời hạn làm bài, hoặc giờ đóng.
        </p>
        <div className="form-row">
          <div>
            <label className="label">Thời hạn làm bài (phút)</label>
            <input
              className="input"
              type="number"
              min={1}
              max={300}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value) || 45)}
            />
          </div>
          <div>
            <label className="label">
              Số lần làm tối đa (0 = không giới hạn)
            </label>
            <input
              className="input"
              type="number"
              min={0}
              value={maxAttempts}
              onChange={(e) =>
                setMaxAttempts(Math.max(0, Number(e.target.value) || 0))
              }
            />
          </div>
          <div>
            <label className="label">Mở từ (để trống = mở ngay)</label>
            <input
              className="input"
              type="datetime-local"
              value={openAt}
              onChange={(e) => setOpenAt(e.target.value)}
            />
          </div>
          <div>
            <label className="label">Đóng lúc (để trống = không đóng)</label>
            <input
              className="input"
              type="datetime-local"
              value={closeAt}
              onChange={(e) => setCloseAt(e.target.value)}
            />
          </div>
        </div>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={shuffleQ}
            onChange={(e) => setShuffleQ(e.target.checked)}
          />
          Đảo thứ tự câu hỏi
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={shuffleA}
            onChange={(e) => setShuffleA(e.target.checked)}
          />
          Đảo thứ tự đáp án
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={showAnswers}
            onChange={(e) => setShowAnswers(e.target.checked)}
          />
          Nộp xong cho học sinh xem đáp án đúng và lời giải
        </label>
        <p className="muted">
          Mặc định tắt. Chỉ khi thầy tích chọn, học sinh nộp bài xong mới
          xem được đáp án đúng và lời giải từng câu; trước khi nộp đáp án
          không hiện.
        </p>
        <div style={{ marginTop: "0.75rem" }}>
          <button
            className="btn btn-primary"
            onClick={createRoom}
            disabled={creating || !selectedExamId || selectedClassIds.length === 0}
          >
            {creating
              ? "Đang giao..."
              : selectedClassIds.length > 1
                ? `Giao đề cho ${selectedClassIds.length} lớp`
                : "Giao đề"}
          </button>
          {selectedExam && (
            <span className="muted" style={{ marginLeft: "0.75rem" }}>
              Đề: {selectedExam.title}
              {selectedClasses.length > 0
                ? ` — Lớp: ${selectedClasses.map((c) => c.name).join(", ")}`
                : ""}
            </span>
          )}
        </div>
      </div>

      {/* Sửa cài đặt phòng đã tạo */}
      {editing && (
        <div className="card">
          <h2>Sửa cài đặt “{editing.first.name}” — áp dụng cho {editing.rooms.length} lớp: {editing.rooms.map((r) => r.className).join(", ")}</h2>
          <label className="label">Tên phòng thi</label>
          <input
            className="input"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
          />
          <div className="form-row">
            <div>
              <label className="label">Thời hạn làm bài (phút)</label>
              <input
                className="input"
                type="number"
                min={1}
                max={300}
                value={editDuration}
                onChange={(e) => setEditDuration(Number(e.target.value) || 45)}
              />
            </div>
            <div>
              <label className="label">
                Số lần làm tối đa (0 = không giới hạn)
              </label>
              <input
                className="input"
                type="number"
                min={0}
                value={editMaxAttempts}
                onChange={(e) =>
                  setEditMaxAttempts(Math.max(0, Number(e.target.value) || 0))
                }
              />
            </div>
            <div>
              <label className="label">Mở từ (để trống = mở ngay)</label>
              <input
                className="input"
                type="datetime-local"
                value={editOpenAt}
                onChange={(e) => setEditOpenAt(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Đóng lúc (để trống = không đóng)</label>
              <input
                className="input"
                type="datetime-local"
                value={editCloseAt}
                onChange={(e) => setEditCloseAt(e.target.value)}
              />
            </div>
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={editShuffleQ}
              onChange={(e) => setEditShuffleQ(e.target.checked)}
            />
            Đảo thứ tự câu hỏi
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={editShuffleA}
              onChange={(e) => setEditShuffleA(e.target.checked)}
            />
            Đảo thứ tự đáp án
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={editShowAnswers}
              onChange={(e) => setEditShowAnswers(e.target.checked)}
            />
            Nộp xong cho học sinh xem đáp án đúng và lời giải
          </label>
          <p className="muted">
            Tích chọn rồi bấm Lưu cài đặt: học sinh đã nộp và nộp sau này đều
            xem được đáp án, lời giải. Bỏ tích thì học sinh chỉ xem điểm.
          </p>
          <div style={{ marginTop: "0.75rem", display: "flex", gap: "0.5rem" }}>
            <button
              className="btn btn-primary"
              onClick={() => void saveEdit()}
              disabled={savingEdit}
            >
              {savingEdit ? "Đang lưu…" : "Lưu cài đặt"}
            </button>
            <button className="btn" onClick={() => setEditing(null)}>
              Hủy
            </button>
          </div>
        </div>
      )}

      {/* Danh sách phòng đã tạo */}
      <div className="card">
        <h2>Danh sách phòng thi đã tạo</h2>
        {roomsList.length === 0 ? (
          <p className="muted">Chưa có phòng thi nào.</p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Phòng thi</th>
                <th>Đề thi</th>
                <th>Lớp</th>
                <th>Trạng thái</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {roomGroups.map((g) => {
                const r = g.first;
                const st = roomStatus(r);
                return (
                  <tr key={g.key}>
                    <td>
                      <strong>{r.name}</strong>
                      <br />
                      <span className="muted" style={{ fontSize: "0.85rem" }}>
                        Thời hạn {r.durationMinutes} phút · Tối đa{" "}
                        {maxAttemptsLabel(r.maxAttempts ?? 1)} · Mở từ:{" "}
                        {fmtTime(r.openAt)} · Đóng lúc: {fmtTime(r.closeAt)} ·{" "}
                        {r.showAnswers
                          ? "Nộp xong xem đáp án/lời giải"
                          : "Chưa hiện đáp án/lời giải"}
                      </span>
                    </td>
                    <td>{r.examTitle}</td>
                    <td>
                      {g.rooms.map((room) => (
                        <span key={room.id} style={{ display: "inline-block", marginRight: "0.35rem" }}>
                          <span className="badge badge-green">{room.className}</span>
                          {g.rooms.length > 1 && (
                            <button
                              className="btn btn-sm btn-danger"
                              style={{ marginLeft: "0.15rem", padding: "0 0.35rem" }}
                              title={`Xóa riêng lớp ${room.className}`}
                              onClick={() =>
                                void deleteRooms(
                                  [room],
                                  `phòng "${room.name}" của lớp ${room.className}`
                                )
                              }
                            >
                              ×
                            </button>
                          )}
                        </span>
                      ))}
                    </td>
                    <td>
                      <span className={`badge ${st.cls}`}>{st.label}</span>
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button className="btn btn-sm" onClick={() => copyLink(r)}>
                        {copied === r.code ? "Đã sao chép ✓" : "Sao chép link vào lớp"}
                      </button>{" "}
                      <button className="btn btn-sm" onClick={() => startEdit(g)}>
                        Sửa cài đặt
                      </button>{" "}
                      <button
                        className="btn btn-sm btn-danger"
                        onClick={() =>
                          void deleteRooms(
                            g.rooms,
                            g.rooms.length > 1
                              ? `phòng "${r.name}" của ${g.rooms.length} lớp (${g.rooms.map((x) => x.className).join(", ")})`
                              : `phòng "${r.name}"`
                          )
                        }
                      >
                        Xóa
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
