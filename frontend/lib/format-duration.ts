const duration = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });

export function formatDuration(milliseconds: number) {
  if (milliseconds > 0 && milliseconds < 1) return "< 1 ms";
  if (milliseconds < 1000) return `${duration.format(milliseconds)} ms`;
  if (milliseconds < 60_000) return `${duration.format(milliseconds / 1000)} giây`;
  if (milliseconds < 3_600_000) return `${duration.format(milliseconds / 60_000)} phút`;
  return `${duration.format(milliseconds / 3_600_000)} giờ`;
}
