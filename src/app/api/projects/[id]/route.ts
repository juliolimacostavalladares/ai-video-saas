import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { sendEventToUser } from '../../events/route';

interface RouteParams {
  params: {
    id: string;
  };
}

// DELETE - Deletar projeto
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = params;
    console.log(`[DELETE] Deletando projeto: ${id}`);

    // Verificar autorização primeiro
    const userId = requireAuth();
    console.log(`[DELETE] Usuário autenticado: ${userId}`);

    // Buscar projeto
    const project = await db.project.findUnique({
      where: { id },
      include: {
        renderJobs: true,
        assets: true,
      },
    });

    if (!project) {
      console.log(`[DELETE] Projeto ${id} não encontrado`);
      return NextResponse.json(
        { error: 'Projeto não encontrado' },
        { status: 404 }
      );
    }

    if (project.userId !== userId) {
      console.log(`[DELETE] Usuário ${userId} não tem permissão para projeto ${id}`);
      return NextResponse.json(
        { error: 'Não autorizado' },
        { status: 403 }
      );
    }

    // Deletar projeto e todos os dados relacionados
    await db.project.delete({
      where: { id },
    });

    console.log(`[DELETE] Projeto ${id} deletado com sucesso`);

    // Enviar evento SSE para atualizar a interface
    sendEventToUser(userId, {
      type: 'project_deleted',
      data: { id }
    });

    return NextResponse.json({ 
      success: true, 
      message: 'Projeto deletado com sucesso' 
    });
  } catch (error) {
    console.error('[DELETE] Erro ao deletar projeto:', error);
    
    // Verificar se é erro de autenticação
    if (error instanceof Error && error.message === 'Usuário não autenticado') {
      return NextResponse.json(
        { error: 'Usuário não autenticado' },
        { status: 401 }
      );
    }
    
    return NextResponse.json(
      { error: 'Erro interno do servidor' },
      { status: 500 }
    );
  }
}
