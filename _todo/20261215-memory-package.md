---
title: Rename heap-trim to @photostructure/memory and add memoryStatus()
section: Platform
---

# TPP: Rename heap-trim to @photostructure/memory and add memoryStatus()

## Summary

PhotoStructure caps import concurrency at available memory divided by its
`workerMemoryMb` estimate (`maxProcsForMem` in PhotoStructure's
`src/core/work/MaxCpus.ts`). It reads available memory from Node's
`process.availableMemory()`, which on macOS leaves out memory the kernel can
compress or swap: an 8 GB Mac mini with other apps closed ran 2 imports
while 6 slots showed "limited by memory". This package becomes
`@photostructure/memory`, the home for PhotoStructure's native memory calls,
and gains `memoryStatus()`, which returns the macOS kernel's own memory
counters; PhotoStructure decides how to use them.

## Current phase

Next: in PhotoStructure, replace `@photostructure/heap-trim` with
`@photostructure/memory` 2.0.0, which npm now serves.

- [x] Research & planning — measurements and decisions below
- [x] Breaking tests written
- [x] Implementation
- [x] Integration verified — `make preflight` passes on macOS and Linux; CI run
      49904888065 on `main` passed every job, including the macOS tests
- [x] Reviewed
- [x] Released under the new name (Matthew)
- [x] Matthew rejects the leftover `1.0.0` stage on npmjs.com (Staged Packages)
- [ ] PhotoStructure switched to the new package

## Required reading

- `AGENTS.md` in this repo, especially "Native Build Hardening" and
  "Release Process"
- `src/index.ts` and `scripts/install.cjs`: both decide where the addon
  loads and builds
- `src/release-prebuild-artifacts.ts`: the exact prebuild set a release
  accepts
- `@photostructure/fs-metadata`'s `.github/workflows/build.yml`: the
  `prebuild-mac-x64`, `prebuild-mac-arm64`, and `test-mac-win` jobs are the
  darwin build and test jobs to copy
- In PhotoStructure: `src/core/work/FreeMem.ts`, `src/core/work/MaxCpus.ts`,
  `src/core/db/ReleaseIdleMemory.ts`

## Description

Measured on the 8 GiB, 8-core Mac mini (macOS 27.2, Node 24.22.3) on
2026-12-15, with PhotoStructure syncing and the Claude desktop app running:

| Reading                               | First sample | Later sample |
| ------------------------------------- | ------------ | ------------ |
| `process.availableMemory()`           | 1,682 MiB    | 1,540 MiB    |
| `kern.memorystatus_level`             | 42           | 39           |
| `kern.memorystatus_vm_pressure_level` | 1 (normal)   | 2 (warning)  |
| `vm.swapusage` used                   | 3,766 MB     | 3,554 MB     |

- `process.availableMemory()` is libuv's `uv_get_available_memory()`. On
  macOS it returns Mach's free + inactive + purgeable page counts, where
  Mach's free count includes speculative pages. On Linux it reads
  `MemAvailable` capped by any cgroup limit, and on Windows
  `GlobalMemoryStatusEx`'s `ullAvailPhys`; both already count reclaimable
  memory, so only macOS needs native code.
- `kern.memorystatus_level` is the percentage `memory_pressure` prints as
  "System-wide memory free percentage". It roughly matches free +
  `vm.page_pageable_external_count` + `vm.page_pageable_internal_count`, so
  it counts anonymous pages the compressor would have to squeeze. That
  breakdown is inferred from those counters, not checked against XNU.
- The level is not the kernel's pressure state: the later sample had the
  level at 39% while `kern.memorystatus_vm_pressure_level` reported warning.
  At level 39, level × total memory would give 3 import slots at the
  default `workerMemoryMb` of 1000 decimal MB, where today's figure gives 1.
- A running PhotoStructure worker had 207 MB RSS, `dcraw_emu` 183 MB. One
  snapshot, not a peak.

## Decisions

- The package name is `@photostructure/memory` (Matthew, 2026-12-15).
- Put the read in this package, renamed, rather than in fs-metadata or a new
  single-purpose package: PhotoStructure is this package's only consumer
  (Matthew, 2026-12-15).
- Read the kernel counters natively with `sysctlbyname`. Running
  `/usr/sbin/sysctl` from PhotoStructure was rejected: Matthew has seen fork
  fail on heavily loaded Macs, and PhotoStructure is reducing how much it
  forks on macOS and Windows.
