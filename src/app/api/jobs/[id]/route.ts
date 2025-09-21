import { NextRequest, NextResponse } from 'next/server';
import { getRenderJobStatus } from '@/lib/queue';
import { db } from '@/lib/db';

interface RouteParams {
  params: {
    id: string;
  };
}

// GET - Status detalhado do job
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = params;

    // Buscar status na fila (Redis)
    const queueStatus = await getRenderJobStatus(id);

    // Buscar dados no banco
    const dbJob = await db.renderJob.findFirst({
      where: {
        id: id, // Assumindo que usamos o mesmo ID
      },
      include: {
        project: {
          select: {
            id: true,
            title: true,
            status: true,
            videoUrl: true,
          },
        },
      },
    });

    if (!dbJob) {
      return NextResponse.json(
        { error: 'Job não encontrado' },
        { status: 404 }
      );
    }

    // Combinar dados da fila e do banco
    const combinedStatus = {
      id: dbJob.id,
      projectId: dbJob.projectId,
      status: queueStatus?.state || dbJob.status,
      progress: queueStatus?.progress || dbJob.progress,
      logs: dbJob.logs,
      errorMsg: dbJob.errorMsg,
      startedAt: dbJob.startedAt,
      finishedAt: dbJob.finishedAt,
      createdAt: dbJob.createdAt,
      project: dbJob.project,
      queueData: queueStatus ? {
        processedOn: queueStatus.processedOn,
        finishedOn: queueStatus.finishedOn,
        failedReason: queueStatus.failedReason,
      } : null,
    };

    return NextResponse.json(combinedStatus);
  } catch (error) {
    console.error('Erro ao buscar status do job:', error);
    return NextResponse.json(
      { error: 'Erro interno do servidor' },
      { status: 500 }
    );
  }
}
