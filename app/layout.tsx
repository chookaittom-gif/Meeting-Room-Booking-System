import type { Metadata } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { Footer } from "./components/Footer";
import { verifySessionToken } from "../lib/auth";
import Image from "next/image";
import Link from "next/link";
import { LogIn, BarChart3, ShieldCheck, Search, CalendarRange, CalendarX } from "lucide-react";
import { ModalGuard } from "./components/ModalGuard";
import { BookingTypeDropdown } from "./components/BookingTypeDropdown";

export const metadata: Metadata = {
  title: "ระบบจองห้องประชุม | มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง",
  description: "ระบบบริการจองห้องประชุม 6 ห้อง มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32", type: "image/x-icon" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Hide the login button when an admin session cookie is already valid
  const sessionCookie = (await cookies()).get("admin_session")?.value;
  const isLoggedIn = sessionCookie
    ? (await verifySessionToken(sessionCookie)) !== null
    : false;

  return (
    <html lang="th" className="h-full">
      <body
        className="min-h-full flex flex-col antialiased text-[#18181b] selection:bg-purple-100 selection:text-[#582c83]"
        style={{ backgroundColor: "var(--brand-ground)" }}
      >
        {/* Subtle top accent line */}
        <div className="h-[3px] w-full bg-[#582c83] shrink-0" />

        {/* Header Navigation */}
        <header className="w-full bg-white border-b border-[#e4e2ea] sticky top-0 z-40 shadow-[0_1px_4px_rgba(0,0,0,0.06)]">
          <div className="max-w-7xl mx-auto px-1.5 min-[400px]:px-2.5 sm:px-6 py-0 flex items-center justify-between gap-1.5 sm:gap-2" style={{ minHeight: "64px" }}>
            <Link href="/" className="flex items-center gap-2 sm:gap-3 group min-w-0 touch-target" aria-label="หน้าหลัก ระบบจองห้องประชุม">
              <div
                className="relative w-10 h-10 shrink-0 rounded-[10px] bg-white border border-[#e4e2ea] shadow-2xs flex items-center justify-center overflow-hidden"
                aria-hidden="true"
              >
                <Image
                  src="/images/meeting.png"
                  alt=""
                  fill
                  sizes="40px"
                  className="object-contain p-1"
                  priority
                />
              </div>
              <div className="hidden xl:flex flex-col leading-tight min-w-0">
                <span className="font-extrabold text-xs min-[400px]:text-sm sm:text-lg text-[#582c83] tracking-tight whitespace-nowrap truncate">
                  ระบบจองห้องประชุม
                </span>
                <span className="hidden sm:block text-xs text-[#52525b] font-medium whitespace-nowrap">
                  มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง
                </span>
              </div>
            </Link>

            <nav className="flex items-center gap-0.5 min-[480px]:gap-1 sm:gap-2.5 shrink-0" aria-label="เมนูหลัก">
              <Link
                href="/calendar"
                aria-label="ปฏิทินการใช้ห้องประชุม"
                className="inline-flex items-center justify-center max-lg:flex-col max-lg:gap-0.5 max-lg:min-w-11 max-lg:min-h-11 max-lg:!px-1 max-lg:!py-1 max-sm:!border-transparent max-sm:!bg-transparent gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-2.5 text-xs sm:text-sm font-semibold rounded-xl text-[#52525b] bg-white hover:bg-[#f5f0fa] border border-[#e4e2ea] hover:border-[#582c83]/40 hover:text-[#582c83] transition-colors touch-target whitespace-nowrap"
              >
                <CalendarRange className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="max-lg:text-xs max-lg:leading-none">ปฏิทิน</span>
              </Link>
              <BookingTypeDropdown variant="nav" />
              <Link
                href="/status"
                aria-label="เช็กสถานะการจอง"
                className="inline-flex items-center justify-center max-lg:flex-col max-lg:gap-0.5 max-lg:min-w-11 max-lg:min-h-11 max-lg:!px-1 max-lg:!py-1 max-sm:!border-transparent max-sm:!bg-transparent gap-1.5 px-2.5 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl text-[#52525b] bg-white hover:bg-[#f5f0fa] border border-[#e4e2ea] hover:border-[#582c83]/40 hover:text-[#582c83] transition-colors touch-target whitespace-nowrap"
              >
                <Search className="w-4 h-4" aria-hidden="true" />
                <span className="lg:hidden text-xs leading-none">สถานะ</span>
                <span className="hidden lg:inline">เช็กสถานะ</span>
              </Link>
              <Link
                href="/status?mode=cancel"
                aria-label="ยกเลิกการจอง"
                className="inline-flex items-center justify-center max-lg:flex-col max-lg:gap-0.5 max-lg:min-w-11 max-lg:min-h-11 max-lg:!px-1 max-lg:!py-1 max-sm:!border-transparent max-sm:!bg-transparent gap-1.5 px-2.5 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl text-rose-700 bg-white hover:bg-rose-50 border border-rose-200 hover:border-rose-400 transition-colors touch-target whitespace-nowrap"
              >
                <CalendarX className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="lg:hidden text-xs leading-none">ยกเลิก</span>
                <span className="hidden lg:inline">ยกเลิกการจอง</span>
              </Link>
              <Link
                href="/stats"
                aria-label="สถิติการจอง"
                className="hidden min-[360px]:inline-flex items-center justify-center max-lg:flex-col max-lg:gap-0.5 max-lg:min-w-11 max-lg:min-h-11 max-lg:!px-1 max-lg:!py-1 max-sm:!border-transparent max-sm:!bg-transparent gap-1.5 px-2.5 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl text-[#52525b] bg-white hover:bg-[#f5f0fa] border border-[#e4e2ea] hover:border-[#582c83]/40 hover:text-[#582c83] transition-colors touch-target whitespace-nowrap"
              >
                <BarChart3 className="w-4 h-4" aria-hidden="true" />
                <span className="max-lg:text-xs max-lg:leading-none">สถิติ</span>
              </Link>
              {!isLoggedIn ? (
                <Link
                  href="/admin"
                  aria-label="เข้าสู่ระบบผู้ดูแล"
                  className="inline-flex items-center justify-center max-lg:flex-col max-lg:gap-0.5 max-lg:min-w-11 max-lg:min-h-11 max-lg:!px-1 max-lg:!py-1 max-sm:!border-transparent max-sm:!bg-transparent gap-1.5 px-2.5 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl text-[#52525b] bg-white hover:bg-[#f5f0fa] border border-[#e4e2ea] hover:border-[#582c83]/40 hover:text-[#582c83] transition-colors touch-target whitespace-nowrap"
                >
                  <LogIn className="w-4 h-4" aria-hidden="true" />
                  <span className="lg:hidden text-xs leading-none">ผู้ดูแล</span>
                  <span className="hidden lg:inline">เข้าสู่ระบบ</span>
                </Link>
              ) : (
                <Link
                  href="/admin"
                  aria-label="ไปยังหน้าผู้ดูแลระบบ"
                  className="inline-flex items-center justify-center max-lg:flex-col max-lg:gap-0.5 max-lg:min-w-11 max-lg:min-h-11 max-lg:!px-1 max-lg:!py-1 max-sm:!border-transparent max-sm:!bg-transparent gap-1.5 px-2.5 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl text-[#52525b] bg-white hover:bg-[#f5f0fa] border border-[#e4e2ea] hover:border-[#582c83]/40 hover:text-[#582c83] transition-colors touch-target whitespace-nowrap"
                >
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span className="max-lg:text-xs max-lg:leading-none">ผู้ดูแล</span>
                </Link>
              )}
            </nav>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-6">
          {children}
        </main>

        {/* System Footer on every page */}
        <Footer />
        <ModalGuard />
      </body>
    </html>
  );
}
