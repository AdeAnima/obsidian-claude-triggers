export function shouldRunAt(cron: string, date: Date): boolean {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return false;

  const [minExpr, hourExpr, domExpr, monthExpr, dowExpr] = parts;
  const minute = date.getMinutes();
  const hour = date.getHours();
  const dayOfMonth = date.getDate();
  const month = date.getMonth() + 1;
  const dayOfWeek = date.getDay(); // 0=Sunday

  // Cron allows 7 for Sunday, but getDay() returns 0. Check both values on Sunday.
  const dowMatch =
    matchField(dowExpr, dayOfWeek, 0, 7) ||
    (dayOfWeek === 0 && matchField(dowExpr, 7, 0, 7));

  return (
    matchField(minExpr, minute, 0, 59) &&
    matchField(hourExpr, hour, 0, 23) &&
    matchField(domExpr, dayOfMonth, 1, 31) &&
    matchField(monthExpr, month, 1, 12) &&
    dowMatch
  );
}

function matchField(expr: string, value: number, _min: number, _max: number): boolean {
  if (expr === "*") return true;

  // Handle step: */N
  if (expr.startsWith("*/")) {
    const step = parseInt(expr.slice(2), 10);
    return value % step === 0;
  }

  // Handle range: A-B
  if (expr.includes("-")) {
    const [start, end] = expr.split("-").map(Number);
    return value >= start && value <= end;
  }

  // Handle list: A,B,C
  if (expr.includes(",")) {
    return expr.split(",").map(Number).includes(value);
  }

  // Exact match
  return parseInt(expr, 10) === value;
}

export class TriggerScheduler {
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private lastFiredMinute: string | null = null;
  private onTick: (now: Date) => void;

  constructor(onTick: (now: Date) => void) {
    this.onTick = onTick;
  }

  start(): void {
    // Tick every 15s to avoid missing minutes on wake (review amendment #8)
    this.intervalId = setInterval(() => {
      const now = new Date();
      const minuteKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}-${String(now.getMinutes()).padStart(2, "0")}`;
      if (minuteKey === this.lastFiredMinute) return;
      this.lastFiredMinute = minuteKey;
      this.onTick(now);
    }, 15_000);
  }

  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }
}
