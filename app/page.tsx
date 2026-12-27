"use client";

import { useState } from "react";
import Image from "next/image";
import { PublicCalendar } from "./components/PublicCalendar";
import { BookingTypeDropdown } from "./components/BookingTypeDropdown";
import { CoordinatorContactCard } from "./components/CoordinatorContactCard";
import { RoomSelect } from "./components/RoomSelect";
import { ROOM_LIST, type RoomId } from "@/lib/types";
import {
  CalendarDays,
  MapPin,
  Users,
  Clock,
  LayoutList,
  Wifi,
  Utensils,
  Monitor,
  CheckCircle2,
  Sparkles,
  ShieldCheck,
  Building,
} from "lucide-react";

interface RoomDetail {
  id: RoomId;
  floorLabel: string;
  title: string;
  capacity: string;
  badgeColor: string;
  tagColor: string;
  description: string;
  features: string[];
  layouts: string[];
  imageSrc?: string;
  imageAlt: string;
  imageWidth?: number;
  imageHeight?: number;
}

const ROOM_DATA: Record<RoomId, RoomDetail> = {
  floor2: {
    id: "floor2",
    floorLabel: "ชั้น 2",
    title: "ห้องประชุมอาคารปฏิบัติการอาหารนานาชาติ ชั้น 2",
    capacity: "ความจุสูงสุด 300 คน",
    badgeColor: "bg-[#f5f0fa] text-[#582c83] border-[#582c83]/20",
    tagColor: "text-[#582c83]",
    description: "พื้นที่ห้องประชุมอเนกประสงค์ ปรับเปลี่ยนรูปแบบได้ตามความต้องการ รองรับงานประชุม สัมมนา และกิจกรรมพิธีการ",
    features: [
      "ระบบเครื่องเสียงและไมโครโฟนไร้สาย",
      "โปรเจกเตอร์ความละเอียดสูงพร้อมจอรับภาพ",
      "ระบบปรับอากาศควบคุมอุณหภูมิแยกส่วน",
      "บริการจุดลงทะเบียนและรับรองหน้าห้อง",
    ],
    layouts: ["Theater (300)", "Classroom (180)", "Cluster (100)", "U-Shape (60)", "Boardroom (40)", "Hollow Square (70)"],
    imageSrc: "/images/room-floor2.jpg",
    imageWidth: 1024,
    imageHeight: 576,
    imageAlt: "ภาพบรรยากาศห้องประชุมชั้น 2 มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง",
  },
  floor7: {
    id: "floor7",
    floorLabel: "ชั้น 7",
    title: "ห้องประชุมอาคารประถมศึกษา ชั้น 7",
    capacity: "ความจุสูงสุด 500 คน",
    badgeColor: "bg-amber-50 text-amber-900 border-amber-300",
    tagColor: "text-amber-800",
    description: "ห้องประชุมขนาดใหญ่ระดับหอประชุมหลัก เพียบพร้อมด้วยระบบเทคโนโลยีโสตทัศนูปกรณ์ จอแสดงผล LED ทันสมัย สำหรับงานวิชาการและงานประชุมระดับประเทศ",
    features: [
      "จอ LED Display ขนาดใหญ่พิเศษคมชัดสูง",
      "ระบบบันทึกเสียงและภาพสำหรับการประชุม",
      "ระบบไฟเวทีและไฟส่องสว่างปรับตามโหมดใช้งาน",
      "โถงพักคอยขนาดใหญ่และห้องรับรองผู้บริหาร",
    ],
    layouts: ["Theater (500)", "Classroom (280)", "Cluster (160)", "U-Shape (90)", "Boardroom (50)", "Hollow Square (90)"],
    imageSrc: "/images/room-floor7.jpg",
    imageWidth: 1024,
    imageHeight: 576,
    imageAlt: "ภาพบรรยากาศห้องประชุมชั้น 7 มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง",
  },
  hybridLearning: {
    id: "hybridLearning",
    floorLabel: "Hybrid",
    title: "ห้องประชุม Hybrid Learning Room",
    capacity: "ความจุสูงสุด 40 คน",
    badgeColor: "bg-emerald-50 text-emerald-900 border-emerald-300",
    tagColor: "text-emerald-800",
    description: "ห้องประชุมแบบ Boardroom (โต๊ะประชุมยาว/วงรี) อาคาร 2 พร้อมโสตทัศนูปกรณ์ครบครัน เหมาะสำหรับการประชุม หารือ และงานกลุ่มขนาดย่อม",
    features: [
      "จัดได้เฉพาะรูปแบบ Boardroom (ไม่สามารถเลือกรูปแบบโต๊ะอื่นได้)",
      "โปรเจกเตอร์ความละเอียดสูงพร้อมจอรับภาพ",
      "ระบบเครื่องเสียงและไมโครโฟนไร้สาย",
      "ระบบปรับอากาศควบคุมอุณหภูมิเย็นสบาย",
      "เครือข่ายอินเทอร์เน็ต Wi-Fi ความเร็วสูง",
    ],
    layouts: ["Boardroom (40)"],
    imageSrc: "/images/room-2205.jpg",
    imageWidth: 1024,
    imageHeight: 682,
    imageAlt: "ภาพบรรยากาศห้องประชุม Hybrid Learning Room มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง",
  },
  owlActivity: {
    id: "owlActivity",
    floorLabel: "OWL",
    title: "ห้องกิจกรรม OWL ลานทางเชื่อม",
    capacity: "ความจุสูงสุด 100 คน",
    badgeColor: "bg-lime-50 text-lime-900 border-lime-300",
    tagColor: "text-lime-800",
    description: "ห้องกิจกรรม OWL (Activity Room) พื้นที่เอนกประสงค์ OWL Learning Space เหมาะสำหรับกิจกรรมกลุ่ม อบรม สัมมนา และ Workshop",
    features: [
      "พื้นที่เอนกประสงค์สำหรับจัดกิจกรรม",
      "รองรับการเรียนรู้แบบกลุ่ม / Workshop",
      "เหมาะสำหรับอบรม สัมมนา และกิจกรรมสร้างสรรค์",
    ],
    layouts: ["Theater (100)", "Classroom (60)", "Cluster (48)", "U-Shape (35)", "Boardroom (30)", "Hollow Square (40)"],
    imageSrc: "/images/room-owl-activity.jpg",
    imageWidth: 1672,
    imageHeight: 941,
    imageAlt: "ภาพบรรยากาศห้องกิจกรรม OWL ลานทางเชื่อม มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง",
  },
  aviation4: {
    id: "aviation4",
    floorLabel: "ชั้น 4",
    title: "ห้องประชุมอาคารปฏิบัติการการบริการการบิน ชั้น 4",
    capacity: "ความจุสูงสุด 40 คน",
    badgeColor: "bg-sky-50 text-sky-900 border-sky-300",
    tagColor: "text-sky-800",
    description: "ห้องประชุมแบบ Boardroom (โต๊ะประชุมยาว/วงรี) เหมาะสำหรับการประชุมหารือ ผู้บริหาร และกลุ่มขนาดเล็ก",
    features: ["จัดได้เฉพาะรูปแบบ Boardroom (ไม่สามารถเลือกรูปแบบโต๊ะอื่นได้)"],
    layouts: ["Boardroom (40)"],
    imageSrc: "/images/room-aviation4.webp",
    imageWidth: 1024,
    imageHeight: 768,
    imageAlt: "ภาพบรรยากาศห้องประชุมอาคารปฏิบัติการการบริการการบิน ชั้น 4 มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง",
  },
  teak: {
    id: "teak",
    floorLabel: "ไม้สัก",
    title: "ห้องประชุมไม้สัก อาคารศูนย์ปฏิบัติการเรียนรู้นอกห้องเรียนฯ",
    capacity: "ความจุสูงสุด 20 คน",
    badgeColor: "bg-orange-50 text-orange-900 border-orange-300",
    tagColor: "text-orange-800",
    description: "ห้องประชุมแบบ Boardroom (โต๊ะประชุมยาว/วงรี) เหมาะสำหรับการประชุมหารือและกลุ่มขนาดเล็ก",
    features: ["จัดได้เฉพาะรูปแบบ Boardroom (ไม่สามารถเลือกรูปแบบโต๊ะอื่นได้)"],
    layouts: ["Boardroom (20)"],
    imageSrc: "/images/room-teak.jpg",
    imageWidth: 1024,
    imageHeight: 768,
    imageAlt: "ภาพบรรยากาศห้องประชุมไม้สัก อาคารศูนย์ปฏิบัติการเรียนรู้นอกห้องเรียนฯ มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง",
  },
};

