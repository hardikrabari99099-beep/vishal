/**
 * Renders formatted KPI/stat values immediately with tabular numerals
 * (no reload flash or count-from-zero delay).
 */
export default function AnimatedCounter({ value, className = "" }) {
  return <span className={`tabular-nums ${className}`.trim()}>{String(value ?? "")}</span>;
}
