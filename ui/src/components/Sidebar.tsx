"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Inbox, CheckCircle2, Radio, Zap } from "lucide-react";

const nav = [
  { href: "/queue", label: "Approval Queue", icon: Inbox },
  { href: "/published", label: "Published", icon: CheckCircle2 },
  { href: "/sources", label: "Sources", icon: Radio },
];

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-56 bg-[#111114] border-r border-white/[0.06] flex flex-col h-full shrink-0">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-white/[0.06]">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-violet-600 flex items-center justify-center shadow-lg shadow-violet-900/40">
            <Zap className="w-4 h-4 text-white" strokeWidth={2.5} />
          </div>
          <span className="font-semibold text-white text-sm tracking-tight">Rovia Studio</span>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-0.5">
        <p className="text-[10px] font-semibold text-white/25 uppercase tracking-widest px-2 mb-2">Workflow</p>
        {nav.map(({ href, label, icon: Icon }) => {
          const active = pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm transition-all ${
                active
                  ? "bg-violet-600/15 text-violet-300 font-medium"
                  : "text-white/40 hover:bg-white/[0.04] hover:text-white/70"
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? "text-violet-400" : "text-white/25"}`} />
              {label}
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="px-5 py-4 border-t border-white/[0.06]">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0 shadow-sm shadow-emerald-400/50" />
          <span className="text-xs text-white/30">System operational</span>
        </div>
      </div>
    </aside>
  );
}
