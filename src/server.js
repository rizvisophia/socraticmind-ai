import { createServer } from 'node:http';
import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { createOpenAIProvider } from './openai.js';
const config = loadConfig();
const app = createApp({ config, provider:createOpenAIProvider(config) });
const server = createServer(app.handler);
server.requestTimeout = config.timeoutMs + 15_000;
server.headersTimeout = 10_000;
const sweeper = setInterval(app.sweep,60_000); sweeper.unref();
server.listen(config.port,config.host,() => {
  console.log(`SocraticMind AI: ${config.origin}`);
  console.log(config.configured ? 'OpenAI integration configured.' : `Configuration required: ${config.missing.join(', ')}. UI and tests are available without credentials.`);
});
server.on('error',error => { console.error(`Server could not start (${error.code || 'unknown'}).`); process.exitCode=1; clearInterval(sweeper); });
for (const signal of ['SIGTERM','SIGINT']) process.on(signal,() => {
  clearInterval(sweeper);
  server.close(() => process.exit(0));
  setTimeout(() => {server.closeAllConnections();process.exit(0);},5000).unref();
});
