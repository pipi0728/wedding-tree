import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcWasmDir = path.join(rootDir, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const destWasmDir = path.join(rootDir, 'public', 'mediapipe', 'wasm');

if (fs.existsSync(srcWasmDir)) {
  fs.mkdirSync(destWasmDir, { recursive: true });
  fs.cpSync(srcWasmDir, destWasmDir, { recursive: true });
}
