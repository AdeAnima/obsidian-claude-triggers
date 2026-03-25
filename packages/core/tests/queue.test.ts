import { describe, it, expect, vi, beforeEach } from "vitest";
import { ExecutionQueue } from "../src/queue";
import { TIMEOUT_ERROR, type Job } from "../src/types";

function makeJob(overrides: Partial<Job> = {}): Job {
  return {
    id: crypto.randomUUID(),
    triggerId: "t1",
    triggerName: "Test",
    prompt: "test prompt",
    status: "pending",
    vaultPath: "/vault",
    timeoutSeconds: 60,
    retryOnFailure: false,
    resumable: false,
    createdAt: Date.now(),
    ...overrides,
  };
}

describe("ExecutionQueue", () => {
  let executor: ReturnType<typeof vi.fn>;
  let queue: ExecutionQueue;

  beforeEach(() => {
    executor = vi.fn((_job, done) => {
      setTimeout(() => done(null, null), 10);
    });
    queue = new ExecutionQueue({ concurrency: 1, maxQueueSize: 5, executor });
  });

  it("executes a single job", async () => {
    const job = makeJob();
    queue.enqueue(job);
    await vi.waitFor(() => expect(executor).toHaveBeenCalledOnce());
  });

  it("respects concurrency limit", async () => {
    let running = 0;
    let maxRunning = 0;
    executor.mockImplementation((_job: Job, done: (r: null, e: null) => void) => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      setTimeout(() => { running--; done(null, null); }, 50);
    });

    queue.enqueue(makeJob());
    queue.enqueue(makeJob());
    queue.enqueue(makeJob());

    await vi.waitFor(() => expect(executor).toHaveBeenCalledTimes(3), { timeout: 500 });
    expect(maxRunning).toBe(1);
  });

  it("drops jobs when queue is full", () => {
    const onDrop = vi.fn();
    queue = new ExecutionQueue({
      concurrency: 0, // never start processing
      maxQueueSize: 2,
      executor,
      onDrop,
    });
    queue.enqueue(makeJob());
    queue.enqueue(makeJob());
    const dropped = makeJob();
    queue.enqueue(dropped);
    expect(onDrop).toHaveBeenCalledWith(dropped);
  });

  it("deduplicates jobs with same trigger+file", () => {
    queue = new ExecutionQueue({ concurrency: 0, maxQueueSize: 5, executor });
    queue.enqueue(makeJob({ triggerId: "t1", filePath: "a.md", prompt: "old" }));
    queue.enqueue(makeJob({ triggerId: "t1", filePath: "a.md", prompt: "new" }));
    expect(queue.size).toBe(1);
    expect(queue.peek()?.prompt).toBe("new");
  });

  it("sets timed_out status when error is 'Process timed out'", async () => {
    const onJobComplete = vi.fn();
    executor.mockImplementation((_job: Job, done: (r: null, e: string) => void) => {
      setTimeout(() => done(null, TIMEOUT_ERROR), 10);
    });
    queue = new ExecutionQueue({ concurrency: 1, maxQueueSize: 5, executor, onJobComplete });

    const job = makeJob();
    queue.enqueue(job);

    await vi.waitFor(() => expect(onJobComplete).toHaveBeenCalledOnce());
    expect(job.status).toBe("timed_out");
  });

  it("sets failed status for non-timeout errors", async () => {
    const onJobComplete = vi.fn();
    executor.mockImplementation((_job: Job, done: (r: null, e: string) => void) => {
      setTimeout(() => done(null, "Something went wrong"), 10);
    });
    queue = new ExecutionQueue({ concurrency: 1, maxQueueSize: 5, executor, onJobComplete });

    const job = makeJob();
    queue.enqueue(job);

    await vi.waitFor(() => expect(onJobComplete).toHaveBeenCalledOnce());
    expect(job.status).toBe("failed");
  });
});
