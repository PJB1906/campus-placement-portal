/** Labelled form inputs. Limits mirror src/lib/validation.ts; the server checks again. */

/** The look of every text box and list; the filter forms on two pages use it too. */
export const INPUT =
  "w-full rounded border border-zinc-500 bg-white px-3 py-2 text-base dark:border-zinc-400 dark:bg-zinc-900";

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
  return (
    <label className="flex flex-col gap-1">
      <span className="font-medium">
        {label}
        {!required && <span className="font-normal text-zinc-600 dark:text-zinc-400"> (optional)</span>}
      </span>
      <input name={name} defaultValue={defaultValue} maxLength={maxLength} required={required} className={INPUT} />
      {hint && <span className="text-sm text-zinc-600 dark:text-zinc-400">{hint}</span>}
    </label>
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
  return (
    <label className="flex flex-col gap-1">
      <span className="font-medium">{label}</span>
      <select name={name} required defaultValue={defaultValue ?? (placeholder ? "" : undefined)} className={INPUT}>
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
    </label>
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
  return (
    <label className="flex flex-col gap-1">
      <span className="font-medium">{label}</span>
      <textarea name={name} defaultValue={defaultValue} maxLength={maxLength} required rows={5} className={INPUT} />
    </label>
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
  return (
    <label className="flex flex-col gap-1">
      <span className="font-medium">
        {label}
        {!required && <span className="font-normal text-zinc-600 dark:text-zinc-400"> (optional)</span>}
      </span>
      <input
        type="number"
        inputMode="decimal"
        name={name}
        defaultValue={defaultValue}
        min={min}
        max={max}
        step={step}
        required={required}
        className={INPUT}
      />
      {hint && <span className="text-sm text-zinc-600 dark:text-zinc-400">{hint}</span>}
    </label>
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
  return (
    <label className="flex flex-col gap-1">
      <span className="font-medium">{label}</span>
      <input
        type="date"
        name={name}
        min={min}
        max={max}
        defaultValue={defaultValue}
        required={required}
        className={INPUT}
      />
      {hint && <span className="text-sm text-zinc-600 dark:text-zinc-400">{hint}</span>}
    </label>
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
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="font-medium">{legend}</legend>
      {hint && <p className="text-sm text-zinc-600 dark:text-zinc-400">{hint}</p>}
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
    </fieldset>
  );
}
