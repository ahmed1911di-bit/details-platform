export default function Loading() {
  return (
    <section className="band" role="status" aria-label="جاري التحميل">
      <div className="wrap stackg">
        <div className="sk" style={{ height: 38, width: "min(320px,70%)" }} />
        <div className="sk" style={{ height: 18, width: "min(520px,90%)" }} />
        <div className="grid g3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="sk" style={{ height: 180 }} />
          ))}
        </div>
        <div className="sk" style={{ height: 260 }} />
      </div>
    </section>
  );
}