- The package exports the raw kernel readings, and PhotoStructure's
  `FreeMem.ts` decides what they mean (Matthew, 2026-12-15). The rule there:
  at `kern.memorystatus_vm_pressure_level` 1 (normal), level × total memory
  / 100; at 2 (warning) or 4 (critical), `process.availableMemory()`, so
  concurrency falls back to today's figure once macOS reports pressure. On
  the Mac mini this gains nothing in samples taken at warning pressure.
- So the package has no `availableMemory()`: PhotoStructure would be its only
  caller, and the pressure rule belongs with that caller.
- Keep `heapTrim()`'s name and behavior: `binding.cpp` already returns
  `false` when `__GLIBC__` is undefined, and `src/index.ts` records why macOS
  gets no trim call.

- The first release under the new name is `2.0.0` (Matthew, 2026-12-15,
  former Q1). Tag `v1.0.0` belongs to heap-trim's immutable release, and the
  release workflow bumps from `package.json`'s `1.0.0`, so `CHANGELOG.md`
  names a major bump. The `npm stage publish` bootstrap from a checkout at
  `1.0.0` worked: npm created its `0.0.0-stage` placeholder and the Trusted
  Publisher could then be added. Matthew rejected the leftover `1.0.0` stage
  on 2026-12-16, after 2.0.0 shipped.

Decided while implementing, by the implementing session, not Matthew:

- `lint` gains a `macos-15` row: clang-tidy analyzes only the host's
  preprocessor branch, so without it the shipping `__APPLE__` code is never
  linted. Copied from fs-metadata's `lint` job, including its
  `brew untap aws/tap` step.
- `publish.yaml` gets the darwin prebuild jobs but no `npm run tests` job,
  matching Linux: its `verify-package-mac-win` job already installs and loads
  the packed package on `macos-15-intel` and `macos-15`, and `build.yml`'s
  new `test-mac` job runs the Jest suite before the tag exists.
- The addon target, C++ namespace, and sanitizer variable follow the new name:
  `memory.node`, `photostructure::memory`, `MEMORY_SANITIZE` (fs-metadata's
  pattern is `FS_METADATA_SANITIZE`). `src/heap-trim.test.ts` keeps its name,
  because it tests `heapTrim()`.
- The exported `HeapTrimModule` type became `MemoryModule`, since it now
  describes both functions; `CHANGELOG.md` lists it under Changed.
- `release:load-package` runs both checks as `node --eval` children from one
  JavaScript source, instead of checking CommonJS in-process and ESM in a
  child, so both entry points run the same assertions.

## Open questions

None.

## Solution

`memoryStatus(): { memorystatusLevel: number; vmPressureLevel: number } |
undefined`. The field names follow the sysctl names so a search finds both.

- macOS: the addon reads `kern.memorystatus_level` (a percentage) and
  `kern.memorystatus_vm_pressure_level` with `sysctlbyname`. A failure
  throws with its errno; don't return `undefined` there, which PhotoStructure
  would read as "not macOS" and silently use the undercount.
- Everywhere else: `undefined`. On glibc Linux the addon still loads for
  `heapTrim()`, and `src/index.ts` exports the raw binding as the default
  export, so the binding needs a `memoryStatus` that returns `undefined`
  there, or `src/index.ts` builds its own default object.

## Tasks

- [x] Write tests in `src/` that fail today. On macOS, `memorystatusLevel`
      is 0–100 and within a few points of
      `sysctl -n kern.memorystatus_level` (the level moves between reads), and
      `vmPressureLevel` is 1, 2, or 4. Don't assert a pressure level: a test
      can't force one, and it changes between reads. Elsewhere,
      `memoryStatus()` returns `undefined`. Spawning `sysctl` in a test is
      fine.
- [x] Add the `sysctlbyname` reads to `src/binding.cpp` behind
      `#if defined(__APPLE__)`, and `memoryStatus()` to `src/index.ts` on
      the named and default exports.
- [x] Load the addon on macOS in `src/index.ts` and build it there in
      `scripts/install.cjs`. Update the tests that assume glibc only:
      `src/install-script.test.ts`, "returns false without loading the
      native addon off glibc" in `src/heap-trim.test.ts`, and
      `src/release-prebuild-artifacts.test.ts`.
