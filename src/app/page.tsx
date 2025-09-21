'use client';

import { useState } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { VideoCard } from '@/components/ui/video-card';
import { CreateProjectModal } from '@/components/CreateProjectModal';
import { useProjects } from '@/hooks/useProjects';
import { UserButton, SignInButton, SignedIn, SignedOut } from '@clerk/nextjs';
import { Plus, Loader2, Wifi, WifiOff } from 'lucide-react';

export default function HomePage() {
  console.log('HomePage renderizando...');
  
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  
  const {
    projects,
    loading,
    error,
    isConnected,
    createProject,
    deleteProject,
    projectToVideoCard,
  } = useProjects();

  const handlePlay = (project: any) => {
    if (project.videoUrl) {
      window.open(project.videoUrl, '_blank');
    }
  };

  const handleDownload = (project: any) => {
    if (project.videoUrl) {
      const link = document.createElement('a');
      link.href = project.videoUrl;
      link.download = `${project.title}.mp4`;
      link.click();
    }
  };

  const handleShare = (project: any) => {
    if (navigator.share) {
      navigator.share({
        title: project.title,
        text: project.description,
        url: project.videoUrl || window.location.href,
      });
    } else {
      navigator.clipboard.writeText(project.videoUrl || window.location.href);
    }
  };

  const handleRetry = async (project: any) => {
    try {
      // Recriar o projeto com o mesmo prompt para tentar novamente
      await createProject({
        title: project.title,
        prompt: project.prompt,
        duration: project.duration,
        style: 'modern',
      });
    } catch (error) {
      console.error('Erro ao tentar novamente:', error);
    }
  };

  const handleCancel = async (project: any) => {
    if (confirm('Tem certeza que deseja cancelar este projeto?')) {
      try {
        await deleteProject(project.id);
      } catch (error) {
        console.error('Erro ao cancelar projeto:', error);
      }
    }
  };

  const handlePause = (project: any) => {
    console.log('Pause:', project.title);
    // TODO: Implementar pausar renderização
  };

  const handleCreateProject = async (data: any) => {
    try {
      setIsCreating(true);
      // Agora o backend faz todo o fluxo automaticamente
      await createProject(data);
      setIsCreateModalOpen(false);
    } catch (error) {
      console.error('Erro ao criar projeto:', error);
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <>
      <SignedIn>
        <DashboardLayout currentPage="projects">
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <div>
                <div className="flex items-center gap-4 mb-2">
                  <h1 className="text-3xl font-bold text-gray-900">
                    Seus Projetos
                  </h1>
                  <div className="flex items-center gap-2">
                    {isConnected ? (
                      <Wifi className="h-4 w-4 text-green-500" />
                    ) : (
                      <WifiOff className="h-4 w-4 text-red-500" />
                    )}
                    <span className={`text-sm ${isConnected ? 'text-green-600' : 'text-red-600'}`}>
                      {isConnected ? 'Conectado em tempo real' : 'Desconectado'}
                    </span>
                  </div>
                </div>
                <p className="text-gray-600">
                  Crie vídeos incríveis para YouTube usando IA + Remotion
                </p>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(true)}
                className="flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Criar Projeto</span>
              </button>
            </div>

            {/* Loading State */}
            {loading && (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
                <span className="ml-2 text-gray-600">Carregando projetos...</span>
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

            {/* Grid de Projetos */}
            {!loading && !error && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {projects.map((project) => {
                  const videoCardData = projectToVideoCard(project);
                  return (
                    <VideoCard
                      key={project.id}
                      {...videoCardData}
                      onPlay={() => handlePlay(videoCardData)}
                      onDownload={() => handleDownload(videoCardData)}
                      onShare={() => handleShare(videoCardData)}
                      onRetry={() => handleRetry(videoCardData)}
                      onCancel={() => handleCancel(videoCardData)}
                      onPause={() => handlePause(videoCardData)}
                    />
                  );
                })}
              </div>
            )}

            {/* Empty State */}
            {!loading && !error && projects.length === 0 && (
              <div className="text-center py-12">
                <div className="text-gray-500 text-lg mb-4">
                  Nenhum projeto encontrado
                </div>
                <div className="text-gray-400 mb-6">
                  Crie seu primeiro projeto para começar!
                </div>
                <button
                  onClick={() => setIsCreateModalOpen(true)}
                  className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Criar Primeiro Projeto
                </button>
              </div>
            )}
          </div>

          {/* Create Project Modal */}
          <CreateProjectModal
            isOpen={isCreateModalOpen}
            onClose={() => setIsCreateModalOpen(false)}
            onCreate={handleCreateProject}
            loading={isCreating}
          />
        </DashboardLayout>
      </SignedIn>

      <SignedOut>
        <div className="min-h-screen flex items-center justify-center bg-gray-50">
          <div className="max-w-md w-full space-y-8">
            <div className="text-center">
              <h2 className="mt-6 text-3xl font-extrabold text-gray-900">
                AI Video SaaS
              </h2>
              <p className="mt-2 text-sm text-gray-600">
                Crie vídeos incríveis para YouTube usando IA + Remotion
              </p>
            </div>
            <div className="mt-8 space-y-6">
              <div className="text-center">
                <SignInButton mode="modal">
                  <button className="w-full flex justify-center py-3 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors">
                    Entrar / Cadastrar
                  </button>
                </SignInButton>
              </div>
              <div className="text-center text-sm text-gray-500">
                Faça login para começar a criar seus vídeos
              </div>
            </div>
          </div>
        </div>
      </SignedOut>
    </>
  );
}
