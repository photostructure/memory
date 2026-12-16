// <cstdlib> comes first so glibc's <features.h> defines __GLIBC__ before the
// check below.
#include <cstdlib>
#include <napi.h>

#if defined(__GLIBC__)
#include <malloc.h>
#endif

#if defined(__APPLE__)
#include <cerrno>
#include <cstring>
#include <string>
#include <sys/sysctl.h>
#endif

namespace photostructure::memory {

// Asks the C allocator to return free pages to the operating system.
//
// glibc's free() shrinks the heap only from its top, so pages freed below a
// live allocation stay resident. malloc_trim(0) releases those free pages in
// every arena. It returns 1 if it found a whole free page to madvise() away,
// without checking whether that page was still resident, so a second call
// right after the first also returns 1.
//
// src/index.ts loads this addon on glibc and macOS, and on macOS this returns
// false: src/index.ts explains why it calls no macOS trim function. The #else
// branch also lets `npm run lint` and a manual build compile this file on musl
// and Windows.
Napi::Value HeapTrim(const Napi::CallbackInfo &info) {
#if defined(__GLIBC__)
  return Napi::Boolean::New(info.Env(), malloc_trim(0) == 1);
#else
  return Napi::Boolean::New(info.Env(), false);
#endif
}

#if defined(__APPLE__)
// Reads a 4-byte integer sysctl, and throws with the errno if the read fails.
int ReadIntSysctl(Napi::Env env, const char *name) {
  int value = 0;
  size_t size = sizeof(value);
  if (sysctlbyname(name, &value, &size, nullptr, 0) != 0) {
    const int error = errno;
    throw Napi::Error::New(env, std::string("sysctlbyname(") + name +
                                    ") failed: " + std::strerror(error) +
                                    " (errno " + std::to_string(error) + ")");
  }
  if (size != sizeof(value)) {
    throw Napi::Error::New(env, std::string("sysctlbyname(") + name +
                                    ") returned " + std::to_string(size) +
                                    " bytes, expected " +
                                    std::to_string(sizeof(value)));
  }
  return value;
}
#endif

// Returns the macOS kernel's memory readings, or undefined elsewhere:
//
// - memorystatusLevel: kern.memorystatus_level, the percentage of memory the
//   kernel counts as available, which `memory_pressure` prints as
//   "System-wide memory free percentage".
// - vmPressureLevel: kern.memorystatus_vm_pressure_level, 1 (normal),
//   2 (warning), or 4 (critical).
//
// Neither read needs privileges.
Napi::Value MemoryStatus(const Napi::CallbackInfo &info) {
#if defined(__APPLE__)
  Napi::Env env = info.Env();
  Napi::Object result = Napi::Object::New(env);
  result.Set("memorystatusLevel",
             ReadIntSysctl(env, "kern.memorystatus_level"));
  result.Set("vmPressureLevel",
             ReadIntSysctl(env, "kern.memorystatus_vm_pressure_level"));
  return result;
#else
  return info.Env().Undefined();
#endif
}

Napi::Object Init(Napi::Env env, Napi::Object exports) {
  exports.Set("heapTrim", Napi::Function::New(env, HeapTrim, "heapTrim"));
  exports.Set("memoryStatus",
              Napi::Function::New(env, MemoryStatus, "memoryStatus"));
  return exports;
}

} // namespace photostructure::memory

// NODE_API_MODULE needs an unqualified function name.
Napi::Object InitMemory(Napi::Env env, Napi::Object exports) {
  return photostructure::memory::Init(env, exports);
}

NODE_API_MODULE(memory, InitMemory)
