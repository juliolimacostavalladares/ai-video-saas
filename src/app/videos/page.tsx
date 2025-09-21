'use client';

import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { VideoCard } from '@/components/ui/video-card';
import { useProjects } from '@/hooks/useProjects';
import { Loader2 } from 'lucide-react';

export default function VideosPage() {
  const {
    projects,
    loading,
    error,
    projectToVideoCard,
  } = useProjects();

  // Filtrar apenas projetos com vídeo (status DONE)
  const completedProjects = projects.filter(project => project.status === 'DONE');

  const handlePlay = (video: any) => {
    if (video.videoUrl) {
      window.open(video.videoUrl, '_blank');
    }
  };

  const handleDownload = (video: any) => {
    if (video.videoUrl) {
      const link = document.createElement('a');
      link.href = video.videoUrl;
      link.download = `${video.title}.mp4`;
      link.click();
    }
  };

  const handleShare = (video: any) => {
    if (navigator.share) {
      navigator.share({
        title: video.title,
        text: video.description,
        url: video.videoUrl || window.location.href,
      });
    } else {
      navigator.clipboard.writeText(video.videoUrl || window.location.href);
    }
  };

  return (
    <DashboardLayout currentPage="videos">
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Video Library</h1>
          <p className="text-gray-600 mt-1">Browse and manage your generated videos</p>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
            <span className="ml-2 text-gray-600">Carregando vídeos...</span>
          </div>
        )}

        {/* Error State */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <div className="text-red-800">Erro: {error}</div>
            <button
              onClick={() => window.location.reload()}
              className="mt-2 text-red-600 hover:text-red-800 underline"
            >
              Tentar novamente
            </button>
          </div>
        )}

        {/* Videos Grid */}
        {!loading && !error && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {completedProjects.map((project) => {
              const videoCardData = projectToVideoCard(project);
              return (
                <VideoCard
                  key={project.id}
                  {...videoCardData}
                  onPlay={() => handlePlay(videoCardData)}
                  onDownload={() => handleDownload(videoCardData)}
                  onShare={() => handleShare(videoCardData)}
                />
              );
            })}
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && completedProjects.length === 0 && (
          <div className="text-center py-12">
            <div className="text-gray-500 text-lg mb-4">
              Nenhum vídeo concluído ainda
            </div>
            <div className="text-gray-400">
              Complete alguns projetos para ver seus vídeos aqui!
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
