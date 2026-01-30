import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Building2,
  MapPin,
  User,
  Plus,
  Edit2,
  Trash2,
  X,
  Save,
  Image,
  ChevronDown,
  ChevronUp,
  Loader2
} from 'lucide-react';
import { useStore } from '@/hooks/useData';
import { useMaintenanceStore, PropertyWithManager } from '@/store/maintenanceStore';
import { useTranslation } from '@/hooks/useTranslation';
import { toast } from 'sonner';

// Parse units from free-form input (supports commas, spaces, newlines, semicolons)
function parseUnits(input: string): string[] {
  return input
    .split(/[\s,;\n]+/) // Split on whitespace, commas, semicolons, newlines
    .map((u) => u.trim())
    .filter(Boolean);
}

interface EditingProperty {
  id?: string;
  code: string;
  address: string;
  managerId: string;
  units: string[];
  unitsText: string; // Raw text input for units (parsed on save)
}

export function PortfolioTab() {
  const { t } = useTranslation();
  const { properties, updateProperty, addProperty, deleteProperty, propertiesLoading } = useStore();
  const [editingProperty, setEditingProperty] = useState<EditingProperty | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [expandedPropertyId, setExpandedPropertyId] = useState<string | null>(null);
  const [selectedUnit, setSelectedUnit] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    if (!editingProperty) return;

    // Parse units from the raw text input on save
    const parsedUnits = parseUnits(editingProperty.unitsText);

    setIsSaving(true);
    try {
      if (editingProperty.id) {
        await updateProperty(editingProperty.id, {
          code: editingProperty.code,
          address: editingProperty.address,
          managerId: editingProperty.managerId || undefined,
          units: parsedUnits,
        });
        toast.success('Property updated successfully');
      } else {
        await addProperty({
          code: editingProperty.code,
          address: editingProperty.address,
          managerId: editingProperty.managerId || undefined,
          units: parsedUnits,
        });
        toast.success('Property added successfully');
      }

      setEditingProperty(null);
      setIsAdding(false);
    } catch (error) {
      console.error('Failed to save property:', error);
      toast.error('Failed to save property');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (confirm('Are you sure you want to delete this property?')) {
      try {
        await deleteProperty(id);
        toast.success('Property deleted successfully');
      } catch (error) {
        console.error('Failed to delete property:', error);
        toast.error('Failed to delete property');
      }
    }
  };

  const startEditing = (property: PropertyWithManager) => {
    setEditingProperty({
      id: property.id,
      code: property.code,
      address: property.address,
      managerId: property.managerId || '',
      units: property.units,
      unitsText: property.units.join(', '),
    });
    setIsAdding(false);
  };

  const startAdding = () => {
    setEditingProperty({
      code: '',
      address: '',
      managerId: '',
      units: ['1A', '1B', '2A', '2B'],
      unitsText: '1A, 1B, 2A, 2B',
    });
    setIsAdding(true);
  };

  const toggleExpand = (propertyId: string) => {
    setExpandedPropertyId(expandedPropertyId === propertyId ? null : propertyId);
    setSelectedUnit(null);
  };

  return (
    <div className="max-w-5xl mx-auto">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="space-y-6"
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-light text-foreground mb-2">{t('portfolio.title')}</h1>
            <p className="text-sm text-muted-foreground">{t('portfolio.subtitle')}</p>
          </div>
          <button onClick={startAdding} className="btn-primary">
            <Plus className="w-4 h-4" />
            {t('portfolio.addProperty')}
          </button>
        </div>

        {/* Add/Edit Form */}
        <AnimatePresence>
          {(isAdding || editingProperty) && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="glass-panel p-6 overflow-hidden"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-medium text-foreground">
                  {isAdding ? t('portfolio.addProperty') : t('portfolio.editProperty')}
                </h3>
                <button
                  onClick={() => {
                    setEditingProperty(null);
                    setIsAdding(false);
                  }}
                  className="p-1 hover:bg-muted/50 rounded transition-colors"
                >
                  <X className="w-4 h-4 text-muted-foreground" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-muted-foreground mb-1.5">
                    {t('portfolio.propertyCode')}
                  </label>
                  <input
                    type="text"
                    value={editingProperty?.code || ''}
                    onChange={(e) =>
                      setEditingProperty((prev) => prev ? { ...prev, code: e.target.value } : null)
                    }
                    placeholder="e.g., 670"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-xs text-muted-foreground mb-1.5">
                    {t('portfolio.address')}
                  </label>
                  <input
                    type="text"
                    value={editingProperty?.address || ''}
                    onChange={(e) =>
                      setEditingProperty((prev) => prev ? { ...prev, address: e.target.value } : null)
                    }
                    placeholder="e.g., 123 Main St"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-xs text-muted-foreground mb-1.5">
                    {t('portfolio.manager')}
                  </label>
                  <input
                    type="text"
                    value={editingProperty?.managerId || ''}
                    onChange={(e) =>
                      setEditingProperty((prev) => prev ? { ...prev, managerId: e.target.value } : null)
                    }
                    placeholder="Manager name"
                    className="input-field"
                  />
                </div>
              </div>

              <div className="mt-4">
                <label className="block text-xs text-muted-foreground mb-1.5">
                  {t('portfolio.units')} (commas, spaces, or one per line)
                </label>
                <textarea
                  value={editingProperty?.unitsText || ''}
                  onChange={(e) =>
                    setEditingProperty((prev) =>
                      prev ? { ...prev, unitsText: e.target.value } : null
                    )
                  }
                  placeholder="e.g., 1A, 1B, 2A, 2B or&#10;1A 1B 2A 2B or&#10;1A&#10;1B&#10;2A"
                  className="input-field min-h-[80px] resize-y"
                  rows={3}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  {parseUnits(editingProperty?.unitsText || '').length} unit(s) detected
                </p>
              </div>

              <div className="flex gap-2 mt-4">
                <button onClick={handleSave} className="btn-primary">
                  <Save className="w-4 h-4" />
                  {t('portfolio.save')}
                </button>
                <button
                  onClick={() => {
                    setEditingProperty(null);
                    setIsAdding(false);
                  }}
                  className="btn-secondary"
                >
                  {t('portfolio.cancel')}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Properties Table */}
        <div className="glass-panel overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border/50">
                <th className="text-left p-4 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  {t('portfolio.propertyCode')}
                </th>
                <th className="text-left p-4 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  {t('portfolio.address')}
                </th>
                <th className="text-left p-4 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  {t('portfolio.manager')}
                </th>
                <th className="text-left p-4 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  {t('portfolio.units')}
                </th>
                <th className="text-right p-4 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {properties.map((property) => (
                <motion.tr
                  key={property.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="border-b border-border/30 last:border-0 hover:bg-muted/20 transition-colors"
                >
                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-primary" />
                      <span className="text-sm font-medium text-foreground">{property.code}</span>
                    </div>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                      <span className="text-sm text-muted-foreground">{property.address}</span>
                    </div>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      <User className="w-3.5 h-3.5 text-muted-foreground" />
                      <span className="text-sm text-muted-foreground">
                        {property.managerId || t('portfolio.unassigned')}
                      </span>
                    </div>
                  </td>
                  <td className="p-4">
                    <button
                      onClick={() => toggleExpand(property.id)}
                      className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <span>{property.units.length} units</span>
                      {expandedPropertyId === property.id ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => startEditing(property)}
                        className="p-2 hover:bg-muted/50 rounded-lg transition-colors"
                      >
                        <Edit2 className="w-4 h-4 text-muted-foreground hover:text-foreground" />
                      </button>
                      <button
                        onClick={() => handleDelete(property.id)}
                        className="p-2 hover:bg-destructive/10 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4 text-muted-foreground hover:text-destructive" />
                      </button>
                    </div>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>

          {/* Expanded Unit Photos Section */}
          <AnimatePresence>
            {expandedPropertyId && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="border-t border-border/50 p-4 bg-muted/10"
              >
                <UnitPhotosSection
                  property={properties.find((p) => p.id === expandedPropertyId)!}
                  selectedUnit={selectedUnit}
                  setSelectedUnit={setSelectedUnit}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}

function UnitPhotosSection({
  property,
  selectedUnit,
  setSelectedUnit,
}: {
  property: PropertyWithManager;
  selectedUnit: string | null;
  setSelectedUnit: (unit: string | null) => void;
}) {
  const { t } = useTranslation();
  const { addUnitPhotos, removeUnitPhoto } = useMaintenanceStore();

  const handleAddPhoto = () => {
    if (!selectedUnit) return;
    
    // For demo purposes, we'll add a placeholder URL
    // In production, this would open a file picker and upload to storage
    const photoUrl = `https://picsum.photos/seed/${Date.now()}/400/300`;
    addUnitPhotos(property.id, selectedUnit, [photoUrl]);
  };

  const unitPhotos = selectedUnit ? property.photos[selectedUnit] || [] : [];

  return (
    <div>
      <h4 className="text-sm font-medium text-foreground mb-3">{t('portfolio.unitPhotos')}</h4>
      
      {/* Unit Selector */}
      <div className="flex flex-wrap gap-2 mb-4">
        {property.units.map((unit) => (
          <button
            key={unit}
            onClick={() => setSelectedUnit(selectedUnit === unit ? null : unit)}
            className={`px-3 py-1.5 text-xs rounded-lg border transition-all ${
              selectedUnit === unit
                ? 'bg-primary/10 border-primary/30 text-primary'
                : 'bg-muted/30 border-border/50 text-muted-foreground hover:border-border hover:text-foreground'
            }`}
          >
            Unit {unit}
            {property.photos[unit]?.length ? (
              <span className="ml-1 opacity-60">({property.photos[unit].length})</span>
            ) : null}
          </button>
        ))}
      </div>

      {/* Photos Grid */}
      {selectedUnit && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">
              Photos for Unit {selectedUnit}
            </p>
            <button
              onClick={handleAddPhoto}
              className="flex items-center gap-1 px-3 py-1.5 text-xs bg-primary/10 text-primary rounded-lg hover:bg-primary/20 transition-colors"
            >
              <Image className="w-3.5 h-3.5" />
              {t('portfolio.addPhotos')}
            </button>
          </div>

          {unitPhotos.length > 0 ? (
            <div className="grid grid-cols-4 gap-3">
              {unitPhotos.map((url, index) => (
                <div key={index} className="relative group aspect-video rounded-lg overflow-hidden bg-muted/50">
                  <img
                    src={url}
                    alt={`Unit ${selectedUnit} photo ${index + 1}`}
                    className="w-full h-full object-cover"
                  />
                  <button
                    onClick={() => removeUnitPhoto(property.id, selectedUnit, url)}
                    className="absolute top-2 right-2 p-1 bg-destructive/80 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <X className="w-3 h-3 text-white" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-center justify-center h-24 bg-muted/20 rounded-lg border border-dashed border-border/50">
              <p className="text-xs text-muted-foreground">{t('portfolio.noPhotos')}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
