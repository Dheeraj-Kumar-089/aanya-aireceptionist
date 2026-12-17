export type NamedMetric = { key: string; name: string };

export function deduplicateMetrics<T extends NamedMetric>(metrics: T[]): T[] {
  const unique = new Map<string, T>();
  for (const metric of metrics) {
    const nameKey = metric.name.trim().toLowerCase();
    const key = nameKey || metric.key.trim().toLowerCase();
    const current = unique.get(key);
    if (!current || (metric.name.trim()[0] === metric.name.trim()[0]?.toUpperCase() && current.name.trim()[0] !== current.name.trim()[0]?.toUpperCase())) {
      unique.set(key, metric);
    }
  }
  return Array.from(unique.values());
}

export function hasDuplicateMetricName<T extends NamedMetric>(metrics: T[], name: string): boolean {
  const normalized = name.trim().toLowerCase();
  return metrics.some((metric) => metric.name.trim().toLowerCase() === normalized);
}
