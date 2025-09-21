import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { generateVideoPlan } from '@/lib/ai';
import { requireAuth } from '@/lib/auth';
import { sendEventToUser } from '@/app/api/events/route';

interface RouteParams {
  params: {
    id: string;
  };
}

// POST - Gerar plano do vídeo com IA
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = params;
    console.log(`[PLAN] Iniciando geração de plano para projeto: ${id}`);

    // Verificar autorização primeiro
    const userId = requireAuth();
    console.log(`[PLAN] Usuário autenticado: ${userId}`);

    // Garantir que o usuário existe no banco de dados
    console.log('[PLAN] Criando/atualizando usuário no banco...');
    await db.user.upsert({
      where: { id: userId },
      update: {},
      create: {
        id: userId,
        email: '', // Será preenchido pelo webhook do Clerk
        name: '',
      },
    });
    console.log('[PLAN] Usuário criado/atualizado com sucesso');

    // Buscar projeto
    console.log('[PLAN] Buscando projeto no banco...');
    const project = await db.project.findUnique({
      where: { id },
    });

    if (!project) {
      console.log(`[PLAN] Projeto ${id} não encontrado`);
      return NextResponse.json(
        { error: 'Projeto não encontrado' },
        { status: 404 }
      );
    }

    if (userId !== project.userId) {
      console.log(`[PLAN] Usuário ${userId} não tem permissão para projeto ${id}`);
      return NextResponse.json(
        { error: 'Não autorizado' },
        { status: 403 }
      );
    }

    // Atualizar status para planejamento
    console.log('[PLAN] Atualizando status para PLANNING...');
    await db.project.update({
      where: { id },
      data: { status: 'PLANNING' },
    });

    try {
      // Gerar plano com IA
      console.log('[PLAN] Chamando IA para gerar plano...');
      const plan = await generateVideoPlan(
        project.prompt,
        120, // duração padrão
        'educativo',
        'pt-BR'
      );
      console.log('[PLAN] Plano gerado com sucesso pela IA');

      // Salvar plano no projeto
      console.log('[PLAN] Salvando plano no banco...');
      const updatedProject = await db.project.update({
        where: { id },
        data: {
          planJson: plan,
          title: plan.title, // Atualizar título com sugestão da IA
          description: plan.description,
          duration: plan.durationTargetSec,
          status: 'DRAFT',
        },
      });
      console.log('[PLAN] Projeto atualizado com sucesso');

      // Enviar evento SSE para atualizar a interface
      console.log('[PLAN] Enviando evento SSE...');
      sendEventToUser(userId, {
        type: 'project_updated',
        data: updatedProject
      });

      console.log('[PLAN] Plano gerado e evento enviado com sucesso');
      return NextResponse.json({
        project: updatedProject,
        plan,
      });
    } catch (aiError) {
      console.error('Erro na geração do plano:', aiError);

      // Reverter status em caso de erro
      await db.project.update({
        where: { id },
        data: { status: 'DRAFT' },
      });

      return NextResponse.json(
        { error: 'Falha ao gerar plano do vídeo' },
        { status: 500 }
      );
    }
  } catch (error) {
    console.error('Erro ao gerar plano:', error);
    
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

// GET - Obter plano atual do projeto
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = params;

    // Verificar autorização primeiro
    const userId = requireAuth();

    // Garantir que o usuário existe no banco de dados
    await db.user.upsert({
      where: { id: userId },
      update: {},
      create: {
        id: userId,
        email: '', // Será preenchido pelo webhook do Clerk
        name: '',
      },
    });

    const project = await db.project.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        description: true,
        planJson: true,
        status: true,
        duration: true,
        userId: true,
      },
    });

    if (!project) {
      return NextResponse.json(
        { error: 'Projeto não encontrado' },
        { status: 404 }
      );
    }

    // Verificar se o usuário tem acesso ao projeto
    if (project.userId !== userId) {
      return NextResponse.json(
        { error: 'Não autorizado' },
        { status: 403 }
      );
    }

    return NextResponse.json(project);
  } catch (error) {
    console.error('Erro ao buscar plano:', error);
    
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
