import { Monitor, Moon, Sun } from "lucide-react";

const themes = [
  ["system", "跟随系统", Monitor],
  ["light", "浅色", Sun],
  ["dark", "深色", Moon],
] as const;
export type Theme = (typeof themes)[number][0];

export function ThemeSelector({
  value,
  change,
}: {
  value: Theme;
  change: (value: Theme) => void;
}) {
  return (
    <div className="theme-selector" role="group" aria-label="主题">
      {themes.map(([theme, label, Icon]) => (
        <button
          key={theme}
          aria-pressed={value === theme}
          onClick={() => change(theme)}
        >
          <Icon />
          {label}
        </button>
      ))}
    </div>
  );
}
