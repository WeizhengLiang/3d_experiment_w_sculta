import { settingsSchema, type Settings } from '../core/settings';
import { number, uiStrings } from '../i18n';
import { LanguageControl } from './language';

type Props = {
  settings: Settings; change: (settings: Settings) => void; saveError: boolean;
  // A language applies once its text loads, which can be after this panel closes.
  changeLanguage: (language: string) => void;
};

function Range({ language, label, value, min, max, step, change }: {
  language: string; label: string; value: number; min: number; max: number; step: number; change: (n: number) => void;
}) {
  const percent = number(value, language, { style: 'percent' });
  return <label class="salt-range">
    <span>{label}</span><span aria-hidden="true" class="salt-value">{percent}</span>
    <input type="range" aria-label={label} aria-valuetext={percent}
      min={min} max={max} step={step} value={value}
      onInput={e => change(e.currentTarget.valueAsNumber)} />
  </label>;
}

export function SettingsPanel({ settings, change, changeLanguage, saveError }: Props) {
  const ui = uiStrings(settings.language);
  const bindingLabels = new Map(Object.entries(ui.keyList).map(([action, entry]) => [action, entry.label]));
  const schema = settingsSchema.shape;
  const keys = settings.keyBindings;
  return <>
    <LanguageControl language={settings.language} change={changeLanguage} />
    <div class="salt-preferences">
      <fieldset><legend>{ui.sound}</legend>
        <div class="salt-volume-grid">{schema.volumes.keyof().options.map(key => {
          const range = schema.volumes.shape[key];
          return <Range language={settings.language} key={key} label={ui.volumes[key]} value={settings.volumes[key]}
            min={range.minValue ?? 0} max={range.maxValue ?? 1} step={0.01}
            change={n => change({ ...settings, volumes: { ...settings.volumes, [key]: n } })} />;
        })}</div>
      </fieldset>
      <fieldset><legend>{ui.display}</legend>
        <Range language={settings.language} label={ui.textSize} value={settings.textSize} min={1} max={2} step={0.05}
          change={textSize => change({ ...settings, textSize })} />
        {settingsSchema.pick({ reducedMotion: true, flashLimit: true, cameraShake: true }).keyof().options.map(key =>
          <label class="salt-check" key={key}>
            <input type="checkbox" checked={settings[key]} onChange={e => change({ ...settings, [key]: e.currentTarget.checked })} />
            {ui[key]}
          </label>)}
        <label class="salt-select">{ui.qualityTierOverride}
          <select aria-describedby="salt-quality-note" value={settings.qualityTierOverride ?? ''} onChange={e => change({
            ...settings, qualityTierOverride: schema.qualityTierOverride.parse(e.currentTarget.value || null),
          })}>
            <option value="">{ui.auto}</option>
            {schema.qualityTierOverride.unwrap().options.map(tier => <option value={tier} key={tier}>{ui.tiers[tier]}</option>)}
          </select>
        </label>
        <p id="salt-quality-note">{ui.qualityNote}</p>
      </fieldset>
    </div>
    <section><h2>{ui.keys}</h2>
      <dl class="salt-keys">
        {Object.entries(ui.keyList).map(([action, { label, keys }]) =>
          <div key={action}><dt>{label}</dt><dd><kbd>{keys}</kbd></dd></div>)}
        {Object.entries(keys).map(([action, key]) =>
          <div key={'binding-' + action}><dt>{bindingLabels.get(action) ?? ui.customAction}</dt><dd><kbd>{key}</kbd></dd></div>)}
      </dl>
    </section>
    {saveError && <p role="alert">{ui.saveError}</p>}
  </>;
}
