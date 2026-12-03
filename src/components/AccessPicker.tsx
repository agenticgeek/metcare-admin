'use client';

import { useTranslation } from 'react-i18next';
import { ACCESS_TYPES, type AccessType } from '@/lib/specialisations';

/** WEEK includes every specialisation, so choosing it replaces the individual ones. */
export function AccessPicker({
  value,
  onChange,
}: {
  value: AccessType[];
  onChange: (value: AccessType[]) => void;
}) {
  const { t } = useTranslation();
  const hasWeek = value.includes('week');

  const toggle = (type: AccessType) => {
    if (type === 'week') onChange(hasWeek ? [] : ['week']);
    else onChange(value.includes(type) ? value.filter((v) => v !== type) : [...value, type]);
  };

  return (
    <fieldset>
      <legend className="block text-sm font-medium text-cherry-brown mb-1.5">{t('access.label')}</legend>
      <div className="space-y-2">
        {ACCESS_TYPES.map((type) => (
          <label key={type} className="flex items-center gap-2 text-sm text-cherry-brown">
            <input
              type="checkbox"
              checked={hasWeek || value.includes(type)}
              disabled={hasWeek && type !== 'week'}
              onChange={() => toggle(type)}
            />
            <span className={type === 'week' ? 'font-semibold' : ''}>{t(`type.${type}`)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
