/** الصفحة وهي تتجهز: نفس شكل الصفحة (الشريط الملون فوق، وتحته بطاقات). ما تطلع إلا إذا طوّلت، عشان ما ترمش */
export default function PageSk() {
  return (
    <div className="skp" role="status" aria-label="جاري التحميل">
      <section className="ptop">
        <div className="wrap">
          <div className="pt-t" style={{ flex: 1 }}>
            <div className="sk" style={{ height: 40, width: 150 }} />
            <div className="sk" style={{ height: 18, width: "min(420px,85%)", marginTop: 14 }} />
          </div>
        </div>
      </section>
      <section className="band">
        <div className="wrap stackg">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="sk" style={{ height: 78, borderRadius: 18 }} />
          ))}
        </div>
      </section>
    </div>
  );
}
