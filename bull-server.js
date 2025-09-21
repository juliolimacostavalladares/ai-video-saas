const express = require('express');
const { createBullBoard } = require('@bull-board/api');
const { BullMQAdapter } = require('@bull-board/api/bullMQAdapter');
const { ExpressAdapter } = require('@bull-board/express');
const { Queue } = require('bullmq');
const Redis = require('ioredis');

const app = express();
const connection = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

// Criar instância da queue otimizada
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

app.use('/bull', serverAdapter.getRouter());

const PORT = process.env.BULL_PORT || 3001;

app.listen(PORT, () => {
  console.log(`🚀 Bull Dashboard rodando em: http://localhost:${PORT}/bull`);
});
