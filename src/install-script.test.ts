import nodeGypBuild from "node-gyp-build";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { execPath } from "node:process";
import { _dirname } from "./dirname";
import { loadsAddon } from "./test-utils/platform";

const projectRoot = join(_dirname(), "..");
const installScript = join(projectRoot, "scripts", "install.cjs");

// On musl and Windows, src/index.ts never loads the addon, so the install
// script must not build one. A package directory with binding.gyp and no
// prebuild is what sends node-gyp-build to node-gyp.
(loadsAddon ? describe.skip : describe)(
  "install lifecycle off glibc and macOS",
  () => {
    let packageRoot: string;

    beforeEach(() => {
      packageRoot = mkdtempSync(join(tmpdir(), "memory install-"));
      mkdirSync(join(packageRoot, "src"));
      for (const file of ["package.json", "binding.gyp", "src/binding.cpp"]) {
        copyFileSync(join(projectRoot, file), join(packageRoot, file));
      }
    });

    afterEach(() => {
      rmSync(packageRoot, { recursive: true, force: true });
    });

    it("exits 0 without building the native addon", () => {
      const result = spawnSync(execPath, [installScript], {
        cwd: packageRoot,
        encoding: "utf8",
        timeout: 30_000,
      });

      expect({ status: result.status, stderr: result.stderr }).toEqual({
        status: 0,
        stderr: "",
      });
      expect(existsSync(join(packageRoot, "build"))).toBe(false);
    });
  },
);

// A private PATH can expose Node without npm/npx using a symlink on POSIX.
(loadsAddon ? describe : describe.skip)("install lifecycle", () => {
  let tempRoot: string;

  beforeEach(() => {
    tempRoot = mkdtempSync(join(tmpdir(), "memory install-"));
    symlinkSync(execPath, join(tempRoot, "node"));
  });

  afterEach(() => {
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it("loads the native module under a global install without npm or npx", () => {
    const cache = join(tempRoot, "cold-cache");
    const result = spawnSync(execPath, [installScript], {
      cwd: projectRoot,
      encoding: "utf8",
      timeout: 30_000,
      env: {
        ...process.env,
        npm_config_global: "true",
        npm_config_cache: cache,
        npm_config_offline: "true",
        // Under scripts/sanitizers-test.sh, each preloaded Node process can
        // spend about 10 s in LeakSanitizer's exit check, and this install
        // starts three in series. The Jest process still loads the addon under
        // ASan and leak-checks it. Without a preloaded ASan runtime this
        // variable has no effect.
        ASAN_OPTIONS: `${process.env["ASAN_OPTIONS"] ?? ""}:detect_leaks=0`,
        // node-gyp-build probes the real native binary via its test command.
        // npm lifecycle scripts include this bin directory on PATH too.
        PATH: [join(projectRoot, "node_modules", ".bin"), tempRoot].join(
          delimiter,
        ),
      },
    });

    if (result.status !== 0) {
      throw new Error(
        `Install failed (${result.status}): ${result.error ?? ""}\n${result.stdout}\n${result.stderr}`,
      );
    }

    expect({
      error: result.error,
      status: result.status,
      stderr: result.stderr,
      stdout: result.stdout,
    }).toEqual({
      error: undefined,
      status: 0,
      stderr: expect.not.stringContaining("DEP0190"),
      stdout: expect.any(String),
    });
    expect(existsSync(join(cache, "_npx"))).toBe(false);
    // node-gyp-build.path() throws when neither a prebuild nor a build exists.
    expect(nodeGypBuild.path(projectRoot)).toMatch(/\.node$/);
  });
});
