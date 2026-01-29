import { useState, useEffect } from 'react';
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
  Info
} from 'lucide-react';
import { ISSUE_TYPES, Property } from '@/types/maintenance';
import { useMaintenanceStore } from '@/store/maintenanceStore';
import { useTranslation } from '@/hooks/useTranslation';

interface FormData {
  property: Property | null;
  unit: string;
  reporterName: string;
  phoneHome: string;
  phoneWork: string;
  issueType: string;
  otherIssue: string;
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
  const { addTicket, managerProfile, properties } = useMaintenanceStore();
  
  // Get manager's assigned properties
  const assignedProperties = managerProfile?.assignedPropertyIds?.length
    ? properties.filter(p => managerProfile.assignedPropertyIds.includes(p.id))
    : properties;

  const initialFormData: FormData = {
    property: null,
    unit: '',
    reporterName: managerProfile?.name || '',
    phoneHome: managerProfile?.phoneHome || '',
    phoneWork: managerProfile?.phoneWork || '',
    issueType: '',
    otherIssue: '',
    bestTime: '',
    description: '',
  };

  const [formData, setFormData] = useState<FormData>(initialFormData);
  const [propertySearch, setPropertySearch] = useState('');
  const [isPropertyOpen, setIsPropertyOpen] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);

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

  const starredIssues = ISSUE_TYPES.filter((i) => i.starred);
  const regularIssues = ISSUE_TYPES.filter((i) => !i.starred);

  const filteredProperties = assignedProperties.filter(
    (p) =>
      p.code.toLowerCase().includes(propertySearch.toLowerCase()) ||
      p.address.toLowerCase().includes(propertySearch.toLowerCase())
  );

  const handleSubmit = () => {
    if (!formData.property || !formData.unit || !formData.reporterName || !formData.issueType || !formData.description) {
      return;
    }

    addTicket({
      propertyId: formData.property.id,
      propertyCode: formData.property.code,
      propertyAddress: formData.property.address,
      unit: formData.unit,
      reporterName: formData.reporterName,
      phoneHome: formData.phoneHome || undefined,
      phoneWork: formData.phoneWork || undefined,
      issueType: formData.issueType === 'Other' ? formData.otherIssue : formData.issueType,
      isStarredIssue: starredIssues.some((i) => i.name === formData.issueType),
      bestTimeForRepairs: formData.bestTime,
      description: formData.description,
    });

    setIsSubmitted(true);
    setTimeout(() => {
      setIsSubmitted(false);
      setFormData({
        ...initialFormData,
        reporterName: managerProfile?.name || '',
        phoneHome: managerProfile?.phoneHome || '',
        phoneWork: managerProfile?.phoneWork || '',
      });
    }, 3000);
  };

  const isFormValid =
    formData.property &&
    formData.unit &&
    formData.reporterName &&
    formData.issueType &&
    (formData.issueType !== 'Other' || formData.otherIssue) &&
    formData.description;

  const hasProfile = managerProfile && managerProfile.name;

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

                <div className="relative">
                  <button
                    onClick={() => setIsPropertyOpen(!isPropertyOpen)}
                    className="input-field flex items-center justify-between"
                  >
                    <span className={formData.property ? 'text-foreground' : 'text-muted-foreground/60'}>
                      {formData.property
                        ? `${formData.property.code} – ${formData.property.address}`
                        : t('request.searchProperty')}
                    </span>
                    <ChevronDown className={`w-4 h-4 transition-transform ${isPropertyOpen ? 'rotate-180' : ''}`} />
                  </button>

                  <AnimatePresence>
                    {isPropertyOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        className="absolute top-full left-0 right-0 mt-2 glass-card z-50 overflow-hidden"
                      >
                        <div className="p-2 border-b border-border/50">
                          <input
                            type="text"
                            value={propertySearch}
                            onChange={(e) => setPropertySearch(e.target.value)}
                            placeholder={t('request.searchProperties')}
                            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
                          />
                        </div>
                        <div className="max-h-48 overflow-y-auto">
                          {filteredProperties.map((property) => (
                            <button
                              key={property.id}
                              onClick={() => {
                                setFormData({ ...formData, property });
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
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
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
                  <div>
                    <label className="block text-xs text-muted-foreground mb-1.5">{t('request.unitNumber')}</label>
                    <input
                      type="text"
                      value={formData.unit}
                      onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                      placeholder="e.g., 2A"
                      className="input-field"
                    />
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

              {/* Issue Type */}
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
                <div className="mb-4">
                  <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1">
                    <Star className="w-3 h-3 text-status-open" fill="currentColor" />
                    {t('request.priorityIssues')}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {starredIssues.map((issue) => (
                      <button
                        key={issue.id}
                        onClick={() => setFormData({ ...formData, issueType: issue.name })}
                        className={`px-3 py-1.5 text-xs rounded-lg border transition-all ${
                          formData.issueType === issue.name
                            ? 'bg-status-open/10 border-status-open/30 text-status-open'
                            : 'bg-muted/30 border-border/50 text-muted-foreground hover:border-border hover:text-foreground'
                        }`}
                      >
                        {issue.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Regular Issues */}
                <div>
                  <p className="text-xs text-muted-foreground mb-2">{t('request.allIssues')}</p>
                  <div className="flex flex-wrap gap-2">
                    {regularIssues.map((issue) => (
                      <button
                        key={issue.id}
                        onClick={() => setFormData({ ...formData, issueType: issue.name })}
                        className={`px-3 py-1.5 text-xs rounded-lg border transition-all ${
                          formData.issueType === issue.name
                            ? 'bg-primary/10 border-primary/30 text-primary'
                            : 'bg-muted/30 border-border/50 text-muted-foreground hover:border-border hover:text-foreground'
                        }`}
                      >
                        {issue.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Other Issue Text */}
                <AnimatePresence>
                  {formData.issueType === 'Other' && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="mt-4"
                    >
                      <input
                        type="text"
                        value={formData.otherIssue}
                        onChange={(e) => setFormData({ ...formData, otherIssue: e.target.value })}
                        placeholder={t('request.describeIssue')}
                        className="input-field"
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>

              {/* Best Time */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.25 }}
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

              {/* Description */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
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

              {/* Submit Button */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.35 }}
              >
                <button
                  onClick={handleSubmit}
                  disabled={!isFormValid}
                  className={`w-full btn-primary py-4 text-base ${
                    !isFormValid ? 'opacity-50 cursor-not-allowed' : ''
                  }`}
                >
                  <Send className="w-4 h-4" />
                  {t('request.submit')}
                </button>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