- [x] Add darwin x64 and arm64 to `prebuildTargets` in
      `src/release-prebuild-artifacts.ts`. Its targets require a `libc` field
      and `expectedPrebuildPath` always adds `.${libc}.node`, so darwin paths
      need a target shape without libc.
- [x] CI, in both `build.yml` and `publish.yaml`: add darwin prebuild jobs
      copied from fs-metadata and add them to `pack`'s `needs:`; add a macOS
      test job on `macos-15-intel` and `macos-15` that uses those prebuilds
      and runs `npm run tests`, and add it to the release job's `needs:`;
      make `release:load-package` (`load` in `scripts/release-package-cli.ts`)
      call `memoryStatus()` from both entry points. Today Jest and
      clang-tidy run only on Ubuntu, so without these jobs no macOS code is
      tested before release. Decide whether `lint` gains a macos-15 row.
- [x] Rename to `@photostructure/memory` in every file
      `rg -l --hidden -g '!.git' 'heap-trim|heap_trim|HEAP_TRIM'` lists,
      including `EXPECTED_PACKAGE_NAME` and `EXPECTED_REPOSITORY_URL` in
      `publish.yaml`, which reject a package whose identity doesn't match.
      Also rename the addon regex in `loadedAddons()` in
      `src/heap-trim.test.ts`, which the search misses.
- [x] Correct what becomes false once the addon loads on macOS: AGENTS.md's
      overview and "Memory Checks", `doc/RELEASING.md`'s list of native
      binaries and its note that `publish.yaml` "rebuilds both glibc
      prebuilds", the comment on `build.yml`'s `lint` job, the comment on
      `prebuildTargets`, the header comments of
      `src/binding.cpp` and `scripts/install.cjs`, the `isGlibc` doc in
      `src/test-utils/platform.ts`, and the README's opening and platform
      table. Add a `CHANGELOG.md` entry naming the rename.
- [x] `make preflight` passes on macOS and Linux; CI passes.
- [x] Matthew renames the GitHub repo, runs the first-release bootstrap for
      the new npm name, releases it, and runs
      `npm deprecate @photostructure/heap-trim "Renamed to @photostructure/memory"`.
- [ ] In PhotoStructure, replace `@photostructure/heap-trim` with
      `@photostructure/memory` in the `core`, `library`, and `desktop`
      `package.json` files, `ReleaseIdleMemory.ts`, `allowBuilds` in
      `src/core/pnpm-workspace.yaml` and `src/library/pnpm-workspace.yaml`,
      and the `asar.unpack` glob in `src/desktop/forge.config.js`. Make
      `estimatedFreeMem` in `FreeMem.ts` apply the rule under Decisions to
      `memoryStatus()`, with the rule in a pure function a spec tests with
      fixed readings for each pressure level. Run the
      Snyk check AGENTS.md requires, install with pnpm in `core` and
      `library` and with `npm install` in `src/desktop` (which uses npm; its
      `package-lock.json` is gitignored), and
      confirm the packaged macOS desktop app unpacks and signs the new
      `.node` file.
- [ ] In PhotoStructure, update the heap-trim references in
      `20261103-idle-memory-footprint.md`.

## Tribal Knowledge

- Reading these sysctls needs no privileges:
  `sysctl -n kern.memorystatus_level` works as a normal user.
- On macOS, `os.freemem()` is Mach's free count (free plus speculative
  pages), which was 192 MiB in the first sample.
- Out of scope: lowering PhotoStructure's `workerMemoryMb` default. Doing
  that needs peak worker RSS measured on large RAW and video imports, which
  nobody has measured.
- Vetoed in review: adding a `priority` field to the frontmatter. This repo
  has no priority folders, and fs-metadata's `_todo/` plans carry only
  `title` and `section`.

## Working log

