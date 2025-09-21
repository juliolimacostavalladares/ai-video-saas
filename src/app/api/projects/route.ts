import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { z } from 'zod';
import { sendEventToUser } from '@/app/api/events/route';
import { generateVideoPlan } from '@/lib/ai';
import { addRenderJob } from '@/lib/queue';

const CreateProjectSchema = z.object({
  title: z.string().min(1).max(200),
  prompt: z.string().min(5).max(2000), // Reduzido de 10 para 5 caracteres
  duration: z.number().min(30).max(600).optional().default(120),
  style: z.string().optional().default('educativo'),
  brand: z.object({
    colors: z.object({
      primary: z.string().optional(),
      secondary: z.string().optional(),
      accent: z.string().optional(),
    }).optional(),
    fonts: z.object({
      primary: z.string().optional(),
      secondary: z.string().optional(),
    }).optional(),
    logo: z.string().optional(),
    voice: z.string().optional(),
  }).optional(),
});

// GET - Listar projetos do usuário
export async function GET(request: NextRequest) {
  try {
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

    const projects = await db.project.findMany({
      where: {
        userId,
      },
      include: {
        renderJobs: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        _count: {
          select: {
            assets: true,
          },
        },
      },
      orderBy: {
        updatedAt: 'desc',
      },
    });

    return NextResponse.json(projects);
  } catch (error) {
    console.error('Erro ao buscar projetos:', error);
    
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

// POST - Criar novo projeto com fluxo automático completo
export async function POST(request: NextRequest) {
  try {
    console.log('[PROJECTS] Iniciando criação de projeto com fluxo automático...');
    const userId = requireAuth();
    console.log(`[PROJECTS] Usuário autenticado: ${userId}`);
    
    const body = await request.json();
    console.log('[PROJECTS] Dados recebidos:', body);
    
    const { title, prompt, duration, style, brand } = CreateProjectSchema.parse(body);
    console.log('[PROJECTS] Dados validados:', { title, prompt, duration, style, brand });

    // Garantir que o usuário existe no banco de dados
    console.log('[PROJECTS] Criando/atualizando usuário no banco...');
    await db.user.upsert({
      where: { id: userId },
      update: {},
      create: {
        id: userId,
        email: '', // Será preenchido pelo webhook do Clerk
        name: '',
      },
    });
    console.log('[PROJECTS] Usuário criado/atualizado com sucesso');

    // 1. Criar projeto inicial
    console.log('[PROJECTS] Criando projeto no banco...');
    const project = await db.project.create({
      data: {
        userId,
        title,
        prompt,
        brand: brand ? brand as any : undefined,
        status: 'DRAFT',
      },
    });
    console.log('[PROJECTS] Projeto criado com sucesso:', project.id);

    // Enviar evento SSE para atualizar a interface
    console.log('[PROJECTS] Enviando evento SSE...');
    sendEventToUser(userId, {
      type: 'project_created',
      data: project
    });

    // 2. Gerar plano automaticamente
    console.log('[PROJECTS] Iniciando geração de plano automaticamente...');
    try {
      // Atualizar status para planejamento
      await db.project.update({
        where: { id: project.id },
        data: { status: 'PLANNING' },
      });

      // Gerar plano com IA
      const plan = await generateVideoPlan(
        project.prompt,
        duration || 120,
        style || 'educativo',
        'pt-BR'
      );
      console.log('[PROJECTS] Plano gerado com sucesso pela IA');

      // Salvar plano no projeto
      const updatedProject = await db.project.update({
        where: { id: project.id },
        data: {
          planJson: plan,
          title: plan.title, // Atualizar título com sugestão da IA
          description: plan.description,
          duration: plan.durationTargetSec,
          status: 'DRAFT',
        },
      });
      console.log('[PROJECTS] Projeto atualizado com plano');

      // Enviar evento SSE
      sendEventToUser(userId, {
        type: 'project_updated',
        data: updatedProject
      });

      // 3. Iniciar renderização automaticamente
      console.log('[PROJECTS] Iniciando renderização automaticamente...');
      
      // Verificar se já existe um job ativo
      const existingJobs = await db.renderJob.findMany({
        where: {
          projectId: project.id,
          status: {
            in: ['QUEUED', 'RUNNING'],
          },
        },
      });

      if (existingJobs.length === 0) {
        // Criar job de renderização no banco
        const renderJob = await db.renderJob.create({
          data: {
            projectId: project.id,
            status: 'QUEUED',
            progress: 0,
          },
        });

        // Adicionar job na fila
        const queueJob = await addRenderJob({
          projectId: project.id,
          userId: project.userId,
          planJson: plan,
          brand: project.brand,
        });

        // Atualizar status do projeto
        await db.project.update({
          where: { id: project.id },
          data: { status: 'RENDERING' },
        });

        console.log('[PROJECTS] Job de renderização criado e adicionado à fila');

        // Enviar evento SSE final
        sendEventToUser(userId, {
          type: 'project_updated',
          data: {
            ...updatedProject,
            status: 'RENDERING',
            renderJobs: [renderJob]
          }
        });
      }

      console.log('[PROJECTS] Fluxo automático concluído com sucesso!');
      return NextResponse.json(updatedProject, { status: 201 });

    } catch (autoFlowError) {
      console.error('[PROJECTS] Erro no fluxo automático:', autoFlowError);
      
      // Em caso de erro, reverter status e retornar projeto básico
      await db.project.update({
        where: { id: project.id },
        data: { status: 'DRAFT' },
      });

      // Ainda assim retornar o projeto criado, mas sem o fluxo automático
      console.log('[PROJECTS] Retornando projeto básico devido a erro no fluxo automático');
      return NextResponse.json(project, { status: 201 });
    }

  } catch (error) {
    // Verificar se é erro de autenticação
    if (error instanceof Error && error.message === 'Usuário não autenticado') {
      return NextResponse.json(
        { error: 'Usuário não autenticado' },
        { status: 401 }
      );
    }
    
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Dados inválidos', details: error.errors },
        { status: 400 }
      );
    }

    console.error('Erro ao criar projeto:', error);
    return NextResponse.json(
      { error: 'Erro interno do servidor' },
      { status: 500 }
    );
  }
}
