"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Activity, BookOpen, Bot, ClipboardCheck, Gauge, Info, ListTree, Settings, Wrench } from "lucide-react";
import type { BackendStatus } from "@/lib/domain/types";

const NAV = [
  { href: "/", label: "Overview", icon: Gauge },
  { href: "/knowledge", label: "Knowledge base", icon: BookOpen },
  { href: "/chat", label: "Agent chat", icon: Bot },
  { href: "/tools", label: "Tools and actions", icon: Wrench },
  { href: "/approvals", label: "Approvals", icon: ClipboardCheck },
  { href: "/runs", label: "Runs log", icon: ListTree },
  { href: "/evaluations", label: "Evaluations", icon: Activity },
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/about", label: "About the build", icon: Info },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [status, setStatus] = useState<BackendStatus | null>(null);
  const [pending, setPending] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      fetch("/api/status")
        .then((r) => (r.ok ? r.json() : null))
        .then((s) => !cancelled && setStatus(s))
        .catch(() => {});
      fetch("/api/approvals")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => !cancelled && d && setPending(d.approvals.filter((a: { status: string }) => a.status === "pending").length))
        .catch(() => {});
    };
    load();
    const t = setInterval(load, 15_000);
    window.addEventListener("agentops:refresh", load);
    return () => {
      cancelled = true;
      clearInterval(t);
      window.removeEventListener("agentops:refresh", load);
    };
  }, [pathname]);

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-white lg:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-sm font-bold text-white">A</div>
          <div>
            <div className="text-sm font-semibold text-ink">AgentOps</div>
            <div className="text-[11px] text-muted">Support agent control room</div>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 px-3" aria-label="Main">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={clsx(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition",
                  active ? "bg-brand-soft font-medium text-brand" : "text-slate-600 hover:bg-slate-50 hover:text-ink",
                )}
              >
                <Icon className="h-4 w-4" aria-hidden />
                <span className="flex-1">{label}</span>
                {href === "/approvals" && pending ? <span className="rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800">{pending}</span> : null}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-line px-5 py-4 text-[11px] leading-relaxed text-muted">
          <div className="font-medium text-ink">Northwind Outfitters</div>
          <div>{status?.demo ? "Demo workspace with sample data" : "Production workspace"}</div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-line bg-white/90 px-4 py-2.5 backdrop-blur lg:px-8">
          <nav className="flex gap-1 overflow-x-auto lg:hidden" aria-label="Mobile">
            {NAV.map(({ href, label }) => (
              <Link key={href} href={href} className={clsx("whitespace-nowrap rounded-md px-2 py-1 text-xs", pathname === href ? "bg-brand-soft text-brand" : "text-muted")}>
                {label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex flex-wrap items-center gap-2 text-xs">
            {status && (
              <>
                {status.demo && <span className="rounded-full bg-violet-50 px-2.5 py-1 font-medium text-violet-700 ring-1 ring-violet-200">Demo mode · sample data</span>}
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700 ring-1 ring-slate-200">
                  Agent: {status.activeMode === "local" ? "local retrieval, no model key" : `${status.activeMode} · ${status.activeModel}`}
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700 ring-1 ring-slate-200">Retrieval: {status.embeddings === "vector" ? "vector plus lexical" : "lexical BM25"}</span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700 ring-1 ring-slate-200">Store: {status.dataBackend === "supabase" ? "Supabase" : "local demo store"}</span>
              </>
            )}
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
