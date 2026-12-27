"use client";

import { Phone, UserCheck } from "lucide-react";

interface CoordinatorContactCardProps {
  variant?: "card" | "compact";
  className?: string;
}

export function CoordinatorContactCard({
  variant = "compact",
  className = "",
}: CoordinatorContactCardProps) {
  if (variant === "card") {
    return (
      <div
        className={`card p-4 bg-gradient-to-br from-[#faf7fd] via-white to-[#f5f0fa] border border-[#582c83]/25 space-y-2.5 ${className}`}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#582c83] text-white flex items-center justify-center shrink-0 shadow-2xs">
            <UserCheck className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold lg:font-medium text-[#582c83]">เจ้าหน้าที่ประสานงานจองห้องประชุม</p>
            <p className="text-sm font-black lg:font-semibold text-[#18181b] lg:text-[#27272a] truncate">คุณนาถลดา ศรียะพันธ์</p>
          </div>
        </div>
        <a
          href="tel:0850328101"
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-[#f5f0fa] border border-[#582c83]/30 text-[#582c83] font-bold text-sm transition-colors touch-target"
        >
          <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>โทร 085-032-8101</span>
        </a>
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border border-[#582c83]/25 bg-gradient-to-r from-[#faf7fd] via-white to-[#f5f0fa] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${className}`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-[#582c83] text-white flex items-center justify-center shrink-0 shadow-2xs">
          <UserCheck className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold lg:font-medium text-[#582c83]">ติดต่อสอบถาม / ประสานงานจองห้องประชุม</p>
          <p className="text-sm font-black lg:font-semibold text-[#1e1e24] lg:text-[#27272a] break-words">
            คุณนาถลดา ศรียะพันธ์
          </p>
        </div>
      </div>
      <a
        href="tel:0850328101"
        className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#582c83] hover:bg-[#48236b] text-white font-bold text-xs sm:text-sm shrink-0 transition-colors touch-target shadow-2xs"
      >
        <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>โทร 085-032-8101</span>
      </a>
    </div>
  );
}
