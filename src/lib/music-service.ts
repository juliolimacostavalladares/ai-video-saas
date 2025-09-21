import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';

interface PixabayMusic {
  id: number;
  pageURL: string;
  type: string;
  tags: string;
  duration: number;
  user_id: number;
  user: string;
  userImageURL: string;
  previewURL: string;
  previewURL_hq: string;
  webformatURL: string;
  webformatWidth: number;
  webformatHeight: number;
  largeImageURL: string;
  fullHDURL: string;
  imageURL: string;
  imageWidth: number;
  imageHeight: number;
  imageSize: number;
  views: number;
  downloads: number;
  favorites: number;
  likes: number;
  comments: number;
}

interface DownloadedMusic {
  musicPath: string;
  title: string;
  duration: number;
  tags: string[];
}

class MusicService {
  private readonly PIXABAY_API_KEY: string;
  private tempDir: string;

  constructor() {
    this.PIXABAY_API_KEY = "13952580-6874fdda143a07088de7bf8f5";
    if (!this.PIXABAY_API_KEY) {
      console.warn('PIXABAY_API_KEY não está configurada. A busca de música não funcionará.');
    }
    this.tempDir = path.join(process.cwd(), 'tmp', 'music');
    this.ensureTempDir();
  }

  private ensureTempDir() {
    if (!fs.existsSync(this.tempDir)) {
      fs.mkdirSync(this.tempDir, { recursive: true });
    }
  }

  /**
   * Busca música no Pixabay baseada no tema do vídeo
   */
  async searchBackgroundMusic(
    theme: string,
    mood: string = 'inspirational',
    duration: number = 60
  ): Promise<PixabayMusic | null> {
    if (!this.PIXABAY_API_KEY) {
      console.warn('[Music] PIXABAY_API_KEY não configurada');
      return null;
    }

    console.log(`[Music] Buscando música para tema: ${theme}, mood: ${mood}`);
    const startTime = performance.now();

    try {
      // Construir query baseada no tema e mood
      const query = `${theme} ${mood} background music`;
      
      const response = await axios.get('https://pixabay.com/api/', {
        params: {
          key: this.PIXABAY_API_KEY,
          q: query,
          type: 'music',
          category: 'music',
          min_duration: Math.max(30, duration - 30), // Música deve ser pelo menos 30s menor que o vídeo
          max_duration: duration + 60, // Ou até 60s maior
          per_page: 10,
          order: 'popular' // Músicas mais populares primeiro
        },
        timeout: 10000
      });

      if (!response.data.hits || response.data.hits.length === 0) {
        console.log(`[Music] Nenhuma música encontrada para: ${query}`);
        return null;
      }

      // Filtrar músicas adequadas
      const suitableMusic = response.data.hits.filter((music: PixabayMusic) => {
        // Verificar se tem duração adequada
        const musicDuration = music.duration;
        return musicDuration >= 30 && musicDuration <= duration + 120;
      });

      if (suitableMusic.length === 0) {
        console.log(`[Music] Nenhuma música com duração adequada encontrada`);
        return response.data.hits[0]; // Usar a primeira disponível
      }

      // Ordenar por popularidade (views + downloads + likes)
      suitableMusic.sort((a: PixabayMusic, b: PixabayMusic) => {
        const scoreA = a.views + a.downloads + a.likes;
        const scoreB = b.views + b.downloads + b.likes;
        return scoreB - scoreA;
      });

      const endTime = performance.now();
      console.log(`[Music] Busca concluída em ${(endTime - startTime).toFixed(2)}ms. Encontradas ${suitableMusic.length} músicas.`);

      return suitableMusic[0];
    } catch (error) {
      console.error(`[Music] Erro ao buscar música:`, error);
      return null;
    }
  }

  /**
   * Baixa música do Pixabay e salva localmente
   */
  async downloadMusic(music: PixabayMusic, jobId: string): Promise<DownloadedMusic | null> {
    const fileName = `music-${music.id}-${jobId}.mp3`;
    const filePath = path.join(this.tempDir, fileName);

    // Verificar se já existe
    if (fs.existsSync(filePath)) {
      console.log(`[Music] Música já existe: ${fileName}`);
      return {
        musicPath: filePath,
        title: music.tags,
        duration: music.duration,
        tags: music.tags.split(', ').map(tag => tag.trim())
      };
    }

    console.log(`[Music] Baixando música: ${music.tags}`);
    const startTime = performance.now();

    try {
      // Usar o previewURL_hq se disponível, senão o previewURL
      const downloadUrl = music.previewURL_hq || music.previewURL;
      
      const response = await axios.get(downloadUrl, {
        responseType: 'stream',
        timeout: 30000
      });

      const writer = fs.createWriteStream(filePath);
      response.data.pipe(writer);

      await new Promise<void>((resolve, reject) => {
        writer.on('finish', () => resolve());
        writer.on('error', reject);
      });

      const endTime = performance.now();
      console.log(`[Music] Download concluído em ${(endTime - startTime).toFixed(2)}ms: ${fileName}`);

      return {
        musicPath: filePath,
        title: music.tags,
        duration: music.duration,
        tags: music.tags.split(', ').map(tag => tag.trim())
      };
    } catch (error) {
      console.error(`[Music] Erro ao baixar música:`, error);
      return null;
    }
  }

  /**
   * Processa música completa: busca e baixa
   */
  async processBackgroundMusic(
    theme: string,
    jobId: string,
    videoDuration: number = 60,
    mood: string = 'inspirational'
  ): Promise<DownloadedMusic | null> {
    try {
      // Buscar música
      const music = await this.searchBackgroundMusic(theme, mood, videoDuration);
      
      if (!music) {
        console.log(`[Music] Nenhuma música encontrada para tema: ${theme}`);
        return null;
      }

      // Baixar música
      const downloadedMusic = await this.downloadMusic(music, jobId);
      
      if (downloadedMusic) {
        console.log(`[Music] Música processada: ${downloadedMusic.title} (${downloadedMusic.duration}s)`);
      }
      
      return downloadedMusic;
    } catch (error) {
      console.error(`[Music] Erro ao processar música:`, error);
      return null;
    }
  }

  /**
   * Mapeia mood para termos de busca do Pixabay
   */
  getMoodKeywords(mood: string): string {
    const moodMap: Record<string, string> = {
      'inspirational': 'inspirational uplifting motivational',
      'calm': 'calm peaceful relaxing ambient',
      'energetic': 'energetic upbeat fast-paced dynamic',
      'dramatic': 'dramatic cinematic epic orchestral',
      'happy': 'happy cheerful joyful upbeat',
      'sad': 'melancholic emotional sad',
      'mysterious': 'mysterious dark atmospheric',
      'romantic': 'romantic love soft gentle'
    };

    return moodMap[mood.toLowerCase()] || 'background music';
  }

  /**
   * Limpa arquivos temporários antigos
   */
  async cleanupOldFiles(maxAgeHours: number = 24) {
    try {
      const files = fs.readdirSync(this.tempDir);
      const now = Date.now();
      const maxAge = maxAgeHours * 60 * 60 * 1000;

      for (const file of files) {
        const filePath = path.join(this.tempDir, file);
        const stats = fs.statSync(filePath);
        
        if (now - stats.mtime.getTime() > maxAge) {
          fs.unlinkSync(filePath);
          console.log(`[Music] Arquivo antigo removido: ${file}`);
        }
      }
    } catch (error) {
      console.error(`[Music] Erro ao limpar arquivos antigos:`, error);
    }
  }
}

export const musicService = new MusicService();
