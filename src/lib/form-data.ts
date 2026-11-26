/**
 * FormData to a plain object for Zod. Fields that can repeat (checkbox groups) are listed in
 * `listFields` and always become arrays, even when nothing was ticked.
 */
export function formToObject(formData: FormData, listFields: readonly string[] = []): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of formData.entries()) {
    if (!listFields.includes(key)) result[key] = value;
  }
  for (const key of listFields) result[key] = formData.getAll(key);
  return result;
}
