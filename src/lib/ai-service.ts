import { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } from '@google/generative-ai';
import { z } from 'zod';

// Schema para o roteiro do vídeo
export const VideoScriptSchema = z.object({
  title: z.string().describe('Título do vídeo'),
  description: z.string().describe('Descrição breve do vídeo'),
  totalDuration: z.number().describe('Duração total em segundos'),
  scenes: z.array(z.object({
    text: z.string().describe('Texto da narração para esta cena'),
    keywords: z.array(z.string()).describe('Palavras-chave para busca de vídeos no Pexels'),
    duration: z.number().describe('Duração desta cena em segundos'),
    visualStyle: z.string().describe('Estilo visual da cena (ex: cinematic, energetic, calm)'),
    hook: z.string().optional().describe('Gancho ou frase de impacto')
  })).describe('Cenas do vídeo'),
  cta: z.string().describe('Chamada para ação final'),
  tags: z.array(z.string()).describe('Tags para categorização'),
  mood: z.string().describe('Humor geral do vídeo (inspirational, calm, energetic, etc.)')
});

export type VideoScript = z.infer<typeof VideoScriptSchema>;

class AIService {
  private genAI: GoogleGenerativeAI;
  private readonly GOOGLE_AI_API_KEY: string;

  constructor() {
    this.GOOGLE_AI_API_KEY = process.env.GOOGLE_AI_API_KEY!;
    if (!this.GOOGLE_AI_API_KEY) {
      throw new Error('GOOGLE_AI_API_KEY não está configurada');
    }
    this.genAI = new GoogleGenerativeAI(this.GOOGLE_AI_API_KEY);
  }

  /**
   * Gera roteiro completo do vídeo baseado no tema
   */
  async generateVideoScript(
    theme: string,
    durationMinutes: number = 1,
    style: string = 'professional'
  ): Promise<VideoScript> {
    console.log(`[AI] Gerando roteiro para tema: "${theme}" (${durationMinutes}min, ${style})`);

    const model = this.genAI.getGenerativeModel({
      model: 'gemini-1.5-flash',
      generationConfig: {
        temperature: 0.7,
        topK: 40,
        topP: 0.8,
      },
      safetySettings: [
        {
          category: HarmCategory.HARM_CATEGORY_HARASSMENT,
          threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
        },
        {
          category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
          threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
        },
        {
          category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
          threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
        },
        {
          category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
          threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
        },
      ],
    });

    const prompt = `
Você é um especialista em criação de roteiros para vídeos automáticos. Crie um roteiro completo baseado no tema fornecido.

TEMA: ${theme}
DURAÇÃO: ${durationMinutes} minuto(s)
ESTILO: ${style}

REQUISITOS:
1. Divida o vídeo em 3-5 cenas de 10-20 segundos cada
2. Para cada cena, forneça:
   - Texto de narração claro e envolvente
   - 3-5 palavras-chave específicas para busca de vídeos no Pexels
   - Duração estimada em segundos
   - Estilo visual (cinematic, energetic, calm, dramatic, etc.)
   - Gancho opcional para impacto

3. As palavras-chave devem ser:
   - Específicas e visuais
   - Em inglês (para melhor compatibilidade com Pexels)
   - Relacionadas ao conteúdo da cena
   - Variadas para cada cena

4. O roteiro deve ser:
   - Engajante e profissional
   - Adequado para narração
   - Com fluxo natural entre cenas
   - Incluir uma chamada para ação no final

Responda APENAS com um JSON válido seguindo este formato:
{
  "title": "Título do Vídeo",
  "description": "Descrição breve",
  "totalDuration": ${durationMinutes * 60},
  "scenes": [
    {
      "text": "Texto da narração",
      "keywords": ["keyword1", "keyword2", "keyword3"],
      "duration": 15,
      "visualStyle": "cinematic",
      "hook": "Frase de impacto opcional"
    }
  ],
  "cta": "Chamada para ação",
  "tags": ["tag1", "tag2", "tag3"],
  "mood": "inspirational"
}
`;

    try {
      const result = await model.generateContent(prompt);
      const response = await result.response;
      let text = response.text();

      // Limpar e extrair JSON
      const jsonMatch = text.match(/```json\n([\s\S]*?)\n```/);
      if (jsonMatch && jsonMatch[1]) {
        text = jsonMatch[1];
      } else {
        // Tentar extrair JSON diretamente
        const jsonStart = text.indexOf('{');
        const jsonEnd = text.lastIndexOf('}') + 1;
        if (jsonStart !== -1 && jsonEnd > jsonStart) {
          text = text.substring(jsonStart, jsonEnd);
        }
      }

      const scriptData = JSON.parse(text);
      
      // Validar com Zod
      const validatedScript = VideoScriptSchema.parse(scriptData);
      
      console.log(`[AI] Roteiro gerado com sucesso: ${validatedScript.scenes.length} cenas`);
      return validatedScript;
    } catch (error) {
      console.error(`[AI] Erro ao gerar roteiro:`, error);
      
      // Fallback: roteiro simples
      return this.createFallbackScript(theme, durationMinutes);
    }
  }

