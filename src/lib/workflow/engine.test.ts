import { expect, it } from "vitest";
import { claimNext, finishRun, pauseRun, reserveCost, resumeRun, type WorkflowSnapshot } from "@/lib/workflow/engine";

function queued(id: string): WorkflowSnapshot {
  return { id, channelId: "channel-a", status: "QUEUED", leaseOwner: null, leaseUntil: null, fence: 0, outcome: null };
}

it("lets only one worker claim a queued run", () => {
  const first = claimNext([queued("run-1")], "worker-a", 1_000, 500);
  const second = claimNext(first.runs, "worker-b", 1_100, 500);
  expect(first.claimed?.leaseOwner).toBe("worker-a");
  expect(first.claimed?.fence).toBe(1);
  expect(second.claimed).toBeNull();
});

it("keeps the claim after the browser closes and reclaims it on restart", () => {
  const closed = claimNext([queued("run-1")], "worker-a", 1_000, 500);
  expect(closed.runs[0]).toMatchObject({ status: "RUNNING", leaseOwner: "worker-a", fence: 1 });
  expect(claimNext(closed.runs, "worker-b", 1_499, 500).claimed).toBeNull();
  const restarted = claimNext(closed.runs, "worker-b", 1_500, 500);
  expect(restarted.claimed).toMatchObject({ leaseOwner: "worker-b", fence: 2 });
  expect(() => finishRun(restarted.claimed!, 1, "known")).toThrow(/Stale/);
});

it("reclaims a run after the worker lease expires", () => {
  const first = claimNext([queued("run-1")], "worker-a", 1_000, 500);
  const restarted = claimNext(first.runs, "worker-b", 1_500, 500);
  expect(restarted.claimed?.leaseOwner).toBe("worker-b");
  expect(restarted.claimed?.fence).toBe(2);
  expect(() => finishRun(restarted.claimed!, 1, "known")).toThrow(/Stale/);
});

it("does not claim a paused or unknown run", () => {
  const paused = pauseRun(queued("run-1"));
  expect(claimNext([paused], "worker-a", 1_000, 500).claimed).toBeNull();
  const running = claimNext([resumeRun(paused)], "worker-a", 1_000, 500).claimed!;
  const unknown = finishRun(running, running.fence, "unknown");
  expect(unknown.status).toBe("UNKNOWN");
  expect(claimNext([unknown], "worker-b", 2_000, 500).claimed).toBeNull();
});

it("rejects a second reservation that would pass the cap", () => {
  const first = reserveCost({ capMinor: 10, reservedMinor: 0 }, 6);
  expect(first.reservedMinor).toBe(6);
  expect(() => reserveCost(first, 6)).toThrow(/cap/);
  expect(() => reserveCost({ capMinor: 0, reservedMinor: 0 }, 1)).toThrow(/cap/);
});
