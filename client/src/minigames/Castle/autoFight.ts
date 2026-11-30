/** Tự Đánh (V): attack the nearest monster in range by itself. Remembered per browser. */
const KEY = 'sp.autoFight';

function load(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export const autoFight = {
  on: load(),
  toggle(): void {
    this.on = !this.on;
    try {
      localStorage.setItem(KEY, this.on ? '1' : '0');
    } catch {
      // storage blocked: still works for this visit
    }
  },
};