  /**
   * Cria roteiro de fallback em caso de erro
   */
  private createFallbackScript(theme: string, durationMinutes: number): VideoScript {
    const totalDuration = durationMinutes * 60;
    const sceneDuration = Math.floor(totalDuration / 3);

    return {
      title: `Vídeo sobre ${theme}`,
      description: `Um vídeo informativo sobre ${theme}`,
      totalDuration: totalDuration,
      scenes: [
        {
          text: `Bem-vindos! Hoje vamos falar sobre ${theme}.`,
          keywords: ['welcome', 'introduction', theme.toLowerCase()],
          duration: sceneDuration,
          visualStyle: 'professional',
          hook: `Descubra tudo sobre ${theme}!`
        },
        {
          text: `${theme} é um tópico fascinante que merece nossa atenção.`,
          keywords: [theme.toLowerCase(), 'interesting', 'fascinating'],
          duration: sceneDuration,
          visualStyle: 'cinematic'
        },
        {
          text: `Espero que tenham gostado de saber mais sobre ${theme}.`,
          keywords: ['conclusion', 'thank you', 'subscribe'],
          duration: sceneDuration,
          visualStyle: 'professional'
        }
      ],
      cta: 'Inscreva-se no canal para mais conteúdo!',
      tags: [theme.toLowerCase(), 'educativo', 'informativo'],
      mood: 'professional'
    };
  }

  /**
   * Gera variações de thumbnail baseadas no roteiro
   */
  async generateThumbnailVariations(script: VideoScript): Promise<string[]> {
    console.log(`[AI] Gerando variações de thumbnail para: ${script.title}`);

    const model = this.genAI.getGenerativeModel({
      model: 'gemini-1.5-flash',
      generationConfig: {
        temperature: 0.8,
        topK: 50,
        topP: 0.9,
      },
    });

    const prompt = `
Crie 3 variações de descrição para thumbnails de vídeo baseadas neste roteiro:

TÍTULO: ${script.title}
DESCRIÇÃO: ${script.description}
MODO: ${script.mood}

Para cada variação, forneça:
1. Título principal (máximo 60 caracteres)
2. Subtítulo (máximo 40 caracteres)
3. Palavras-chave visuais para busca de imagens
4. Estilo visual (bold, colorful, minimal, etc.)

Responda em JSON:
{
  "variations": [
    {
      "mainTitle": "Título principal",
      "subtitle": "Subtítulo",
      "visualKeywords": ["keyword1", "keyword2"],
      "style": "bold"
    }
  ]
}
`;

    try {
      const result = await model.generateContent(prompt);
      const response = await result.response;
      let text = response.text();

      // Extrair JSON
      const jsonMatch = text.match(/```json\n([\s\S]*?)\n```/);
      if (jsonMatch && jsonMatch[1]) {
        text = jsonMatch[1];
      }

      const data = JSON.parse(text);
      return data.variations.map((v: any) => `${v.mainTitle} - ${v.subtitle}`);
    } catch (error) {
      console.error(`[AI] Erro ao gerar thumbnails:`, error);
      return [
        `${script.title} - ${script.description}`,
        `Descubra: ${script.title}`,
        `${script.title} - Guia Completo`
      ];
    }
  }
}

export const aiService = new AIService();
