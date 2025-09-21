import { Worker, Job } from 'bullmq';
import RedisPool from '../src/lib/redis-pool';
import { db } from '../src/lib/db';
import { uploadFileToS3 } from '../src/lib/s3';
import { RenderJobData } from '../src/lib/queue-optimized';
import { VideoPlan } from '../src/lib/ai';
import { processMultipleTTS } from '../src/lib/tts-worker';
import { ttsCache, assetCache, compositionCache } from '../src/lib/cache';
import { musicService } from '../src/lib/music-service';
import { pexelsService } from '../src/lib/pexels-service';
import { validateAndSanitizeVideoPath, validateAndSanitizeAudioPath } from '../src/lib/video-validation';
import { renderMedia, getCompositions } from '@remotion/renderer';
import { bundle } from '@remotion/bundler';
import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';

// Publisher Redis para enviar eventos SSE
const publisher = RedisPool.getInstance().getPublisher();

// Função para enviar evento SSE para um usuário específico via Redis pub/sub
async function sendEventToUser(userId: string, event: any) {
  try {
    console.log(`[Worker SSE] Enviando evento para usuário ${userId}:`, event);
    
    // Publicar evento no canal Redis específico do usuário
    await publisher.publish(`sse:${userId}`, JSON.stringify(event));
    console.log(`[Worker SSE] Evento publicado no Redis para usuário ${userId}`);
  } catch (error) {
    console.error(`[Worker SSE] Erro ao enviar evento para usuário ${userId}:`, error);
  }
}

