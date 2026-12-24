import type { Metadata } from "next";

export const metadata: Metadata = { title: "จองห้องประชุม | มหาวิทยาลัยสวนดุสิต ศูนย์การศึกษาลำปาง" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
