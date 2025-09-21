import { NextRequest } from 'next/server';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { Queue } from 'bullmq';
import Redis from 'ioredis';

const connection = new Redis(process.env.REDIS_URL!);

// Criar instância da queue
const videoRenderQueue = new Queue('video-render', { connection });

// Configurar Bull Dashboard
const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath('/api/bull-dashboard');

createBullBoard({
  queues: [
    new BullMQAdapter(videoRenderQueue),
  ],
  serverAdapter: serverAdapter,
});

export async function GET(request: NextRequest) {
  // Redirecionar para o dashboard
  return Response.redirect(new URL('/api/bull-dashboard', request.url));
}

export async function POST(request: NextRequest) {
  // Lidar com requisições POST do dashboard
  return new Response('Bull Dashboard', { status: 200 });
}
