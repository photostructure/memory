# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

<!--
Added for new features.
Changed for changes in existing functionality.
Deprecated for soon-to-be removed features.
Removed for now removed features.
Fixed for any bug fixes.
Security in case of vulnerabilities.
-->

## [Unreleased]

## [2.0.0] - 2026-12-16

### Added

- **`memoryStatus()`** returns the macOS kernel's `kern.memorystatus_level` (the percentage of memory it counts as available) and `kern.memorystatus_vm_pressure_level` (1 normal, 2 warning, 4 critical), read with `sysctlbyname()`. On macOS, Node's `process.availableMemory()` leaves out memory the kernel can compress or swap. It returns `undefined` on Linux and Windows, where `process.availableMemory()` already counts reclaimable memory, and throws on macOS if a read fails.

### Changed

- The package is renamed from `@photostructure/heap-trim` to `@photostructure/memory`. `heapTrim()` keeps its name and behavior.
- The native addon now ships, builds, and loads on macOS x64 and arm64 as well as glibc Linux. On macOS, `heapTrim()` still returns `false`.
- The exported `HeapTrimModule` type, the default export's type, is now `MemoryModule`.

## [1.0.0] - 2026-11-07

### Added

- **`heapTrim()`** returns free heap memory to the operating system on glibc Linux by calling `malloc_trim(0)`. glibc's `free()` shrinks the heap only from its top, so pages freed below a live allocation otherwise stay resident. On musl, macOS, and Windows it does nothing and returns `false`, and the package builds and loads no native code there: macOS's `malloc_zone_pressure_relief()` and Windows' `_heapmin()` released no measurable memory in the same test.

[2.0.0]: https://github.com/photostructure/memory/releases/tag/v2.0.0
[1.0.0]: https://github.com/photostructure/memory/releases/tag/v1.0.0
