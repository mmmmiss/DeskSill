import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import electronPath from 'electron';

async function start() {
  const server = await createServer({
    configFile: 'vite.config.ts',
  });
  await server.listen();
  const port = server.config.server.port || 5173;
  const devUrl = `http://localhost:${port}`;
  console.log(`Vite dev server ready at ${devUrl}`);

  await new Promise((resolve, reject) => {
    const buildProc = spawn(process.execPath, ['scripts/build-electron.mjs'], {
      stdio: 'inherit',
    });
    buildProc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Electron build exited with code ${code}`));
    });
  });

  const child = spawn(String(electronPath), ['.'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: devUrl,
    },
  });

  child.on('close', async () => {
    await server.close();
    process.exit(0);
  });
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
