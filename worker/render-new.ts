import { Worker, Job } from 'bullmq';
import { RenderJobData } from '../src/lib/queue-optimized';
import { VideoScript } from '../src/lib/ai-service';
import { aiService } from '../src/lib/ai-service';
import { pexelsService } from '../src/lib/pexels-service';
import { musicService } from '../src/lib/music-service';
import { ttsService } from '../src/lib/tts-service';
import { renderMedia, getCompositions } from '@remotion/renderer';
import { bundle } from '@remotion/bundler';
import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';

interface ProcessedScene {
  text: string;
  videoUrl: string;
  audioUrl: string;
  keywords: string[];
  duration: number;
}

interface RenderResult {
  videoPath: string;
  thumbnailPath?: string;
  duration: number;
  scenes: ProcessedScene[];
}

/**
 * Worker principal para renderização de vídeos com nova arquitetura
 */
export async function renderVideoNew(
  job: Job<RenderJobData>
): Promise<RenderResult> {
  const { projectId, planJson } = job.data;
  const theme = planJson?.title || 'Tema não especificado';
  const durationMinutes = planJson?.durationTargetSec ? Math.ceil(planJson.durationTargetSec / 60) : 1;
  const style = 'professional';
  const jobId = `render-${projectId}-${Date.now()}`;
  
  console.log(`[Render] Iniciando renderização: ${jobId}`);
  console.log(`[Render] Tema: ${theme}, Duração: ${durationMinutes}min, Estilo: ${style}`);
  
  const startTime = performance.now();

  try {
    // 1. Gerar roteiro com IA
    console.log(`[Render] 1/6 - Gerando roteiro com IA...`);
    const script = await aiService.generateVideoScript(theme, durationMinutes, style);
    
    // 2. Buscar e baixar vídeos do Pexels
    console.log(`[Render] 2/6 - Buscando vídeos no Pexels...`);
    const processedScenes = await processScenesWithPexels(script.scenes, jobId);
    
    // 3. Gerar narrações TTS
    console.log(`[Render] 3/6 - Gerando narrações TTS...`);
    const scenesWithAudio = await processScenesWithTTS(processedScenes, jobId);
    
    // 4. Buscar e baixar música de fundo
    console.log(`[Render] 4/6 - Buscando música de fundo...`);
    const backgroundMusic = await musicService.processBackgroundMusic(
      theme, 
      jobId, 
      script.totalDuration, 
      script.mood
    );
    
    // 5. Renderizar vídeo com Remotion
    console.log(`[Render] 5/6 - Renderizando vídeo com Remotion...`);
    const videoPath = await renderVideoWithRemotion(
      script, 
      scenesWithAudio, 
      backgroundMusic?.musicPath, 
      jobId
    );
    
    // 6. Gerar thumbnail
    console.log(`[Render] 6/6 - Gerando thumbnail...`);
    const thumbnailPath = await generateThumbnail(script, jobId);
    
    const endTime = performance.now();
    const totalDuration = (endTime - startTime) / 1000;
    
    console.log(`[Render] Renderização concluída em ${totalDuration.toFixed(2)}s`);
    console.log(`[Render] Vídeo: ${videoPath}`);
    console.log(`[Render] Thumbnail: ${thumbnailPath}`);
    
    return {
      videoPath,
      thumbnailPath,
      duration: script.totalDuration,
      scenes: scenesWithAudio
    };
    
  } catch (error) {
    console.error(`[Render] Erro na renderização:`, error);
    throw new Error(`Falha na renderização do vídeo: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
  }
}

/**
 * Processa cenas com vídeos do Pexels
 */
async function processScenesWithPexels(
  scenes: VideoScript['scenes'], 
  jobId: string
): Promise<ProcessedScene[]> {
  const processedScenes: ProcessedScene[] = [];
  
  // Processar cenas em paralelo para melhor performance
  const scenePromises = scenes.map(async (scene, index) => {
    try {
      console.log(`[Pexels] Processando cena ${index + 1}/${scenes.length}: ${scene.text.substring(0, 50)}...`);
      
      // Buscar e baixar vídeo do Pexels
      const pexelsVideo = await pexelsService.processScene(
        scene.keywords,
        jobId,
        scene.duration
      );
      
      return {
        text: scene.text,
        videoUrl: pexelsVideo?.videoPath || '',
        audioUrl: '', // Será preenchido pelo TTS
        keywords: scene.keywords,
        duration: scene.duration
      };
    } catch (error) {
      console.error(`[Pexels] Erro na cena ${index + 1}:`, error);
      return {
        text: scene.text,
        videoUrl: '', // Fallback para gradiente
        audioUrl: '',
        keywords: scene.keywords,
        duration: scene.duration
      };
    }
  });
  
  const results = await Promise.all(scenePromises);
  processedScenes.push(...results);
  
  console.log(`[Pexels] ${processedScenes.length} cenas processadas`);
  return processedScenes;
}

/**
 * Processa cenas com TTS
 */
async function processScenesWithTTS(
  scenes: ProcessedScene[], 
  jobId: string
): Promise<ProcessedScene[]> {
  try {
    // Preparar dados para TTS
    const ttsData = scenes.map((scene, index) => ({
      text: scene.text,
      index: index
    }));
    
    // Gerar áudios em paralelo
    const audioResults = await ttsService.processMultipleScenes(ttsData, jobId);
    
    // Mapear áudios de volta para as cenas
    const scenesWithAudio = scenes.map((scene, index) => {
      const audioResult = audioResults.find(audio => audio.text === scene.text);
      return {
        ...scene,
        audioUrl: audioResult?.audioPath || ''
      };
    });
    
    console.log(`[TTS] ${audioResults.length} narrações geradas`);
    return scenesWithAudio;
    
  } catch (error) {
    console.error(`[TTS] Erro no processamento:`, error);
    return scenes; // Retornar cenas sem áudio em caso de erro
  }
}

/**
 * Renderiza vídeo com Remotion
 */
async function renderVideoWithRemotion(
  script: VideoScript,
  scenes: ProcessedScene[],
  backgroundMusicPath?: string,
  jobId?: string
): Promise<string> {
  try {
    console.log(`[Remotion] Iniciando renderização...`);
    
    // Bundle do projeto Remotion
    const bundleLocation = await bundle({
      entryPoint: path.resolve(__dirname, '../src/video/index.tsx'),
      webpackOverride: (config) => {
        // Configurações específicas se necessário
        return config;
      },
    });
    
    // Preparar props para o componente
    const inputProps = {
      scenes: scenes,
      backgroundMusic: backgroundMusicPath || '',
      title: script.title
    };
    
    // Caminho de saída
    const outputDir = path.join(process.cwd(), 'output', jobId || 'default');
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }
    
    const outputPath = path.join(outputDir, `${script.title.replace(/[^a-zA-Z0-9]/g, '-')}.mp4`);
    
    // Renderizar vídeo
    await renderMedia({
      composition: 'NarratedVideo' as any,
      serveUrl: bundleLocation,
      codec: 'h264',
      outputLocation: outputPath,
      inputProps: inputProps,
      imageFormat: 'jpeg',
      jpegQuality: 80,
      videoBitrate: '1000k',
      audioBitrate: '128k',
      onProgress: ({ progress }) => {
        console.log(`[Remotion] Progresso: ${(progress * 100).toFixed(1)}%`);
      }
    });
    
    console.log(`[Remotion] Vídeo renderizado: ${outputPath}`);
    return outputPath;
    
  } catch (error) {
    console.error(`[Remotion] Erro na renderização:`, error);
    throw error;
  }
}

/**
 * Gera thumbnail do vídeo
 */
async function generateThumbnail(script: VideoScript, jobId: string): Promise<string | undefined> {
  try {
    console.log(`[Thumbnail] Gerando thumbnail para: ${script.title}`);
    
    // Gerar variações de thumbnail com IA
    const thumbnailVariations = await aiService.generateThumbnailVariations(script);
    
    // Por enquanto, retornar undefined (implementar geração real depois)
    console.log(`[Thumbnail] Variações geradas: ${thumbnailVariations.length}`);
    return undefined;
    
  } catch (error) {
    console.error(`[Thumbnail] Erro na geração:`, error);
    return undefined;
  }
}

/**
 * Worker principal
 */
export const renderWorker = new Worker(
  'video-render',
  async (job: Job<RenderJobData>) => {
    try {
      const result = await renderVideoNew(job);
      
      // Atualizar progresso
      await job.updateProgress(100);
      
      return result;
    } catch (error) {
      console.error(`[Worker] Erro no job ${job.id}:`, error);
      throw error;
    }
  },
  {
    connection: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
    },
    concurrency: 2, // Processar 2 jobs simultaneamente
    removeOnComplete: { count: 10 }, // Manter apenas 10 jobs completos
    removeOnFail: { count: 5 }, // Manter apenas 5 jobs falhados
  }
);

// Event listeners
renderWorker.on('completed', (job) => {
  console.log(`[Worker] Job ${job.id} concluído com sucesso`);
});

renderWorker.on('failed', (job, err) => {
  console.error(`[Worker] Job ${job?.id} falhou:`, err);
});

renderWorker.on('error', (err) => {
  console.error(`[Worker] Erro no worker:`, err);
});

console.log('[Worker] Worker de renderização iniciado');
