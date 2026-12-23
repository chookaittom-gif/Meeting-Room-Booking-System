import Link from "next/link";
import { CoordinatorContactCard } from "@/app/components/CoordinatorContactCard";

// Old emailed payment links land here: slips are no longer uploaded online.
export default function PayPage() {
  return (
    <div className="w-full max-w-xl mx-auto py-8 text-center space-y-5">
      <h1 className="text-2xl font-black text-[#1e1e24]">กรุณาติดต่อชำระเงิน</h1>
      <p className="text-sm text-[#595963]">ระบบไม่รับแนบสลิปออนไลน์แล้ว กรุณาติดต่อเจ้าหน้าที่พร้อมรหัสอ้างอิงการจอง</p>
      <CoordinatorContactCard variant="compact" className="text-left" />
      <Link href="/status" className="inline-flex items-center justify-center min-h-[44px] px-6 rounded-2xl bg-[#582c83] text-white text-sm font-bold">
        ตรวจสอบสถานะการจอง
      </Link>
    </div>
  );
}
