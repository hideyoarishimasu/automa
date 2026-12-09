// Fails if package.json has runtime dependencies or any version range (^ or ~).
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const problems = [];
if (Object.keys(pkg.dependencies ?? {}).length) problems.push(`dependencies must be empty: ${Object.keys(pkg.dependencies).join(", ")}`);
for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
  for (const [name, version] of Object.entries(pkg[field] ?? {})) {
    if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version)) problems.push(`${field}.${name} must be an exact version, got "${version}"`);
  }
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("supply chain check passed");
