import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Trash2, ZoomIn, Download, ChevronLeft, ChevronRight, Loader2, Image } from 'lucide-react';
import { useTicketPhotos, useDeleteTicketPhoto, type TicketPhoto } from '@/hooks/useTicketPhotos';
import { format } from 'date-fns';

interface TicketPhotoGalleryProps {
  ticketId: string;
  canDelete?: boolean;
}

export function TicketPhotoGallery({ ticketId, canDelete = false }: TicketPhotoGalleryProps) {
  // Supabase photos hook
  const { data: photos, isLoading } = useTicketPhotos(ticketId);
  const deletePhoto = useDeleteTicketPhoto();

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-6">
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!photos || photos.length === 0) {
    return (
      <div className="p-4 rounded-lg border border-border/50 bg-muted/30 text-center">
        <Image className="w-6 h-6 mx-auto mb-2 text-muted-foreground" />
        <p className="text-xs text-muted-foreground">No photos attached</p>
      </div>
    );
  }

  const handleDelete = async (photo: TicketPhoto) => {
    if (!canDelete || deletingId) return;
    setDeletingId(photo.id);
    try {
      await deletePhoto.mutateAsync({ photoId: photo.id, ticketId });
      if (selectedIndex !== null && selectedIndex >= photos.length - 1) {
        setSelectedIndex(photos.length > 1 ? photos.length - 2 : null);
      }
    } finally {
      setDeletingId(null);
    }
  };

  const handleDownload = (photo: TicketPhoto) => {
    const link = document.createElement('a');
    link.href = photo.photo_url;
    link.download = photo.file_name;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const navigateImage = (direction: 'prev' | 'next') => {
    if (selectedIndex === null) return;
    const newIndex = direction === 'prev'
      ? (selectedIndex - 1 + photos.length) % photos.length
      : (selectedIndex + 1) % photos.length;
    setSelectedIndex(newIndex);
  };

  return (
    <>
      {/* Thumbnail Grid */}
      <div className="grid grid-cols-4 gap-2">
        {photos.map((photo, index) => (
          <motion.div
            key={photo.id}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="relative aspect-square rounded-lg overflow-hidden bg-muted/50 group cursor-pointer"
            onClick={() => setSelectedIndex(index)}
          >
            <img
              src={photo.photo_url}
              alt={photo.file_name}
              className="w-full h-full object-cover transition-transform group-hover:scale-105"
              loading="lazy"
            />
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
              <ZoomIn className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
            {deletingId === photo.id && (
              <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                <Loader2 className="w-5 h-5 text-white animate-spin" />
              </div>
            )}
          </motion.div>
        ))}
      </div>

      {/* Photo Count */}
      <p className="text-xs text-muted-foreground mt-2">
        {photos.length} photo{photos.length !== 1 ? 's' : ''} attached
      </p>

      {/* Lightbox */}
      <AnimatePresence>
        {selectedIndex !== null && photos[selectedIndex] && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center"
            onClick={() => setSelectedIndex(null)}
          >
            {/* Close Button */}
            <button
              onClick={() => setSelectedIndex(null)}
              className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
            >
              <X className="w-6 h-6 text-white" />
            </button>

            {/* Navigation */}
            {photos.length > 1 && (
              <>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    navigateImage('prev');
                  }}
                  className="absolute left-4 p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
                >
                  <ChevronLeft className="w-6 h-6 text-white" />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    navigateImage('next');
                  }}
                  className="absolute right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
                >
                  <ChevronRight className="w-6 h-6 text-white" />
                </button>
              </>
            )}

            {/* Image */}
            <motion.div
              key={photos[selectedIndex].id}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="max-w-[90vw] max-h-[80vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={photos[selectedIndex].photo_url}
                alt={photos[selectedIndex].file_name}
                className="max-w-full max-h-[70vh] object-contain rounded-lg"
              />

              {/* Info & Actions */}
              <div className="mt-4 flex items-center justify-between">
                <div className="text-white">
                  <p className="text-sm font-medium">{photos[selectedIndex].file_name}</p>
                  <p className="text-xs text-white/60">
                    {photos[selectedIndex].uploaded_by_email && (
                      <>Uploaded by {photos[selectedIndex].uploaded_by_email} - </>
                    )}
                    {format(new Date(photos[selectedIndex].created_at), 'MMM d, yyyy h:mm a')}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleDownload(photos[selectedIndex])}
                    className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors"
                    title="Download"
                  >
                    <Download className="w-5 h-5 text-white" />
                  </button>
                  {canDelete && (
                    <button
                      onClick={() => handleDelete(photos[selectedIndex])}
                      disabled={deletingId === photos[selectedIndex].id}
                      className="p-2 rounded-lg bg-red-500/20 hover:bg-red-500/30 transition-colors"
                      title="Delete"
                    >
                      {deletingId === photos[selectedIndex].id ? (
                        <Loader2 className="w-5 h-5 text-red-400 animate-spin" />
                      ) : (
                        <Trash2 className="w-5 h-5 text-red-400" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              {/* Counter */}
              <p className="text-center text-white/60 text-sm mt-2">
                {selectedIndex + 1} / {photos.length}
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
