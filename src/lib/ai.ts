import { z } from 'zod';
import { aiService, VideoScript } from './ai-service';

// Schema para validar a resposta do LLM (formato antigo para compatibilidade)
const SceneSchema = z.object({
  id: z.string(),
  goal: z.string(),
  durationSec: z.number().min(3).max(30),
  script: z.string(),
  visualStyle: z.string(),
  assetsQuery: z.array(z.string()),
  pexelsVideo: z.string().optional().describe('Caminho do vídeo do Pexels'),
});

const PlanSchema = z.object({
  title: z.string(),
  description: z.string(),
  durationTargetSec: z.number(),
  scenes: z.array(SceneSchema),
  cta: z.string(),
  tags: z.array(z.string()),
});

export type VideoPlan = z.infer<typeof PlanSchema>;
export type VideoScene = z.infer<typeof SceneSchema>;

export async function generateVideoPlan(
  prompt: string,
  duration: number = 120,
  style: string = 'educativo',
  language: string = 'pt-BR'
): Promise<VideoPlan> {
  try {
    // Usar o novo ai-service
    const script = await aiService.generateVideoScript(prompt, duration / 60, style);
    
    // Converter VideoScript para VideoPlan (formato antigo para compatibilidade)
    const plan: VideoPlan = {
      title: script.title,
      description: script.description,
      durationTargetSec: script.totalDuration,
      scenes: script.scenes.map((scene, index) => ({
        id: `scene-${index + 1}`,
        goal: scene.hook || `Cena ${index + 1}`,
        durationSec: scene.duration,
        script: scene.text,
        visualStyle: scene.visualStyle,
        assetsQuery: scene.keywords,
        pexelsVideo: ''
      })),
      cta: script.cta,
      tags: script.tags
    };
    
    console.log(`[AI] Plano de vídeo gerado: ${plan.title}`);
    return plan;
    
  } catch (error) {
    console.error('[AI] Erro ao gerar plano de vídeo:', error);
    throw new Error('Formato inválido na resposta da IA');
  }
}

export async function generateThumbnailVariations(plan: VideoPlan): Promise<string[]> {
  try {
    // Converter VideoPlan para VideoScript para usar o novo serviço
    const script: VideoScript = {
      title: plan.title,
      description: plan.description,
      totalDuration: plan.durationTargetSec,
      scenes: plan.scenes.map(scene => ({
        text: scene.script,
        keywords: scene.assetsQuery,
        duration: scene.durationSec,
        visualStyle: scene.visualStyle,
        hook: scene.goal
      })),
      cta: plan.cta,
      tags: plan.tags,
      mood: 'professional' // Default mood
    };
    
    return await aiService.generateThumbnailVariations(script);
  } catch (error) {
    console.error('[AI] Erro ao gerar variações de thumbnail:', error);
    return [
      `${plan.title} - ${plan.description}`,
      `Descubra: ${plan.title}`,
      `${plan.title} - Guia Completo`
    ];
  }
}