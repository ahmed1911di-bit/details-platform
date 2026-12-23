import Link from "next/link";
import { Lock } from "@/components/ui";
export default function NotFound() { return <Lock icon="search" title="ما لقينا هذه الصفحة"><p className="mut">ممكن الرابط قديم أو انحذف المحتوى.</p><Link className="btn pri" href="/">الرئيسية</Link></Lock>; }
