/** Inisial untuk avatar: huruf pertama dari dua kata pertama nama, huruf besar. "?" bila nama kosong. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return '?';
  return words
    .slice(0, 2)
    .map((word) => Array.from(word)[0].toLocaleUpperCase('id-ID'))
    .join('');
}
