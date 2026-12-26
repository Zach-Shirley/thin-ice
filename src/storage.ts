// Saved data. Some browsers block storage; the game still plays, it just forgets.
export function load(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
export function save(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* storage blocked or full */ } }