// Worker otimizado para processar renderização de vídeos
const renderWorker = new Worker(
  'video-render',
  async (job: Job<RenderJobData>) => {
    const startTime = performance.now();
    const { projectId, userId, planJson, brand, priority, estimatedDuration } = job.data;
    
    console.log(`[Render Worker] Iniciando renderização do projeto ${projectId} (prioridade: ${priority})`);
    
    try {
      // Criar RenderJob no banco se não existir
      const renderJob = await db.renderJob.upsert({
        where: { id: job.id as string },
        update: {
          status: 'RUNNING',
          startedAt: new Date(),
        },
        create: {
          id: job.id as string,
          projectId,
          status: 'RUNNING',
          startedAt: new Date(),
        },
      });

      // Etapa 1: Gerar áudios TTS em paralelo (20% do progresso)
      job.updateProgress(10);
      const voiceAudios = await generateVoiceAudiosOptimized(planJson, job);

      // Etapa 2: Buscar e preparar vídeos do Pexels (40% do progresso)  
      job.updateProgress(40);
      const pexelsVideos = await preparePexelsVideos(planJson, job);

      // Etapa 3: Selecionar música de fundo
      job.updateProgress(45);
      const backgroundMusic = await musicService.processBackgroundMusic(
        planJson.title,
        job.id as string,
        planJson.durationTargetSec,
        'inspirational'
      );

      // Etapa 4: Atualizar plano para usar cenas baseadas em Pexels
      job.updateProgress(50);
      const updatedPlan = updatePlanForPexels(planJson, pexelsVideos, voiceAudios);
      console.log(`[Pexels] Plano atualizado com ${Object.keys(pexelsVideos).length} vídeos do Pexels`);

      // Etapa 4: Renderizar vídeo com otimizações (80% do progresso)
      job.updateProgress(60);
      const videoPath = await renderVideoOptimized(
        projectId,
        updatedPlan,
        voiceAudios,
        backgroundMusic?.musicPath,
        pexelsVideos,
        brand,
        job
      );

      // Etapa 4: Upload para S3 (95% do progresso)
      job.updateProgress(90);
      const videoUrl = await uploadFileToS3(
        videoPath,
        `videos/${projectId}/final.mp4`,
        'video/mp4'
      );

      // Etapa 5: Gerar thumbnail com cache
      const thumbnailPath = await renderThumbnailOptimized(projectId, planJson, brand);
      const thumbnailUrl = await uploadFileToS3(
        thumbnailPath,
        `thumbnails/${projectId}/thumb.jpg`,
        'image/jpeg'
      );

      // Finalizar no banco
      await Promise.all([
        db.project.update({
          where: { id: projectId },
          data: {
            status: 'DONE',
            videoUrl,
            thumbnailUrl,
          },
        }),
        db.renderJob.update({
          where: { id: job.id as string },
          data: {
            status: 'DONE',
            progress: 100,
            outputUrl: videoUrl,
            finishedAt: new Date(),
          },
        }),
      ]);

      // Limpar arquivos temporários
      await cleanupTempFiles([videoPath, thumbnailPath, ...voiceAudios]);

      const endTime = performance.now();
      const duration = (endTime - startTime) / 1000;

      job.updateProgress(100);
      console.log(`[Render Worker] Renderização concluída: ${projectId} (${duration.toFixed(2)}s)`);
      
      // Enviar evento de conclusão
      await sendEventToUser(userId, {
        type: 'job_completed',
        data: {
          jobId: job.id,
          projectId: projectId,
          videoUrl,
          thumbnailUrl,
          duration: Math.round(duration),
        }
      });
      
      return {
        projectId,
        videoUrl,
        thumbnailUrl,
        status: 'completed',
        duration: Math.round(duration),
      };
    } catch (error) {
      console.error(`[Render Worker] Erro na renderização ${projectId}:`, error);

      // Atualizar status de erro
      try {
        await Promise.all([
          db.project.update({
            where: { id: projectId },
            data: { status: 'FAILED' },
          }),
          db.renderJob.update({
            where: { id: job.id as string },
            data: {
              status: 'ERROR',
              errorMsg: error instanceof Error ? error.message : 'Erro desconhecido',
              finishedAt: new Date(),
            },
          }),
        ]);
      } catch (dbError) {
        console.error('[Render Worker] Erro ao atualizar banco de dados:', dbError);
      }

      // Enviar evento de erro via SSE
      try {
        await sendEventToUser(userId, {
          type: 'job_error',
          data: {
            jobId: job.id,
            projectId: projectId,
            error: error instanceof Error ? error.message : 'Erro desconhecido',
          }
        });
      } catch (sseError) {
        console.error('[Render Worker] Erro ao enviar evento SSE:', sseError);
      }

      throw error;
    }
  },
  {
    connection: RedisPool.getInstance().getWorker(),
    concurrency: parseInt(process.env.RENDER_WORKER_CONCURRENCY || '2'),
    limiter: {
      max: parseInt(process.env.RENDER_RATE_LIMIT || '10'),
      duration: 60000, // 1 minuto
    },
  }
);

// Gerar áudios TTS otimizado com processamento paralelo
async function generateVoiceAudiosOptimized(
  plan: VideoPlan,
  job: Job
): Promise<string[]> {
  const startTime = performance.now();
  console.log(`[TTS Optimized] Iniciando geração de ${plan.scenes.length} áudios em paralelo`);
  
  try {
    // Extrair textos das cenas
    const texts = plan.scenes.map(scene => scene.script || 'Texto da cena');
    
    // Processar todos os TTS em paralelo
    const audioPaths = await processMultipleTTS(
      texts,
      'pt-BR',
      job.id as string,
      job.data.userId,
      job.data.projectId
    );

    const endTime = performance.now();
    const duration = (endTime - startTime) / 1000;
    
    console.log(`[TTS Optimized] ${audioPaths.length} áudios gerados em ${duration.toFixed(2)}s`);
    
    // Atualizar progresso
    job.updateProgress(30);
    
    return audioPaths;
  } catch (error) {
    console.error('[TTS Optimized] Erro na geração paralela de TTS:', error);
    
    // Fallback para geração sequencial
    console.log('[TTS Optimized] Usando fallback sequencial...');
    return generateVoiceAudiosSequential(plan, job);
  }
}

