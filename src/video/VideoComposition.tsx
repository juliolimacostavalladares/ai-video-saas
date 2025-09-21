import React from 'react';
import { Composition } from 'remotion';
import { NarratedVideo } from './NarratedVideo';

export const VideoComposition: React.FC = () => {
  return (
    <>
      {/* Composição principal do vídeo narrado */}
      <Composition
        id="NarratedVideo"
        component={NarratedVideo as any}
        durationInFrames={1800} // 60 segundos a 30fps (será ajustado dinamicamente)
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{
          scenes: [
            {
              text: "Bem-vindo ao nosso canal!",
              videoUrl: "",
              audioUrl: "",
              keywords: ["welcome", "intro"],
              duration: 5
            }
          ],
          backgroundMusic: "",
          title: "Vídeo de Exemplo"
        }}
      />
    </>
  );
};
