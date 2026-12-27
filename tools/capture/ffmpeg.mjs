import { spawn } from 'node:child_process';
import { rename } from 'node:fs/promises';

/** Starts an ffmpeg that writes one MP4 file, from its arguments and any frames it is given. */
export function encoder(args, file) {
  // An interrupted film keeps this name, so it never passes for a finished one.
  const partial = file.replace(/\.mp4$/, '.partial.mp4');
  const child = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args, partial], { stdio: ['pipe', 'inherit', 'inherit'] });
  // A failed encoder closes the pipe. How it ended, not the broken pipe, is the error to show.
  child.stdin.on('error', () => {});
  const finished = new Promise((resolve, reject) => {
    child.on('error', reject);
    // A process that a signal ended has no exit code.
    child.on('close', (code, signal) => code === 0 ? resolve()
      : reject(new Error(signal ? `ffmpeg was stopped by ${signal}` : `ffmpeg failed with code ${code}`)));
  });
  finished.catch(() => {});
  return {
    async write(frame) {
      const broken = await new Promise(resolve => { child.stdin.write(frame, resolve); });
      if (!broken) return;
      await finished;
      throw new Error('ffmpeg stopped reading before the last frame', { cause: broken });
    },
    async finish() {
      child.stdin.end();
      await finished;
      await rename(partial, file);
    },
    /** Lets go of an ffmpeg that will get no more frames. */
    release() { child.stdin.destroy(); },
  };
}
