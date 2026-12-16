/**
 * Packages executas/scan2cal-calendar into a single lightweight universal tar.gz
 * that uses Anna's shared Node 22 runtime (zero bundled Node bytes) with exact
 * POSIX permissions (0755 on bin/ launchers) even when built on Windows.
 */
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";

const annaRoot = path.resolve(import.meta.dirname, "..");
const executaDir = path.join(annaRoot, "executas", "scan2cal-calendar");
const executaMeta = JSON.parse(await fs.readFile(path.join(executaDir, "executa.json"), "utf8"));
const version = executaMeta.version;

const distDir = path.join(executaDir, "dist");
const outArchive = path.join(distDir, `scan2cal-calendar-${version}-universal.tar.gz`);

function octal(value, length) {
  return value.toString(8).padStart(length - 1, "0") + "\0";
}

function tarHeader(name, size, mode, typeflag = "0") {
  const buf = Buffer.alloc(512, 0);
  buf.write(name, 0, 100, "utf8");
  buf.write(octal(mode, 8), 100, 8, "ascii");
  buf.write(octal(0, 8), 108, 8, "ascii");
  buf.write(octal(0, 8), 116, 8, "ascii");
  buf.write(octal(size, 12), 124, 12, "ascii");
  buf.write(octal(Math.floor(Date.now() / 1000), 12), 136, 12, "ascii");
  buf.fill(0x20, 148, 156); // checksum placeholder
  buf.write(typeflag, 156, 1, "ascii");
  buf.write("ustar\0", 257, 6, "ascii");
  buf.write("00", 263, 2, "ascii");

  let sum = 0;
  for (let i = 0; i < 512; i++) sum += buf[i];
  buf.write(sum.toString(8).padStart(6, "0") + "\0 ", 148, 8, "ascii");
  return buf;
}

function tarEntry(name, data, mode) {
  const header = tarHeader(name, data.length, mode, "0");
  const padLen = (512 - (data.length % 512)) % 512;
  return padLen ? Buffer.concat([header, data, Buffer.alloc(padLen, 0)]) : Buffer.concat([header, data]);
}

function tarDir(name) {
  return tarHeader(name.endsWith("/") ? name : `${name}/`, 0, 0o755, "5");
}

const files = [
  { rel: "manifest.json", src: path.join(executaDir, "archive", "manifest.json"), mode: 0o644 },
  { rel: "package.json", src: path.join(executaDir, "package.json"), mode: 0o644 },
  { rel: "plugin.mjs", src: path.join(executaDir, "plugin.mjs"), mode: 0o644 },
  { rel: "bin/scan2cal-calendar", src: path.join(executaDir, "bin", "scan2cal-calendar"), mode: 0o755, lf: true },
  { rel: "bin/scan2cal-calendar.cmd", src: path.join(executaDir, "bin", "scan2cal-calendar.cmd"), mode: 0o755 },
];

for (const file of (await fs.readdir(path.join(executaDir, "lib"))).sort()) {
  files.push({
    rel: `lib/${file}`,
    src: path.join(executaDir, "lib", file),
    mode: 0o644,
  });
}

const chunks = [tarDir("bin/"), tarDir("lib/")];
for (const f of files) {
  let buf = await fs.readFile(f.src);
  if (f.lf) {
    buf = Buffer.from(buf.toString("utf8").replace(/\r\n/g, "\n"), "utf8");
  }
  chunks.push(tarEntry(f.rel, buf, f.mode));
}
chunks.push(Buffer.alloc(1024, 0)); // EOF marker

await fs.mkdir(distDir, { recursive: true });
const gz = zlib.gzipSync(Buffer.concat(chunks), { level: 9 });
await fs.writeFile(outArchive, gz);

console.log(`Packaged ${path.relative(annaRoot, outArchive)} (${(gz.length / 1024).toFixed(1)} KiB)`);