// Fallback para geração sequencial de TTS
async function generateVoiceAudiosSequential(
  plan: VideoPlan,
  job: Job
): Promise<string[]> {
  const audioFiles: string[] = [];
  const tempDir = `/tmp/render-${job.id}`;
  
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }

  for (let i = 0; i < plan.scenes.length; i++) {
    const scene = plan.scenes[i];
    
    try {
      console.log(`[TTS Sequential] Gerando áudio para cena ${i + 1}/${plan.scenes.length}`);
      
      // Verificar cache primeiro
      const cachedAudio = await ttsCache.getTTS(scene.script || 'Texto da cena', 'pt-BR');
      
      let audioBuffer: Buffer;
      if (cachedAudio) {
        console.log(`[TTS Sequential] Cache hit para cena ${i + 1}`);
        audioBuffer = cachedAudio;
      } else {
        // Gerar TTS se não estiver em cache
        const { generateTTS } = await import('../src/lib/tts');
        audioBuffer = await generateTTS(scene.script || 'Texto da cena', {
          voice: 'pt-BR',
          stability: 0.5,
          similarity_boost: 0.8,
        });
        
        // Salvar no cache
        await ttsCache.setTTS(scene.script || 'Texto da cena', 'pt-BR', audioBuffer);
      }

      const audioPath = path.join(tempDir, `voice_${i}.wav`);
      fs.writeFileSync(audioPath, audioBuffer);
      audioFiles.push(audioPath);

      console.log(`[TTS Sequential] Áudio da cena ${i + 1} gerado com sucesso`);

      // Atualizar progresso gradualmente
      const progressIncrement = 20 / plan.scenes.length;
      job.updateProgress(10 + (i + 1) * progressIncrement);
    } catch (error) {
      console.error(`[TTS Sequential] Erro ao gerar TTS para cena ${i}:`, error);
      
      // Criar áudio silencioso como fallback
      console.log(`[TTS Sequential] Criando áudio silencioso para cena ${i + 1} como fallback`);
      const fallbackAudio = await generateSilentAudio(2);
      const audioPath = path.join(tempDir, `voice_${i}.wav`);
      fs.writeFileSync(audioPath, fallbackAudio);
      audioFiles.push(audioPath);
      
      // Atualizar progresso mesmo com fallback
      const progressIncrement = 20 / plan.scenes.length;
      job.updateProgress(10 + (i + 1) * progressIncrement);
    }
  }

  return audioFiles;
}

// Gerar áudio silencioso como fallback
async function generateSilentAudio(durationSeconds: number): Promise<Buffer> {
  console.log(`[TTS] Gerando áudio silencioso de ${durationSeconds.toFixed(1)}s`);
  
  const sampleRate = 22050;
  const channels = 1;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = channels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = Math.floor(sampleRate * durationSeconds) * blockAlign;
  const fileSize = 44 + dataSize;
  
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(fileSize - 8, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);
  
  const silentData = Buffer.alloc(dataSize, 0);
  
  return Buffer.concat([header, silentData]);
}

// Mapear IDs de cenas tradicionais para versões baseadas em Pexels
function mapToPexelsSceneId(sceneId: string, hasPexelsVideo: boolean = false): string {
  if (!hasPexelsVideo) {
    return 'fallback'; // Usar cena de fallback se não houver vídeo do Pexels
  }
  
  const mapping: Record<string, string> = {
    'intro': 'pexels-narrated', // Usar cena narrada para intros
    'tip': 'pexels-narrated', // Usar cena narrada para dicas
    'cta': 'pexels-cta',
    'infographic': 'pexels-narrated', // Usar cena narrada para infográficos
    'quote': 'pexels-narrated', // Usar cena narrada para citações
  };
  
  return mapping[sceneId] || `pexels-narrated`;
}

