import { CodeBlock } from "./code";
import { Bd } from "./ui";

/** سطر فيه `كود` أو **كلام غامق** */
export const Inline = ({ children }: { children: string }) => (
  <>
    {children.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/).map((p, i) =>
      i % 2 ? (
        p[0] === "`" ? (
          <code key={i} className="ic" dir="ltr">
            {p.slice(1, -1)}
          </code>
        ) : (
          <b key={i}>
            <Bd>{p.slice(2, -2)}</Bd>
          </b>
        )
      ) : (
        <Bd key={i}>{p}</Bd>
      ),
    )}
  </>
);
/** محتوى نصي يكتبه المدرس: ## عنوان، - قائمة، | جدول |، ``` كود، والباقي فقرات بأسطرها */
export function Prose({ children }: { children: string }) {
  const out: React.ReactNode[] = [];
  children.split(/^```[^\n]*\n([\s\S]*?)\n?```[ \t]*$/m).forEach((part, k) => {
    if (k % 2) {
      out.push(<CodeBlock key={k} code={part} />);
      return;
    }
    let list: string[] = [],
      para: string[] = [],
      tab: string[][] = [];
    const end = () => {
      if (tab.length) {
        const [h, ...r] = tab;
        out.push(
          <div className="tw" key={out.length + "t" + k}>
            <table>
              <thead>
                <tr>
                  {h.map((x, i) => (
                    <th key={i}>
                      <Inline>{x}</Inline>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {r.map((x, i) => (
                  <tr key={i}>
                    {h.map((_, j) => (
                      <td key={j}>
                        <Inline>{x[j] ?? ""}</Inline>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
      }
      if (list.length)
        out.push(
          <ul key={out.length + "u" + k}>
            {list.map((x, i) => (
              <li key={i}>
                <Inline>{x}</Inline>
              </li>
            ))}
          </ul>,
        );
      if (para.length)
        out.push(
          <p key={out.length + "p" + k}>
            {para.map((x, i) => (
              <span key={i}>
                {i > 0 && <br />}
                <Inline>{x}</Inline>
              </span>
            ))}
          </p>,
        );
      list = [];
      para = [];
      tab = [];
    };
    for (const raw of part.split("\n")) {
      const l = raw.trimEnd(),
        h = /^\s*##\s*(.+)$/.exec(l),
        li = /^\s*[-•]\s+(.+)$/.exec(l);
      const row = /^\s*\|(.+)\|\s*$/.exec(l);
      if (row) {
        if (list.length || para.length) end();
        if (!/^[\s|:-]+$/.test(row[1])) tab.push(row[1].split("|").map((x) => x.trim()));
        continue;
      }
      if (tab.length) end();
      if (!l.trim()) end();
      else if (h) {
        end();
        out.push(
          <h3 key={out.length + "h" + k}>
            <Inline>{h[1]}</Inline>
          </h3>,
        );
      } else if (li) {
        if (para.length) end();
        list.push(li[1]);
      } else {
        if (list.length) end();
        para.push(l);
      }
    }
    end();
  });
  return <div className="prs">{out}</div>;
}
