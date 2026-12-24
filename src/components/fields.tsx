"use client";
/**
 * Labelled form inputs. Limits mirror src/lib/validation.ts; the server checks again.
 *
 * Inside an ActionForm each field reads the server's messages for its own name. A field in error gets a
 * red edge, its message underneath and `aria-invalid`. Its hint and its message are its description
 * (`aria-describedby`), so a screen reader reads them after the field's name rather than as part of it.
 * Fields are required unless marked "(optional)".
 */
import { useContext, useId } from "react";
import { FieldErrors } from "@/components/action-form";
import { INPUT, INPUT_INVALID } from "@/components/input-style";

const HINT = "text-sm text-zinc-600 dark:text-zinc-400";
const ERROR = "text-sm text-red-700 dark:text-red-400";

/** The ids, messages and description of one field. */
function useField(name: string, hint: string | undefined) {
  const form = useContext(FieldErrors);
  const ownId = useId();
  const id = `${form?.formId ?? ownId}-${name}`;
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

function Label({ field, label, required }: { field: Field; label: string; required: boolean }) {
  return (
    <label htmlFor={field.id} className="font-medium">
      {label}
      {!required && <span className="font-normal text-zinc-600 dark:text-zinc-400"> (optional)</span>}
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
      <select name={name} required defaultValue={defaultValue ?? (placeholder ? "" : undefined)} {...controlProps(f)}>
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
      </select>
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
  hint,
}: {
  name: string;
  legend: string;
  options: { value: string; label: string }[];
  checked?: string[];
  hint?: string;
}) {
  const f = useField(name, hint);
  // A group of tick boxes takes a description, but not aria-invalid (ARIA doesn't allow it on a group).
  return (
    <fieldset aria-describedby={f.describedBy} className="flex flex-col gap-2">
      <legend className="font-medium">{legend}</legend>
      {hint && (
        <p id={f.hintId} className={HINT}>
          {hint}
        </p>
      )}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <label key={o.value} className="flex items-center gap-2">
            <input
              type="checkbox"
              name={name}
              value={o.value}
              defaultChecked={checked.includes(o.value)}
              className="size-5"
            />
            <span>{o.label}</span>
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
