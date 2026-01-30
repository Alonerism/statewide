import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Building2,
  MapPin,
  User,
  Phone,
  Wrench,
  Clock,
  FileText,
  CheckCircle2,
  ChevronDown,
  Star,
  Send,
  Info,
  Loader2,
  Camera,
  Plus,
} from 'lucide-react';
import { Property } from '@/types/maintenance';
import { useStore } from '@/hooks/useData';
import { useTranslation } from '@/hooks/useTranslation';
import { toast } from 'sonner';
import { TicketPhotoUpload } from '@/components/tickets/TicketPhotoUpload';
import { useUploadMultiplePhotos } from '@/hooks/useTicketPhotos';
import { useMaintenanceStore } from '@/store/maintenanceStore';
import { sendNewTicketNotification } from '@/hooks/useSendNotification';

interface FormData {
  property: Property | null;
  unit: string;
  reporterName: string;
  phoneHome: string;
  phoneWork: string;
  issueType: string;
  bestTime: string;
  description: string;
}

const bestTimeOptions = [
  'Morning (8am-12pm)',
  'Afternoon (12pm-5pm)',
  'Evening (5pm-8pm)',
  'Any time',
  'Any time - Urgent',
];

export function NewRequestTab() {
  const { t } = useTranslation();
  const { addTicket, managerProfile, properties, propertiesLoading } = useStore();
  const { issueTypes, addIssueType, toggleIssueStarred } = useMaintenanceStore();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingPhotos, setPendingPhotos] = useState<File[]>([]);
  const uploadPhotos = useUploadMultiplePhotos();
  const [newIssueInput, setNewIssueInput] = useState('');

  // Get manager's assigned properties - ONLY show assigned properties
  const assignedProperties = managerProfile?.assignedPropertyIds?.length
    ? properties.filter(p => managerProfile.assignedPropertyIds.includes(p.id))
    : [];

  const initialFormData: FormData = {
    property: null,
    unit: '',
    reporterName: managerProfile?.name || '',
    phoneHome: managerProfile?.phoneHome || '',
    phoneWork: managerProfile?.phoneWork || '',
    issueType: '',
    bestTime: '',
    description: '',
  };

  const [formData, setFormData] = useState<FormData>(initialFormData);
  const [propertySearch, setPropertySearch] = useState('');
  const [isPropertyOpen, setIsPropertyOpen] = useState(false);
  const [isUnitOpen, setIsUnitOpen] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const propertyButtonRef = useRef<HTMLButtonElement>(null);
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, left: 0, width: 0 });

  // Update form when manager profile changes
  useEffect(() => {
    if (managerProfile) {
      setFormData(prev => ({
        ...prev,
        reporterName: prev.reporterName || managerProfile.name,
        phoneHome: prev.phoneHome || managerProfile.phoneHome,
        phoneWork: prev.phoneWork || managerProfile.phoneWork,
      }));
    }
  }, [managerProfile]);

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('[data-dropdown]') && !target.closest('[data-portal-dropdown]')) {
        setIsPropertyOpen(false);
        setIsUnitOpen(false);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  // Update dropdown position when property dropdown opens
  useEffect(() => {
    if (isPropertyOpen && propertyButtonRef.current) {
      const rect = propertyButtonRef.current.getBoundingClientRect();
      setDropdownPosition({
        top: rect.bottom + window.scrollY + 8,
        left: rect.left + window.scrollX,
        width: rect.width,
      });
    }
  }, [isPropertyOpen]);

  // Update position on scroll/resize when dropdown is open
  useEffect(() => {
    if (!isPropertyOpen) return;

    const updatePosition = () => {
      if (propertyButtonRef.current) {
        const rect = propertyButtonRef.current.getBoundingClientRect();
        setDropdownPosition({
          top: rect.bottom + window.scrollY + 8,
          left: rect.left + window.scrollX,
          width: rect.width,
        });
      }
    };

    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [isPropertyOpen]);

  // Separate starred and non-starred issues, alphabetically sorted
  const starredIssues = issueTypes.filter((i) => i.starred).sort((a, b) => a.name.localeCompare(b.name));
  const regularIssues = issueTypes.filter((i) => !i.starred).sort((a, b) => a.name.localeCompare(b.name));

  const filteredProperties = assignedProperties.filter(
    (p) =>
      p.code.toLowerCase().includes(propertySearch.toLowerCase()) ||
      p.address.toLowerCase().includes(propertySearch.toLowerCase())
  );

  const handleAddNewIssue = () => {
    if (!newIssueInput.trim()) return;
    const exists = issueTypes.some(
      (i) => i.name.toLowerCase() === newIssueInput.trim().toLowerCase()
    );
    if (exists) {
      toast.error('This issue type already exists');
      return;
    }
    addIssueType(newIssueInput.trim());
    setFormData({ ...formData, issueType: newIssueInput.trim() });
    setNewIssueInput('');
    toast.success('Issue type added');
  };

  const handleSubmit = async () => {
    if (!formData.property || !formData.unit || !formData.reporterName || !formData.issueType || !formData.description) {
      return;
    }

    setIsSubmitting(true);

    try {
      const newTicket = await addTicket({
        propertyId: formData.property.id,
        propertyCode: formData.property.code,
        propertyAddress: formData.property.address,
        unit: formData.unit,
        reporterName: formData.reporterName,
        phoneHome: formData.phoneHome || undefined,
        phoneWork: formData.phoneWork || undefined,
        issueType: formData.issueType,
        isStarredIssue: starredIssues.some((i) => i.name === formData.issueType),
        bestTimeForRepairs: formData.bestTime,
        description: formData.description,
      });

      // Upload photos if any were selected and we have a ticket ID
      if (pendingPhotos.length > 0 && newTicket?.id) {
        try {
          await uploadPhotos.mutateAsync({
            ticketId: newTicket.id,
            files: pendingPhotos,
          });
        } catch (photoError) {
          console.error('Failed to upload photos:', photoError);
          toast.warning('Ticket created but some photos failed to upload');
        }
      }

      // Send email notification (if configured)
      if (newTicket?.id) {
        try {
          const emailResult = await sendNewTicketNotification({
            ticketId: newTicket.id,
            propertyCode: formData.property.code,
            propertyAddress: formData.property.address,
            unit: formData.unit,
            reporterName: formData.reporterName,
            phoneHome: formData.phoneHome || undefined,
            phoneWork: formData.phoneWork || undefined,
            issueType: formData.issueType,
            description: formData.description,
            bestTimeForRepairs: formData.bestTime,
            status: 'open',
            createdAt: new Date(),
          });

          if (emailResult.success) {
            console.log('Email notification sent');
          } else if (emailResult.error) {
            console.warn('Email notification failed:', emailResult.error);
          }
        } catch (emailError) {
          console.error('Failed to send email notification:', emailError);
        }
      }

      setIsSubmitted(true);
      toast.success('Maintenance request submitted successfully');

      setTimeout(() => {
        setIsSubmitted(false);
        setPendingPhotos([]);
        setFormData({
          ...initialFormData,
          reporterName: managerProfile?.name || '',
          phoneHome: managerProfile?.phoneHome || '',
          phoneWork: managerProfile?.phoneWork || '',
        });
      }, 3000);
    } catch (error) {
      console.error('Failed to submit ticket:', error);
      toast.error('Failed to submit request. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePhotosSelected = (files: File[]) => {
    setPendingPhotos(files);
  };

  const isFormValid =
    formData.property &&
    formData.unit &&
    formData.reporterName &&
    formData.issueType &&
    formData.description;

  const hasProfile = managerProfile && managerProfile.name;
  const hasAssignedProperties = assignedProperties.length > 0;

  return (
    <div className="max-w-3xl mx-auto">
      <AnimatePresence mode="wait">
        {isSubmitted ? (
          <motion.div
            key="success"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95, y: -20 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
            className="glass-panel p-12 text-center"
          >
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: 'spring', stiffness: 200 }}
              className="w-20 h-20 mx-auto mb-6 rounded-full bg-status-closed/10 border border-status-closed/30 flex items-center justify-center"
            >
              <CheckCircle2 className="w-10 h-10 text-status-closed" />
            </motion.div>
            <h2 className="text-2xl font-light text-foreground mb-2">{t('request.submitted')}</h2>
            <p className="text-muted-foreground">{t('request.submittedMessage')}</p>
          </motion.div>
        ) : (
          <motion.div
            key="form"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, y: -20 }}
            className="space-y-6"
          >
            {/* Header */}
            <div className="mb-8">
              <h1 className="text-2xl font-light text-foreground mb-2">{t('request.title')}</h1>
              <p className="text-sm text-muted-foreground">{t('request.subtitle')}</p>
            </div>

            {/* Profile Notice */}
            {hasProfile && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center gap-3 p-4 rounded-lg bg-primary/5 border border-primary/20"
              >
                <Info className="w-4 h-4 text-primary" />
                <p className="text-sm text-muted-foreground">
                  Logged in as <span className="text-foreground font-medium">{managerProfile.name}</span>
                  {managerProfile.assignedPropertyIds.length > 0 && (
                    <> • Managing {managerProfile.assignedPropertyIds.length} properties</>
                  )}
                </p>
              </motion.div>
            )}

            {/* No Properties Warning */}
            {!hasAssignedProperties && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center gap-3 p-4 rounded-lg bg-amber-500/10 border border-amber-500/20"
              >
                <Info className="w-4 h-4 text-amber-500" />
                <p className="text-sm text-amber-600 dark:text-amber-400">
                  No properties assigned. Please go to <span className="font-medium">My Profile</span> to select the properties you manage.
                </p>
              </motion.div>
            )}

            {/* Form Sections */}
            <div className="space-y-4">
              {/* Property Selector */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 }}
                className="glass-panel p-6"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
                    <Building2 className="w-4 h-4 text-primary" />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-foreground">{t('request.property')}</h3>
                    <p className="text-xs text-muted-foreground">{t('request.selectProperty')}</p>
                  </div>
                </div>

                <div className="relative" data-dropdown>
                  <button
                    ref={propertyButtonRef}
                    onClick={() => hasAssignedProperties && setIsPropertyOpen(!isPropertyOpen)}
                    disabled={!hasAssignedProperties}
                    className={`input-field flex items-center justify-between ${!hasAssignedProperties ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    <span className={formData.property ? 'text-foreground' : 'text-muted-foreground/60'}>
                      {formData.property
                        ? `${formData.property.code} – ${formData.property.address}`
                        : hasAssignedProperties
                        ? t('request.searchProperty')
                        : 'No properties assigned'}
                    </span>
                    <ChevronDown className={`w-4 h-4 transition-transform ${isPropertyOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {/* Portal-rendered dropdown for proper z-index stacking */}
                  {typeof document !== 'undefined' && createPortal(
                    <AnimatePresence>
                      {isPropertyOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: -10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -10 }}
                          data-portal-dropdown
                          className="fixed bg-card border border-border rounded-xl shadow-2xl overflow-hidden"
                          style={{
                            top: dropdownPosition.top,
                            left: dropdownPosition.left,
                            width: dropdownPosition.width,
                            zIndex: 9999,
                          }}
                        >
                          <div className="p-2 border-b border-border/50">
                            <input
                              type="text"
                              value={propertySearch}
                              onChange={(e) => setPropertySearch(e.target.value)}
                              placeholder={t('request.searchProperties')}
                              className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
                              autoFocus
                            />
                          </div>
                          <div className="max-h-48 overflow-y-auto">
                            {filteredProperties.map((property) => (
                              <button
                                key={property.id}
                                onClick={() => {
                                  setFormData({ ...formData, property, unit: '' });
                                  setIsPropertyOpen(false);
                                  setPropertySearch('');
                                }}
                                className="w-full px-3 py-2 text-left text-sm hover:bg-muted/50 transition-colors flex items-center gap-2"
                              >
                                <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                                <span className="font-medium text-foreground">{property.code}</span>
                                <span className="text-muted-foreground">–</span>
                                <span className="text-muted-foreground">{property.address}</span>
                              </button>
                            ))}
                            {filteredProperties.length === 0 && (
                              <div className="px-3 py-4 text-center text-sm text-muted-foreground">
                                No matching properties
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>,
                    document.body
                  )}
                </div>
              </motion.div>

              {/* Unit & Reporter */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 }}
                className="glass-panel p-6"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
                    <User className="w-4 h-4 text-primary" />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-foreground">{t('request.reporter')}</h3>
                    <p className="text-xs text-muted-foreground">{t('request.whoReporting')}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="relative" data-dropdown>
                    <label className="block text-xs text-muted-foreground mb-1.5">{t('request.unitNumber')}</label>
                    {formData.property && formData.property.units && formData.property.units.length > 0 ? (
                      <div className="relative">
                        <button
                          onClick={() => setIsUnitOpen(!isUnitOpen)}
                          className="input-field flex items-center justify-between w-full"
                        >
                          <span className={formData.unit ? 'text-foreground' : 'text-muted-foreground/60'}>
                            {formData.unit || 'Select unit'}
                          </span>
                          <ChevronDown className={`w-4 h-4 transition-transform ${isUnitOpen ? 'rotate-180' : ''}`} />
                        </button>

                        <AnimatePresence>
                          {isUnitOpen && (
                            <motion.div
                              initial={{ opacity: 0, y: -10 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -10 }}
                              className="absolute top-full left-0 right-0 mt-2 bg-card border border-border rounded-xl shadow-xl z-[100] overflow-hidden"
                            >
                              <div className="max-h-48 overflow-y-auto">
                                {formData.property.units.map((unit) => (
                                  <button
                                    key={unit}
                                    onClick={() => {
                                      setFormData({ ...formData, unit });
                                      setIsUnitOpen(false);
                                    }}
                                    className={`w-full px-3 py-2 text-left text-sm hover:bg-muted/50 transition-colors ${
                                      formData.unit === unit ? 'bg-primary/10 text-primary' : 'text-foreground'
                                    }`}
                                  >
                                    Unit {unit}
                                  </button>
                                ))}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={formData.unit}
                        onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                        placeholder="e.g., 2A"
                        className="input-field"
                        disabled={!formData.property}
                      />
                    )}
                  </div>
                  <div>
                    <label className="block text-xs text-muted-foreground mb-1.5">
                      {t('request.reporterName')}
                      {hasProfile && <span className="ml-1 text-primary text-[10px]">(auto-filled)</span>}
                    </label>
                    <input
                      type="text"
                      value={formData.reporterName}
                      onChange={(e) => setFormData({ ...formData, reporterName: e.target.value })}
                      placeholder="Full name"
                      className={`input-field ${hasProfile ? 'bg-primary/5 border-primary/20' : ''}`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 mt-4">
                  <div>
                    <label className="block text-xs text-muted-foreground mb-1.5">
                      <Phone className="w-3 h-3 inline mr-1" />
                      {t('request.homePhone')}
                      {hasProfile && managerProfile.phoneHome && <span className="ml-1 text-primary text-[10px]">(auto-filled)</span>}
                    </label>
                    <input
                      type="tel"
                      value={formData.phoneHome}
                      onChange={(e) => setFormData({ ...formData, phoneHome: e.target.value })}
                      placeholder={t('request.optional')}
                      className={`input-field ${hasProfile && managerProfile.phoneHome ? 'bg-primary/5 border-primary/20' : ''}`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-muted-foreground mb-1.5">
                      <Phone className="w-3 h-3 inline mr-1" />
                      {t('request.workPhone')}
                      {hasProfile && managerProfile.phoneWork && <span className="ml-1 text-primary text-[10px]">(auto-filled)</span>}
                    </label>
                    <input
                      type="tel"
                      value={formData.phoneWork}
                      onChange={(e) => setFormData({ ...formData, phoneWork: e.target.value })}
                      placeholder={t('request.optional')}
                      className={`input-field ${hasProfile && managerProfile.phoneWork ? 'bg-primary/5 border-primary/20' : ''}`}
                    />
                  </div>
                </div>
              </motion.div>

              {/* Issue Type with Star Toggle */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
                className="glass-panel p-6"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
                    <Wrench className="w-4 h-4 text-primary" />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-foreground">{t('request.issueType')}</h3>
                    <p className="text-xs text-muted-foreground">{t('request.selectCategory')}</p>
                  </div>
                </div>

                {/* Starred Issues */}
                {starredIssues.length > 0 && (
                  <div className="mb-4">
                    <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1">
                      <Star className="w-3 h-3 text-status-open" fill="currentColor" />
                      {t('request.priorityIssues')}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {starredIssues.map((issue) => (
                        <div key={issue.id} className="flex items-center">
                          <button
                            onClick={() => setFormData({ ...formData, issueType: issue.name })}
                            className={`px-3 py-1.5 text-xs rounded-l-lg border-y border-l transition-all ${
                              formData.issueType === issue.name
                                ? 'bg-status-open/10 border-status-open/30 text-status-open'
                                : 'bg-muted/30 border-border/50 text-muted-foreground hover:border-border hover:text-foreground'
                            }`}
                          >
                            {issue.name}
                          </button>
                          <button
                            onClick={() => toggleIssueStarred(issue.id)}
                            className={`px-2 py-1.5 text-xs rounded-r-lg border transition-all ${
                              formData.issueType === issue.name
                                ? 'bg-status-open/10 border-status-open/30'
                                : 'bg-muted/30 border-border/50 hover:border-border'
                            }`}
                            title="Remove from priority"
                          >
                            <Star className="w-3 h-3 text-status-open" fill="currentColor" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Regular Issues */}
                <div className="mb-4">
                  <p className="text-xs text-muted-foreground mb-2">{t('request.allIssues')}</p>
                  <div className="flex flex-wrap gap-2">
                    {regularIssues.map((issue) => (
                      <div key={issue.id} className="flex items-center">
                        <button
                          onClick={() => setFormData({ ...formData, issueType: issue.name })}
                          className={`px-3 py-1.5 text-xs rounded-l-lg border-y border-l transition-all ${
                            formData.issueType === issue.name
                              ? 'bg-primary/10 border-primary/30 text-primary'
                              : 'bg-muted/30 border-border/50 text-muted-foreground hover:border-border hover:text-foreground'
                          }`}
                        >
                          {issue.name}
                        </button>
                        <button
                          onClick={() => toggleIssueStarred(issue.id)}
                          className={`px-2 py-1.5 text-xs rounded-r-lg border transition-all ${
                            formData.issueType === issue.name
                              ? 'bg-primary/10 border-primary/30'
                              : 'bg-muted/30 border-border/50 hover:border-border'
                          }`}
                          title="Add to priority"
                        >
                          <Star className="w-3 h-3 text-muted-foreground hover:text-status-open" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Add New Issue Input */}
                <div className="mt-4 pt-4 border-t border-border/50">
                  <label className="block text-xs text-muted-foreground mb-1.5">Add a new issue</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newIssueInput}
                      onChange={(e) => setNewIssueInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddNewIssue()}
                      placeholder="Add a new issue"
                      className="input-field flex-1"
                    />
                    <button
                      onClick={handleAddNewIssue}
                      disabled={!newIssueInput.trim()}
                      className="btn-secondary px-4 disabled:opacity-50"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </motion.div>

              {/* Description - MOVED ABOVE Best Time */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.25 }}
                className="glass-panel p-6"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
                    <FileText className="w-4 h-4 text-primary" />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-foreground">{t('request.description')}</h3>
                    <p className="text-xs text-muted-foreground">{t('request.provideDetails')}</p>
                  </div>
                </div>

                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder={t('request.descriptionPlaceholder')}
                  rows={5}
                  className="input-field resize-none"
                />
              </motion.div>

              {/* Best Time - MOVED BELOW Description */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
                className="glass-panel p-6"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
                    <Clock className="w-4 h-4 text-primary" />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-foreground">{t('request.bestTime')}</h3>
                    <p className="text-xs text-muted-foreground">{t('request.whenAccess')}</p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {bestTimeOptions.map((time) => (
                    <button
                      key={time}
                      onClick={() => setFormData({ ...formData, bestTime: time })}
                      className={`px-3 py-1.5 text-xs rounded-lg border transition-all ${
                        formData.bestTime === time
                          ? 'bg-primary/10 border-primary/30 text-primary'
                          : 'bg-muted/30 border-border/50 text-muted-foreground hover:border-border hover:text-foreground'
                      }`}
                    >
                      {time}
                    </button>
                  ))}
                </div>
              </motion.div>

              {/* Photo Upload */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.35 }}
                className="glass-panel p-6"
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
                    <Camera className="w-4 h-4 text-primary" />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-foreground">Photos</h3>
                    <p className="text-xs text-muted-foreground">Attach photos of the issue (optional)</p>
                  </div>
                </div>

                <TicketPhotoUpload
                  onFilesSelected={handlePhotosSelected}
                  isUploading={isSubmitting && pendingPhotos.length > 0}
                  disabled={isSubmitting}
                  maxFiles={5}
                  stagedMode={true}
                />
              </motion.div>

              {/* Submit Button */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4 }}
              >
                <button
                  onClick={handleSubmit}
                  disabled={!isFormValid || isSubmitting}
                  className={`w-full btn-primary py-4 text-base ${
                    !isFormValid || isSubmitting ? 'opacity-50 cursor-not-allowed' : ''
                  }`}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      {t('request.submit')}
                    </>
                  )}
                </button>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
