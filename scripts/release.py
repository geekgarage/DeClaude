"""Build the portable Windows release, then validate the actual ZIP before publication."""
import argparse
import hashlib
import json
import shutil
import subprocess
import tempfile
import urllib.request
import zipfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[1]
POLICY = json.loads((ROOT / "scripts/licenses.json").read_text())
PREFIX = "DeClaude/"
FILES = ["LICENSE", "README.md", "Start DeClaude.cmd", "Desktop.ps1", "Desktop.xaml",
         "DeClaude.ps1", "windows.ps1", "declaude.cjs", "desktop.cjs", "package.json",
         "package-lock.json", "test.cjs"]


def digest(data):
    return hashlib.sha256(data).hexdigest()


def check_dependencies(lock):
    entries = dict(lock["packages"])
    if entries.pop("").get("license") != "MIT":
        raise ValueError("Missing MIT declaration in lockfile")
    if digest(json.dumps(entries, sort_keys=True).encode()) != POLICY["dependencies_sha256"]:
        raise ValueError("Dependencies changed. Review licenses before updating scripts/licenses.json.")
    return entries


def verify(filename):
    with zipfile.ZipFile(filename) as archive:
        def read(name):
            return archive.read(PREFIX + name)

        if len(set(archive.namelist())) != len(archive.namelist()) or archive.testzip():
            raise ValueError("Duplicate or corrupt ZIP entries")
        for name in FILES + ["runtime/node.exe"]:
            if archive.getinfo(PREFIX + name).file_size == 0:
                raise ValueError("Empty file: " + name)
        if json.loads(read("package.json")).get("license") != "MIT":
            raise ValueError("Missing MIT declaration")
        packages = check_dependencies(json.loads(read("package-lock.json")))
        required = POLICY["notices"]
        for name in ("LICENSE", "runtime/LICENSE"):
            if name not in required:
                raise ValueError("Missing policy entry for " + name)
        for folder, info in packages.items():
            package = json.loads(read(folder + "/package.json"))
            if any(package.get(key) != info.get(key) for key in ("version", "license")):
                raise ValueError("Unreviewed package metadata: " + folder)
            if not any(str(PurePosixPath(name).parent) == folder for name in required):
                raise ValueError("Missing package notice entry: " + folder)
        for name, expected in required.items():
            if digest(read(name).replace(b"\r\n", b"\n")) != expected:
                raise ValueError("Notice changed: " + name)
        print(f"Verified {len(required)} license files for DeClaude, Node.js, "
              f"{len(packages)} npm packages and bundled native libraries.")


def build(output, runtime):
    check_dependencies(json.loads((ROOT / "package-lock.json").read_bytes()))
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        stage = Path(tmp)
        for name in FILES:
            shutil.copyfile(ROOT / name, stage / name)
        subprocess.run(["npm.cmd", "ci", "--ignore-scripts", "--no-audit", "--no-fund"],
                       cwd=stage, check=True)
        version = POLICY["node"]
        folder = f"node-v{version}-win-x64"
        if runtime is None:
            runtime = stage / "runtime.zip"
            urllib.request.urlretrieve(f"https://nodejs.org/dist/v{version}/{folder}.zip", runtime)
        if digest(runtime.read_bytes()) != POLICY["runtime_sha256"]:
            raise ValueError("Unexpected Node.js archive checksum")
        candidate = stage / "candidate.zip"
        with zipfile.ZipFile(candidate, "w", zipfile.ZIP_DEFLATED) as archive:
            for name in FILES:
                archive.write(stage / name, PREFIX + name)
            for image in sorted((ROOT / "docs").glob("*.png")):
                archive.write(image, PREFIX + "docs/" + image.name)
            for item in sorted((stage / "node_modules").rglob("*")):
                if item.is_file():
                    archive.write(item, PREFIX + item.relative_to(stage).as_posix())
            with zipfile.ZipFile(runtime) as node:
                for name in ("node.exe", "LICENSE"):
                    archive.writestr(PREFIX + "runtime/" + name, node.read(folder + "/" + name))
        verify(candidate)
        candidate.replace(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--runtime", type=Path, help="Local copy of the pinned official Node.js ZIP")
    parser.add_argument("--verify", type=Path, help="Verify an existing release ZIP without building")
    parser.add_argument("--output", type=Path, default=ROOT / "dist/DeClaude-Windows-x64.zip")
    args = parser.parse_args()
    if args.verify:
        verify(args.verify)
    else:
        build(args.output, args.runtime)
