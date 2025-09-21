const { createServer } = require('http');
const { parse } = require('url');
const next = require('next');
const express = require('express');
const { createBullBoard } = require('@bull-board/api');
const { BullMQAdapter } = require('@bull-board/api/bullMQAdapter');
const { ExpressAdapter } = require('@bull-board/express');
const { Queue } = require('bullmq');
const Redis = require('ioredis');

const dev = process.env.NODE_ENV !== 'production';
const hostname = 'localhost';
const port = parseInt(process.env.PORT || '3000', 10);

// Criar app Next.js
const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

// Configurar Express
const server = express();

// Configurar Redis e BullMQ
const connection = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
const videoRenderQueue = new Queue('video-render', { connection });

// Configurar Bull Dashboard
const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath('/bull');

createBullBoard({
  queues: [
    new BullMQAdapter(videoRenderQueue),
  ],
  serverAdapter: serverAdapter,
});

// Usar o Bull Dashboard no Express
server.use('/bull', serverAdapter.getRouter());

// Preparar Next.js
app.prepare().then(() => {
  // Todas as outras rotas vão para o Next.js
  server.get('*', (req, res) => {
    return handle(req, res);
  });

  server.post('*', (req, res) => {
    return handle(req, res);
  });

  server.put('*', (req, res) => {
    return handle(req, res);
  });

  server.delete('*', (req, res) => {
    return handle(req, res);
  });

  // Iniciar servidor
  server.listen(port, (err) => {
    if (err) throw err;
    console.log(`🚀 Servidor rodando em: http://${hostname}:${port}`);
    console.log(`📊 Bull Dashboard em: http://${hostname}:${port}/bull`);
  });
});
