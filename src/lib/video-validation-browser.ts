/**
 * Validação de vídeos segura para browser (sem dependências Node.js)
 */

/**
 * Valida se um caminho de vídeo é válido (versão browser-safe)
 */
export function isValidVideoPath(videoPath: string): boolean {
  if (!videoPath || videoPath.length === 0) {
    return false;
  }

  // Verificar se é um caminho placeholder
  if (videoPath.includes('/path/to/') || videoPath.includes('placeholder')) {
    return false;
  }

  // Verificar se parece ser um caminho válido
  if (videoPath.startsWith('http://') || videoPath.startsWith('https://')) {
    return true; // URLs são válidas
  }

  if (videoPath.startsWith('/') || videoPath.startsWith('./') || videoPath.startsWith('../')) {
    return true; // Caminhos relativos/absolutos são válidos
  }

  // Verificar se tem extensão de vídeo
  const videoExtensions = ['.mp4', '.webm', '.mov', '.avi', '.mkv'];
  const hasVideoExtension = videoExtensions.some(ext => videoPath.toLowerCase().endsWith(ext));
  
  return hasVideoExtension;
}

/**
 * Valida se um caminho de áudio é válido (versão browser-safe)
 */
export function isValidAudioPath(audioPath: string): boolean {
  if (!audioPath || audioPath.length === 0) {
    return false;
  }

  // Verificar se é um caminho placeholder
  if (audioPath.includes('/path/to/') || audioPath.includes('placeholder')) {
    return false;
  }

  // Verificar se parece ser um caminho válido
  if (audioPath.startsWith('http://') || audioPath.startsWith('https://')) {
    return true; // URLs são válidas
  }

  if (audioPath.startsWith('/') || audioPath.startsWith('./') || audioPath.startsWith('../')) {
    return true; // Caminhos relativos/absolutos são válidos
  }

  // Verificar se tem extensão de áudio
  const audioExtensions = ['.mp3', '.wav', '.ogg', '.aac', '.m4a'];
  const hasAudioExtension = audioExtensions.some(ext => audioPath.toLowerCase().endsWith(ext));
  
  return hasAudioExtension;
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
 * Valida e sanitiza um caminho de vídeo (versão browser-safe)
 */
export function validateAndSanitizeVideoPath(videoPath: string): string {
  const sanitized = sanitizeVideoPath(videoPath);
  
  if (isValidVideoPath(sanitized)) {
    return sanitized;
  }
  
  return '';
}

/**
 * Valida e sanitiza um caminho de áudio (versão browser-safe)
 */
export function validateAndSanitizeAudioPath(audioPath: string): string {
  const sanitized = sanitizeVideoPath(audioPath); // Usar a mesma função de sanitização
  
  if (isValidAudioPath(sanitized)) {
    return sanitized;
  }
  
  return '';
}

/**
 * Verifica se um vídeo pode ser carregado (versão browser-safe)
 */
export function canLoadVideo(videoPath: string): boolean {
  return isValidVideoPath(videoPath);
}

/**
 * Verifica se um áudio pode ser carregado (versão browser-safe)
 */
export function canLoadAudio(audioPath: string): boolean {
  return isValidAudioPath(audioPath);
}
