const { spawn } = require('child_process');

function run(label, command, args) {
  const child = spawn(command, args, {
    stdio: 'inherit',
    shell: false,
  });

  child.on('exit', (code) => {
    if (code && code !== 0) {
      // eslint-disable-next-line no-console
      console.error(`[${label}] saiu com codigo ${code}`);
      process.exitCode = code;
    }
  });

  return child;
}

// 1) Compila TS -> dist em watch (usa node para evitar bloqueio de .ps1 no Windows)
run('tsc', process.execPath, [
  'node_modules/typescript/bin/tsc',
  '-w',
  '-p',
  'tsconfig.build.json',
  '--preserveWatchOutput',
]);

// 2) Roda o server e reinicia quando dist/* muda
run('node', process.execPath, ['--watch', 'dist/main.js']);

