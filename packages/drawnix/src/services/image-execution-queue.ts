export interface ImageDimensions {
  size?: unknown;
  resolution?: unknown;
  imageSize?: unknown;
  image_size?: unknown;
  quality?: unknown;
}

/** Use only the selected output parameters. Prompts and available model options are irrelevant. */
export function imageConcurrency(options: ImageDimensions = {}): number {
  let longest = 0;
  for (const value of [options.size, options.resolution, options.imageSize, options.image_size, options.quality]) {
    const text = String(value ?? '').trim();
    const k = /^(\d+)\s*k$/i.exec(text);
    const pixels = /^(\d{3,5})(?:\s*[x×]\s*(\d{3,5}))?$/i.exec(text);
    if (k) longest = Math.max(longest, Number(k[1]) * 1024);
    if (pixels) longest = Math.max(longest, Number(pixels[1]), Number(pixels[2] || 0));
  }
  return longest >= 7680 ? 1 : longest >= 3840 ? 2 : 3;
}

/** A positive guarantee that the job never reached the submit callback. */
export class QueuedImageCancelled extends Error {
  name = 'AbortError';
  constructor() { super('已取消排队，未发送生成请求'); }
}

interface WaitingJob {
  id: string;
  limit: number;
  cancel(): void;
  start(): void;
}

export class ImageExecutionQueue {
  private readonly waiting: WaitingJob[] = [];
  private readonly running = new Set<WaitingJob>();
  private readonly listeners = new Set<() => void>();
  private state = { waiting: [] as string[], running: 0, paused: false, online: true };

  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  run<T>(id: string, limit: number, work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) return Promise.reject(new QueuedImageCancelled());
    return new Promise<T>((resolve, reject) => {
      const abort = () => this.remove(job);
      const release = () => {
        this.running.delete(job);
        this.drain();
      };
      const job: WaitingJob = {
        id, limit,
        cancel: () => {
          signal?.removeEventListener('abort', abort);
          reject(new QueuedImageCancelled());
        },
        start: () => {
          signal?.removeEventListener('abort', abort);
          // Never release a running slot just because the caller stopped waiting.
          Promise.resolve().then(work).finally(release).then(resolve, reject);
        },
      };
      this.waiting.push(job);
      signal?.addEventListener('abort', abort, { once: true });
      this.drain();
    });
  }

  setPaused(paused: boolean) {
    this.state = { ...this.state, paused };
    this.drain();
  }

  setOnline(online: boolean) {
    this.state = { ...this.state, online };
    this.drain();
  }

  prioritize(id: string) {
    const index = this.waiting.findIndex(item => item.id === id);
    if (index <= 0) return;
    this.waiting.unshift(...this.waiting.splice(index, 1));
    this.drain();
  }

  cancel(id: string) {
    const job = this.waiting.find(item => item.id === id);
    if (job) this.remove(job);
  }

  private remove(job: WaitingJob) {
    const index = this.waiting.indexOf(job);
    if (index < 0) return;
    this.waiting.splice(index, 1);
    job.cancel();
    this.drain();
  }

  private drain() {
    // FIFO also prevents a continuous stream of small jobs starving an 8K job.
    while (!this.state.paused && this.state.online && this.waiting.length) {
      const next = this.waiting[0];
      const limit = Math.min(next.limit, ...Array.from(this.running, job => job.limit));
      if (this.running.size >= limit) break;
      this.waiting.shift();
      this.running.add(next);
      next.start();
    }
    this.state = { ...this.state, waiting: this.waiting.map(job => job.id), running: this.running.size };
    this.listeners.forEach(listener => listener());
  }
}

export const imageExecutionQueue = new ImageExecutionQueue();
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  imageExecutionQueue.setOnline(window.navigator?.onLine !== false);
  window.addEventListener('offline', () => imageExecutionQueue.setOnline(false));
  window.addEventListener('online', () => imageExecutionQueue.setOnline(true));
}
