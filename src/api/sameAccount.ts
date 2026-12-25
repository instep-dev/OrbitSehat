/** `sub` di dalam JWT; null bila bukan JWT yang bisa dibaca. */
function subjectOf(token: string): string | null {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { sub } = JSON.parse(atob(payload)) as { sub?: unknown };
    return typeof sub === 'string' ? sub : null;
  } catch {
    return null;
  }
}

/** Penjaga supaya token satu akun tidak pernah dipakai untuk permintaan akun lain. */
export function sameAccount(a: string, b: string): boolean {
  return subjectOf(a) === subjectOf(b);
}
