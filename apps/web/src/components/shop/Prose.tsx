/** Page text as the owner types it: empty lines between paragraphs, "## " for a heading, "- " for a list. */
export default function Prose({ text }: { text: string }) {
  return (
    <div className="s-prose">
      {text
        .replace(/\r/g, "")
        .split(/\n{2,}/)
        .filter((x) => x.trim())
        .map((b, i) => {
          const lines = b.trim().split("\n");
          if (lines[0]!.startsWith("## "))
            return (
              <div key={i}>
                <h2>{lines[0]!.slice(3)}</h2>
                {lines.length > 1 && <p className="pre">{lines.slice(1).join("\n")}</p>}
              </div>
            );
          if (lines.every((l) => l.startsWith("- ")))
            return (
              <ul key={i}>
                {lines.map((l) => (
                  <li key={l}>{l.slice(2)}</li>
                ))}
              </ul>
            );
          return (
            <p key={i} className="pre">
              {b.trim()}
            </p>
          );
        })}
    </div>
  );
}
