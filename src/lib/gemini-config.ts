import { GoogleGenerativeAI, GenerativeModel, GenerationConfig, HarmCategory, HarmBlockThreshold } from '@google/generative-ai';

export class GeminiConfig {
  private genAI: GoogleGenerativeAI;
  private videoModel: GenerativeModel;
  private thumbnailModel: GenerativeModel;

  constructor() {
    this.genAI = new GoogleGenerativeAI(process.env.GOOGLE_AI_API_KEY!);
    
    // Configuração otimizada para geração de planos de vídeo
    const videoGenerationConfig: GenerationConfig = {
      temperature: 0.7,
      topK: 40,
      topP: 0.95,
      maxOutputTokens: 2048,
    };

    // Configuração otimizada para geração de thumbnails
    const thumbnailGenerationConfig: GenerationConfig = {
      temperature: 0.8,
      topK: 32,
      topP: 0.9,
      maxOutputTokens: 512,
    };

    this.videoModel = this.genAI.getGenerativeModel({ 
      model: "gemini-2.0-flash",
      generationConfig: videoGenerationConfig,
    });

    this.thumbnailModel = this.genAI.getGenerativeModel({ 
      model: "gemini-1.5-flash",
      generationConfig: thumbnailGenerationConfig,
    });
  }

  getVideoModel(): GenerativeModel {
    return this.videoModel;
  }

  getThumbnailModel(): GenerativeModel {
    return this.thumbnailModel;
  }

  // Configurações específicas para diferentes tipos de conteúdo
  getModelForStyle(style: string): GenerativeModel {
    const config: GenerationConfig = {
      temperature: this.getTemperatureForStyle(style),
      topK: 40,
      topP: 0.95,
      maxOutputTokens: 2048,
    };

    return this.genAI.getGenerativeModel({
      model: "gemini-2.0-flash",
      generationConfig: config,
    });
  }

  private getTemperatureForStyle(style: string): number {
    switch (style.toLowerCase()) {
      case 'educativo':
        return 0.6; // Mais conservador para conteúdo educativo
      case 'divertido':
        return 0.9; // Mais criativo para conteúdo divertido
      case 'profissional':
        return 0.5; // Mais formal para conteúdo profissional
      case 'dramatico':
        return 0.8; // Mais expressivo para conteúdo dramático
      default:
        return 0.7; // Padrão equilibrado
    }
  }

  // Configurações de segurança
  getSafetySettings() {
    return [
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
    ];
  }

  // Método para gerar conteúdo com configurações otimizadas
  async generateContent(
    prompt: string, 
    style: string = 'educativo',
    useVideoModel: boolean = true
  ): Promise<string> {
    const model = useVideoModel ? this.getModelForStyle(style) : this.thumbnailModel;
    
    try {
      const result = await model.generateContent({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: model.generationConfig,
        safetySettings: this.getSafetySettings(),
      });

      const response = await result.response;
      return response.text();
    } catch (error) {
      console.error('Erro na geração com Gemini:', error);
      throw error;
    }
  }
}

export const geminiConfig = new GeminiConfig();
