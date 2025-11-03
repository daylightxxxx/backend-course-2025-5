// Підключення модулів
const http = require('http');
const fs = require('fs').promises;
const path = require('path');
const { program } = require('commander');
const superagent = require('superagent');


// Читання параметрів командного рядка
program
  .requiredOption('-h, --host <host>', 'Адреса сервера')
  .requiredOption('-p, --port <port>', 'Порт сервера')
  .requiredOption('-c, --cache <path>', 'Шлях до кешу')
  .parse();

const options = program.opts();


// Допоміжні функції
async function createCacheDir() {
  try {
    await fs.mkdir(options.cache, { recursive: true });
  } catch (err) {
  }
}

function getFilePath(code) {
  return path.join(options.cache, `${code}.jpg`);
}

async function fileExists(code) {
  try {
    await fs.access(getFilePath(code));
    return true;
  } catch {
    return false;
  }
}


// HTTP сервер
const server = http.createServer(async (req, res) => {
  
  const code = req.url.slice(1);
  console.log(`${req.method} /${code}`);

  
  // GET
  if (req.method === 'GET') {
    
    if (await fileExists(code)) {
      const image = await fs.readFile(getFilePath(code));
      res.writeHead(200, { 'Content-Type': 'image/jpeg' });
      res.end(image);
      
    } else {
      try {
        const response = await superagent.get(`https://http.cat/${code}`);
        await fs.writeFile(getFilePath(code), response.body);
        res.writeHead(200, { 'Content-Type': 'image/jpeg' });
        res.end(response.body);
        
      } catch (err) {
        res.writeHead(404);
        res.end('Not Found');
      }
    }
  }
  
  
  // PUT
  else if (req.method === 'PUT') {
    
    const chunks = [];
    
    req.on('data', chunk => chunks.push(chunk));
    
    req.on('end', async () => {
      const image = Buffer.concat(chunks);
      await fs.writeFile(getFilePath(code), image);
      res.writeHead(201);
      res.end('Created');
    });
  }
  
  
  // DELETE
  else if (req.method === 'DELETE') {
    
    if (await fileExists(code)) {
      await fs.unlink(getFilePath(code));
      res.writeHead(200);
      res.end('OK');
    } else {
      res.writeHead(404);
      res.end('Not Found');
    }
  }
  
  
  // Інші методи
  else {
    res.writeHead(405);
    res.end('Method Not Allowed');
  }
  
});


// Запуск сервера
createCacheDir().then(() => {
  server.listen(options.port, options.host, () => {
    console.log(`Server started at http://${options.host}:${options.port}`);
  });
});