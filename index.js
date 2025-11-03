const http = require('http');
const fs = require('fs').promises;
const path = require('path');
const { program } = require('commander');
const superagent = require('superagent');

//параметри
program
  .requiredOption('-h, --host <host>', 'Server host address')
  .requiredOption('-p, --port <port>', 'Server port')
  .requiredOption('-c, --cache <path>', 'Path to cache directory')
  .parse(process.argv);

const options = program.opts();

// Створення директорії кешу, якщо не існує
async function ensureCacheDir() {
  try {
    await fs.access(options.cache);
  } catch {
    await fs.mkdir(options.cache, { recursive: true });
    console.log(`Cache directory created: ${options.cache}`);
  }
}

// Отримання шляху до файлу в кеші
function getCachePath(statusCode) {
  return path.join(options.cache, `${statusCode}.jpg`);
}

// Перевірка існування файлу в кеші
async function existsInCache(statusCode) {
  try {
    await fs.access(getCachePath(statusCode));
    return true;
  } catch {
    return false;
  }
}

// Читання файлу з кешу
async function readFromCache(statusCode) {
  return await fs.readFile(getCachePath(statusCode));
}

// Запис файлу в кеш
async function writeToCache(statusCode, data) {
  await fs.writeFile(getCachePath(statusCode), data);
}

// Видалення файлу з кешу
async function deleteFromCache(statusCode) {
  await fs.unlink(getCachePath(statusCode));
}

// Завантаження картинки з http.cat
async function fetchFromHttpCat(statusCode) {
  const response = await superagent
    .get(`https://http.cat/${statusCode}`)
    .responseType('blob');
  return response.body;
}

// Обробка GET запиту
async function handleGet(res, statusCode) {
  try {
    // Перевіряємо наявність в кеші
    if (await existsInCache(statusCode)) {
      console.log(`Serving ${statusCode} from cache`);
      const image = await readFromCache(statusCode);
      res.writeHead(200, { 'Content-Type': 'image/jpeg' });
      res.end(image);
    } else {
      // Завантажуємо з http.cat
      console.log(`Fetching ${statusCode} from http.cat`);
      try {
        const image = await fetchFromHttpCat(statusCode);
        // Зберігаємо в кеш
        await writeToCache(statusCode, image);
        console.log(`Cached ${statusCode}`);
        // Відправляємо клієнту
        res.writeHead(200, { 'Content-Type': 'image/jpeg' });
        res.end(image);
      } catch (error) {
        console.error(`Failed to fetch ${statusCode}:`, error.message);
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
      }
    }
  } catch (error) {
    console.error('Error handling GET:', error);
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Internal Server Error');
  }
}

// Обробка PUT запиту
async function handlePut(req, res, statusCode) {
  try {
    const chunks = [];
    
    req.on('data', chunk => {
      chunks.push(chunk);
    });
    
    req.on('end', async () => {
      try {
        const imageData = Buffer.concat(chunks);
        await writeToCache(statusCode, imageData);
        console.log(`Saved ${statusCode} to cache`);
        res.writeHead(201, { 'Content-Type': 'text/plain' });
        res.end('Created');
      } catch (error) {
        console.error('Error writing to cache:', error);
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Internal Server Error');
      }
    });
  } catch (error) {
    console.error('Error handling PUT:', error);
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Internal Server Error');
  }
}

// Обробка DELETE запиту
async function handleDelete(res, statusCode) {
  try {
    if (await existsInCache(statusCode)) {
      await deleteFromCache(statusCode);
      console.log(`Deleted ${statusCode} from cache`);
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('OK');
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
    }
  } catch (error) {
    console.error('Error handling DELETE:', error);
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Internal Server Error');
  }
}

// Створення HTTP сервера
const server = http.createServer(async (req, res) => {
  const statusCode = req.url.slice(1); // Видаляємо '/' з початку
  
  console.log(`${req.method} ${req.url}`);
  
  // Перевірка методу
  if (req.method === 'GET') {
    await handleGet(res, statusCode);
  } else if (req.method === 'PUT') {
    await handlePut(req, res, statusCode);
  } else if (req.method === 'DELETE') {
    await handleDelete(res, statusCode);
  } else {
    res.writeHead(405, { 'Content-Type': 'text/plain' });
    res.end('Method Not Allowed');
  }
});

// Запуск сервера
async function startServer() {
  await ensureCacheDir();
  server.listen(options.port, options.host, () => {
    console.log(`Proxy server running at http://${options.host}:${options.port}/`);
    console.log(`Cache directory: ${options.cache}`);
  });
}

startServer().catch(console.error);