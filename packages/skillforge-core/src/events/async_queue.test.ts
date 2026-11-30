/**
 * Tests for the Async Hook Queue.
 *
 * Covers non-blocking enqueue, FIFO order, concurrency limit, failure isolation (7.5),
 * drain, counters, shutdown, and use together with the EventDispatcher (7.6).
 */
import { test } from "uvu";
import * as assert from "uvu/assert";
import { Logger, LogLevel } from "../utils/index.js";
import { EventRegistry } from "./event_registry.js";
import type { PhaseEventPayload, RegisteredHook } from "./event_registry.js";
import { EventDispatcher } from "./event_dispatcher.js";
import { AsyncHookQueueImpl, createAsyncHookQueue } from "./async_queue.js";

function quietLogger(): Logger {
  return new Logger("test", { level: LogLevel.NONE });
}

function makeQueue(concurrency?: number): AsyncHookQueueImpl {
  return concurrency === undefined
    ? new AsyncHookQueueImpl({ logger: quietLogger() })
    : new AsyncHookQueueImpl({ logger: quietLogger(), concurrency });
}

function payload(overrides: Partial<PhaseEventPayload> = {}): PhaseEventPayload {
  return {
    phase: "synthesis",
    event: "phase:complete",
    timestamp: new Date().toISOString(),
    ...overrides,
  };
}

let nextId = 0;
function hook(handler: RegisteredHook["handler"], extra: Partial<RegisteredHook> = {}): RegisteredHook {
  return {
    id: `h${++nextId}`,
    event: "phase:complete",
    phase: "*",
    handler,
    async: true,
    priority: 0,
    ...extra,
  };
}

