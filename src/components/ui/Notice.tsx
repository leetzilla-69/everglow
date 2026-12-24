import { Page } from "./Header";

/** A quiet page for dead ends: what happened, and what to do next. */
export const Notice = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <Page><div className="pt-[14vh]"><h1 className="text-[2.6rem]">{title}</h1><div className="mt-4 text-[1.0625rem] text-frost/85">{children}</div></div></Page>
);
