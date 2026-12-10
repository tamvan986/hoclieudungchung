// GET ?classId -> điểm thi thật + lịch sử tiêu chí gốc + ghi chú + trọng số
// POST {action:"apply", classId, studentId, type, critId}  chấm 1 tiêu chí gốc
// POST {action:"undo", classId, studentId}                  hoàn tác lần chấm gần nhất
// POST {action:"save", classId, studentNotes, groupNotes, settings}
import { NextRequest, NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import {
  cayEvents, cayGroupNotes, caySettings, cayStageHistory, cayStudentNotes, classes, students,
} from "@/lib/db/schema";
import { errorResponse, isErrorResponse, requireDb, requireTeacher } from "@/lib/api-helpers";
import type { Db } from "@/lib/db";
import { loadCayExtras, loadClassScores, mergeCriteria } from "@/lib/cay-hanh-phuc-data";
import { currentMonth, monthStats, NEG_CRIT, POS_CRIT, stageIdxOf } from "@/lib/cay-hanh-phuc";

export const dynamic = "force-dynamic";
const GROUPS = ["Mũi nhọn", "An toàn", "Nguy cơ", "Ngoại lệ", "Chưa có điểm"];
const clamp = (v: unknown, lo: number, hi: number, dflt: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt;
};
const sqlHint = (e: unknown) => {
  const m = e instanceof Error ? e.message : "";
  return /cay_hanh_phuc|does not exist|relation/i.test(m)
    ? errorResponse("Chưa có bảng tiêu chí trong Neon. Thầy chạy file chay-trong-neon-cay-hanh-phuc.sql trong Neon SQL Editor trước nhé.", 503)
    : errorResponse(m || "Không xử lý được Cây Hạnh Phúc.", 500);
};

async function ownClass(db: Db, teacherId: number, classId: number) {
  const mine = await db.select().from(classes).where(eq(classes.teacherId, teacherId));
  return mine.find((c) => c.id === classId) ?? null;
}

export async function GET(req: NextRequest) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  try {
    const mine = await db.select().from(classes)
      .where(eq(classes.teacherId, session.id)).orderBy(asc(classes.name));
    const classId = Number(req.nextUrl.searchParams.get("classId") ?? 0);
    if (!classId) return NextResponse.json({ classes: mine.map((c) => ({ id: c.id, name: c.name })) });
    const cls = mine.find((c) => c.id === classId);
    if (!cls) return errorResponse("Không tìm thấy lớp của thầy/cô.", 404);
    const extras = await loadCayExtras(db, cls.id);
    return NextResponse.json({
      className: cls.name,
      students: mergeCriteria(await loadClassScores(db, cls), extras),
      criteriaReady: extras.ready, groupNotes: extras.groupNotes, settings: extras.settings,
      promotions: extras.promotions,
    });
  } catch (e) { return sqlHint(e); }
}