/** A promise whose resolution the test controls. */
function gate(): { promise: Promise<void>; open: () => void } {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

/** Let all currently queued microtasks run. */
async function flush(times = 10): Promise<void> {
  for (let i = 0; i < times; i++) {
    await Promise.resolve();
  }
}

test("enqueue - returns immediately and does not run the handler inline", async () => {
  const queue = makeQueue();
  const calls: string[] = [];
  queue.enqueue(hook(() => void calls.push("ran")), payload());

  assert.equal(calls, []);
  assert.is(queue.pending(), 1);
  await queue.drain();
  assert.equal(calls, ["ran"]);
  assert.is(queue.pending(), 0);
  assert.is(queue.running(), 0);
});

test("enqueue - a slow hook does not block the caller", async () => {
  const queue = makeQueue();
  const g = gate();
  let finished = false;
  queue.enqueue(
    hook(async () => {
      await g.promise;
      finished = true;
    }),
    payload()
  );

  await flush();
  assert.is(queue.running(), 1);
  assert.is(finished, false);

  g.open();
  await queue.drain();
  assert.is(finished, true);
});

test("enqueue - runs hooks in FIFO order with the default concurrency of 1", async () => {
  const queue = makeQueue();
  const order: string[] = [];
  const g = gate();
  queue.enqueue(
    hook(async () => {
      order.push("a:start");
      await g.promise;
      order.push("a:end");
    }),
    payload()
  );
  queue.enqueue(hook(() => void order.push("b")), payload());
  queue.enqueue(hook(() => void order.push("c")), payload());

  await flush();
  assert.equal(order, ["a:start"]);
  assert.is(queue.running(), 1);
  assert.is(queue.pending(), 2);

  g.open();
  await queue.drain();
  assert.equal(order, ["a:start", "a:end", "b", "c"]);
});

test("enqueue - passes the payload to the handler", async () => {
  const queue = makeQueue();
  const seen: PhaseEventPayload[] = [];
  const p = payload({ skillId: "s1", phase: "pbt" });
  queue.enqueue(hook((x) => void seen.push(x)), p);
  await queue.drain();
  assert.is(seen[0], p);
});

test("concurrency - never exceeds the configured limit and starts in FIFO order", async () => {
  const queue = makeQueue(2);
  const started: number[] = [];
  const gates = [gate(), gate(), gate(), gate()];
  let active = 0;
  let maxActive = 0;

  gates.forEach((g, i) => {
    queue.enqueue(
      hook(async () => {
        started.push(i);
        active++;
        maxActive = Math.max(maxActive, active);
        await g.promise;
        active--;
      }),
      payload()
    );
  });

  await flush();
  assert.equal(started, [0, 1]);
  assert.is(queue.running(), 2);
  assert.is(queue.pending(), 2);

  gates[1]?.open();
  await flush();
  assert.equal(started, [0, 1, 2]);

  gates[0]?.open();
  gates[2]?.open();
  gates[3]?.open();
  await queue.drain();
  assert.equal(started, [0, 1, 2, 3]);
  assert.is(maxActive, 2);
  assert.is(queue.stats().completed, 4);
});

test("failure - a throwing hook is recorded and the queue continues (7.5)", async () => {
  const queue = makeQueue();
  const calls: string[] = [];
  queue.enqueue(
    hook(
      () => {
        throw new TypeError("sync boom");
      },
      { id: "bad-sync", name: "Bad Sync" }
    ),
    payload({ phase: "pbt", event: "phase:failure" })
  );
  queue.enqueue(hook(() => Promise.reject(new Error("async boom")), { id: "bad-async" }), payload());
  queue.enqueue(hook(() => Promise.reject("just a string"), { id: "bad-string" }), payload());
  queue.enqueue(hook(() => void calls.push("good")), payload());

  await queue.drain();

  assert.equal(calls, ["good"]);
  const stats = queue.stats();
  assert.is(stats.completed, 1);
  assert.is(stats.failed, 3);
  assert.is(queue.running(), 0);

  const failures = queue.failures();
  assert.equal(
    failures.map((f) => f.hookId),
    ["bad-sync", "bad-async", "bad-string"]
  );
  assert.is(failures[0]?.message, "sync boom");
  assert.is(failures[0]?.errorName, "TypeError");
  assert.is(failures[0]?.hookName, "Bad Sync");
  assert.is(failures[0]?.phase, "pbt");
  assert.is(failures[0]?.event, "phase:failure");
  assert.is(failures[1]?.message, "async boom");
  assert.is(failures[2]?.message, "just a string");
  assert.is(failures[2]?.errorName, undefined);
});

test("failure - the failure is logged through the Logger", async () => {
  const lines: string[] = [];
  const stream = { write: (s: string) => (lines.push(s), true) } as unknown as NodeJS.WriteStream;
  const logger = new Logger("test", { level: LogLevel.ERROR, colors: false, outputStream: stream });
  const queue = new AsyncHookQueueImpl({ logger });

  queue.enqueue(
    hook(() => {
      throw new Error("kaput");
    }, { id: "noisy" }),
    payload()
  );
  await queue.drain();

  assert.is(lines.length, 1);
  assert.match(lines[0] ?? "", /noisy/);
  assert.match(lines[0] ?? "", /kaput/);
});

test("failure - recorded failures are capped at maxRecordedFailures", async () => {
  const queue = new AsyncHookQueueImpl({ logger: quietLogger(), maxRecordedFailures: 2 });
  for (let i = 0; i < 4; i++) {
    queue.enqueue(
      hook(() => {
        throw new Error(`e${i}`);
      }),
      payload()
    );
  }
  await queue.drain();
  assert.is(queue.stats().failed, 4);
  assert.equal(
    queue.failures().map((f) => f.message),
    ["e2", "e3"]
  );
});

test("drain - resolves immediately when nothing is queued", async () => {
  const queue = makeQueue();
  await queue.drain();
  assert.is(queue.stats().completed, 0);
});

test("drain - waits for running and pending hooks", async () => {
  const queue = makeQueue();
  const g = gate();
  const done: string[] = [];
  queue.enqueue(
    hook(async () => {
      await g.promise;
      done.push("a");
    }),
    payload()
  );
  queue.enqueue(hook(() => void done.push("b")), payload());

  let drained = false;
  const drainPromise = queue.drain().then(() => {
    drained = true;
  });
  await flush();
  assert.is(drained, false);

  g.open();
  await drainPromise;
  assert.is(drained, true);
  assert.equal(done, ["a", "b"]);
});

test("drain - does not wait for hooks queued after the call", async () => {
  const queue = makeQueue();
  const first = gate();
  const second = gate();
  queue.enqueue(hook(() => first.promise), payload());
  const drainPromise = queue.drain();
  queue.enqueue(hook(() => second.promise), payload());

  first.open();
  await drainPromise;

  assert.is(queue.stats().completed, 1);
  await flush();
  assert.is(queue.running(), 1);

  second.open();
  await queue.drain();
  assert.is(queue.stats().completed, 2);
});

test("drain - with concurrency > 1 waits for an earlier slow hook even if later ones finish first", async () => {
  const queue = makeQueue(2);
  const slow = gate();
  queue.enqueue(hook(() => slow.promise), payload());
  queue.enqueue(hook(() => undefined), payload());

  let drained = false;
  const drainPromise = queue.drain().then(() => {
    drained = true;
  });
  await flush();
  assert.is(queue.stats().completed, 1);
  assert.is(drained, false);

  slow.open();
  await drainPromise;
  assert.is(queue.stats().completed, 2);
});

test("stats - reports completed, failed, pending, running", async () => {
  const queue = makeQueue();
  const g = gate();
  queue.enqueue(hook(() => g.promise), payload());
  queue.enqueue(
    hook(() => {
      throw new Error("x");
    }),
    payload()
  );
  queue.enqueue(hook(() => undefined), payload());

  assert.equal(queue.stats(), {
    completed: 0,
    failed: 0,
    pending: 3,
    running: 0,
    rejected: 0,
    shutdown: false,
  });

  await flush();
  assert.equal(queue.stats(), {
    completed: 0,
    failed: 0,
    pending: 2,
    running: 1,
    rejected: 0,
    shutdown: false,
  });

  g.open();
  await queue.drain();
  assert.equal(queue.stats(), {
    completed: 2,
    failed: 1,
    pending: 0,
    running: 0,
    rejected: 0,
    shutdown: false,
  });
});

test("shutdown - stops accepting new hooks but finishes queued ones", async () => {
  const queue = makeQueue();
  const calls: string[] = [];
  queue.enqueue(hook(() => void calls.push("before")), payload());

  const done = queue.shutdown();
  assert.is(queue.isShutdown(), true);
  queue.enqueue(hook(() => void calls.push("after")), payload());
  await done;
  await queue.drain();

  assert.equal(calls, ["before"]);
  const stats = queue.stats();
  assert.is(stats.completed, 1);
  assert.is(stats.rejected, 1);
  assert.is(stats.shutdown, true);

  await queue.shutdown();
});

test("enqueue - never throws on invalid input", async () => {
  const queue = makeQueue();
  assert.not.throws(() => queue.enqueue(null as unknown as RegisteredHook, payload()));
  assert.not.throws(() =>
    queue.enqueue({ id: "nohandler" } as unknown as RegisteredHook, payload())
  );
  assert.is(queue.stats().rejected, 2);
  assert.is(queue.pending(), 0);
  await queue.drain();
});

test("enqueue - survives a logger that throws", async () => {
  const badLogger = {
    warn: () => {
      throw new Error("log fail");
    },
    error: () => {
      throw new Error("log fail");
    },
  } as unknown as Logger;
  const queue = new AsyncHookQueueImpl({ logger: badLogger });
  const calls: string[] = [];
  queue.enqueue(
    hook(() => {
      throw new Error("x");
    }),
    payload()
  );
  queue.enqueue(hook(() => void calls.push("ok")), payload());
  await queue.drain();
  assert.equal(calls, ["ok"]);
  assert.is(queue.stats().failed, 1);
});

test("constructor - rejects an invalid concurrency", () => {
  assert.throws(() => new AsyncHookQueueImpl({ concurrency: 0 }), /concurrency/);
  assert.throws(() => new AsyncHookQueueImpl({ concurrency: 1.5 }), /concurrency/);
  assert.throws(() => new AsyncHookQueueImpl({ concurrency: Number.NaN }), /concurrency/);
  assert.ok(createAsyncHookQueue({ concurrency: 3 }));
});

test("EventDispatcher + AsyncHookQueueImpl - async hooks are queued and run in the background", async () => {
  const registry = new EventRegistry();
  const queue = makeQueue();
  const dispatcher = new EventDispatcher(registry, { logger: quietLogger(), asyncQueue: queue });
  const order: string[] = [];
  const g = gate();

  registry.onPhaseComplete("synthesis", () => void order.push("sync"), { priority: 0 });
  registry.onPhaseComplete(
    "synthesis",
    async () => {
      await g.promise;
      order.push("async-slow");
    },
    { async: true, priority: 1 }
  );
  registry.onPhaseComplete(
    "synthesis",
    () => {
      throw new Error("async fail");
    },
    { async: true, priority: 2 }
  );
  registry.onPhaseComplete("synthesis", () => void order.push("async-last"), {
    async: true,
    priority: 3,
  });

  // dispatch resolves while the slow async hook is still blocked.
  const result = await dispatcher.dispatchPhaseComplete("synthesis", { skillId: "s1" });

  assert.is(result.ran, 1);
  assert.is(result.queued, 3);
  assert.is(result.failed, 0);
  assert.equal(order, ["sync"]);

  g.open();
  await queue.drain();

  assert.equal(order, ["sync", "async-slow", "async-last"]);
  assert.is(queue.stats().completed, 2);
  assert.is(queue.stats().failed, 1);
});

test.run();
