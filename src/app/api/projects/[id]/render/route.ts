import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { addRenderJob } from '@/lib/queue';
import { requireAuth } from '@/lib/auth';

interface RouteParams {
  params: {
    id: string;
  };
}

// POST - Iniciar renderização do vídeo
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = params;

    // Buscar projeto com plano
    const project = await db.project.findUnique({
      where: { id },
      include: {
        renderJobs: {
          where: {
            status: {
              in: ['QUEUED', 'RUNNING'],
            },
          },
        },
      },
    });

    if (!project) {
      return NextResponse.json(
        { error: 'Projeto não encontrado' },
        { status: 404 }
      );
    }

    // Verificar autorização
    const userId = requireAuth();
    if (userId !== project.userId) {
      return NextResponse.json(
        { error: 'Não autorizado' },
        { status: 403 }
      );
    }

    // Verificar se já existe um job ativo
    if (project.renderJobs.length > 0) {
      return NextResponse.json(
        { error: 'Já existe uma renderização em andamento' },
        { status: 409 }
      );
    }

    // Verificar se o projeto tem plano
    if (!project.planJson) {
      return NextResponse.json(
        { error: 'Projeto precisa ter um plano gerado primeiro' },
        { status: 400 }
      );
    }

    // Criar job de renderização no banco
    const renderJob = await db.renderJob.create({
      data: {
        projectId: id,
        status: 'QUEUED',
        progress: 0,
      },
    });

    // Adicionar job na fila
    const queueJob = await addRenderJob({
      projectId: id,
      userId: project.userId,
      planJson: project.planJson,
      brand: project.brand,
    });

    // Atualizar status do projeto
    await db.project.update({
      where: { id },
      data: { status: 'RENDERING' },
    });

    return NextResponse.json({
      renderJob,
      queueJobId: queueJob.id,
    });
  } catch (error) {
    console.error('Erro ao iniciar renderização:', error);
    return NextResponse.json(
      { error: 'Erro interno do servidor' },
      { status: 500 }
    );
  }
}

// GET - Status da renderização
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = params;

    const project = await db.project.findUnique({
      where: { id },
      include: {
        renderJobs: {
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
      },
    });

    if (!project) {
      return NextResponse.json(
        { error: 'Projeto não encontrado' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      projectStatus: project.status,
      videoUrl: project.videoUrl,
      renderJobs: project.renderJobs,
    });
  } catch (error) {
    console.error('Erro ao buscar status:', error);
    return NextResponse.json(
      { error: 'Erro interno do servidor' },
      { status: 500 }
    );
  }
}
