# @photostructure/memory

Native memory calls for Node.js: return free C heap pages to the operating
system on glibc Linux, and read the macOS kernel's memory level and pressure
level. Built for and supported by [PhotoStructure](https://photostructure.com).

This package was published as `@photostructure/heap-trim` through version
1.0.0.

[![npm version](https://img.shields.io/npm/v/@photostructure/memory.svg)](https://www.npmjs.com/package/@photostructure/memory)
[![Build](https://github.com/photostructure/memory/actions/workflows/build.yml/badge.svg?branch=main)](https://github.com/photostructure/memory/actions/workflows/build.yml)
[![Node-API v9 Badge](https://raw.githubusercontent.com/nodejs/abi-stable-node/refs/heads/doc/assets/Node-API%20v9%20Badge.svg)](https://nodejs.org/dist/latest/docs/api/n-api.html#node-api-version-matrix)
[![View on GitHub](https://img.shields.io/badge/View%20on-GitHub-blue)](https://github.com/photostructure/memory)

## Quick start

```bash
npm install @photostructure/memory
```

```typescript
import { heapTrim, memoryStatus } from "@photostructure/memory";

// After a burst of native work has freed its memory, while the process is idle:
heapTrim();

// On macOS, the kernel's own memory readings; undefined elsewhere:
const status = memoryStatus();
```

## `heapTrim(): boolean`

glibc's `free()` shrinks the heap only from its top, so pages freed below a
live allocation stay in the process's RSS. Native addons such as SQLite,
image decoders, and `Buffer` backing stores allocate from that heap.
`heapTrim()` calls glibc's `malloc_trim(0)`, which releases those free pages in
every malloc arena.

It locks each arena while it walks it, so call it when the process is idle,
not after every request.

**Returns:** `true` if glibc found whole free pages and told the kernel to drop
them. That doesn't mean RSS fell: glibc doesn't check whether those pages were
still resident, so repeated calls keep returning `true`. `false` if it found
none, or the process doesn't use glibc.

## `memoryStatus(): MemoryStatus | undefined`

On macOS, Node's `process.availableMemory()` counts only free, inactive, and
purgeable pages, and leaves out memory the kernel can compress or swap. On an
8 GiB Mac with other apps running it reported 1.5 GiB while the kernel
reported about 40% of memory available. `memoryStatus()` returns the
kernel's own readings, read with `sysctlbyname()`:

- `memorystatusLevel`: `kern.memorystatus_level`, the percentage of physical
  memory the kernel counts as available, 0 to 100. `memory_pressure` prints
  it as "System-wide memory free percentage".
- `vmPressureLevel`: `kern.memorystatus_vm_pressure_level`, 1 (normal),
  2 (warning), or 4 (critical).

The level is not the pressure state: macOS has reported warning pressure with
the level at 39%. Read both.

**Returns:** the readings on macOS, and `undefined` on Linux and Windows,
where `process.availableMemory()` already counts reclaimable memory.

**Throws** on macOS if either `sysctlbyname()` read fails.

Both functions are on the named and the default export, from CommonJS and
ESM.

## Supported platforms

| Platform      | Architecture | Node.js | `heapTrim()`             | `memoryStatus()`      |
| ------------- | ------------ | ------- | ------------------------ | --------------------- |
| Linux (glibc) | x64, arm64   | 22+     | Calls `malloc_trim(0)`   | Returns `undefined`   |
| Linux (musl)  | x64, arm64   | 22+     | Nothing; returns `false` | Returns `undefined`   |
| macOS         | x64, arm64   | 22+     | Nothing; returns `false` | Reads the two sysctls |
| Windows       | x64, arm64   | 22+     | Nothing; returns `false` | Returns `undefined`   |

The package ships a native addon for glibc Linux, which requires GLIBC 2.31+
(Debian 11+, Ubuntu 20.04+), and for macOS. On musl and Windows it builds and
loads no native code.

musl has no trim call. On macOS and Windows the allocators have one, but in
the test this package uses (128 MiB of 64 KiB `Buffer`s freed below a live
one), neither released anything:

- On macOS 27.2 (arm64), `malloc_zone_pressure_relief(NULL, 0)` returned 0
  bytes, and the physical footprint stayed at 145 MB after the call.
- On Windows 11 (x64), the heap had already decommitted the freed pages before
  any call, and `_heapmin()` changed private bytes by 0.1 MB.

## Documentation

- [Security reporting](./SECURITY.md) - How to report security issues
- [API Reference](https://photostructure.github.io/memory/modules.html)
- [Releasing](./doc/RELEASING.md) - How a release is built, staged, and approved

## Development

Development of this library was assisted by AI coding tools. All changes are human-reviewed and tested.
