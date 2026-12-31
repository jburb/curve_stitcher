import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputDir = path.join(repoRoot, '.tauri-dist');

const includeEntries = [
  'stitchlab.html',
  'index.html',
  'main.css',
  'assets',
  'docs',
  'js'
];

function removeDirIfExists(targetPath) {
  if (fs.existsSync(targetPath)) {
    fs.rmSync(targetPath, { recursive: true, force: true });
  }
}

function copyEntry(entry) {
  const sourcePath = path.join(repoRoot, entry);
  const destinationPath = path.join(outputDir, entry);
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Missing required frontend entry: ${entry}`);
  }
  fs.cpSync(sourcePath, destinationPath, { recursive: true, force: true });
}

removeDirIfExists(outputDir);
fs.mkdirSync(outputDir, { recursive: true });

for (const entry of includeEntries) {
  copyEntry(entry);
}

console.log(`Prepared Tauri frontend dist at ${outputDir}`);
