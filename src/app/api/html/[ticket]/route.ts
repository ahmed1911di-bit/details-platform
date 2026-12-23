import { sendHtml } from "@/lib/media";
export async function GET(_: Request, { params }: { params: Promise<{ ticket: string }> }) {
  return sendHtml((await params).ticket);
}
