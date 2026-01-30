import { useState, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Upload, X, Loader2, ImagePlus } from 'lucide-react';

interface TicketPhotoUploadProps {
  onFilesSelected: (files: File[]) => void;
  isUploading?: boolean;
  maxFiles?: number;
  maxSizeMB?: number;
  disabled?: boolean;
  /** When true, files are staged and onFilesSelected is called on changes (no upload button shown) */
  stagedMode?: boolean;
}

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

export function TicketPhotoUpload({
  onFilesSelected,
  isUploading = false,
  maxFiles = 5,
  maxSizeMB = 10,
  disabled = false,
  stagedMode = false,
}: TicketPhotoUploadProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [previewFiles, setPreviewFiles] = useState<{ file: File; preview: string }[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // In staged mode, notify parent whenever files change
  const notifyParent = useCallback((files: { file: File; preview: string }[]) => {
    if (stagedMode) {
      onFilesSelected(files.map(f => f.file));
    }
  }, [stagedMode, onFilesSelected]);

  const validateFile = useCallback((file: File): string | null => {
    if (!ACCEPTED_TYPES.includes(file.type)) {
      return `${file.name}: Invalid file type. Use JPG, PNG, GIF, or WebP.`;
    }
    if (file.size > maxSizeMB * 1024 * 1024) {
      return `${file.name}: File too large. Max ${maxSizeMB}MB.`;
    }
    return null;
  }, [maxSizeMB]);

  const handleFiles = useCallback((files: FileList | File[]) => {
    const fileArray = Array.from(files).slice(0, maxFiles - previewFiles.length);
    const validFiles: { file: File; preview: string }[] = [];
    const errors: string[] = [];

    fileArray.forEach((file) => {
      const error = validateFile(file);
      if (error) {
        errors.push(error);
      } else {
        validFiles.push({
          file,
          preview: URL.createObjectURL(file),
        });
      }
    });

    if (errors.length > 0) {
      // Show errors via console, could use toast
      console.warn('File validation errors:', errors);
    }

    if (validFiles.length > 0) {
      const newFiles = [...previewFiles, ...validFiles].slice(0, maxFiles);
      setPreviewFiles(newFiles);
      notifyParent(newFiles);
    }
  }, [maxFiles, previewFiles, validateFile, notifyParent]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled || isUploading) return;
    handleFiles(e.dataTransfer.files);
  }, [disabled, isUploading, handleFiles]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    if (!disabled && !isUploading) {
      setIsDragging(true);
    }
  }, [disabled, isUploading]);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      handleFiles(e.target.files);
    }
  }, [handleFiles]);

  const removePreview = useCallback((index: number) => {
    setPreviewFiles((prev) => {
      const newFiles = [...prev];
      URL.revokeObjectURL(newFiles[index].preview);
      newFiles.splice(index, 1);
      notifyParent(newFiles);
      return newFiles;
    });
  }, [notifyParent]);

  const handleUpload = useCallback(() => {
    if (previewFiles.length === 0) return;
    onFilesSelected(previewFiles.map((p) => p.file));
  }, [previewFiles, onFilesSelected]);

  const clearAll = useCallback(() => {
    previewFiles.forEach((p) => URL.revokeObjectURL(p.preview));
    setPreviewFiles([]);
    notifyParent([]);
  }, [previewFiles, notifyParent]);

  return (
    <div className="space-y-3">
      {/* Drop Zone */}
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={() => !disabled && !isUploading && fileInputRef.current?.click()}
        className={`
          relative p-6 rounded-lg border-2 border-dashed transition-all cursor-pointer
          ${isDragging
            ? 'border-primary bg-primary/5'
            : 'border-border/50 hover:border-border hover:bg-muted/30'}
          ${(disabled || isUploading) ? 'opacity-50 cursor-not-allowed' : ''}
        `}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_TYPES.join(',')}
          multiple
          onChange={handleInputChange}
          className="hidden"
          disabled={disabled || isUploading}
        />

        <div className="text-center">
          <ImagePlus className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
          <p className="text-sm text-foreground mb-1">
            {isDragging ? 'Drop photos here' : 'Click or drag photos to upload'}
          </p>
          <p className="text-xs text-muted-foreground">
            JPG, PNG, GIF, WebP up to {maxSizeMB}MB (max {maxFiles} photos)
          </p>
        </div>
      </div>

      {/* Previews */}
      <AnimatePresence>
        {previewFiles.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="space-y-3"
          >
            <div className="grid grid-cols-3 gap-2">
              {previewFiles.map((item, index) => (
                <motion.div
                  key={item.preview}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  className="relative aspect-square rounded-lg overflow-hidden bg-muted/50"
                >
                  <img
                    src={item.preview}
                    alt={`Preview ${index + 1}`}
                    className="w-full h-full object-cover"
                  />
                  {!isUploading && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        removePreview(index);
                      }}
                      className="absolute top-1 right-1 p-1 rounded-full bg-black/60 hover:bg-black/80 transition-colors"
                    >
                      <X className="w-3 h-3 text-white" />
                    </button>
                  )}
                  {isUploading && (
                    <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                      <Loader2 className="w-5 h-5 text-white animate-spin" />
                    </div>
                  )}
                </motion.div>
              ))}
            </div>

            {/* In staged mode, show only clear button. In normal mode, show upload + clear */}
            {stagedMode ? (
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">
                  {previewFiles.length} photo{previewFiles.length !== 1 ? 's' : ''} ready to upload
                </p>
                {!isUploading && (
                  <button
                    onClick={clearAll}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    Clear all
                  </button>
                )}
              </div>
            ) : (
              <div className="flex gap-2">
                <button
                  onClick={handleUpload}
                  disabled={isUploading || previewFiles.length === 0}
                  className="flex-1 btn-primary py-2 text-sm"
                >
                  {isUploading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Uploading...
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      Upload {previewFiles.length} Photo{previewFiles.length !== 1 ? 's' : ''}
                    </>
                  )}
                </button>
                {!isUploading && (
                  <button
                    onClick={clearAll}
                    className="btn-secondary py-2 text-sm"
                  >
                    Clear
                  </button>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
