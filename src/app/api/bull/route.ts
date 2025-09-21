import { NextRequest } from 'next/server';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { Queue } from 'bullmq';
import Redis from 'ioredis';

const connection = new Redis(process.env.REDIS_URL!);
const videoRenderQueue = new Queue('video-render', { connection });

const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath('/api/bull');

createBullBoard({
  queues: [
    new BullMQAdapter(videoRenderQueue),
  ],
  serverAdapter: serverAdapter,
});

// Middleware para lidar com todas as rotas do Bull Dashboard
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const path = url.pathname.replace('/api/bull', '');
  
  // Redirecionar para a interface do Bull Dashboard
  if (path === '' || path === '/') {
    return Response.redirect(new URL('/api/bull/dashboard', request.url));
  }
  
  return new Response('Bull Dashboard', { status: 200 });
}

export async function POST(request: NextRequest) {
  return new Response('Bull Dashboard', { status: 200 });
}
