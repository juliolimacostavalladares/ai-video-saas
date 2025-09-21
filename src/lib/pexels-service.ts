import { createClient, Videos, Video } from 'pexels';
import { performance } from 'perf_hooks';
import axios from 'axios';
import fs from 'fs';
import path from 'path';

interface PexelsVideoFile {
  id: number;
  quality: string;
  file_type: string;
  width: number | null;
  height: number | null;
  link: string;
}

interface PexelsVideo {
  id: number;
  width: number;
  height: number;
  url: string;
  image: string;
  duration: number;
  user: {
    id: number;
    name: string;
    url: string;
  };
  video_files: PexelsVideoFile[];
  video_pictures: {
    id: number;
    picture: string;
    nr: number;
  }[];
}

interface DownloadedVideo {
  videoPath: string;
  duration: number;
  width: number;
  height: number;
}

class PexelsService {
  private client: ReturnType<typeof createClient>;
  private readonly PEXELS_API_KEY: string;
  private tempDir: string;

  constructor() {
    this.PEXELS_API_KEY = process.env.PEXELS_API_KEY!;
    if (!this.PEXELS_API_KEY) {
      throw new Error('PEXELS_API_KEY não está configurada');
    }
    this.client = createClient(this.PEXELS_API_KEY);
    this.tempDir = path.join(process.cwd(), 'tmp', 'pexels');
    this.ensureTempDir();
  }

  private ensureTempDir() {
    if (!fs.existsSync(this.tempDir)) {
      fs.mkdirSync(this.tempDir, { recursive: true });
    }
  }

  /**
   * Busca vídeos no Pexels baseado nas keywords de uma cena
   */
  async searchVideosForScene(
    keywords: string[], 
    minDurationSec: number = 5,
    maxDurationSec: number = 30
  ): Promise<PexelsVideo[]> {
    console.log(`[Pexels] Buscando vídeos para keywords: ${keywords.join(', ')}`);
    const startTime = performance.now();

    try {
      // Combinar keywords em uma query
      const query = keywords.join(' ');
      
      const videos = await this.client.videos.search({
        query: query,
        orientation: 'landscape',
        size: 'large', // HD ou maior
        per_page: 10,
      });

      if (!videos || 'error' in videos || videos.videos.length === 0) {
        console.log(`[Pexels] Nenhum vídeo encontrado para: ${query}`);
        return [];
      }

      // Filtrar por duração e qualidade
      const filteredVideos = videos.videos.filter((video: Video) => {
        const hasHighQualityFile = video.video_files.some(
          (file: PexelsVideoFile) =>
            file.quality === 'hd' || file.quality === 'sd' || (file.width && file.width >= 1280)
        );
        return video.duration >= minDurationSec && 
               video.duration <= maxDurationSec && 
               hasHighQualityFile;
      }) as PexelsVideo[];

      // Ordenar por qualidade (maior resolução primeiro)
      filteredVideos.sort((a, b) => b.width * b.height - a.width * a.height);

      const endTime = performance.now();
      console.log(`[Pexels] Busca concluída em ${(endTime - startTime).toFixed(2)}ms. Encontrados ${filteredVideos.length} vídeos.`);
      
      return filteredVideos;
    } catch (error) {
      console.error(`[Pexels] Erro ao buscar vídeos:`, error);
      return [];
    }
  }

  /**
   * Seleciona o melhor arquivo de vídeo (prioriza HD)
   */
  getBestVideoFile(video: PexelsVideo): PexelsVideoFile | undefined {
    const sortedFiles = [...video.video_files].sort((a, b) => {
      // Priorizar HD
      if (a.quality === 'hd' && b.quality !== 'hd') return -1;
      if (b.quality === 'hd' && a.quality !== 'hd') return 1;
      
      // Depois por resolução
      const aRes = (a.width || 0) * (a.height || 0);
      const bRes = (b.width || 0) * (b.height || 0);
      return bRes - aRes;
    });
    
    return sortedFiles[0];
  }

  /**
   * Baixa um vídeo do Pexels e salva localmente
   */
  async downloadVideo(videoFile: PexelsVideoFile, jobId: string): Promise<DownloadedVideo> {
    const fileName = `pexels-${videoFile.id}-${jobId}.mp4`;
    const filePath = path.join(this.tempDir, fileName);

    // Verificar se já existe
    if (fs.existsSync(filePath)) {
      console.log(`[Pexels] Vídeo já existe: ${fileName}`);
      return {
        videoPath: filePath,
        duration: 0, // Será preenchido depois
        width: videoFile.width || 0,
        height: videoFile.height || 0
      };
    }

    console.log(`[Pexels] Baixando vídeo: ${videoFile.link}`);
    const startTime = performance.now();

    try {
      const response = await axios.get(videoFile.link, {
        responseType: 'stream',
        timeout: 30000 // 30 segundos de timeout
      });

      const writer = fs.createWriteStream(filePath);
      response.data.pipe(writer);

      await new Promise<void>((resolve, reject) => {
        writer.on('finish', () => resolve());
        writer.on('error', reject);
      });

      const endTime = performance.now();
      console.log(`[Pexels] Download concluído em ${(endTime - startTime).toFixed(2)}ms: ${fileName}`);

      return {
        videoPath: filePath,
        duration: 0, // Será preenchido depois
        width: videoFile.width || 0,
        height: videoFile.height || 0
      };
    } catch (error) {
      console.error(`[Pexels] Erro ao baixar vídeo:`, error);
      throw error;
    }
  }

  /**
   * Processa uma cena completa: busca e baixa vídeo
   */
  async processScene(
    keywords: string[], 
    jobId: string,
    minDurationSec: number = 5
  ): Promise<DownloadedVideo | null> {
    try {
      // Buscar vídeos
      const videos = await this.searchVideosForScene(keywords, minDurationSec);
      
      if (videos.length === 0) {
        console.log(`[Pexels] Nenhum vídeo encontrado para: ${keywords.join(', ')}`);
        return null;
      }

      // Selecionar o melhor vídeo
      const bestVideo = videos[0];
      const bestFile = this.getBestVideoFile(bestVideo);
      
      if (!bestFile) {
        console.log(`[Pexels] Nenhum arquivo de vídeo adequado encontrado`);
        return null;
      }

      // Baixar vídeo
      const downloadedVideo = await this.downloadVideo(bestFile, jobId);
      
      return {
        ...downloadedVideo,
        duration: bestVideo.duration
      };
    } catch (error) {
      console.error(`[Pexels] Erro ao processar cena:`, error);
      return null;
    }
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
          console.log(`[Pexels] Arquivo antigo removido: ${file}`);
        }
      }
    } catch (error) {
      console.error(`[Pexels] Erro ao limpar arquivos antigos:`, error);
    }
  }
}

export const pexelsService = new PexelsService();
