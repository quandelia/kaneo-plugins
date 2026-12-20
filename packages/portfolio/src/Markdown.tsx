import ReactMarkdown from "react-markdown";

export function Markdown({ text }: { text: string }) {
  // Keep the default URL sanitizer. Embedded images would load external resources.
  return (
    <div className="kp-markdown">
      <ReactMarkdown skipHtml disallowedElements={["img"]}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
