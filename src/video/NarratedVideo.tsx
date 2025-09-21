import React from 'react';
import { AbsoluteFill, Video, Audio, Sequence, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';

interface Scene {
  text: string;
  videoUrl: string;
  audioUrl: string;
  keywords: string[];
  duration: number; // em segundos
}

interface NarratedVideoProps {
  scenes: Scene[];
  backgroundMusic?: string;
  title: string;
}

export const NarratedVideo: React.FC<NarratedVideoProps> = ({ 
  scenes, 
  backgroundMusic, 
  title 
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Calcular duração total em frames
  const totalDuration = scenes.reduce((acc, scene) => acc + scene.duration * fps, 0);

  return (
    <AbsoluteFill>
      {/* Música de fundo */}
      {backgroundMusic && (
        <Audio 
          src={backgroundMusic} 
          volume={0.2} // Volume baixo para não atrapalhar a narração
        />
      )}

      {/* Cenas do vídeo */}
      {scenes.map((scene, index) => {
        const startFrame = scenes.slice(0, index).reduce((acc, s) => acc + s.duration * fps, 0);
        const durationInFrames = scene.duration * fps;

        return (
          <Sequence
            key={index}
            from={startFrame}
            durationInFrames={durationInFrames}
          >
            <SceneComponent scene={scene} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

// Componente individual de cena
const SceneComponent: React.FC<{ scene: Scene }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Animação de fade-in para o texto
  const textOpacity = interpolate(
    frame,
    [0, fps * 0.5], // Fade-in nos primeiros 0.5 segundos
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // Animação de escala para o texto
  const textScale = interpolate(
    frame,
    [0, fps * 0.5],
    [0.8, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  return (
    <AbsoluteFill>
      {/* Vídeo de fundo do Pexels */}
      {scene.videoUrl ? (
        <Video
          src={scene.videoUrl}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
          }}
          loop
          volume={0} // Sem volume no vídeo de fundo
        />
      ) : (
        // Fallback para gradiente se não houver vídeo
        <AbsoluteFill
          style={{
            background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
          }}
        />
      )}

      {/* Overlay escuro para melhor legibilidade do texto */}
      <AbsoluteFill
        style={{
          background: 'linear-gradient(transparent 0%, rgba(0,0,0,0.7) 100%)',
        }}
      />

      {/* Áudio da narração */}
      {scene.audioUrl && (
        <Audio
          src={scene.audioUrl}
          volume={1.0}
        />
      )}

      {/* Texto da cena com animação */}
      <AbsoluteFill
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '80px',
        }}
      >
        <div
          style={{
            fontSize: '72px',
            fontWeight: 'bold',
            color: 'white',
            textAlign: 'center',
            textShadow: '0 4px 20px rgba(0,0,0,0.8)',
            opacity: textOpacity,
            transform: `scale(${textScale})`,
            lineHeight: 1.2,
            maxWidth: '90%',
          }}
        >
          {scene.text}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
