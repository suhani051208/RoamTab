import http from 'node:http';
import { handler } from './app.mjs';

// Local entry point. Vercel imports api/index.mjs without opening a listener.
const server = http.createServer(handler);
server.listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1', () => {
  console.log(`TripSplit: http://${process.env.HOST || '127.0.0.1'}:${server.address().port}`);
});
