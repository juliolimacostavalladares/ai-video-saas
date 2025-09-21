import { NextRequest, NextResponse } from 'next/server';
import { sendEventToUser } from '../events/route';

export async function GET(request: NextRequest) {
  try {
    console.log('[TEST-SSE] Enviando evento de teste...');
    
    // Enviar evento para todos os usuários conectados
    sendEventToUser('test-user', {
      type: 'test_event',
      message: 'Teste de SSE funcionando!',
      timestamp: Date.now()
    });
    
    return NextResponse.json({ 
      success: true, 
      message: 'Evento de teste enviado' 
    });
  } catch (error) {
    console.error('[TEST-SSE] Erro:', error);
    return NextResponse.json(
      { error: 'Erro ao enviar teste' },
      { status: 500 }
    );
  }
}
