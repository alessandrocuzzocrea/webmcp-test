import { Link } from 'react-router';
import { DEFAULT_SETTINGS, useSettings, type Theme } from '../settings';

const THEMES: { value: Theme; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export default function SettingsPage() {
  const [settings, update] = useSettings();

  return (
    <>
      <div className="toolbar">
        <Link to="/" className="button-link">
          ← All posts
        </Link>
      </div>

      <section className="settings">
        <label className="setting">
          <span className="setting-label">Blog title</span>
          <input
            aria-label="Blog title"
            placeholder={DEFAULT_SETTINGS.title}
            value={settings.title}
            onChange={(e) => update({ title: e.target.value })}
          />
          <span className="setting-hint">Shown in the header and the browser tab.</span>
        </label>

        <fieldset className="setting">
          <legend className="setting-label">Theme</legend>
          <div className="theme-options" role="radiogroup" aria-label="Theme">
            {THEMES.map((theme) => (
              <label key={theme.value} className="theme-option">
                <input
                  type="radio"
                  name="theme"
                  value={theme.value}
                  checked={settings.theme === theme.value}
                  onChange={() => update({ theme: theme.value })}
                />
                {theme.label}
              </label>
            ))}
          </div>
        </fieldset>

        <button type="button" onClick={() => update(DEFAULT_SETTINGS)}>
          Reset to defaults
        </button>
      </section>
    </>
  );
}
