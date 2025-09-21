import { NextRequest, NextResponse } from 'next/server';
import { getQueueStats } from '@/lib/queue';

export async function GET(request: NextRequest) {
  try {
    console.log('[QUEUE-STATS] Verificando status das filas...');
    
    const stats = await getQueueStats();
    console.log('[QUEUE-STATS] Status das filas:', stats);
    
    return NextResponse.json({
      success: true,
      stats,
      message: 'Status das filas obtido com sucesso'
    });
  } catch (error) {
    console.error('[QUEUE-STATS] Erro ao verificar filas:', error);
    return NextResponse.json(
      { 
        success: false,
        error: 'Erro ao verificar filas',
        details: error instanceof Error ? error.message : 'Erro desconhecido'
      },
      { status: 500 }
    );
  }
}