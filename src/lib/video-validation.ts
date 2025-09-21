import fs from 'fs';
import path from 'path';

/**
 * Valida se um caminho de vídeo é válido e existe
 */
export function isValidVideoPath(videoPath: string): boolean {
  if (!videoPath || videoPath.length === 0) {
    return false;
  }

  // Verificar se é um caminho placeholder
  if (videoPath.includes('/path/to/') || videoPath.includes('placeholder')) {
    return false;
  }

  // Verificar se o arquivo existe
  try {
    if (fs.existsSync(videoPath)) {
      const stats = fs.statSync(videoPath);
      return stats.isFile() && stats.size > 0;
    }
  } catch (error) {
    console.warn(`[VideoValidation] Erro ao verificar arquivo ${videoPath}:`, error);
  }

  return false;
}

/**
 * Valida se um caminho de áudio é válido e existe
 */
export function isValidAudioPath(audioPath: string): boolean {
  if (!audioPath || audioPath.length === 0) {
    return false;
  }

  // Verificar se é um caminho placeholder
  if (audioPath.includes('/path/to/') || audioPath.includes('placeholder')) {
    return false;
  }

  // Verificar se o arquivo existe
  try {
    if (fs.existsSync(audioPath)) {
      const stats = fs.statSync(audioPath);
      return stats.isFile() && stats.size > 0;
    }
  } catch (error) {
    console.warn(`[VideoValidation] Erro ao verificar arquivo de áudio ${audioPath}:`, error);
  }

  return false;
}

/**
 * Sanitiza um caminho de vídeo, removendo caracteres inválidos
 */
export function sanitizeVideoPath(videoPath: string): string {
  if (!videoPath || videoPath.length === 0) {
    return '';
  }

  // Remover caracteres perigosos
  return videoPath
    .replace(/[<>:"|?*]/g, '')
    .replace(/\.\./g, '')
    .trim();
}

/**
 * Valida e sanitiza um caminho de vídeo
 */
export function validateAndSanitizeVideoPath(videoPath: string): string {
  const sanitized = sanitizeVideoPath(videoPath);
  
  if (isValidVideoPath(sanitized)) {
    return sanitized;
  }
  
  return '';
}

/**
 * Valida e sanitiza um caminho de áudio
 */
export function validateAndSanitizeAudioPath(audioPath: string): string {
  const sanitized = sanitizeVideoPath(audioPath); // Usar a mesma função de sanitização
  
  if (isValidAudioPath(sanitized)) {
    return sanitized;
  }
  
  return '';
}

/**
 * Cria um caminho de vídeo temporário válido
 */
export function createTempVideoPath(jobId: string, sceneId: string): string {
  const tempDir = `/tmp/render-${jobId}`;
  const fileName = `scene-${sceneId}.mp4`;
  return path.join(tempDir, fileName);
}

/**
 * Cria um caminho de áudio temporário válido
 */
export function createTempAudioPath(jobId: string, sceneIndex: number): string {
  const tempDir = `/tmp/render-${jobId}`;
  const fileName = `voice-${sceneIndex}.wav`;
  return path.join(tempDir, fileName);
}
