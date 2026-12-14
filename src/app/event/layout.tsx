import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Event Mode · Lucky Draw",
};

export default function EventLayout({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh flex-col bg-[#07040f]">{children}</div>;
}
