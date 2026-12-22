import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getAdminSession } from "@/lib/admin-session";
import { CalendarWorkspace } from "@/app/components/CalendarWorkspace";

export const metadata: Metadata = {
  title: "ปฏิทินการใช้ห้องประชุม | มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง",
  description: "เช็กวันและเวลาว่างของห้องประชุมทั้ง 6 ห้องแบบเต็มจอ มุมมองวัน สัปดาห์ และเดือน",
};

export default async function CalendarPage() {
  const sessionCookie = (await cookies()).get("admin_session")?.value;
  // The calendar is public: a session lookup failure must not break it
  const session = sessionCookie ? await getAdminSession(sessionCookie).catch(() => null) : null;

  return <CalendarWorkspace role={session?.role ?? null} />;
}
