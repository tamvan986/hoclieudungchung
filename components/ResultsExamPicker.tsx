"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import SearchableSelect from "./SearchableSelect";

export default function ResultsExamPicker({
  exams,
  selectedExamId,
  classId = "",
}: {
  exams: { id: number; title: string; subject: string; grade: string; done?: number }[];
  selectedExamId: string;
  classId?: string;
}) {
  const router = useRouter();
  const [examId, setExamId] = useState(selectedExamId);

  function go(id: string) {
    setExamId(id);
    router.push(id ? `/admin/results?examId=${id}${classId ? `&classId=${classId}` : ""}` : `/admin/results${classId ? `?classId=${classId}` : ""}`);
  }

  return (
    <div>
      
      <div className="form-row">
        <SearchableSelect
          value={examId}
          onChange={go}
          emptyLabel="— Chọn đề thi —"
          placeholder="🔍 Gõ tên đề để tìm nhanh (không dấu cũng được)..."
          options={exams.map((e) => ({
            value: String(e.id),
            label: e.title,
            hint: e.done ? `đã làm ${e.done} em` : `${e.subject} lớp ${e.grade}`,
          }))}
        />
        <button
          className="btn btn-primary"
          type="button"
          onClick={() => go(examId)}
        >
          Xem kết quả
        </button>
      </div>
      <p className="muted" style={{ marginTop: "0.4rem" }}>
        Gõ vài chữ trong tên đề, danh sách lọc ngay; bấm chọn hoặc nhấn Enter để xem kết quả.
      </p>
    </div>
  );
}
