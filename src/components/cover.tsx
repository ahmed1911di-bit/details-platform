/** غلاف المادة: مربعات الشعار ترسم فكرة المادة. 0 حلقات متداخلة، 1 وراثة، 2 قائمة مرتبطة */
export const coverOf = (c: { slug: string; position: number }) => {
  const n = +(/(\d+)/.exec(c.slug)?.[1] ?? 0);
  return n >= 1 && n <= 3 ? n - 1 : c.position % 3;
};
const S = 20;
const N: [number, number, 0 | 1][][] = [
  [
    [8, 6, 0],
    [8, 30, 0],
    [32, 30, 0],
    [8, 54, 0],
    [32, 54, 0],
    [56, 54, 0],
    [8, 78, 0],
    [32, 78, 0],
    [56, 78, 0],
    [80, 78, 1],
  ],
  [
    [44, 8, 1],
    [8, 44, 0],
    [44, 44, 0],
    [80, 44, 0],
    [8, 80, 0],
    [80, 80, 0],
  ],
  [
    [4, 10, 0],
    [44, 10, 0],
    [84, 10, 0],
    [84, 46, 0],
    [44, 46, 0],
    [44, 82, 0],
    [84, 82, 1],
  ],
];
const L = [
  "",
  "M54 28V54M54 36H18V54M54 36H90V54M18 64V90M90 64V90",
  "M24 20H44M64 20H84M94 30V46M84 56H64M54 66V82M64 92H84",
];
export const CourseArt = ({ k }: { k: number }) => (
  <svg className="art" viewBox="0 0 108 108" aria-hidden="true">
    {L[k] && <path d={L[k]} />}
    {N[k].map(([x, y, hot], i) => (
      <rect
        key={i}
        x={x}
        y={y}
        width={S}
        height={S}
        rx="5"
        className={hot ? "hot" : ""}
        style={{ "--i": i } as React.CSSProperties}
      />
    ))}
  </svg>
);
export const CourseIcon = ({ c }: { c: { slug: string; position: number } }) => (
  <span className={`cicon cv${coverOf(c)}`}>
    <CourseArt k={coverOf(c)} />
  </span>
);
