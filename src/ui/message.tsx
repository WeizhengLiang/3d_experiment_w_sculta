// Keep names, numbers and evidence references together when CJK text wraps.
export function Message({ pattern, values }: { pattern: string; values: Record<string, string> }) {
  return <>{pattern.split(/(\{\w+\})/g).map((part, i) => part.startsWith('{')
    ? <span class="salt-token" key={i}>{values[part.slice(1, -1)]}</span> : part)}</>;
}