export async function POST(req: NextRequest) {
  const session = await requireTeacher();
  if (isErrorResponse(session)) return session;
  const db = requireDb();
  if (isErrorResponse(db)) return db;
  try {
    const body = await req.json().catch(() => ({}));
    const cls = await ownClass(db, session.id, Number(body?.classId ?? 0));
    if (!cls) return errorResponse("Không tìm thấy lớp của thầy/cô.", 404);
    const roster = await db.select().from(students).where(eq(students.classId, cls.id));
    const rosterIds = new Set(roster.map((s) => s.id));
    const action = String(body?.action ?? "");

    if (action === "apply" || action === "undo") {
      const studentId = Number(body?.studentId ?? 0);
      if (!rosterIds.has(studentId)) return errorResponse("Học sinh không thuộc lớp này.", 400);
      if (action === "undo") {
        const [last] = await db.select().from(cayEvents)
          .where(eq(cayEvents.studentId, studentId)).orderBy(desc(cayEvents.id)).limit(1);
        if (!last) return errorResponse("Học sinh này chưa có lần chấm nào để hoàn tác.", 400);
        await db.delete(cayEvents).where(eq(cayEvents.id, last.id));
        return NextResponse.json({ message: `Đã hoàn tác: ${last.name} (${last.points > 0 ? "+" : ""}${last.points} điểm).` });
      }
      const type = body?.type === "neg" ? "neg" : "pos";
      const crit = (type === "pos" ? POS_CRIT : NEG_CRIT).find((c) => c.id === Number(body?.critId));
      if (!crit) return errorResponse("Tiêu chí không đúng bảng tiêu chí Cây Hạnh Phúc.", 400);
      const month = currentMonth();
      const beforeEvents = (await db.select().from(cayEvents)
        .where(eq(cayEvents.studentId, studentId)))
        .map((e) => ({ date: e.eventDate, type: e.type === "neg" ? "neg" as const : "pos" as const, critId: e.critId, name: e.name, points: e.points }));
      const before = monthStats(beforeEvents, month);
      const [row] = await db.insert(cayEvents).values({
        studentId, classId: cls.id, teacherId: session.id,
        type, critId: crit.id, name: crit.name, points: crit.points,
        eventDate: new Date().toISOString().slice(0, 10),
      }).returning();
      const after = monthStats([...beforeEvents,
        { date: row.eventDate, type, critId: crit.id, name: crit.name, points: crit.points }], month);
      const fromStage = stageIdxOf(before.points), toStage = stageIdxOf(after.points);
      let promotion = null;
      if (toStage > fromStage || (!before.eligible && after.eligible)) {
        const [hist] = await db.insert(cayStageHistory).values({
          studentId, classId: cls.id, month, fromStage, toStage,
          points: after.points, eligible: after.eligible,
        }).returning();
        promotion = {
          id: hist.id, studentId, month, fromStage, toStage,
          points: after.points, eligible: after.eligible,
          createdAt: hist.createdAt.toISOString(),
        };
      }
      return NextResponse.json({
        message: `${crit.points > 0 ? "Đã cộng +" : "Đã trừ "}${crit.points} điểm — ${crit.name}.`,
        event: { id: row.id, date: row.eventDate, type, critId: crit.id, name: crit.name, points: crit.points },
        promotion,
      });
    }

    if (action === "save") {
      const studentNotes = (body?.studentNotes ?? {}) as Record<string, unknown>;
      for (const [sid, note] of Object.entries(studentNotes)) {
        const studentId = Number(sid);
        if (!rosterIds.has(studentId)) continue;
        const values = {
          studentId, classId: cls.id,
          note: typeof note === "string" ? note.slice(0, 500) : "", updatedAt: new Date(),
        };
        await db.insert(cayStudentNotes).values(values)
          .onConflictDoUpdate({ target: cayStudentNotes.studentId, set: values });
      }
      const groupNotes = (body?.groupNotes ?? {}) as Record<string, unknown>;
      for (const g of GROUPS) {
        if (!(g in groupNotes)) continue;
        const note = typeof groupNotes[g] === "string" ? (groupNotes[g] as string).slice(0, 1000) : "";
        await db.insert(cayGroupNotes)
          .values({ classId: cls.id, groupName: g, note, updatedAt: new Date() })
          .onConflictDoUpdate({
            target: [cayGroupNotes.classId, cayGroupNotes.groupName],
            set: { note, updatedAt: new Date() },
          });
      }
      const st = (body?.settings ?? {}) as Record<string, unknown>;
      const w = (st.weights ?? {}) as Record<string, unknown>;
      const settingValues = {
        classId: cls.id,
        scoreWeight: String(clamp(w.score, 0, 2, 1)),
        criteriaWeight: String(clamp(w.criteria, 0, 2, 0.6)),
        eps: String(clamp(st.eps, 0.1, 3, 0.8)),
        minPts: Math.round(clamp(st.minPts, 2, 15, 3)),
        updatedAt: new Date(),
      };
      await db.insert(caySettings).values(settingValues)
        .onConflictDoUpdate({ target: caySettings.classId, set: settingValues });
      return NextResponse.json({ message: "Đã lưu ghi chú và trọng số phân cụm." });
    }
    return errorResponse("Thao tác không hợp lệ.", 400);
  } catch (e) { return sqlHint(e); }
}
