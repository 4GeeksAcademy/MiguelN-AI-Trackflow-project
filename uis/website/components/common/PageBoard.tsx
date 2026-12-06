import type { ReactNode } from "react";

type PageBoardProps = {
  title: string;
  /** The page's one-paragraph introduction. */
  children?: ReactNode;
  /** Max width of the board's content; match the page body below it. */
  width?: string;
};

/**
 * A page's heading set on the board's blue, directly under the site header:
 * the same enamel sign the home page's journey uses, at a working page's size.
 */
export function PageBoard({ title, children, width = "max-w-3xl" }: PageBoardProps) {
  return (
    <header className="bg-[color:var(--board)] text-white [--focus-ring:#ffffff]">
      <div className={`mx-auto w-full ${width} px-6 py-8 md:px-10 md:py-10`}>
        <h1 className="font-display text-[clamp(2rem,4vw,2.75rem)]">{title}</h1>
        {children ? <p className="mt-2 max-w-2xl text-[0.9375rem]">{children}</p> : null}
      </div>
    </header>
  );
}