// จอคอม (lg) แสดงเป็นแถว ชื่อห้องซ้าย ความจุขวา; มือถือคงรายการจุดตามเดิม
const ROOM_ROW = "lg:flex lg:items-baseline lg:justify-between lg:gap-3 lg:py-1";
const ROOM_CAP = "lg:shrink-0 lg:tabular-nums lg:font-semibold lg:text-[#18181b]";

export default function HomePage() {
  const [activeRoom, setActiveRoom] = useState<RoomId>("floor7");
  const currentRoom = ROOM_DATA[activeRoom];

  // Current Thai formatted date
  const today = new Date();
  const thaiMonths = [
    "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
    "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
  ];
  const formattedToday = `${today.getDate()} ${thaiMonths[today.getMonth()]} ${today.getFullYear() + 543}`;

  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      <h1 className="sr-only">จองห้องประชุม มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง</h1>
      {/* ── BENTO GRID HERO & TECH SHOWCASE ─────────────────────────── */}
      <section aria-labelledby="bento-heading" className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch lg:items-start xl:items-stretch">
        <h2 id="bento-heading" className="sr-only">แดชบอร์ดแนะนำห้องประชุม</h2>

        {/* ── Bento 1: Interactive Room Showcase (8 Cols) ───────────── */}
        <div className="lg:col-span-8 card overflow-hidden flex flex-col justify-between">
          {/* Room Banner Preview + Switcher (below image so tabs never cover photo/banners) */}
          <div className="relative">
            <div className="relative w-full overflow-hidden bg-[#f8f8fc]">
              {currentRoom.imageSrc ? (
              <Image
                key={currentRoom.id}
                src={currentRoom.imageSrc}
                alt={currentRoom.imageAlt}
                width={currentRoom.imageWidth ?? 1024}
                height={currentRoom.imageHeight ?? 576}
                className="w-full h-auto block"
                priority
                sizes="(max-width: 1024px) 100vw, 850px"
              />
              ) : (
                <div className="aspect-[16/9] w-full flex flex-col items-center justify-center gap-2 text-[#582c83]"><Building className="w-12 h-12" aria-hidden="true" /><span className="text-sm font-bold px-4 text-center">{currentRoom.title}</span></div>
              )}

              {/* Top Bar on Image: Location Badge & Status */}
              <div className="absolute top-2 left-2 right-2 sm:top-3.5 sm:left-3.5 sm:right-3.5 flex items-center justify-between gap-1.5 sm:gap-2">
                <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-0.5 sm:py-1 bg-white/95 text-[#582c83] text-[11px] sm:text-xs font-bold rounded-full shadow-sm border border-white/60 min-w-0">
                  <MapPin className="w-3 sm:w-3.5 h-3 sm:h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">สวนดุสิต ศูนย์การศึกษาลำปาง</span>
                </span>
                <span className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-0.5 sm:py-1 bg-white/95 text-emerald-700 text-[11px] sm:text-xs font-bold rounded-full shadow-sm border border-white/60 shrink-0 whitespace-nowrap">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" aria-hidden="true" />
                  เปิดรับจองออนไลน์
                </span>
              </div>
            </div>

            {/* Room Tabs Switcher: stacked cleanly under image on all screen sizes */}
            <div className="px-3 py-2.5 bg-[#f8f8fc] border-b border-[#e4e2ea] flex items-center justify-between gap-2">
              <label id="room-select-label" htmlFor="room-select" className="sr-only">เลือกห้องประชุม</label>
              <RoomSelect
                id="room-select"
                labelledBy="room-select-label"
                sheetTitle="เลือกห้องประชุม"
                rooms={ROOM_LIST}
                value={activeRoom}
                onChange={(val) => setActiveRoom(val as RoomId)}
                showCapacity
              />
            </div>

            {/* Mobile-only quick actions right under room selector (above the fold) */}
            <div className="lg:hidden px-4 py-3.5 bg-[#faf9fd] border-b border-[#e4e2ea]">
              <BookingTypeDropdown variant="cta" roomId={activeRoom} />
            </div>
          </div>

          {/* Interactive Info Section based on active tab */}
          <div className="p-5 sm:p-6 space-y-4 bg-white flex-1 flex flex-col">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-lg sm:text-xl font-extrabold text-[#18181b]">
                    {currentRoom.title}
                  </h3>
                  <span className={`shrink-0 whitespace-nowrap text-xs font-bold px-2.5 py-0.5 rounded-md border ${currentRoom.badgeColor}`}>
                    {currentRoom.floorLabel}
                  </span>
                </div>
                <span className="text-xs font-semibold text-[#52525b] flex items-center gap-1.5 bg-[#f8f8fc] px-2.5 py-1 rounded-lg border border-[#e4e2ea]">
                  <Users className="w-3.5 h-3.5 text-[#582c83]" aria-hidden="true" />
                  {currentRoom.capacity}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#52525b] leading-relaxed">
                {currentRoom.description}
              </p>
            </div>

            {/* Tech Equipment Spec Grid */}
            <div className="pt-3 border-t border-[#e4e2ea] space-y-2.5">
              <span className="text-xs lg:text-sm font-bold text-[#18181b] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                โสตทัศนูปกรณ์และสิ่งอำนวยความสะดวก:
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {currentRoom.features.map((feat, idx) => (
                  <div key={idx} className="flex items-start gap-1.5 text-xs lg:text-sm text-[#52525b]">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{feat}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Supported Layouts Chips */}
            <div className="pt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-xs lg:text-sm font-semibold text-[#71717a] mr-1 flex items-center gap-1">
                <LayoutList className="w-3.5 h-3.5 text-[#582c83]" aria-hidden="true" />
                ผังที่รองรับ:
              </span>
              {currentRoom.layouts.map((layout, idx) => (
                <span
                  key={idx}
                  className="text-xs font-medium bg-[#f5f0fa] text-[#582c83] px-2 py-0.5 rounded-md border border-[#582c83]/15"
                >
                  {layout}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* ── Bento 2: Quick Status & Booking Console (4 Cols) ───────── */}
        <div className="lg:col-span-4 flex flex-col gap-5 justify-between">
          {/* Live Status Card */}
          <div className="card p-5 sm:p-6 bg-white space-y-4 flex-1 flex flex-col justify-between">
            <div className="flex flex-col gap-3 flex-1">
              <div className="flex items-center justify-between pb-3 border-b border-[#e4e2ea]">
                <span className="text-xs lg:text-sm font-bold text-[#71717a] flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#582c83]" aria-hidden="true" />
                  เวลาทำการระบบ
                </span>
                <span className="text-xs font-mono font-bold text-[#18181b] bg-[#f8f8fc] px-2.5 py-1 rounded-md border border-[#e4e2ea]">
                  {formattedToday}
                </span>
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <span className="relative flex h-3 w-3">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
                  </span>
                  <span className="text-sm font-extrabold text-[#18181b]">ระบบเปิดรับจองปกติ</span>
                </div>
                <p className="text-xs lg:text-sm text-[#52525b] mt-1 leading-relaxed">
                  <strong>เปิดให้บริการทุกวัน 08:30 – 16:30 น.</strong> รองรับการจองล่วงหน้าทั้งหน่วยงานภายในและภายนอก
                </p>
              </div>

              {/* Service Highlights Box */}
              <div className="bg-[#faf9fd] border border-[#582c83]/10 rounded-xl p-3.5 flex flex-col gap-2">
                <div className="flex items-center gap-2 text-xs lg:text-[13px] font-bold text-[#582c83]">
                  <Building className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>6 ห้องประชุมมาตรฐานพร้อมใช้งาน</span>
                </div>
                <ul className="text-xs lg:text-[13px] text-[#52525b] space-y-1 pl-1 lg:space-y-0 lg:pl-0 lg:leading-normal lg:divide-y lg:divide-[#582c83]/10">
                  <li className={ROOM_ROW}><span className="lg:hidden">• </span><span>อาคารประถมศึกษา ชั้น 7: ประชุมใหญ่ จัดเลี้ยง</span>{" "}<span className={ROOM_CAP}>500 ท่าน</span></li>
                  <li className={ROOM_ROW}><span className="lg:hidden">• </span><span>อาคารอาหารนานาชาติ ชั้น 2: สัมมนา จัดเลี้ยง</span>{" "}<span className={ROOM_CAP}>300 ท่าน</span></li>
                  <li className={ROOM_ROW}><span className="lg:hidden">• </span><span>ห้องกิจกรรม OWL ลานทางเชื่อม</span><span className="lg:hidden">: </span><span className={ROOM_CAP}>100 ท่าน</span></li>
                  <li className={ROOM_ROW}><span className="lg:hidden">• </span><span>Hybrid Learning Room (Boardroom)</span><span className="lg:hidden">: </span><span className={ROOM_CAP}>40 ท่าน</span></li>
                  <li className={ROOM_ROW}><span className="lg:hidden">• </span><span>อาคารการบริการการบิน ชั้น 4 (Boardroom)</span><span className="lg:hidden">: </span><span className={ROOM_CAP}>40 ท่าน</span></li>
                  <li className={ROOM_ROW}><span className="lg:hidden">• </span><span>ห้องไม้สัก (Boardroom)</span><span className="lg:hidden">: </span><span className={ROOM_CAP}>20 ท่าน</span></li>
                </ul>
              </div>

              {/* 3 Steps Quick Guide */}
              <div className="bg-[#faf9fd] border border-[#582c83]/10 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center gap-2 text-xs lg:text-[13px] font-bold text-[#582c83]">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#582c83]" aria-hidden="true" />
                  <span>3 ขั้นตอนการขอใช้บริการ</span>
                </div>
                <div className="space-y-1.5 text-xs lg:text-[13px] text-[#52525b]">
                  <div className="flex items-start gap-2">
                    <span className="w-4 h-4 rounded-full bg-[#582c83]/10 text-[#582c83] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">1</span>
                    <span>เช็กวันว่างในปฏิทินด้านล่าง แล้วกดจองห้อง</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="w-4 h-4 rounded-full bg-[#582c83]/10 text-[#582c83] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">2</span>
                    <span>กรอกข้อมูลผ่านแบบฟอร์ม 5 ส่วน (กิจกรรม, ผัง, อาหาร)</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="w-4 h-4 rounded-full bg-[#582c83]/10 text-[#582c83] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">3</span>
                    <span>ห้องว่าง อนุมัติทันที และส่งรายละเอียดทางอีเมล จากนั้นกรุณาติดต่อเจ้าหน้าที่เพื่อชำระเงิน</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Action Button (desktop; mobile version sits above the fold under room selector) */}
            <div className="hidden lg:block pt-2 mt-auto">
              <BookingTypeDropdown variant="cta" roomId={activeRoom} />
              <p className="text-xs lg:text-sm text-center text-[#71717a] mt-2">
                เลือกประเภทผู้จองและกรอกฟอร์มออนไลน์ 5 ขั้นตอน
              </p>
            </div>
          </div>

          {/* Coordinator Contact Card */}
          <CoordinatorContactCard variant="card" />

          {/* Quick Admin & Transparency Notice */}
          <div className="card p-4 bg-[#f8f8fc] border border-[#e4e2ea] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-white border border-[#e4e2ea] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-[#582c83]" aria-hidden="true" />
              </div>
              <div className="text-xs lg:text-sm">
                <p className="font-bold text-[#18181b]">ความปลอดภัยข้อมูล</p>
                <p className="text-[#71717a]">ไม่เปิดเผยข้อมูลส่วนบุคคลในตาราง</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── BENTO 3 & 4: TECH AMENITIES & SERVICE HIGHLIGHTS ─────────── */}
      <section aria-labelledby="amenities-heading" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <h2 id="amenities-heading" className="sr-only">จุดเด่นและสิ่งอำนวยความสะดวก</h2>

        <div className="card card-hover p-4 sm:p-5 space-y-2 bg-white">
          <div className="w-10 h-10 rounded-xl bg-[#f5f0fa] border border-[#582c83]/15 flex items-center justify-center text-[#582c83]">
            <Wifi className="w-5 h-5" aria-hidden="true" />
          </div>
          <h3 className="text-sm font-bold text-[#18181b]">Wi-Fi ความเร็วสูง</h3>
          <p className="text-xs lg:text-sm text-[#52525b] leading-relaxed">
            เครือข่ายอินเทอร์เน็ตความเร็วสูงครอบคลุมทั้งหอประชุม รองรับผู้เข้าร่วมจำนวนมาก
          </p>
        </div>

        <div className="card card-hover p-4 sm:p-5 space-y-2 bg-white">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
            <Monitor className="w-5 h-5" aria-hidden="true" />
          </div>
          <h3 className="text-sm font-bold text-[#18181b]">จอแสดงผล LED & โสตฯ</h3>
          <p className="text-xs lg:text-sm text-[#52525b] leading-relaxed">
            จอภาพขนาดใหญ่ พร้อมระบบเครื่องเสียง ไมค์ลอย และอุปกรณ์ฉายภาพมาตรฐานสากล
          </p>
        </div>

        <div className="card card-hover p-4 sm:p-5 space-y-2 bg-white">
          <div className="w-10 h-10 rounded-xl bg-purple-50 border border-purple-200 flex items-center justify-center text-purple-700">
            <Utensils className="w-5 h-5" aria-hidden="true" />
          </div>
          <h3 className="text-sm font-bold text-[#18181b]">บริการจัดเลี้ยงอาหาร</h3>
          <p className="text-xs lg:text-sm text-[#52525b] leading-relaxed">
            มีเมนูอาหารกลางวันและอาหารว่างมาตรฐานจากครัวสวนดุสิตให้เลือกจัดสรรในฟอร์มจอง
          </p>
        </div>

        <div className="card card-hover p-4 sm:p-5 space-y-2 bg-white">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
            <CalendarDays className="w-5 h-5" aria-hidden="true" />
          </div>
          <h3 className="text-sm font-bold text-[#18181b]">ตรวจสอบคิวโปร่งใส</h3>
          <p className="text-xs lg:text-sm text-[#52525b] leading-relaxed">
            เช็กช่วงเวลาว่างล่วงหน้าผ่านปฏิทินกลางออนไลน์ ป้องกันการจองช่วงเวลาซ้ำซ้อน
          </p>
        </div>
      </section>

      {/* ── PUBLIC CALENDAR SECTION ───────────────────────────────────── */}
      <section aria-labelledby="calendar-heading" className="w-full">
        <PublicCalendar />
      </section>
    </div>
  );
}