// Atualizar plano para usar cenas baseadas em Pexels
function updatePlanForPexels(plan: VideoPlan, pexelsVideos: Record<string, string>, voiceAudios: string[]): VideoPlan {
  return {
    ...plan,
    scenes: plan.scenes.map((scene, index) => {
      const originalSceneId = scene.id;
      const pexelsSceneId = mapToPexelsSceneId(originalSceneId);
      const hasPexelsVideo = pexelsVideos[pexelsSceneId] && pexelsVideos[pexelsSceneId].length > 0;
      
      console.log(`[Pexels] Processando cena ${originalSceneId}: hasVideo=${hasPexelsVideo}, videoPath=${pexelsVideos[pexelsSceneId] || 'none'}`);
      
      // Validar e sanitizar caminhos
      const validVideoPath = validateAndSanitizeVideoPath(pexelsVideos[pexelsSceneId] || '');
      const validAudioPath = validateAndSanitizeAudioPath(voiceAudios[index] || '');
      
      if (hasPexelsVideo && validVideoPath) {
        return {
          ...scene,
          id: mapToPexelsSceneId(originalSceneId, true),
          pexelsVideo: validVideoPath,
          audioUrl: validAudioPath,
        };
      } else {
        // Usar cena de fallback
        console.log(`[Pexels] Usando fallback para cena ${originalSceneId} - videoPath: ${validVideoPath || 'invalid'}`);
        return {
          ...scene,
          id: 'fallback',
          hook: scene.script.split('.')[0],
          backgroundType: 'gradient',
          animationType: 'pulse',
          audioUrl: validAudioPath,
        };
      }
    }),
  };
}

// Buscar e preparar vídeos do Pexels para cada cena
async function preparePexelsVideos(
  plan: VideoPlan,
  job: Job
): Promise<Record<string, string>> {
  const startTime = performance.now();
  console.log(`[Pexels] Iniciando busca de vídeos para ${plan.scenes.length} cenas`);
  
  const pexelsVideos: Record<string, string> = {};
  const tempDir = `/tmp/pexels-${job.id}`;
  
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }

  try {
    // Processar cada cena em paralelo
    const scenePromises = plan.scenes.map(async (scene, index) => {
      try {
        console.log(`[Pexels] Buscando vídeos para cena ${index + 1}: ${scene.id}`);
        
        // Buscar vídeos para a cena
        const videos = await pexelsService.searchVideosForScene(scene.assetsQuery, scene.durationSec);
        
        if (videos.length === 0) {
          console.log(`[Pexels] Nenhum vídeo encontrado para cena ${scene.id}`);
          return { sceneId: scene.id, videoPath: null };
        }
        
        // Selecionar o melhor vídeo
        const selectedVideo = videos[0]; // Usar o primeiro (melhor resultado)
        const videoFile = pexelsService.getBestVideoFile(selectedVideo);
        
        if (!videoFile) {
          console.log(`[Pexels] Nenhum arquivo de vídeo válido para cena ${scene.id}`);
          return { sceneId: scene.id, videoPath: null };
        }
        
        // Baixar o vídeo
        const downloadedVideo = await pexelsService.downloadVideo(videoFile, job.id as string);
        const videoPath = downloadedVideo.videoPath;
        
        console.log(`[Pexels] Vídeo baixado para cena ${scene.id}: ${videoPath}`);
        return { sceneId: scene.id, videoPath };
        
      } catch (error) {
        console.error(`[Pexels] Erro ao processar cena ${scene.id}:`, error);
        return { sceneId: scene.id, videoPath: null };
      }
    });

    const results = await Promise.all(scenePromises);
    
    // Mapear resultados e atualizar IDs das cenas para versões Pexels
    results.forEach(result => {
      if (result.videoPath && result.videoPath.length > 0) {
        // Mapear IDs tradicionais para IDs baseados em Pexels
        const pexelsSceneId = mapToPexelsSceneId(result.sceneId);
        pexelsVideos[pexelsSceneId] = result.videoPath;
        console.log(`[Pexels] Vídeo mapeado para cena ${result.sceneId} -> ${pexelsSceneId}: ${result.videoPath}`);
      } else {
        console.log(`[Pexels] Nenhum vídeo encontrado para cena ${result.sceneId}, usando fallback`);
      }
    });

    const endTime = performance.now();
    const duration = (endTime - startTime) / 1000;
    
    console.log(`[Pexels] ${Object.keys(pexelsVideos).length} vídeos preparados em ${duration.toFixed(2)}s`);
    
    return pexelsVideos;
    
  } catch (error) {
    console.error('[Pexels] Erro geral na preparação de vídeos:', error);
    return {};
  }
}

