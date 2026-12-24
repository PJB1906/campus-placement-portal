"use client";
/**
 * Labelled form inputs. Limits mirror src/lib/validation.ts; the server checks again.
 *
 * Inside an ActionForm each field reads the server's messages for its own name. A field in error gets a
 * red edge, its message underneath and `aria-invalid` (for a group of tick boxes, the edge goes around the
 * boxes and each box is marked). Its hint and its message are its description (`aria-describedby`), so a
 * screen reader reads them after the field's name rather than as part of it. Fields are required unless
 * marked "(optional)".
 */
import { useContext, useId, type ReactNode } from "react";
import { FieldErrors, fieldId } from "@/components/action-form";
import { INPUT, INPUT_INVALID, INVALID_EDGE } from "@/components/input-style";
import { Select } from "@/components/select";

const HINT = "text-sm text-muted";
const ERROR = "text-sm font-medium text-danger";

/** The ids, messages and description of one field. */
function useField(name: string, hint: string | undefined) {
  const form = useContext(FieldErrors);
  const ownId = useId();
  const id = fieldId(form?.formId ?? ownId, name);
  const messages = form?.errors[name] ?? [];
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = messages.length > 0 ? `${id}-error` : undefined;
  return {
    id,
    hintId,
    errorId,
    messages,
    invalid: messages.length > 0,
    describedBy: [hintId, errorId].filter(Boolean).join(" ") || undefined,
  };
}

type Field = ReturnType<typeof useField>;

/** What every text box, list and date picker carries: its id, its description and whether it is in error. */
function controlProps(f: Field) {
  return {
    id: f.id,
    "aria-invalid": f.invalid || undefined,
    "aria-describedby": f.describedBy,
    className: f.invalid ? INPUT_INVALID : INPUT,
  };
}

function Optional() {
  return <span className="font-normal text-muted"> (optional)</span>;
}

function Label({ field, label, required }: { field: Field; label: string; required: boolean }) {
  return (
    <label htmlFor={field.id} className="font-medium">
      {label}
      {!required && <Optional />}
    </label>
  );
}

/** The hint, then the server's message when there is one. */
function Notes({ field, hint }: { field: Field; hint: string | undefined }) {
  return (
    <>
      {hint && (
        <p id={field.hintId} className={HINT}>
          {hint}
        </p>
      )}
      {field.errorId && (
        <p id={field.errorId} className={ERROR}>
          {field.messages.join(" ")}
        </p>
      )}
    </>
  );
}

export function TextField({
  name,
  label,
  defaultValue,
  maxLength,
  required = true,
  hint,
}: {
  name: string;
  label: string;
  defaultValue?: string;
  maxLength: number;
  required?: boolean;
  hint?: string;
}) {
  const f = useField(name, hint);
  return (
    <div className="flex flex-col gap-1">
      <Label field={f} label={label} required={required} />
      <input name={name} defaultValue={defaultValue} maxLength={maxLength} required={required} {...controlProps(f)} />
      <Notes field={f} hint={hint} />
    </div>
  );
}

export function SelectField({
  name,
  label,
  options,
  defaultValue,
  placeholder,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  defaultValue?: string;
  /** An empty first choice, so the visitor must pick one (the field is required). */
  placeholder?: string;
}) {
  const f = useField(name, undefined);
  return (
    <div className="flex flex-col gap-1">
      <Label field={f} label={label} required />
      <Select name={name} required defaultValue={defaultValue ?? (placeholder ? "" : undefined)} {...controlProps(f)}>
        {placeholder && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
      <Notes field={f} hint={undefined} />
    </div>
  );
}

export function TextArea({
  name,
  label,
  defaultValue,
  maxLength,
}: {
  name: string;
  label: string;
  defaultValue?: string;
  maxLength: number;
}) {
  const f = useField(name, undefined);
  return (
    <div className="flex flex-col gap-1">
      <Label field={f} label={label} required />
      <textarea name={name} defaultValue={defaultValue} maxLength={maxLength} required rows={5} {...controlProps(f)} />
      <Notes field={f} hint={undefined} />
    </div>
  );
}

export function NumberField({
  name,
  label,
  defaultValue,
  min,
  max,
  step,
  required = true,
  hint,
}: {
  name: string;
  label: string;
  defaultValue?: number | string;
  min: number;
  max: number;
  step: number | "any";
  required?: boolean;
  hint?: string;
}) {
  const f = useField(name, hint);
  return (
    <div className="flex flex-col gap-1">
      <Label field={f} label={label} required={required} />
      <input
        type="number"
        inputMode="decimal"
        name={name}
        defaultValue={defaultValue}
        min={min}
        max={max}
        step={step}
        required={required}
        {...controlProps(f)}
      />
      <Notes field={f} hint={hint} />
    </div>
  );
}

/** A YYYY-MM-DD date with the browser's date picker. */
export function DateField({
  name,
  label,
  min,
  max,
  hint,
  defaultValue,
  required = true,
}: {
  name: string;
  label: string;
  min: string;
  max: string;
  hint?: string;
  defaultValue?: string;
  /** False where an empty field means "no date". */
  required?: boolean;
}) {
  const f = useField(name, hint);
  return (
    <div className="flex flex-col gap-1">
      <Label field={f} label={label} required={required} />
      <input
        type="date"
        name={name}
        min={min}
        max={max}
        defaultValue={defaultValue}
        required={required}
        {...controlProps(f)}
      />
      <Notes field={f} hint={hint} />
    </div>
  );
}

export function CheckboxGroup({
  name,
  legend,
  options,
  checked = [],
  required = true,
  hint,
}: {
  name: string;
  legend: string;
  options: { value: string; label: string }[];
  checked?: string[];
  /** False where ticking none is an answer. Only the server checks: a browser can't require one of a group. */
  required?: boolean;
  hint?: string;
}) {
  const f = useField(name, hint);
  // ARIA allows `aria-invalid` on a tick box but not on the group, so each box carries it.
  return (
    <fieldset aria-describedby={f.describedBy} className="flex flex-col gap-2">
      <legend className="font-medium">
        {legend}
        {!required && <Optional />}
      </legend>
      {hint && (
        <p id={f.hintId} className={HINT}>
          {hint}
        </p>
      )}
      <div className={`grid grid-cols-1 gap-2 sm:grid-cols-2 ${f.invalid ? `rounded-lg p-3 ${INVALID_EDGE}` : ""}`}>
        {options.map((o, i) => (
          <label key={o.value} className="flex items-center gap-3">
            <input
              // The group has no control of its own, so its first box stands for it.
              id={i === 0 ? f.id : undefined}
              type="checkbox"
              name={name}
              value={o.value}
              defaultChecked={checked.includes(o.value)}
              aria-invalid={f.invalid || undefined}
              className="size-5 shrink-0"
            />
            <span className="min-w-0">{o.label}</span>
          </label>
        ))}
      </div>
      {f.errorId && (
        <p id={f.errorId} className={ERROR}>
          {f.messages.join(" ")}
        </p>
      )}
    </fieldset>
  );
}

/** The box to tick before a step that can't be undone. The browser asks for it, and the server checks it again. */
export function Confirm({ children }: { children: ReactNode }) {
  const f = useField("confirm", undefined);
  return (
    <div className="flex flex-col gap-1">
      <label className="flex items-center gap-3">
        <input
          id={f.id}
          type="checkbox"
          name="confirm"
          required
          aria-invalid={f.invalid || undefined}
          aria-describedby={f.describedBy}
          className="size-5 shrink-0"
        />
        <span className="min-w-0">{children}</span>
      </label>
      <Notes field={f} hint={undefined} />
    </div>
  );
}
