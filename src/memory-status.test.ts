import { execFileSync } from "node:child_process";
import memoryModule, { memoryStatus } from "./index";
import { isDarwin } from "./test-utils/platform";

function sysctl(name: string): number {
  return Number(
    execFileSync("/usr/sbin/sysctl", ["-n", name], { encoding: "utf8" }).trim(),
  );
}

describe("memoryStatus()", () => {
  // The level moves between reads, so the addon's reading is bracketed by two
  // sysctl reads and allowed a few points either side of them.
  (isDarwin ? it : it.skip)(
    "returns the kernel's memory level and pressure level on macOS",
    () => {
      for (const read of [memoryStatus, memoryModule.memoryStatus]) {
        const before = sysctl("kern.memorystatus_level");
        const status = read();
        const after = sysctl("kern.memorystatus_level");

        expect(status).toEqual({
          memorystatusLevel: expect.any(Number),
          vmPressureLevel: expect.any(Number),
        });
        const { memorystatusLevel, vmPressureLevel } = status!;
        expect(Number.isInteger(memorystatusLevel)).toBe(true);
        expect(memorystatusLevel).toBeGreaterThanOrEqual(0);
        expect(memorystatusLevel).toBeLessThanOrEqual(100);
        expect(memorystatusLevel).toBeGreaterThanOrEqual(
          Math.min(before, after) - 5,
        );
        expect(memorystatusLevel).toBeLessThanOrEqual(
          Math.max(before, after) + 5,
        );
        // 1 is normal, 2 warning, 4 critical. A test can't force a level.
        expect([1, 2, 4]).toContain(vmPressureLevel);
      }
    },
  );

  (isDarwin ? it.skip : it)("returns undefined off macOS", () => {
    expect(memoryStatus()).toBeUndefined();
    expect(memoryModule.memoryStatus()).toBeUndefined();
  });
});
