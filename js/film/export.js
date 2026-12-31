/* Draws every frame of the film and packs it into an MP4, all on this device. */
export const FPS = 30;
const MB = 1024 * 1024;
const SIZE_GOAL = 44 * MB; // Android won't share a file over 50 MB, so stay well below that
const STUCK = 20; // seconds without a finished frame before trying another way
const LITTLE_MEMORY = (navigator.deviceMemory || 8) < 4;

/* Ways to make the video, best first. Some phones say they can do one and then fail, so the next
   is tried. The last ones use VP9, for phones that can't make H.264 at all. */
const WAYS = [
  { codec: 'avc', scale: 1, rate: 9e6 },
  { codec: 'avc', scale: 2 / 3, rate: 5e6 },
  { codec: 'avc', scale: 2 / 3, rate: 5e6, hardwareAcceleration: 'prefer-software' },
  { codec: 'avc', scale: 0.5, rate: 3e6 },
  { codec: 'vp9', scale: 2 / 3, rate: 4e6 },
  { codec: 'vp9', scale: 0.5, rate: 2.5e6 },
].filter((way) => !LITTLE_MEMORY || way.scale < 1);

const even = (n) => Math.round(n / 2) * 2;

/* Collects the file in pieces. The browser can move finished pieces out of memory. */
function fileInPieces() {
  const pieces = [];
  const fixes = []; // parts of the header, written again at the end
  let length = 0;
  const stream = new WritableStream({
    write({ data, position }) {
      if (position < length) {
        const inside = Math.min(data.length, length - position);
        fixes.push([position, data.slice(0, inside)]);
        if (inside === data.length) return;
        data = data.subarray(inside);
        position = length;
      }
      if (position > length) pieces.push(new Uint8Array(position - length));
      pieces.push(new Blob([data]));
      length = position + data.length;
    },
  });
  const finish = (type) => {
    let file = new Blob(pieces, { type });
    for (const [at, data] of fixes) file = new Blob([file.slice(0, at), data, file.slice(at + data.length)], { type });
    return file;
  };
  return { stream, finish };
}

/* Fails if the encoder stops answering. Time spent in the background doesn't count. */
function orStuck(work) {
  let timer;
  const stuck = new Promise((_, fail) => {
    let seconds = 0;
    timer = setInterval(() => {
      if (!document.hidden && ++seconds >= STUCK) fail(new Error('stuck'));
    }, 1000);
  });
  return Promise.race([work, stuck]).finally(() => clearInterval(timer));
}

async function encode(mb, film, way, { onProgress, stopped }) {
  const { W, H, T } = film.F;
  const canvas = document.createElement('canvas');
  canvas.width = even(W * way.scale);
  canvas.height = even(H * way.scale);
  const g = canvas.getContext('2d', { alpha: false });
  const frames = Math.round(T * FPS);
  const file = fileInPieces();
  const out = new mb.Output({
    format: new mb.Mp4OutputFormat({ fastStart: 'reserve' }),
    target: new mb.StreamTarget(file.stream, { chunked: true, chunkSize: 4 * MB }),
  });
  const { codec, rate, hardwareAcceleration } = way;
  const source = new mb.CanvasSource(canvas, { codec, bitrate: rate, keyFrameInterval: 2, hardwareAcceleration });
  out.addVideoTrack(source, { frameRate: FPS, maximumPacketCount: frames + 10 });
  const check = () => {
    if (stopped()) throw new Error('stopped');
  };
  try {
    await out.start();
    let ahead = -1;
    for (let i = 0; i < frames; i++) {
      const t = i / FPS;
      if (t + 3 > ahead) {
        ahead = Math.max(ahead, t) + 0.25;
        film.ahead(Math.min(T, ahead));
      }
      await film.need(t);
      check();
      film.draw(g, t, way.scale);
      await orStuck(source.add(t, 1 / FPS));
      check();
      if (i % 5 === 0) {
        onProgress((i + 1) / frames, canvas);
        await new Promise((next) => setTimeout(next));
      }
    }
    onProgress(1, canvas);
    await orStuck(out.finalize());
    const blob = file.finish('video/mp4');
    if (blob.size < 10000) throw new Error('nothing was encoded');
    return { blob, w: canvas.width, h: canvas.height, T: frames / FPS, codec };
  } catch (error) {
    // Not waited for: a stuck encoder may never answer.
    out.cancel().catch(() => {});
    throw error;
  } finally {
    canvas.width = canvas.height = 1; // hands the memory back on phones
  }
}

export async function makeVideo(film, options) {
  if (!('VideoEncoder' in window)) throw new Error('unsupported');
  const mb = await import('../../vendor/mediabunny-1.66.8.min.js');
  const { W, H, T } = film.F;
  let failure = new Error('unsupported');
  for (const step of WAYS) {
    const way = { ...step, rate: Math.min(step.rate, Math.floor((SIZE_GOAL * 8) / T)) };
    const { codec, rate, scale, hardwareAcceleration } = way;
    const config = { width: even(W * scale), height: even(H * scale), bitrate: rate, hardwareAcceleration };
    if (!(await mb.canEncodeVideo(codec, config).catch(() => false))) continue;
    try {
      return await encode(mb, film, way, options);
    } catch (error) {
      if (error.message === 'stopped') throw error;
      console.warn(`Making the video at ${config.width} × ${config.height} (${codec}) didn’t work`, error);
      failure = error;
      options.onRetry();
    }
  }
  throw failure;
}
