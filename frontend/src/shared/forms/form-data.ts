export const text = (data: FormData, key: string) =>
  String(data.get(key) ?? "");
export const nullable = (data: FormData, key: string) =>
  text(data, key) || null;
export const number = (data: FormData, key: string) => Number(text(data, key));
export const checked = (data: FormData, key: string) => data.has(key);
export const selected = (data: FormData, key: string) =>
  data.getAll(key).map(String);
