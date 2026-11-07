import Link from "next/link";
import { LogoMark } from "@/components/layout/Logo";

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <LogoMark className="mx-auto h-14 w-14" />
        <p className="mt-6 font-display text-7xl font-extrabold text-gradient">404</p>
        <h1 className="mt-2 font-display text-2xl font-bold">This page doesn’t exist</h1>
        <p className="mt-2 text-muted">The link may be broken or the page may have moved.</p>
        <Link href="/dashboard" className="mt-6 inline-flex h-10 items-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-fg">Go to dashboard</Link>
      </div>
    </div>
  );
}