// Preparar música de fundo com cache
async function prepareBackgroundMusicOptimized(brand: any): Promise<string | undefined> {
  // TODO: Implementar seleção de música baseada no estilo com cache
  // Por enquanto, retorna undefined (sem música)
  return undefined;
}

// Renderizar o vídeo principal com otimizações
async function renderVideoOptimized(
  projectId: string,
  plan: VideoPlan,
  voiceAudios: string[],
  backgroundMusic: string | undefined,
  pexelsVideos: Record<string, string>,
  brand: any,
  job: Job
): Promise<string> {
  const startTime = performance.now();
  const tempDir = `/tmp/render-${job.id}`;
  const outputPath = path.join(tempDir, 'video.mp4');

  try {
    console.log(`[Render Optimized] Iniciando renderização do vídeo para projeto ${projectId}`);

    // Validar entrada
    if (!plan || !plan.scenes || plan.scenes.length === 0) {
      throw new Error('Plano de vídeo inválido ou sem cenas');
    }

    // Verificar cache de composição
    const compositionKey = `composition-${projectId}-${Date.now()}`;
    let bundled: any;
    
    const cachedComposition = await compositionCache.getComposition(compositionKey);
    if (cachedComposition) {
      console.log(`[Render Optimized] Usando composição do cache`);
      bundled = cachedComposition;
    } else {
      // Bundle do código Remotion
      console.log(`[Render Optimized] Fazendo bundle do código Remotion...`);
      bundled = await bundle({
        entryPoint: path.resolve('./src/video/index.ts'),
        webpackOverride: (config) => {
          // Otimizações de webpack para performance
          config.optimization = {
            ...config.optimization,
            splitChunks: {
              chunks: 'all',
              cacheGroups: {
                vendor: {
                  test: /[\\/]node_modules[\\/]/,
                  name: 'vendors',
                  chunks: 'all',
                },
              },
            },
          };
          return config;
        },
      });
      
      // Salvar no cache
      await compositionCache.setComposition(compositionKey, bundled);
    }

    // Obter composições disponíveis
    console.log(`[Render Optimized] Obtendo composições...`);
    const compositions = await getCompositions(bundled);
    const videoComposition = compositions.find(comp => comp.id === 'Video');
    
    if (!videoComposition) {
      throw new Error(`Composição "Video" não encontrada. Composições disponíveis: ${compositions.map(c => c.id).join(', ')}`);
    }

    // Props para o vídeo
    const inputProps = {
      plan,
      voiceAudios,
      backgroundMusic,
      pexelsVideos,
      brand,
    };

    // Renderizar com configurações otimizadas
    await renderMedia({
      composition: videoComposition,
      serveUrl: bundled,
      codec: 'h264',
      outputLocation: outputPath,
      inputProps,
      onProgress: ({ progress }) => {
        // Mapear progresso do Remotion (60-85% do job total)
        const jobProgress = 60 + (progress * 25);
        job.updateProgress(Math.round(jobProgress));
      },
      imageFormat: 'jpeg',
      crf: 23, // Qualidade balanceada para performance
      pixelFormat: 'yuv420p',
      audioBitrate: '128k',
      // Otimizações de performance
      enforceAudioTrack: false,
      muted: false,
      onStart: () => {
        console.log(`[Render Optimized] Renderização iniciada`);
      },
    });

    const endTime = performance.now();
    const duration = (endTime - startTime) / 1000;
    console.log(`[Render Optimized] Renderização concluída em ${duration.toFixed(2)}s`);

    return outputPath;
  } catch (error) {
    console.error('[Render Optimized] Erro na renderização do vídeo:', error);
    throw new Error(`Falha na renderização do vídeo: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
  }
}

// Renderizar thumbnail otimizada
async function renderThumbnailOptimized(
  projectId: string,
  plan: VideoPlan,
  brand: any
): Promise<string> {
  const tempDir = `/tmp/render-${projectId}`;
  const outputPath = path.join(tempDir, 'thumbnail.jpg');

  try {
    console.log(`[Thumbnail Optimized] Gerando thumbnail para projeto ${projectId}`);

    // Validar entrada
    if (!plan || !plan.title) {
      throw new Error('Plano de vídeo inválido para thumbnail');
    }

    // Garantir que o diretório existe
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }

    // Usar Canvas para renderização otimizada
    const { createCanvas, loadImage } = await import('canvas');
    
    const width = 1280;
    const height = 720;
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    
    // Fundo gradiente otimizado
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, '#1e3a8a');
    gradient.addColorStop(1, '#3b82f6');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    
    // Título do projeto
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 48px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    
    // Quebrar texto em linhas
    const words = plan.title.split(' ');
    const lines = [];
    let currentLine = '';
    
    for (const word of words) {
      const testLine = currentLine + (currentLine ? ' ' : '') + word;
      const metrics = ctx.measureText(testLine);
      
      if (metrics.width > width - 100) {
        if (currentLine) {
          lines.push(currentLine);
          currentLine = word;
        } else {
          lines.push(word);
        }
      } else {
        currentLine = testLine;
      }
    }
    if (currentLine) {
      lines.push(currentLine);
    }
    
    // Desenhar linhas de texto
    const lineHeight = 60;
    const startY = height / 2 - (lines.length - 1) * lineHeight / 2;
    
    lines.forEach((line, index) => {
      ctx.fillText(line, width / 2, startY + index * lineHeight);
    });
    
    // Logo/ícone
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.font = '24px Arial';
    ctx.fillText('🎬 AI Video Generator', width / 2, height - 50);
    
    // Salvar como JPEG otimizado
    const buffer = canvas.toBuffer('image/jpeg', { quality: 0.85 });
    fs.writeFileSync(outputPath, buffer);
    
    console.log(`[Thumbnail Optimized] Thumbnail gerada: ${outputPath}`);
    return outputPath;
  } catch (error) {
    console.error('[Thumbnail Optimized] Erro na renderização do thumbnail:', error);
    throw new Error(`Falha na renderização do thumbnail: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
  }
}

// Limpar arquivos temporários de forma otimizada
async function cleanupTempFiles(filePaths: string[]): Promise<void> {
  const cleanupPromises = filePaths.map(async (filePath) => {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (error) {
      console.warn(`[Cleanup] Erro ao limpar arquivo ${filePath}:`, error);
    }
  });

  await Promise.all(cleanupPromises);
  console.log(`[Cleanup] ${filePaths.length} arquivos temporários removidos`);
}

// Event listeners otimizados
renderWorker.on('completed', (job, returnvalue) => {
  console.log(`[Render Worker] Job ${job.id} completado:`, returnvalue);
});

renderWorker.on('failed', (job, err) => {
  console.error(`[Render Worker] Job ${job?.id} falhou:`, err);
});

renderWorker.on('progress', async (job, progress) => {
  console.log(`[Render Worker] Job ${job.id} progresso: ${progress}%`);
  
  // Atualizar progresso no banco de dados
  try {
    await db.renderJob.update({
      where: { id: job.id as string },
      data: { progress: progress as number },
    });
    
    // Enviar evento SSE para atualizar a interface
    await sendEventToUser(job.data.userId, {
      type: 'job_progress',
      data: {
        jobId: job.id,
        projectId: job.data.projectId,
        progress: progress as number,
      }
    });
  } catch (error) {
    console.error('[Render Worker] Erro ao atualizar progresso:', error);
  }
});

console.log('[Render Worker] Worker de renderização otimizado iniciado...');

export default renderWorker;
