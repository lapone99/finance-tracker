import path from "node:path";
import fs from "node:fs/promises";

const artifactDir = path.join("artifacts", "http-smoke");
const homepage = await fs.readFile("index.html", "utf8");

if (!homepage.includes("Northstar FIRE Tracker")) {
  throw new Error("Homepage smoke check did not find the expected app title.");
}

await fs.mkdir(artifactDir, { recursive: true });
await fs.writeFile(path.join(artifactDir, "homepage.html"), homepage, "utf8");
console.log(`Smoke output captured at ${path.join(artifactDir, "homepage.html")}`);
