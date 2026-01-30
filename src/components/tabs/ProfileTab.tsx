import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { User, Mail, Phone, Building2, CheckCircle2, Save, Loader2, Bell, BellOff } from 'lucide-react';
import { useStore } from '@/hooks/useData';
import { ManagerProfile } from '@/store/maintenanceStore';
import { useTranslation } from '@/hooks/useTranslation';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useUpdateEmailPreference } from '@/hooks/useNotificationSettings';

export function ProfileTab() {
  const { t } = useTranslation();
  const { managerProfile, setManagerProfile, properties } = useStore();
  const [showSaved, setShowSaved] = useState(false);

  // Auth context
  const auth = useAuth();
  const updateEmailPreference = useUpdateEmailPreference();
  const [emailNotificationsEnabled, setEmailNotificationsEnabled] = useState(true);

  const [formData, setFormData] = useState<Omit<ManagerProfile, 'id'>>({
    name: '',
    email: '',
    phoneHome: '',
    phoneWork: '',
    assignedPropertyIds: [],
  });

  useEffect(() => {
    if (managerProfile) {
      setFormData({
        name: managerProfile.name,
        email: managerProfile.email,
        phoneHome: managerProfile.phoneHome,
        phoneWork: managerProfile.phoneWork,
        assignedPropertyIds: managerProfile.assignedPropertyIds,
      });
    }
  }, [managerProfile]);

  // Load email notification preference from auth profile
  useEffect(() => {
    if (auth?.profile) {
      setEmailNotificationsEnabled(auth.profile.email_notifications_enabled ?? true);
    }
  }, [auth?.profile]);

  const handleSave = () => {
    const profile: ManagerProfile = {
      id: managerProfile?.id || Date.now().toString(),
      ...formData,
    };
    setManagerProfile(profile);
    setShowSaved(true);
    toast.success(t('profile.profileSaved'));
    setTimeout(() => setShowSaved(false), 2000);
  };

  const handleToggleEmailNotifications = async () => {
    if (!auth?.user || !updateEmailPreference) return;

    const newValue = !emailNotificationsEnabled;
    setEmailNotificationsEnabled(newValue);

    try {
      await updateEmailPreference.mutateAsync({
        userId: auth.user.id,
        enabled: newValue,
      });
      toast.success(newValue ? 'Email notifications enabled' : 'Email notifications disabled');
    } catch (err) {
      // Revert on error
      setEmailNotificationsEnabled(!newValue);
      toast.error(err instanceof Error ? err.message : 'Failed to update notification preference');
    }
  };

  const showEmailPreference = auth?.user && (auth?.isOps || auth?.isAdmin);

  const toggleProperty = (propertyId: string) => {
    setFormData((prev) => ({
      ...prev,
      assignedPropertyIds: prev.assignedPropertyIds.includes(propertyId)
        ? prev.assignedPropertyIds.filter((id) => id !== propertyId)
        : [...prev.assignedPropertyIds, propertyId],
    }));
  };

  const assignedProperties = properties.filter((p) =>
    formData.assignedPropertyIds.includes(p.id)
  );

  return (
    <div className="max-w-3xl mx-auto">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="space-y-6"
      >
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-2xl font-light text-foreground mb-2">{t('profile.title')}</h1>
          <p className="text-sm text-muted-foreground">{t('profile.subtitle')}</p>
        </div>

        {/* Personal Information */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="glass-panel p-6"
        >
          <div className="flex items-center gap-3 mb-4">
            <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
              <User className="w-4 h-4 text-primary" />
            </div>
            <div>
              <h3 className="text-sm font-medium text-foreground">{t('profile.personalInfo')}</h3>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">{t('profile.fullName')}</label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Enter your full name"
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">{t('profile.email')}</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="email@example.com"
                  className="input-field pl-10"
                />
              </div>
            </div>
          </div>
        </motion.div>

        {/* Contact Information */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="glass-panel p-6"
        >
          <div className="flex items-center gap-3 mb-4">
            <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
              <Phone className="w-4 h-4 text-primary" />
            </div>
            <div>
              <h3 className="text-sm font-medium text-foreground">{t('profile.contact')}</h3>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">{t('request.homePhone')}</label>
              <input
                type="tel"
                value={formData.phoneHome}
                onChange={(e) => setFormData({ ...formData, phoneHome: e.target.value })}
                placeholder={t('request.optional')}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">{t('request.workPhone')}</label>
              <input
                type="tel"
                value={formData.phoneWork}
                onChange={(e) => setFormData({ ...formData, phoneWork: e.target.value })}
                placeholder={t('request.optional')}
                className="input-field"
              />
            </div>
          </div>
        </motion.div>

        {/* Assigned Properties */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="glass-panel p-6"
        >
          <div className="flex items-center gap-3 mb-4">
            <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
              <Building2 className="w-4 h-4 text-primary" />
            </div>
            <div>
              <h3 className="text-sm font-medium text-foreground">{t('profile.assignedProperties')}</h3>
              <p className="text-xs text-muted-foreground">{t('profile.selectProperties')}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {properties.map((property) => (
              <button
                key={property.id}
                onClick={() => toggleProperty(property.id)}
                className={`p-3 text-left rounded-lg border transition-all ${
                  formData.assignedPropertyIds.includes(property.id)
                    ? 'bg-primary/10 border-primary/30 text-foreground'
                    : 'bg-muted/30 border-border/50 text-muted-foreground hover:border-border hover:text-foreground'
                }`}
              >
                <span className="text-sm font-medium">{property.code}</span>
                <span className="text-xs text-muted-foreground ml-2">– {property.address}</span>
              </button>
            ))}
          </div>

          {assignedProperties.length > 0 && (
            <div className="mt-4 pt-4 border-t border-border/50">
              <p className="text-xs text-muted-foreground mb-2">Your assigned properties:</p>
              <div className="flex flex-wrap gap-2">
                {assignedProperties.map((p) => (
                  <span key={p.id} className="px-2 py-1 bg-primary/10 text-primary text-xs rounded-md">
                    {p.code} – {p.address}
                  </span>
                ))}
              </div>
            </div>
          )}
        </motion.div>

        {/* Email Notification Preferences (for ops/admin users) */}
        {showEmailPreference && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 }}
            className="glass-panel p-6"
          >
            <div className="flex items-center gap-3 mb-4">
              <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
                <Bell className="w-4 h-4 text-primary" />
              </div>
              <div>
                <h3 className="text-sm font-medium text-foreground">Email Notifications</h3>
                <p className="text-xs text-muted-foreground">Receive email alerts for maintenance events</p>
              </div>
            </div>

            <label className="flex items-center gap-3 p-4 rounded-lg border border-border/50 hover:border-border transition-colors cursor-pointer">
              <button
                onClick={handleToggleEmailNotifications}
                disabled={updateEmailPreference?.isPending}
                className={`relative w-12 h-6 rounded-full transition-colors ${
                  emailNotificationsEnabled ? 'bg-primary' : 'bg-muted'
                } ${updateEmailPreference?.isPending ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                <span
                  className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                    emailNotificationsEnabled ? 'left-7' : 'left-1'
                  }`}
                />
              </button>
              <div className="flex-1">
                <span className="text-sm font-medium text-foreground">
                  {emailNotificationsEnabled ? 'Notifications Enabled' : 'Notifications Disabled'}
                </span>
                <p className="text-xs text-muted-foreground">
                  {emailNotificationsEnabled
                    ? 'You will receive emails for new tickets, status changes, and closures.'
                    : 'You will not receive any email notifications.'}
                </p>
              </div>
              {emailNotificationsEnabled ? (
                <Bell className="w-5 h-5 text-primary" />
              ) : (
                <BellOff className="w-5 h-5 text-muted-foreground" />
              )}
            </label>
          </motion.div>
        )}

        {/* Save Button */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
        >
          <button
            onClick={handleSave}
            className="w-full btn-primary py-4 text-base relative"
          >
            {showSaved ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                {t('profile.profileSaved')}
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                {t('profile.saveProfile')}
              </>
            )}
          </button>
        </motion.div>
      </motion.div>
    </div>
  );
}