- 2026-12-15, `claude 0b3aac3f-f954-472e-b510-42e80c3d6e6d`, ran from the
  PhotoStructure checkout; this plan is the only change in this repo.
  Misstep: first called `kern.memorystatus_level` the kernel's pressure
  figure; a later sample showed level 39 at warning pressure (R643-A).
  Matthew then chose to export the raw readings (former Q2), which replaced
  the planned `availableMemory()` with `memoryStatus()` after pass 4.
  Review batch 1 (this file), pass 1, reviewers
  `claude 4c6c71da-edc6-4f02-9df2-5a9dab91a317` and
  `codex 01a27b8e-9623-77a0-8137-07052341ee62`. Accepted: R643-A (level is not
  pressure; former Q2 added), R643-B and R697-A (`v1.0.0` tag exists; Q1
  rewritten), R643-C and R697-B (no macOS tests in CI; CI task expanded),
  R643-D and R697-C (pnpm `allowBuilds` and forge unpack glob), R697-D
  (`publish.yaml` identity constants), R697-E (missing `/ 100`). Vetoed:
  R697-F (see Tribal Knowledge). Also fixed: libuv's macOS formula, read
  from its `src/unix/darwin.c`. Pass 2: Codex LAND; Claude accepted R643-E
  (test raced the pressure level) and R643-F (`src/desktop`
  install). Pass 3: accepted R643-G (end-to-end bounds need a margin) and
  R697-G (desktop lockfile is gitignored, not committed). Pass 4: Codex
  LAND, Claude LAND. Pass 5, after the `memoryStatus()` change: Codex LAND,
  Claude LAND; its Minor note on the glibc default export was folded into
  the Solution without another pass.
- 2026-12-15, `claude c5ef101f-f4f8-4d3d-816e-a4b0ac73291e`, implemented the
  package-side tasks in this checkout. `make preflight` passed on m1 (macOS
  27.2 arm64, Node 24.22.3) and on speedy (glibc x64, Node 24.22.1, in a
  scratch copy; ASan/LSan/UBSan clean). The preflight dependency and pinned
  action updates go in their own commit. Found in passing: the macOS build
  warned "The selected platform is no longer supported by libc++" at
  deployment target 10.15; raised to 11.0, Node 22's own target, in its own
  commit. fs-metadata's `binding.gyp` has the same 10.15 target. Prettier
  rewrote this file differently on each run where an inline code span wrapped
  inside a list item; those spans are now on one line. Review batch 2 (the
  package diff), pass 1, reviewers
  `codex 01a27d7a-ee39-7a92-8df4-f232f072a97c` and
  `claude e548935a-2a0b-4324-b72c-6ed03f825197`: Codex LAND, Claude LAND, no
  findings. Codex could not rebuild natively or run the kernel reads in its
  sandbox; Claude ran the native build, both test modes, and the packed
  install and load on this Mac.
  Matthew approved the three commits in gavel: `f89d650` (dependency and
  action updates), `acbb092` (macOS 11.0 target), `d47efdb` (rename and
  `memoryStatus()`). He chose `2.0.0` for Q1; `CHANGELOG.md` and
  `doc/RELEASING.md` were updated to match. Review batch 3
  (that doc edit), pass 1, reviewers
  `codex 01a27daa-1afe-7b13-813f-a00a12bd898b` and
  `claude c1e33444-6895-48d1-84fc-c9467d407aa7`: Codex LAND, Claude LAND, no
  findings.
- 2026-12-16, same session. The first CI run of the new name, run
  49740810528, failed only `Lint on macos-15`: clang-tidy reported
  `src/binding.cpp:4:10: 'napi.h' file not found`. Run 49886340499 passed on
  the same runner image, bear 4.3.0, and LLVM 23.1.7, so the failure is
  intermittent. With only `nothing.c` in the database, clang-tidy borrows its
  flags and prints that exact error, so bear had dropped `binding.cpp`'s
  entry. 30 local bear runs (4.3.0 and 4.3.1) never dropped it. Matthew chose
  gyp's `compile_commands_json` generator over bear on macOS and Linux
  (former 1E-4, conditional on equivalence): its database matched bear's flag
  for flag on m1 and speedy, except bear also captured the shell's
  `CPPFLAGS`. An injected null dereference in `binding.cpp` fails the lint on
  both platforms. fs-metadata's `scripts/clang-tidy.ts` and both
  lint jobs' bear installs are the same and need the same change.
- 2026-12-16, same session. Both glibc prebuild jobs of run 49900887104 failed twice
  on Docker Hub, with `unauthorized: incorrect username or password` and with
  `toomanyrequests: too many failed login attempts`. The workflow never logs in, and
  Docker's status page showed no incident. Matthew chose (1E-7 A) a pull script over a
  single mirror: `scripts/pull-image.sh` tries Google's mirror, Amazon's mirror, then
  Docker Hub, and tags the result with its Docker Hub name. The glibc prebuild and every
  Alpine package check call it before `docker run`. All three served the same digests for
  every tag these jobs pull. fs-metadata and node-sqlite pull from Docker Hub the same way.
