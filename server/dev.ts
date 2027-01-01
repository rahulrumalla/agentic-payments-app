// What `npm run dev` starts. It reads .env here because Node's watch mode
// stops with an error when it is asked to load a .env file that is not there.
try {
  process.loadEnvFile('.env')
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
}
await import('./main.ts')
export {}
