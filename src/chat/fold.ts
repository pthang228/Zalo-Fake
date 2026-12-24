// Bo dau de tim khong dau: "Hương" -> "huong". Nho ket qua tung ky tu: normalize() cham, ma chu nao cung lap lai.
const cache = new Map<string, string>();

export function foldChar(c: string): string {
  let f = cache.get(c);
  if (f === undefined) {
    f = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
    cache.set(c, f);
  }
  return f;
}

export function fold(s: string): string {
  let out = '';
  for (const c of s || '') out += foldChar(c);
  return out;
}
