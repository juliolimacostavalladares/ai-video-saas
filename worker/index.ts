#!/usr/bin/env node

import dotenv from 'dotenv';

// Carregar variáveis de ambiente ANTES de qualquer importação
dotenv.config();

import { renderWorker } from './render-new';

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('Recebido SIGTERM, encerrando worker...');
  await renderWorker.close();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('Recebido SIGINT, encerrando worker...');
  await renderWorker.close();
  process.exit(0);
});

// Error handling
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

console.log('🚀 Worker iniciado e aguardando jobs...');
