import { assetCache } from './cache';

export interface PexelsVideo {
  id: number;
  width: number;
  height: number;
  duration: number;
  url: string;
  image: string;
  user: {
    id: number;
    name: string;
    url: string;
  };
  video_files: PexelsVideoFile[];
  video_pictures: PexelsVideoPicture[];
}

export interface PexelsVideoFile {
  id: number;
  quality: 'hd' | 'sd' | 'hls';
  file_type: 'mp4' | 'hls';
  width: number;
  height: number;
  link: string;
}

export interface PexelsVideoPicture {
  id: number;
  picture: string;
  nr: number;
}

export interface PexelsSearchResponse {
  page: number;
  per_page: number;
  total_results: number;
  url: string;
  videos: PexelsVideo[];
}

class PexelsAPI {
  private apiKey: string;
  private baseUrl = 'https://api.pexels.com/videos';
  private cache = new Map<string, PexelsVideo[]>();

  constructor() {
    this.apiKey = "ERqLBAqwD73SvoZ5XNNMbbSq45gajqLEKBU3gmULktSiE6Qwq8SEVv1A";
    if (!this.apiKey) {
      console.warn('[Pexels] API key não encontrada. Vídeos não serão buscados.');
    }
  }

  private async makeRequest<T>(endpoint: string, params: Record<string, string> = {}): Promise<T> {
    if (!this.apiKey) {
      throw new Error('Pexels API key não configurada');
    }

    const url = new URL(`${this.baseUrl}${endpoint}`);
    Object.entries(params).forEach(([key, value]) => {
      url.searchParams.append(key, value);
    });

    const response = await fetch(url.toString(), {
      headers: {
        'Authorization': this.apiKey,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Pexels API error: ${response.status} ${response.statusText}`);
    }

    return response.json();
  }

  async searchVideos(
    query: string,
    options: {
      per_page?: number;
      page?: number;
      min_duration?: number;
      max_duration?: number;
      min_width?: number;
      min_height?: number;
    } = {}
  ): Promise<PexelsSearchResponse> {
    const cacheKey = `search:${query}:${JSON.stringify(options)}`;
    
    // Verificar cache primeiro
    const cached = this.cache.get(cacheKey);
    if (cached) {
      console.log(`[Pexels] Cache hit para query: ${query}`);
      return {
        page: 1,
        per_page: cached.length,
        total_results: cached.length,
        url: '',
        videos: cached,
      };
    }

    try {
      console.log(`[Pexels] Buscando vídeos para: ${query}`);
      
      const params: Record<string, string> = {
        query,
        per_page: (options.per_page || 20).toString(),
        page: (options.page || 1).toString(),
      };

      if (options.min_duration) params.min_duration = options.min_duration.toString();
      if (options.max_duration) params.max_duration = options.max_duration.toString();
      if (options.min_width) params.min_width = options.min_width.toString();
      if (options.min_height) params.min_height = options.min_height.toString();

      const response = await this.makeRequest<PexelsSearchResponse>('/search', params);
      
      // Filtrar vídeos de alta qualidade
      const highQualityVideos = response.videos.filter(video => {
        const hasHD = video.video_files.some(file => file.quality === 'hd');
        const isGoodResolution = video.width >= 1280 && video.height >= 720;
        const isGoodDuration = video.duration >= 3 && video.duration <= 60;
        
        return hasHD && isGoodResolution && isGoodDuration;
      });

      // Cachear resultados
      this.cache.set(cacheKey, highQualityVideos);
      
      console.log(`[Pexels] Encontrados ${highQualityVideos.length} vídeos de alta qualidade`);
      
      return {
        ...response,
        videos: highQualityVideos,
      };
    } catch (error) {
      console.error('[Pexels] Erro na busca de vídeos:', error);
      throw error;
    }
  }

  async getVideoById(id: number): Promise<PexelsVideo> {
    const cacheKey = `video:${id}`;
    
    // Verificar cache
    const cached = this.cache.get(cacheKey);
    if (cached && cached.length > 0) {
      return cached[0];
    }

    try {
      console.log(`[Pexels] Buscando vídeo por ID: ${id}`);
      
      const video = await this.makeRequest<PexelsVideo>(`/videos/${id}`);
      
      // Cachear resultado
      this.cache.set(cacheKey, [video]);
      
      return video;
    } catch (error) {
      console.error(`[Pexels] Erro ao buscar vídeo ${id}:`, error);
      throw error;
    }
  }

  async getPopularVideos(options: {
    per_page?: number;
    page?: number;
  } = {}): Promise<PexelsSearchResponse> {
    const cacheKey = `popular:${JSON.stringify(options)}`;
    
    // Verificar cache
    const cached = this.cache.get(cacheKey);
    if (cached) {
      return {
        page: 1,
        per_page: cached.length,
        total_results: cached.length,
        url: '',
        videos: cached,
      };
    }

    try {
      console.log('[Pexels] Buscando vídeos populares');
      
      const params: Record<string, string> = {
        per_page: (options.per_page || 20).toString(),
        page: (options.page || 1).toString(),
      };

      const response = await this.makeRequest<PexelsSearchResponse>('/popular', params);
      
      // Cachear resultados
      this.cache.set(cacheKey, response.videos);
      
      return response;
    } catch (error) {
      console.error('[Pexels] Erro ao buscar vídeos populares:', error);
      throw error;
    }
  }

  getBestVideoFile(video: PexelsVideo): PexelsVideoFile | null {
    // Priorizar HD MP4, depois SD MP4, depois HLS
    const hdMp4 = video.video_files.find(file => 
      file.quality === 'hd' && file.file_type === 'mp4'
    );
    
    if (hdMp4) return hdMp4;
    
    const sdMp4 = video.video_files.find(file => 
      file.quality === 'sd' && file.file_type === 'mp4'
    );
    
    if (sdMp4) return sdMp4;
    
    const hls = video.video_files.find(file => 
      file.file_type === 'hls'
    );
    
    return hls || video.video_files[0] || null;
  }

  getThumbnailUrl(video: PexelsVideo, size: 'small' | 'medium' | 'large' = 'medium'): string {
    // Usar a imagem principal ou a primeira thumbnail
    if (video.image) {
      return video.image;
    }
    
    if (video.video_pictures && video.video_pictures.length > 0) {
      return video.video_pictures[0].picture;
    }
    
    return '';
  }

  async downloadVideo(videoFile: PexelsVideoFile): Promise<Buffer> {
    const cacheKey = `download:${videoFile.id}`;
    
    // Verificar cache de assets
    const cached = await assetCache.getAsset(cacheKey);
    if (cached) {
      console.log(`[Pexels] Cache hit para vídeo: ${videoFile.id}`);
      return cached;
    }

    try {
      console.log(`[Pexels] Baixando vídeo: ${videoFile.link}`);
      
      const response = await fetch(videoFile.link);
      if (!response.ok) {
        throw new Error(`Erro ao baixar vídeo: ${response.status}`);
      }
      
      const buffer = Buffer.from(await response.arrayBuffer());
      
      // Cachear o vídeo
      await assetCache.setAsset(cacheKey, buffer);
      
      console.log(`[Pexels] Vídeo baixado: ${buffer.length} bytes`);
      return buffer;
    } catch (error) {
      console.error(`[Pexels] Erro ao baixar vídeo:`, error);
      throw error;
    }
  }

  async searchVideosForScene(
    scene: {
      script: string;
      visualStyle: string;
      assetsQuery: string[];
    },
    duration: number = 10
  ): Promise<PexelsVideo[]> {
    // Combinar queries de assets para busca mais precisa
    const searchQuery = scene.assetsQuery.join(' ');
    
    try {
      const response = await this.searchVideos(searchQuery, {
        per_page: 10,
        min_duration: 3,
        max_duration: Math.min(duration * 2, 30),
        min_width: 1280,
        min_height: 720,
      });

      // Filtrar por estilo visual se possível
      let filteredVideos = response.videos;
      
      if (scene.visualStyle === 'bold' || scene.visualStyle === 'dramatic') {
        // Priorizar vídeos com movimento e contraste
        filteredVideos = filteredVideos.filter(video => 
          video.duration >= 5 && video.duration <= 20
        );
      } else if (scene.visualStyle === 'clean' || scene.visualStyle === 'infographic') {
        // Priorizar vídeos mais estáticos
        filteredVideos = filteredVideos.filter(video => 
          video.duration >= 3 && video.duration <= 15
        );
      }

      console.log(`[Pexels] ${filteredVideos.length} vídeos encontrados para cena`);
      return filteredVideos;
    } catch (error) {
      console.error('[Pexels] Erro ao buscar vídeos para cena:', error);
      return [];
    }
  }

  // Limpar cache
  clearCache(): void {
    this.cache.clear();
    console.log('[Pexels] Cache limpo');
  }

  // Obter estatísticas do cache
  getCacheStats(): { size: number; keys: string[] } {
    return {
      size: this.cache.size,
      keys: Array.from(this.cache.keys()),
    };
  }
}

export const pexelsAPI = new PexelsAPI();
