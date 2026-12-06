"use client";

import { useId, type InputHTMLAttributes } from "react";
import { Icon } from "@/components/common/Icon";

type AuthFieldProps = {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  error?: string;
  hint?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "id">;

const baseFieldClassName = "field w-full disabled:cursor-not-allowed";

/** Labeled input that renders its own validation message and wires `aria-describedby`. */
export function AuthField({ label, value, onValueChange, error, hint, ...inputProps }: AuthFieldProps) {
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(" ");

  return (
    <div className="block text-sm text-[color:var(--ink-muted)]">
      <label htmlFor={inputId} className="mb-1.5 block font-semibold text-[color:var(--ink)]">
        {label}
      </label>
      <input
        {...inputProps}
        id={inputId}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={`${baseFieldClassName} ${error ? "border-[color:var(--status-critical)]" : ""}`.trim()}
      />
      {hint ? (
        <span id={hintId} className="mt-1.5 block text-xs text-[color:var(--ink-muted)]">
          {hint}
        </span>
      ) : null}
      {error ? (
        <span id={errorId} className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-red-700">
          <Icon name="alert" className="mt-px h-3.5 w-3.5 shrink-0" />
          {error}
        </span>
      ) : null}
    </div>
  );
}
