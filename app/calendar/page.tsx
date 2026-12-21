import type { Metadata } from "next";
import { cookies } from "next/headers";
import { verifySessionToken } from "@/lib/auth";
import { CalendarWorkspace } from "@/app/components/CalendarWorkspace";

export const metadata: Metadata = {
  title: "ปฏิทินการใช้ห้องประชุม | มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง",
  description: "เช็กวันและเวลาว่างของห้องประชุมทั้ง 6 ห้องแบบเต็มจอ มุมมองวัน สัปดาห์ และเดือน",
};

export default async function CalendarPage() {
  const sessionCookie = (await cookies()).get("admin_session")?.value;
  const isAdmin = sessionCookie ? (await verifySessionToken(sessionCookie)) !== null : false;

  return <CalendarWorkspace isAdmin={isAdmin} />;
}
