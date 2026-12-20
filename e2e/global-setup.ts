import { spawn } from 'node:child_process';

// WebKit stops rendering when macOS turns the display off, and every test would time out.
export default function keepDisplayAwake() {
  if (process.platform === 'darwin') spawn('caffeinate', ['-d', '-w', `${process.pid}`], { stdio: 'ignore' }).unref();
}
