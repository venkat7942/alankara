/** Facts for search engines. `<` is written as a code so that no text of ours can end the script. */
export default function Data({ value }: { value: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(value).replace(/</g, "\\u003c") }}
    />
  );
}
