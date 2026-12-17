export type SelectedGame = "city" | "yard" | "timetable";
const GAME_KEY = "layout.game";

export function readSelectedGame(): SelectedGame | null {
  try {
    const saved = localStorage.getItem(GAME_KEY);
    if (saved === "city" || saved === "yard" || saved === "timetable") return saved;
    const previous = sessionStorage.getItem(GAME_KEY);
    if (previous === "city" || previous === "yard" || previous === "timetable") {
      persistSelectedGame(previous);
      return previous;
    }
  } catch {
    // Browsers can disable storage.
  }
  return null;
}

export function persistSelectedGame(game: SelectedGame) {
  try { localStorage.setItem(GAME_KEY, game); }
  catch { /* The React state still keeps the choice for this page. */ }
}
