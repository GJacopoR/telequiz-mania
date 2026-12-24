// Cloudflare's free quota starts again at midnight UTC, which is another hour here in winter and in summer.
// The answer is on the clock of the device that shows it.
export const resetTime = (now = new Date()) =>
  new Date(new Date(now).setUTCHours(24, 0, 0, 0)).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
