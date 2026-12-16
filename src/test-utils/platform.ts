// src/test-utils/platform.ts

/** Whether this process runs on glibc Linux, the only platform with `malloc_trim()`. */
export const isGlibc =
  (process.report.getReport() as { header: { glibcVersionRuntime?: string } })
    .header.glibcVersionRuntime != null;

/** Whether this process runs on macOS, the only platform with `memoryStatus()` readings. */
export const isDarwin = process.platform === "darwin";

/** Whether src/index.ts loads the native addon here. */
export const loadsAddon = isGlibc || isDarwin;
