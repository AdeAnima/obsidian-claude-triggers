import { TIMEOUT_ERROR, type Job, type ClaudeResult } from "./types";

export type JobExecutor = (
  job: Job,
  done: (result: ClaudeResult | null, error: string | null) => void
) => void;

export interface QueueOptions {
  concurrency: number;
  maxQueueSize: number;
  executor: JobExecutor;
  onDrop?: (job: Job) => void;
  onJobComplete?: (job: Job, result: ClaudeResult | null, error: string | null) => void;
}

export class ExecutionQueue {
  private pending: Job[] = [];
  private running = 0;
  private opts: QueueOptions;

  constructor(opts: QueueOptions) {
    this.opts = opts;
  }

  get size(): number {
    return this.pending.length;
  }

  get activeCount(): number {
    return this.running;
  }

  peek(): Job | undefined {
    return this.pending[0];
  }

  enqueue(job: Job): boolean {
    // Deduplication: same trigger + same file → update prompt
    const existingIdx = this.pending.findIndex(
      (j) => j.triggerId === job.triggerId && j.filePath && j.filePath === job.filePath
    );
    if (existingIdx !== -1) {
      this.pending[existingIdx].prompt = job.prompt;
      this.pending[existingIdx].createdAt = job.createdAt;
      return true;
    }

    if (this.pending.length >= this.opts.maxQueueSize) {
      this.opts.onDrop?.(job);
      return false;
    }

    this.pending.push(job);
    this.drain();
    return true;
  }

  clear(): void {
    this.pending = [];
  }

  private drain(): void {
    while (this.running < this.opts.concurrency && this.pending.length > 0) {
      const job = this.pending.shift()!;
      job.status = "running";
      this.running++;

      this.opts.executor(job, (result, error) => {
        this.running--;
        job.status = error === TIMEOUT_ERROR ? "timed_out" : error ? "failed" : "completed";
        this.opts.onJobComplete?.(job, result, error);
        this.drain();
      });
    }
  }
}
