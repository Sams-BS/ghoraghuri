/* Draws every frame of the film and packs it into an MP4, all on this device. */
export const FPS = 30;
export async function canEncode() {
  if (!('VideoEncoder' in window)) return null;
  const mb = await import('../../vendor/mediabunny-1.66.8.min.js');
  return mb;
}
export async function makeVideo(film, { onProgress, stopped }) {
  const mb = await canEncode();
  if (!mb) throw new Error('unsupported');
  const { W, H, T } = film.F;
  let k = 0,
    rate = 0;
  for (const [s, r] of [
    [1, 9e6],
    [2 / 3, 5e6],
    [0.5, 3e6],
  ]) {
    const w = Math.round((W * s) / 2) * 2,
      h = Math.round((H * s) / 2) * 2;
    if (await mb.canEncodeVideo('avc', { width: w, height: h, bitrate: r })) {
      k = s;
      rate = r;
      break;
    }
  }
  if (!k) throw new Error('unsupported');
  const e = document.createElement('canvas');
  e.width = Math.round((W * k) / 2) * 2;
  e.height = Math.round((H * k) / 2) * 2;
  const g = e.getContext('2d', { alpha: false });
  const out = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new mb.BufferTarget() });
  const src = new mb.CanvasSource(e, { codec: 'avc', bitrate: rate, keyFrameInterval: 2 });
  out.addVideoTrack(src, { frameRate: FPS });
  const N = Math.round(T * FPS),
    check = () => {
      if (stopped()) throw new Error('stopped');
    };
  try {
    await out.start();
    let ahead = -1;
    for (let i = 0; i < N; i++) {
      const t = i / FPS;
      if (t + 3 > ahead) {
        ahead = Math.max(ahead, t) + 0.25;
        film.ahead(Math.min(T, ahead));
      }
      await film.need(t);
      check();
      film.draw(g, t, k);
      await src.add(t, 1 / FPS);
      check();
      if (i % 5 === 0) {
        onProgress((i + 1) / N, e);
        await new Promise((r) => setTimeout(r));
      }
    }
    onProgress(1, e);
    await out.finalize();
  } catch (x) {
    try {
      await out.cancel();
    } catch {
      /* already closed */
    }
    throw x;
  }
  return { blob: new Blob([out.target.buffer], { type: 'video/mp4' }), w: e.width, h: e.height, T: N / FPS };
}
