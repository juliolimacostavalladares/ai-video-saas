'use client';

import { useEffect, useState } from 'react';

interface SSEEvent {
  type: string;
  data: any;
}

export function useSSE() {
  const [isConnected, setIsConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<SSEEvent | null>(null);

  useEffect(() => {
    let eventSource: EventSource | null = null;

    const connect = () => {
      try {
        eventSource = new EventSource('/api/events');
        
        eventSource.onopen = () => {
          console.log('[SSE] Conectado');
          setIsConnected(true);
        };

        eventSource.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            console.log('[SSE] Evento recebido:', data);
            setLastEvent(data);
          } catch (error) {
            console.error('[SSE] Erro ao parsear evento:', error);
          }
        };

        eventSource.onerror = (error) => {
          console.error('[SSE] Erro na conexão:', error);
          setIsConnected(false);
          
          // Tentar reconectar após 3 segundos
          setTimeout(() => {
            if (eventSource?.readyState === EventSource.CLOSED) {
              connect();
            }
          }, 3000);
        };

        eventSource.addEventListener('ping', (event) => {
          console.log('[SSE] Ping recebido');
        });

      } catch (error) {
        console.error('[SSE] Erro ao conectar:', error);
        setIsConnected(false);
      }
    };

    connect();

    return () => {
      if (eventSource) {
        eventSource.close();
        setIsConnected(false);
      }
    };
  }, []);

  return {
    isConnected,
    lastEvent,
  };
}
