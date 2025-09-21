import { assetCache } from './cache';
import { performance } from 'perf_hooks';

interface MusicTrack {
  id: string;
  name: string;
  url: string;
  duration: number;
  genre: string;
  mood: string;
  bpm: number;
  volume: number;
}

class MusicManager {
  private tracks: MusicTrack[] = [
    {
      id: 'upbeat-1',
      name: 'Upbeat Corporate',
      url: 'https://www.soundjay.com/misc/sounds/bell-ringing-05.wav', // Placeholder
      duration: 120,
      genre: 'corporate',
      mood: 'upbeat',
      bpm: 120,
      volume: 0.3,
    },
    {
      id: 'calm-1',
      name: 'Calm Ambient',
      url: 'https://www.soundjay.com/misc/sounds/bell-ringing-05.wav', // Placeholder
      duration: 180,
      genre: 'ambient',
      mood: 'calm',
      bpm: 80,
      volume: 0.2,
    },
    {
      id: 'energetic-1',
      name: 'Energetic Tech',
      url: 'https://www.soundjay.com/misc/sounds/bell-ringing-05.wav', // Placeholder
      duration: 150,
      genre: 'electronic',
      mood: 'energetic',
      bpm: 140,
      volume: 0.25,
    },
  ];

  async selectMusicForVideo(
    videoStyle: string,
    duration: number,
    mood: string = 'neutral'
  ): Promise<MusicTrack | null> {
    const cacheKey = `music-${videoStyle}-${duration}-${mood}`;
    const cached = await assetCache.get('music', cacheKey);
    
    if (cached) {
      const musicTrack = JSON.parse(cached.toString()) as MusicTrack;
      console.log(`[Music] Retornando música do cache: ${musicTrack.name}`);
      return musicTrack;
    }

    console.log(`[Music] Selecionando música para estilo: ${videoStyle}, duração: ${duration}s, mood: ${mood}`);
    const startTime = performance.now();

    try {
      // Filtrar músicas por estilo e mood
      let filteredTracks = this.tracks.filter(track => {
        const styleMatch = this.matchesStyle(track, videoStyle);
        const moodMatch = this.matchesMood(track, mood);
        const durationMatch = track.duration >= duration * 0.8; // Pelo menos 80% da duração
        
        return styleMatch && moodMatch && durationMatch;
      });

      if (filteredTracks.length === 0) {
        // Fallback: usar qualquer música que tenha duração suficiente
        filteredTracks = this.tracks.filter(track => track.duration >= duration * 0.8);
      }

      if (filteredTracks.length === 0) {
        console.warn('[Music] Nenhuma música encontrada para os critérios');
        return null;
      }

      // Selecionar a melhor música baseada em score
      const selectedTrack = this.selectBestTrack(filteredTracks, videoStyle, mood, duration);
      
      // Cache por 1 hora
      await assetCache.set('music', cacheKey, Buffer.from(JSON.stringify(selectedTrack)), {
        ttl: 3600,
        maxSize: 1024 * 1024, // 1MB
        compression: true
      });
      
      const endTime = performance.now();
      console.log(`[Music] Música selecionada: ${selectedTrack.name} em ${(endTime - startTime).toFixed(2)}ms`);
      
      return selectedTrack;
    } catch (error) {
      console.error('[Music] Erro ao selecionar música:', error);
      return null;
    }
  }

  private matchesStyle(track: MusicTrack, style: string): boolean {
    const styleMapping: Record<string, string[]> = {
      'bold': ['corporate', 'electronic'],
      'kinetic': ['electronic', 'upbeat'],
      'calm': ['ambient', 'corporate'],
      'professional': ['corporate', 'ambient'],
      'energetic': ['electronic', 'upbeat'],
    };

    const allowedGenres = styleMapping[style] || ['corporate'];
    return allowedGenres.includes(track.genre);
  }

  private matchesMood(track: MusicTrack, mood: string): boolean {
    const moodMapping: Record<string, string[]> = {
      'upbeat': ['upbeat', 'energetic'],
      'calm': ['calm', 'ambient'],
      'energetic': ['energetic', 'upbeat'],
      'neutral': ['upbeat', 'calm', 'energetic'],
    };

    const allowedMoods = moodMapping[mood] || ['neutral'];
    return allowedMoods.includes(track.mood);
  }

  private selectBestTrack(
    tracks: MusicTrack[],
    style: string,
    mood: string,
    duration: number
  ): MusicTrack {
    // Calcular score para cada track
    const scoredTracks = tracks.map(track => {
      let score = 0;
      
      // Score por duração (preferir duração próxima ao vídeo)
      const durationDiff = Math.abs(track.duration - duration);
      score += Math.max(0, 100 - durationDiff);
      
      // Score por BPM (preferir BPMs médios para vídeos)
      const bpmScore = track.bpm >= 80 && track.bpm <= 140 ? 50 : 25;
      score += bpmScore;
      
      // Score por volume (preferir volumes moderados)
      const volumeScore = track.volume >= 0.2 && track.volume <= 0.4 ? 30 : 15;
      score += volumeScore;
      
      return { track, score };
    });

    // Ordenar por score e retornar o melhor
    scoredTracks.sort((a, b) => b.score - a.score);
    return scoredTracks[0].track;
  }

  async downloadMusic(track: MusicTrack): Promise<Buffer> {
    const cacheKey = `music-file-${track.id}`;
    const cached = await assetCache.get('music', cacheKey);
    
    if (cached) {
      console.log(`[Music] Retornando arquivo de música do cache: ${track.name}`);
      return cached;
    }

    console.log(`[Music] Baixando música: ${track.name}`);
    const startTime = performance.now();

    try {
      // TODO: Implementar download real de música
      // Por enquanto, retornar buffer vazio
      const buffer = Buffer.alloc(0);
      
      // Cache por 24 horas
      await assetCache.set('music', cacheKey, buffer, {
        ttl: 86400,
        maxSize: 10 * 1024 * 1024, // 10MB
        compression: true
      });
      
      const endTime = performance.now();
      console.log(`[Music] Download concluído em ${(endTime - startTime).toFixed(2)}ms`);
      
      return buffer;
    } catch (error) {
      console.error(`[Music] Erro ao baixar música ${track.name}:`, error);
      throw error;
    }
  }

  // Método para adicionar novas músicas
  addTrack(track: MusicTrack): void {
    this.tracks.push(track);
    console.log(`[Music] Nova música adicionada: ${track.name}`);
  }

  // Método para listar músicas disponíveis
  getAvailableTracks(): MusicTrack[] {
    return [...this.tracks];
  }
}

export const musicManager = new MusicManager();
