import { Link } from "react-router";

export const Logo = () => (
  <Link to="/" className="legible flex min-h-11 items-center font-display text-[1.6rem] tracking-tight" aria-label="Everglow, home">Everglow</Link>
);
export const TopBar = ({ children, left, className = "" }: { children?: React.ReactNode; left?: React.ReactNode; className?: string }) => (
  <header className={`absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-3 pl-5 pr-3 pt-[max(0.6rem,env(safe-area-inset-top))] ${className}`}>
    {left ?? <Logo />}
    <div className="flex items-center gap-1">{children}</div>
  </header>
);
/** Plain pages without a scene. */
export const Page = ({ children, wide, nav }: { children: React.ReactNode; wide?: boolean; nav?: React.ReactNode }) => (
  <div className="min-h-dvh bg-[radial-gradient(90%_55%_at_50%_0,#1a2a5c,transparent)]">
    <header className="mx-auto flex max-w-5xl items-center justify-between px-5 pt-[max(0.6rem,env(safe-area-inset-top))]"><Logo /><nav className="flex items-center gap-5">{nav}</nav></header>
    <main className={`mx-auto px-5 pb-24 pt-8 ${wide ? "max-w-5xl" : "max-w-md"}`}>{children}</main>
  </div>
);
