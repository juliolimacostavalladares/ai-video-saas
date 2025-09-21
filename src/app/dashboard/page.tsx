'use client';

import { useState, useEffect } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { VideoCard } from '@/components/ui/video-card';
import { Search, Filter } from 'lucide-react';

interface Video {
  id: string;
  title: string;
  description: string;
  duration: string;
  quality: 'HD' | '4K' | 'QUEUE' | 'FAILED';
  status: 'completed' | 'processing' | 'failed' | 'queued';
  thumbnailUrl?: string;
  videoUrl?: string;
  progress?: number;
  eta?: string;
  date?: string;
  resolution?: string;
  size?: string;
  views?: number;
  errorMessage?: string;
  queuePosition?: number;
}

export default function DashboardPage() {
  const [videos, setVideos] = useState<Video[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [loading, setLoading] = useState(true);

  // Dados de exemplo
  const exampleVideos: Video[] = [
    {
      id: '1',
      title: 'Product Launch Presentation',
      description: 'Marketing Campaign',
      duration: '2:45',
      quality: 'HD',
      status: 'completed',
      thumbnailUrl: 'https://images.unsplash.com/photo-1593642532454-e138e28a63f4?q=80&w=2069&auto=format&fit=crop',
      videoUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1',
      date: 'Jan 22, 2025',
      resolution: '1920x1080',
      size: '45.2 MB',
      views: 142,
    },
    {
      id: '2',
      title: 'Tutorial Series Episode 3',
      description: 'Educational Content',
      duration: '4:12',
      quality: '4K',
      status: 'processing',
      thumbnailUrl: 'https://images.unsplash.com/photo-1558655146-d09347e92766?q=80&w=2064&auto=format&fit=crop',
      progress: 78,
      eta: '3 min',
      resolution: '3840x2160',
      size: '~125 MB',
      views: 0,
    },
    {
      id: '3',
      title: 'Social Media Advertisement',
      description: 'Instagram Campaign',
      duration: '1:30',
      quality: 'HD',
      status: 'completed',
      thumbnailUrl: 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?q=80&w=2015&auto=format&fit=crop',
      videoUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1',
      date: 'Jan 20, 2025',
      resolution: '1080x1920',
      size: '28.7 MB',
      views: 89,
    },
    {
      id: '4',
      title: 'Corporate Brand Video',
      description: 'Company Overview',
      duration: '--:--',
      quality: 'FAILED',
      status: 'failed',
      errorMessage: 'Insufficient assets provided',
      date: 'Jan 19, 2025',
      size: '-- MB',
      views: 0,
    },
    {
      id: '5',
      title: 'Event Highlights Reel',
      description: 'Conference 2025',
      duration: '3:25',
      quality: 'HD',
      status: 'completed',
      thumbnailUrl: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?q=80&w=2070&auto=format&fit=crop',
      videoUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1',
      date: 'Jan 18, 2025',
      resolution: '1920x1080',
      size: '67.3 MB',
      views: 203,
    },
    {
      id: '6',
      title: 'Customer Testimonials',
      description: 'Client Reviews',
      duration: '~2:00',
      quality: 'QUEUE',
      status: 'queued',
      queuePosition: 2,
      resolution: '1920x1080',
      size: '~45 MB',
      views: 0,
    },
  ];

  useEffect(() => {
    // Simular carregamento
    setTimeout(() => {
      setVideos(exampleVideos);
      setLoading(false);
    }, 1000);
  }, []);

  const filteredVideos = videos.filter(video => {
    const matchesSearch = video.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         video.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesFilter = filterStatus === 'all' || video.status === filterStatus;
    return matchesSearch && matchesFilter;
  });

  const handlePlay = (video: Video) => {
    if (video.videoUrl) {
      window.open(video.videoUrl, '_blank');
    }
  };

  const handleDownload = (video: Video) => {
    console.log('Download:', video.title);
  };

  const handleShare = (video: Video) => {
    console.log('Share:', video.title);
  };

  const handleRetry = (video: Video) => {
    console.log('Retry:', video.title);
  };

  const handleCancel = (video: Video) => {
    console.log('Cancel:', video.title);
  };

  const handlePause = (video: Video) => {
    console.log('Pause:', video.title);
  };

  if (loading) {
    return (
      <DashboardLayout currentPage="videos">
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout currentPage="videos">
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Video Library</h1>
          <p className="text-gray-600 mt-1">Browse and manage your generated videos</p>
        </div>

        {/* Search and Filter */}
        <div className="flex items-center space-x-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
            <input
              type="text"
              placeholder="Search videos..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>
          
          <div className="relative">
            <Filter className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="pl-10 pr-8 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent appearance-none bg-white"
            >
              <option value="all">All Videos</option>
              <option value="completed">Completed</option>
              <option value="processing">Processing</option>
              <option value="queued">Queued</option>
              <option value="failed">Failed</option>
            </select>
          </div>
        </div>

        {/* Video Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredVideos.map((video) => (
            <VideoCard
              key={video.id}
              {...video}
              onPlay={() => handlePlay(video)}
              onDownload={() => handleDownload(video)}
              onShare={() => handleShare(video)}
              onRetry={() => handleRetry(video)}
              onCancel={() => handleCancel(video)}
              onPause={() => handlePause(video)}
            />
          ))}
        </div>

        {/* Empty State */}
        {filteredVideos.length === 0 && (
          <div className="text-center py-12">
            <div className="text-gray-500 text-lg mb-4">
              {searchTerm || filterStatus !== 'all' 
                ? 'No videos found matching your criteria'
                : 'No videos generated yet'
              }
            </div>
            <div className="text-gray-400">
              {searchTerm || filterStatus !== 'all'
                ? 'Try adjusting your search or filter'
                : 'Create your first video to get started!'
              }
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
