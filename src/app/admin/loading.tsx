export default function Loading() {
  return (
    <div className="stackg" role="status" aria-label="جاري التحميل">
      <div className="sk" style={{ height: 38, width: 220 }} />
      <div className="grid g4">
        {[1, 2, 3, 4].map((i) => (
          <div className="sk" key={i} style={{ height: 100 }} />
        ))}
      </div>
      <div className="sk" style={{ height: 320 }} />
    </div>
  );
}
