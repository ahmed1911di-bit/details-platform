import type { ReactNode } from "react";

/** رسمات بمربعات الشعار. # لون الصفحة، * اللون الثاني */
const ART = {
  check: [".......*", "......**", "#....**.", "##..**..", ".####...", "..##...."],
  bell: ["...#...", "..###..", ".#####.", ".#####.", ".#####.", "#######", "...*..."],
  chat: [".#######.", "#########", "##*#*#*##", "#########", ".#######.", "..##.....", ".#......."],
  code: ["..#...#..", ".#.....#.", "#..***..#", "#..***..#", ".#.....#.", "..#...#.."],
  play: ["##....", "####..", "####*.", "####**", "####*.", "####..", "##...."],
  doc: ["#####..", "#...##.", "#.*..#.", "#....#.", "#.**.#.", "#....#.", "######."],
  redo: ["..####.", ".#....#", "#......", "#...***", "#....**", ".#..#.*", "..##..."],
  pen: [".....**", "....***", "...##..", "..##...", ".##....", "##.....", "#......"],
  user: ["..###..", "..###..", "..###..", ".......", ".#####.", "#######", "#######"],
} as const;
export type Art = keyof typeof ART;
export const PixArt = ({ art }: { art: Art }) => {
  const g = ART[art],
    w = Math.max(...g.map((r) => r.length));
  return (
    <svg className="art pxa" viewBox={`0 0 ${w * 12 - 2} ${g.length * 12 - 2}`} aria-hidden="true">
      {g.flatMap((r, y) =>
        [...r].map(
          (c, x) =>
            c !== "." && (
              <rect
                key={`${x}-${y}`}
                x={x * 12}
                y={y * 12}
                width="10"
                height="10"
                rx="2.5"
                className={c === "*" ? "hot" : ""}
                style={{ "--i": Math.round((x + y) * 0.8) } as React.CSSProperties}
              />
            ),
        ),
      )}
    </svg>
  );
};
/** مربعات ملونة تتحرك بهدوء في خلفية أول الصفحة */
export const Pixels = () => (
  <span className="pxs" aria-hidden="true">
    {Array.from({ length: 6 }, (_, i) => (
      <i key={i} />
    ))}
  </span>
);

/** بداية كل صفحة. */
export const PageTop = ({
  art,
  title,
  sub,
  children,
  right,
}: {
  art: Art;
  title: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
  right?: ReactNode;
}) => (
  <section className="ptop">
    <div className="wrap">
      <div className="pt-t">
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
        {children}
      </div>
      {right ?? <PixArt art={art} />}
    </div>
  </section>
);
