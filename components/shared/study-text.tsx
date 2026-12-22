import { splitStudyText } from "@/lib/study-text";

/**
 * Long-form question text with code blocks set in <pre><code>. Plain text keeps the
 * original single <p>; everything is rendered as React text nodes (never as HTML).
 * `lang` is the language of the question, so a screen reader pronounces it right.
 */
export function StudyText({ text, className, lang }: { text: string | null | undefined; className: string; lang?: string }) {
  const segments = splitStudyText(text);
  if (!segments.some((segment) => segment.kind === "code")) return <p className={className} lang={lang}>{text}</p>;
  return (
    <div className={className} lang={lang} data-study-text="">
      {segments.map((segment, index) => segment.kind === "code"
        ? <pre key={index} className="study-code" data-lang={segment.lang} tabIndex={0}><code>{segment.code}</code></pre>
        : <p key={index}>{segment.text}</p>)}
    </div>
  );
}
