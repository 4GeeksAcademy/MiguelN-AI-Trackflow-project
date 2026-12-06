import { ReactNode } from "react";
import { Icon, type IconName } from "@/components/common/Icon";

type StateMessageProps = {
  tone: "info" | "error" | "success";
  children: ReactNode;
  className?: string;
};

const toneClassMap: Record<StateMessageProps["tone"], string> = {
  info: "border-[color:var(--hairline)] bg-[color:var(--surface-sunk)] text-[color:var(--ink)]",
  error: "border-red-200 bg-red-50 text-red-800",
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
};

/** Each tone also carries its own mark, so the state never rests on colour alone. */
const toneIcon: Record<StateMessageProps["tone"], IconName> = {
  info: "info",
  error: "alert",
  success: "check",
};

export function StateMessage({ tone, children, className = "" }: StateMessageProps) {
  return (
    <div
      className={`flex gap-3 rounded-[var(--radius-panel)] border p-4 text-sm ${toneClassMap[tone]} ${className}`.trim()}
    >
      <Icon name={toneIcon[tone]} className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
