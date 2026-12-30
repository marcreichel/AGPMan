// Kleiner Webserver zum Ausprobieren: node rpg/serve.mjs [Port]. Gibt nur diesen Ordner frei
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2' };
const port = Number(process.argv[2]) || 8000;

createServer(async (req, res) => {
  try {
    const path = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^\/rpg(?=\/)/, '');   // normalize hält ../ im Ordner
    const file = join(import.meta.dirname, path.endsWith('/') ? path + 'index.html' : path);
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });   // immer der neueste Stand
    res.end(body);
  } catch {
    res.writeHead(404).end('Nicht gefunden');
  }
}).listen(port, () => console.log(`AGPMan RPG: http://localhost:${port}/rpg/  (beenden mit Strg+C)`));
