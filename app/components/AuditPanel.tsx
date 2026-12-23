"use client";

import { useEffect, useState } from "react";
import { formatThaiEpochDate, formatThaiEpochTime } from "@/lib/date-utils";

interface AuditRow {
  id: number;
  booking_code: string;
  from_status: string | null;
  to_status: string;
  actor: string;
  detail: string | null;
  at: number;
}

const LABELS: Record<string, string> = {
  pending: "รออนุมัติ",
  approved: "อนุมัติ",
  rejected: "ยกเลิกการจอง",
  cancelled: "ยกเลิกการจอง",
  deleted: "ลบใบจอง",
  "payment:submitted": "แนบสลิป",
  "payment:verified": "ยืนยันรับชำระ",
  "payment:rejected": "ตีกลับสลิป",
};

export function actionLabel(r: Pick<AuditRow, "from_status" | "to_status">): string {
  if (r.from_status === null && r.to_status === "pending") return "สร้างคำขอ";
  if (r.from_status === r.to_status) return "แก้ไขข้อมูล";
  return LABELS[r.to_status] ?? r.to_status;
}

export function AuditPanel() {
  const [code, setCode] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ rows: AuditRow[]; hasMore: boolean } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError("");
    const params = new URLSearchParams({ code, from, to, page: String(page) });
    fetch(`/api/admin/audit?${params}`, { signal: controller.signal })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as any;
        if (!res.ok) throw new Error(body?.error || "โหลดประวัติไม่สำเร็จ");
        setData(body);
      })
      .catch((err) => {
        if (err?.name !== "AbortError") setError(err.message);
      });
    return () => controller.abort();
  }, [code, from, to, page]);

  const inputCls = "w-full min-h-[44px] px-3 rounded-xl border border-[#e4e2ea] bg-white text-sm";
  const filter = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    set(e.target.value);
    setPage(1);
  };
  const pageCls = "min-h-[44px] px-4 rounded-xl border border-[#e4e2ea] bg-white text-sm font-bold disabled:opacity-40";

  return (
    <section className="space-y-3" aria-label="ประวัติการทำรายการ">
      <div className="grid gap-3 sm:grid-cols-3 bg-white rounded-2xl border border-[#e4e2ea] p-4 text-xs font-bold">
        <label>เลขจอง<input className={inputCls} value={code} onChange={filter(setCode)} placeholder="BK-202612-AB12" /></label>
        <label>ตั้งแต่วันที่<input type="date" className={inputCls} value={from} onChange={filter(setFrom)} /></label>
        <label>ถึงวันที่<input type="date" className={inputCls} value={to} onChange={filter(setTo)} /></label>
      </div>
      {error ? (
        <p role="alert" className="p-4 rounded-2xl bg-rose-50 text-rose-800 text-sm">{error}</p>
      ) : !data ? (
        <p className="p-4 text-sm text-[#595963]">กำลังโหลด...</p>
      ) : data.rows.length === 0 ? (
        <p className="p-4 text-sm text-[#595963]">ไม่พบประวัติ</p>
      ) : (
        <ul className="bg-white rounded-2xl border border-[#e4e2ea] divide-y divide-[#e4e2ea]">
          {data.rows.map((r) => (
            <li key={r.id} className="p-3 sm:px-4 text-sm break-words">
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                <span className="tabular-nums text-[#595963]">{formatThaiEpochDate(r.at, false)} {formatThaiEpochTime(r.at)}</span>
                <span className="font-mono font-bold">{r.booking_code}</span>
                <span className="font-bold text-[#582c83]">{actionLabel(r)}</span>
                <span>โดย {r.actor}</span>
              </div>
              {r.detail && <p className="text-xs text-[#595963] mt-0.5">{r.detail}</p>}
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center justify-end gap-2">
        <button type="button" className={pageCls} disabled={page === 1} onClick={() => setPage(page - 1)}>ก่อนหน้า</button>
        <span className="text-xs tabular-nums">หน้า {page}</span>
        <button type="button" className={pageCls} disabled={!data?.hasMore} onClick={() => setPage(page + 1)}>ถัดไป</button>
      </div>
    </section>
  );
}
