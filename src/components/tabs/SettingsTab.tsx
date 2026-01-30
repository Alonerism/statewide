import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Settings,
  Mail,
  Bell,
  Users,
  Save,
  CheckCircle2,
  Plus,
  X,
  Loader2,
  AlertCircle,
  Moon,
  Sun,
  Globe,
  Send,
  FileText,
  ChevronDown,
  Trash2,
} from 'lucide-react';
import { useNotificationSettings, useUpdateNotificationSettings, useNotificationRecipientOptions, type NotificationConfig } from '@/hooks/useNotificationSettings';
import { toast } from 'sonner';
import { useMaintenanceStore } from '@/store/maintenanceStore';
import { useTranslation } from '@/hooks/useTranslation';
import { useAuth } from '@/contexts/AuthContext';

export function SettingsTab() {
  const { theme, setTheme, language, setLanguage, notificationSettings, updateNotificationSettings, addDistributionList, removeDistributionList } = useMaintenanceStore();
  const { t } = useTranslation();

  // Get auth context for admin check
  const { isAdmin } = useAuth();

  const { data: settings, isLoading, error } = useNotificationSettings();
  const { data: recipientOptions } = useNotificationRecipientOptions();
  const updateSettingsMutation = useUpdateNotificationSettings();

  const [config, setConfig] = useState<NotificationConfig>({
    email_recipients: [],
    send_on_new_ticket: true,
    send_on_status_change: true,
    send_on_ticket_closed: true,
  });
  const [newEmail, setNewEmail] = useState('');
  const [showSaved, setShowSaved] = useState(false);

  // Distribution list state
  const [newListName, setNewListName] = useState('');
  const [newListEmails, setNewListEmails] = useState('');
  const [isAddingList, setIsAddingList] = useState(false);

  // Sender override state
  const [senderName, setSenderName] = useState(notificationSettings?.senderName || 'Maintenance Portal');
  const [senderEmail, setSenderEmail] = useState(notificationSettings?.senderEmail || '');

  useEffect(() => {
    if (settings) {
      setConfig(settings);
    }
  }, [settings]);

  useEffect(() => {
    if (notificationSettings) {
      setSenderName(notificationSettings.senderName || 'Maintenance Portal');
      setSenderEmail(notificationSettings.senderEmail || '');
    }
  }, [notificationSettings]);

  const handleSave = async () => {
    try {
      // Update local store notification settings
      updateNotificationSettings({
        ...notificationSettings,
        senderName,
        senderEmail,
      });

      // Always save to Supabase
      await updateSettingsMutation.mutateAsync(config);

      setShowSaved(true);
      toast.success('Settings saved successfully');
      setTimeout(() => setShowSaved(false), 2000);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save settings');
    }
  };

  const addRecipient = () => {
    if (!newEmail.trim()) return;

    if (!newEmail.includes('@')) {
      toast.error('Please enter a valid email address');
      return;
    }

    if (config.email_recipients.includes(newEmail.trim())) {
      toast.error('This email is already in the list');
      return;
    }

    setConfig(prev => ({
      ...prev,
      email_recipients: [...prev.email_recipients, newEmail.trim()],
    }));
    setNewEmail('');
  };

  const removeRecipient = (email: string) => {
    setConfig(prev => ({
      ...prev,
      email_recipients: prev.email_recipients.filter(e => e !== email),
    }));
  };

  const addFromTeam = (email: string) => {
    if (config.email_recipients.includes(email)) {
      toast.error('This team member is already in the list');
      return;
    }
    setConfig(prev => ({
      ...prev,
      email_recipients: [...prev.email_recipients, email],
    }));
  };

  const handleAddDistributionList = () => {
    if (!newListName.trim() || !newListEmails.trim()) {
      toast.error('Please provide a list name and emails');
      return;
    }
    const emails = newListEmails.split(/[,\s]+/).filter(e => e.includes('@'));
    if (emails.length === 0) {
      toast.error('Please enter valid email addresses');
      return;
    }
    addDistributionList(newListName.trim(), emails);
    setNewListName('');
    setNewListEmails('');
    setIsAddingList(false);
    toast.success('Distribution list added');
  };

  // Loading state
  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="max-w-4xl mx-auto">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="glass-panel p-8 text-center"
        >
          <AlertCircle className="w-12 h-12 text-destructive mx-auto mb-4" />
          <h2 className="text-lg font-medium text-foreground mb-2">Failed to Load Settings</h2>
          <p className="text-sm text-muted-foreground">
            {error instanceof Error ? error.message : 'An error occurred'}
          </p>
        </motion.div>
      </div>
    );
  }

  // Admin check
  if (!isAdmin) {
    return (
      <div className="max-w-4xl mx-auto">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="glass-panel p-8 text-center"
        >
          <AlertCircle className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h2 className="text-lg font-medium text-foreground mb-2">Admin Access Required</h2>
          <p className="text-sm text-muted-foreground">
            Only administrators can access system settings.
          </p>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="space-y-6"
      >
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-2xl font-light text-foreground mb-2">Control Cockpit</h1>
          <p className="text-sm text-muted-foreground">
            System settings, notifications, and preferences.
          </p>
        </div>

        {/* Quick Access Row - Theme & Language (Compact) */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="grid grid-cols-2 gap-4"
        >
          {/* Theme Toggle (Compact) */}
          <div className="glass-panel p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              {theme === 'dark' ? <Moon className="w-4 h-4 text-primary" /> : <Sun className="w-4 h-4 text-primary" />}
              <span className="text-sm font-medium text-foreground">{t('settings.theme')}</span>
            </div>
            <div className="flex items-center gap-1 bg-muted/30 rounded-lg p-0.5">
              <button
                onClick={() => setTheme('light')}
                className={`px-3 py-1.5 text-xs rounded-md transition-all ${
                  theme === 'light'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setTheme('dark')}
                className={`px-3 py-1.5 text-xs rounded-md transition-all ${
                  theme === 'dark'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Language Toggle (Compact) */}
          <div className="glass-panel p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Globe className="w-4 h-4 text-primary" />
              <span className="text-sm font-medium text-foreground">{t('settings.language')}</span>
            </div>
            <div className="flex items-center gap-1 bg-muted/30 rounded-lg p-0.5">
              <button
                onClick={() => setLanguage('en')}
                className={`px-3 py-1.5 text-xs rounded-md transition-all ${
                  language === 'en'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                EN
              </button>
              <button
                onClick={() => setLanguage('es')}
                className={`px-3 py-1.5 text-xs rounded-md transition-all ${
                  language === 'es'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                ES
              </button>
            </div>
          </div>
        </motion.div>

        {/* Email Control Panel Section */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="glass-panel p-6"
        >
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center">
              <Mail className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h3 className="text-base font-medium text-foreground">Email Control Panel</h3>
              <p className="text-xs text-muted-foreground">
                Configure email notifications and delivery settings.
              </p>
            </div>
          </div>

          {/* Sender Override */}
          <div className="mb-6 pb-6 border-b border-border/50">
            <div className="flex items-center gap-2 mb-3">
              <Send className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm font-medium text-foreground">Sender Override</span>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-muted-foreground mb-1.5">Sender Name</label>
                <input
                  type="text"
                  value={senderName}
                  onChange={e => setSenderName(e.target.value)}
                  placeholder="e.g., Operations Team"
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs text-muted-foreground mb-1.5">
                  Sender Email <span className="text-muted-foreground/50">(optional override)</span>
                </label>
                <input
                  type="email"
                  value={senderEmail}
                  onChange={e => setSenderEmail(e.target.value)}
                  placeholder="e.g., ops@property.com"
                  className="input-field"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Emails will be sent as: <span className="text-foreground">{senderName} &lt;{senderEmail || 'noreply@yourdomain.com'}&gt;</span>
            </p>
          </div>

          {/* Notification Rules */}
          <div className="mb-6 pb-6 border-b border-border/50">
            <div className="flex items-center gap-2 mb-3">
              <Bell className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm font-medium text-foreground">Notification Rules</span>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <label className="flex items-center gap-2 p-3 rounded-lg border border-border/50 hover:border-border transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.send_on_new_ticket}
                  onChange={e => setConfig(prev => ({ ...prev, send_on_new_ticket: e.target.checked }))}
                  className="w-4 h-4 rounded border-border text-primary focus:ring-primary"
                />
                <span className="text-sm text-foreground">New Ticket</span>
              </label>
              <label className="flex items-center gap-2 p-3 rounded-lg border border-border/50 hover:border-border transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.send_on_status_change}
                  onChange={e => setConfig(prev => ({ ...prev, send_on_status_change: e.target.checked }))}
                  className="w-4 h-4 rounded border-border text-primary focus:ring-primary"
                />
                <span className="text-sm text-foreground">Status Change</span>
              </label>
              <label className="flex items-center gap-2 p-3 rounded-lg border border-border/50 hover:border-border transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.send_on_ticket_closed}
                  onChange={e => setConfig(prev => ({ ...prev, send_on_ticket_closed: e.target.checked }))}
                  className="w-4 h-4 rounded border-border text-primary focus:ring-primary"
                />
                <span className="text-sm text-foreground">Ticket Closed</span>
              </label>
            </div>
          </div>

          {/* Recipients */}
          <div className="mb-6 pb-6 border-b border-border/50">
            <div className="flex items-center gap-2 mb-3">
              <Users className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm font-medium text-foreground">Email Recipients</span>
            </div>

            {config.email_recipients.length > 0 ? (
              <div className="flex flex-wrap gap-2 mb-3">
                {config.email_recipients.map(email => (
                  <span
                    key={email}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-muted/50 border border-border/50 rounded-lg text-sm"
                  >
                    {email}
                    <button
                      onClick={() => removeRecipient(email)}
                      className="text-muted-foreground hover:text-destructive transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground italic mb-3">
                No recipients configured.
              </p>
            )}

            <div className="flex gap-2">
              <input
                type="email"
                value={newEmail}
                onChange={e => setNewEmail(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addRecipient()}
                placeholder="Add email address..."
                className="input-field flex-1"
              />
              <button onClick={addRecipient} className="btn-secondary px-4">
                <Plus className="w-4 h-4" />
              </button>
            </div>

            {/* Quick add from team */}
            {recipientOptions && recipientOptions.length > 0 && (
              <div className="mt-3 pt-3 border-t border-border/30">
                <p className="text-xs text-muted-foreground mb-2">Quick add:</p>
                <div className="flex flex-wrap gap-2">
                  {recipientOptions
                    .filter(u => !config.email_recipients.includes(u.email))
                    .slice(0, 5)
                    .map(user => (
                      <button
                        key={user.id}
                        onClick={() => addFromTeam(user.email)}
                        className="px-2 py-1 bg-muted/30 border border-border/50 rounded text-xs text-muted-foreground hover:text-foreground hover:border-border transition-all"
                      >
                        <Plus className="w-3 h-3 inline mr-1" />
                        {user.name || user.email}
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>

          {/* Distribution Lists */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-muted-foreground" />
                <span className="text-sm font-medium text-foreground">Distribution Lists</span>
              </div>
              <button
                onClick={() => setIsAddingList(!isAddingList)}
                className="text-xs text-primary hover:underline"
              >
                {isAddingList ? 'Cancel' : '+ Add List'}
              </button>
            </div>

            <AnimatePresence>
              {isAddingList && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mb-4 p-4 bg-muted/20 rounded-lg border border-border/50 overflow-hidden"
                >
                  <div className="grid grid-cols-2 gap-3 mb-3">
                    <input
                      type="text"
                      value={newListName}
                      onChange={e => setNewListName(e.target.value)}
                      placeholder="List name (e.g., Maintenance Team)"
                      className="input-field"
                    />
                    <input
                      type="text"
                      value={newListEmails}
                      onChange={e => setNewListEmails(e.target.value)}
                      placeholder="Emails (comma separated)"
                      className="input-field"
                    />
                  </div>
                  <button onClick={handleAddDistributionList} className="btn-primary text-sm">
                    <Plus className="w-3.5 h-3.5" />
                    Add Distribution List
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {notificationSettings?.distributionLists && notificationSettings.distributionLists.length > 0 ? (
              <div className="space-y-2">
                {notificationSettings.distributionLists.map((list, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between p-3 bg-muted/20 rounded-lg border border-border/30"
                  >
                    <div>
                      <span className="text-sm font-medium text-foreground">{list.name}</span>
                      <p className="text-xs text-muted-foreground">
                        {list.emails.length} recipient(s): {list.emails.slice(0, 2).join(', ')}
                        {list.emails.length > 2 && ` +${list.emails.length - 2} more`}
                      </p>
                    </div>
                    <button
                      onClick={() => removeDistributionList(list.name)}
                      className="p-1.5 text-muted-foreground hover:text-destructive rounded transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground italic">
                No distribution lists configured.
              </p>
            )}
          </div>
        </motion.div>

        {/* Save Button */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
        >
          <button
            onClick={handleSave}
            disabled={updateSettingsMutation.isPending}
            className="w-full btn-primary py-4 text-base relative disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {updateSettingsMutation.isPending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Saving...
              </>
            ) : showSaved ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                Settings Saved
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                Save Settings
              </>
            )}
          </button>
        </motion.div>
      </motion.div>
    </div>
  );
}
