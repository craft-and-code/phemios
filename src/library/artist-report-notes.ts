import { remark } from "remark";
import type { RootContent, PhrasingContent } from "mdast";
function text(node: RootContent | PhrasingContent): string {
  if ("value" in node) return node.value;
  if (node.type === "image") return node.alt ?? "";
  if ("children" in node)
    return node.children
      .map((child) => text(child))
      .join(node.type === "listItem" || node.type === "blockquote" ? "\n" : "");
  return "";
}
/** Reuse the editor's CommonMark parser without executing links, HTML or embedded media.
 * Its browser entity decoder uses the DOM, so normalize here before sending inert blocks to the PDF worker.
 */
export function artistReportNotes(note: string): { heading: boolean; text: string }[] {
  return remark()
    .parse(note)
    .children.flatMap((node) =>
      node.type === "list"
        ? node.children.map((item, index) => ({
            heading: false,
            text: `${node.ordered ? `${(node.start ?? 1) + index}.` : "•"} ${text(item)}`,
          }))
        : [{ heading: node.type === "heading", text: text(node) }],
    );
}
