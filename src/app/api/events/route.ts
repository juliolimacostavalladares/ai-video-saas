import { NextRequest } from 'next/server';
import { requireAuth } from '@/lib/auth';
import Redis from 'ioredis';

// Store para manter conexões SSE ativas
const connections = new Map<string, ReadableStreamDefaultController>();

// Subscriber Redis para receber eventos do worker
let subscriber: Redis | null = null;

// Inicializar subscriber Redis de forma lazy
function initRedisSubscriber() {
  if (!subscriber) {
    try {
      subscriber = new Redis(process.env.REDIS_URL!);
      
      // Configurar subscriber para escutar eventos de todos os usuários
      subscriber.psubscribe('sse:*');
      
      subscriber.on('pmessage', (pattern, channel, message) => {
        const userId = channel.replace('sse:', '');
        const event = JSON.parse(message);
        
        console.log(`[SSE Redis] Recebido evento para usuário ${userId}:`, event);
        console.log(`[SSE Redis] Conexões ativas: ${connections.size}`);
        console.log(`[SSE Redis] Usuários conectados:`, Array.from(connections.keys()));
        
        const controller = connections.get(userId);
        if (controller) {
          try {
            controller.enqueue(`data: ${JSON.stringify(event)}\n\n`);
            console.log(`[SSE Redis] Evento enviado via SSE para usuário ${userId}`);
          } catch (error) {
            console.error(`[SSE Redis] Erro ao enviar evento para usuário ${userId}:`, error);
            connections.delete(userId);
          }
        } else {
          console.warn(`[SSE Redis] Usuário ${userId} não está conectado`);
        }
      });
      
      subscriber.on('ready', () => {
        console.log('[SSE Redis] Subscriber Redis conectado e pronto');
      });
      
      subscriber.on('error', (error) => {
        console.error('[SSE Redis] Erro no subscriber Redis:', error);
      });
      
    } catch (error) {
      console.error('[SSE Redis] Erro ao inicializar subscriber Redis:', error);
    }
  }
}

export async function GET(request: NextRequest) {
  try {
    const userId = requireAuth();
    
    // Inicializar subscriber Redis se necessário
    initRedisSubscriber();
    
    console.log(`[SSE] Nova conexão estabelecida para usuário: ${userId}`);
    console.log(`[SSE] Total de conexões ativas ANTES: ${connections.size}`);
    
    // Criar stream SSE
    const stream = new ReadableStream({
      start(controller) {
        // Armazenar conexão
        connections.set(userId, controller);
        console.log(`[SSE] Conexão armazenada para usuário: ${userId}`);
        console.log(`[SSE] Total de conexões ativas DEPOIS: ${connections.size}`);
        
        // Enviar evento de conexão
        controller.enqueue(`data: ${JSON.stringify({ 
          type: 'connected', 
          message: 'Conectado ao servidor' 
        })}\n\n`);
        console.log(`[SSE] Evento de conexão enviado para usuário: ${userId}`);
        
        // Manter conexão viva
        const keepAlive = setInterval(() => {
          try {
            controller.enqueue(`data: ${JSON.stringify({ 
              type: 'ping', 
              timestamp: Date.now() 
            })}\n\n`);
            console.log(`[SSE] Ping enviado para usuário: ${userId}`);
          } catch (error) {
            console.error(`[SSE] Erro ao enviar ping para usuário ${userId}:`, error);
            clearInterval(keepAlive);
            connections.delete(userId);
          }
        }, 30000); // Ping a cada 30 segundos
        
        // Cleanup quando conexão for fechada
        request.signal.addEventListener('abort', () => {
          console.log(`[SSE] Conexão abortada para usuário: ${userId}`);
          clearInterval(keepAlive);
          connections.delete(userId);
          console.log(`[SSE] Conexão removida. Total ativo: ${connections.size}`);
        });
      },
      cancel() {
        console.log(`[SSE] Conexão cancelada para usuário: ${userId}`);
        connections.delete(userId);
        console.log(`[SSE] Conexão removida. Total ativo: ${connections.size}`);
      }
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Cache-Control',
      },
    });
  } catch (error) {
    console.error('Erro no SSE:', error);
    return new Response('Erro interno do servidor', { status: 500 });
  }
}

// Função para enviar evento para um usuário específico
export function sendEventToUser(userId: string, event: any) {
  console.log(`[SSE] Tentando enviar evento para usuário ${userId}:`, event);
  console.log(`[SSE] Conexões ativas no momento: ${connections.size}`);
  console.log(`[SSE] Usuários conectados:`, Array.from(connections.keys()));
  
  const controller = connections.get(userId);
  if (controller) {
    try {
      controller.enqueue(`data: ${JSON.stringify(event)}\n\n`);
      console.log(`[SSE] Evento enviado com sucesso para usuário ${userId}`);
    } catch (error) {
      console.error(`[SSE] Erro ao enviar evento para usuário ${userId}:`, error);
      connections.delete(userId);
    }
  } else {
    console.warn(`[SSE] Usuário ${userId} não está conectado. Conexões ativas: ${connections.size}`);
  }
}

// Função para enviar evento para todos os usuários conectados
export function broadcastEvent(event: any) {
  console.log(`[SSE] Enviando broadcast para ${connections.size} usuários:`, event);
  connections.forEach((controller, userId) => {
    try {
      controller.enqueue(`data: ${JSON.stringify(event)}\n\n`);
      console.log(`[SSE] Broadcast enviado para usuário ${userId}`);
    } catch (error) {
      console.error(`[SSE] Erro ao enviar broadcast para usuário ${userId}:`, error);
      connections.delete(userId);
    }
  });
}
