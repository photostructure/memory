import nodeGypBuild from "node-gyp-build";
import { join } from "node:path";
import { _dirname } from "./dirname";

/** The macOS kernel's memory readings. @see {@link memoryStatus} */
export interface MemoryStatus {
  /**
   * `kern.memorystatus_level`: the percentage of physical memory the kernel
   * counts as available, 0 to 100.
   */
  memorystatusLevel: number;
  /**
   * `kern.memorystatus_vm_pressure_level`: 1 (normal), 2 (warning), or
   * 4 (critical).
   */
  vmPressureLevel: number;
}

/** The functions the native addon exports. */
export interface MemoryModule {
  /** @see {@link heapTrim} */
  heapTrim(): boolean;
  /** @see {@link memoryStatus} */
  memoryStatus(): MemoryStatus | undefined;
}

// The addon is built and loaded on glibc, for heapTrim(), and on macOS, for
// memoryStatus(). heapTrim() calls a trim function only on glibc, because only
// glibc's trim call released memory. Each of these measurements allocated
// 128 MiB as Buffer backing stores, kept only the last one, collected the
// rest, then trimmed:
//
// - macOS: malloc_zone_pressure_relief(nullptr, 0) returned 0 bytes. On m1
//   (macOS 27.2, arm64, Node 24.22.1) with 64 KiB buffers, the physical
//   footprint went from 14 MB to 144 MB, stayed at 145 MB after the frees
//   (vmmap: 124 MB of "Malloc Small (empty)" regions), and stayed at 145 MB
//   after the call. With 1, 4, 16, 32, 128, 256 and 1024 KiB buffers it also
//   returned 0 and the footprint did not change.
// - Windows: _heapmin() returned 0 (success), which does not say whether it
//   released anything. On swift (Windows 11, x64, Node 24.21.0) with 64 KiB
//   buffers, the heap had already decommitted the freed pages: private bytes
//   went from 20 MB to 151 MB and fell to 23 MB after the frees, and the call
//   changed them by 0.1 MB. With 1 KiB buffers, 84 MB of private bytes stayed
//   committed after the frees, and the call left 84 MB.
// - musl has no trim call.
const isGlibc =
  (process.report.getReport() as { header: { glibcVersionRuntime?: string } })
    .header.glibcVersionRuntime != null;

// Use _dirname() helper that works in both CJS/ESM and Jest
const binding: MemoryModule =
  isGlibc || process.platform === "darwin"
    ? (nodeGypBuild(join(_dirname(), "..")) as MemoryModule)
    : { heapTrim: () => false, memoryStatus: () => undefined };

/**
 * Returns free C heap memory to the operating system.
 *
 * glibc's `free()` shrinks the heap only from its top, so pages freed below a
 * live allocation stay in the process's RSS. On glibc Linux this calls
 * `malloc_trim(0)`, which releases those free pages in every malloc arena. On
 * musl, macOS, and Windows it does nothing: musl has no trim call, and
 * macOS's `malloc_zone_pressure_relief()` and Windows' `_heapmin()` released
 * no measurable memory in this package's test, so it doesn't call them.
 *
 * It locks each arena while it walks it, so call it when the process is idle,
 * not after every request.
 *
 * @returns `true` if glibc found whole free pages and told the kernel to drop
 * them. That doesn't mean RSS fell: glibc doesn't check whether those pages
 * were still resident, so repeated calls keep returning `true`. `false` if it
 * found none, or the process doesn't use glibc.
 *
 * @example
 * ```typescript
 * import { heapTrim } from "@photostructure/memory";
 *
 * heapTrim();
 * ```
 */
export const heapTrim: () => boolean = binding.heapTrim;

/**
 * Returns the macOS kernel's own memory readings, which count memory the
 * kernel can compress or swap.
 *
 * On macOS, Node's `process.availableMemory()` counts only free, inactive, and
 * purgeable pages, so it can report a fraction of what the kernel considers
 * available. On Linux and Windows `process.availableMemory()` already counts
 * reclaimable memory, so this returns `undefined` there.
 *
 * `memorystatusLevel` is not the kernel's pressure state: macOS can report
 * warning pressure while the level is near 40%. Read both fields.
 *
 * @returns the readings on macOS, and `undefined` everywhere else.
 * @throws on macOS if either `sysctlbyname()` read fails.
 *
 * @example
 * ```typescript
 * import { memoryStatus } from "@photostructure/memory";
 *
 * const status = memoryStatus();
 * if (status?.vmPressureLevel === 1) {
 *   console.log(`${status.memorystatusLevel}% of memory is available`);
 * }
 * ```
 */
export const memoryStatus: () => MemoryStatus | undefined =
  binding.memoryStatus;

// Default export for CommonJS compatibility
export default binding;
