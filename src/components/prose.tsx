import { CodeBlock } from "./code";
import { Bd } from "./ui";

/** سطر فيه `كود` أو **كلام غامق** */
export const Inline = ({ children }: { children: string }) => <>{children.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/).map((p, i) => (i % 2 ? (p[0] === "`" ? <code key={i} className="ic" dir="ltr">{p.slice(1, -1)}</code> : <b key={i}><Bd>{p.slice(2, -2)}</Bd></b>) : <Bd key={i}>{p}</Bd>))}</>;
/** محتوى نصي يكتبه المدرس: ## عنوان، - قائمة، ``` كود، والباقي فقرات بأسطرها */
export function Prose({ children }: { children: string }) {
  const out: React.ReactNode[] = [];
  children.split(/^```[^\n]*\n([\s\S]*?)\n?```[ \t]*$/m).forEach((part, k) => {
    if (k % 2) { out.push(<CodeBlock key={k} code={part} />); return; }
    let list: string[] = [], para: string[] = [];
    const end = () => {
      if (list.length) out.push(<ul key={out.length + "u" + k}>{list.map((x, i) => <li key={i}><Inline>{x}</Inline></li>)}</ul>);
      if (para.length) out.push(<p key={out.length + "p" + k}>{para.map((x, i) => <span key={i}>{i > 0 && <br />}<Inline>{x}</Inline></span>)}</p>);
      list = []; para = [];
    };
    for (const raw of part.split("\n")) {
      const l = raw.trimEnd(), h = /^\s*##\s*(.+)$/.exec(l), li = /^\s*[-•]\s+(.+)$/.exec(l);
      if (!l.trim()) end();
      else if (h) { end(); out.push(<h3 key={out.length + "h" + k}><Inline>{h[1]}</Inline></h3>); }
      else if (li) { if (para.length) end(); list.push(li[1]); }
      else { if (list.length) end(); para.push(l); }
    }
    end();
  });
  return <div className="prs">{out}</div>;
}
