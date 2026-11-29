const text = {
  computed: "Computed · validated",
  ai: "AI explanation",
  data: "Database",
} as const;

export default function Label({ kind, children }: { kind: keyof typeof text; children?: React.ReactNode }) {
  return <span className={`label label-${kind}`}>{children ?? text[kind]}</span>;
}
