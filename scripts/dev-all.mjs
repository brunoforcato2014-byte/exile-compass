import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../', import.meta.url).pathname;
const projectRoot = process.platform === 'win32' ? decodeURIComponent(root.slice(1)) : decodeURIComponent(root);
const backendCli = join(projectRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const frontendCli = join(projectRoot, 'frontend', 'node_modules', '@angular', 'cli', 'bin', 'ng.js');

if (!existsSync(backendCli) || !existsSync(frontendCli)) {
  console.error('Dependências ausentes. Execute npm install na raiz e em frontend/.');
  process.exit(1);
}

const services = [
  { name: 'backend', cwd: projectRoot, cli: backendCli, args: ['watch', 'src/server.ts'] },
  { name: 'frontend', cwd: join(projectRoot, 'frontend'), cli: frontendCli, args: ['serve'] }
];

let stopping = false;
const children = services.map(({ name, cwd, cli, args }) => {
  const child = spawn(process.execPath, [cli, ...args], { cwd, stdio: 'inherit', windowsHide: true });
  child.on('error', error => {
    console.error(`${name}: ${error.message}`);
    stop(1);
  });
  child.on('exit', code => {
    if (!stopping) {
      console.error(`${name} encerrou com código ${code ?? 'desconhecido'}.`);
      stop(code || 1);
    }
  });
  return child;
});

console.log('Backend: http://localhost:3000 | Frontend: http://localhost:4200');
console.log('Pressione Ctrl+C para encerrar ambos.');

function stop(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.pid || child.exitCode !== null) continue;
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    } else {
      child.kill('SIGTERM');
    }
  }
  process.exitCode = exitCode;
}

process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
