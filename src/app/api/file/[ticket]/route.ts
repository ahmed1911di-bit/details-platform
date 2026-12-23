import { sendLocalFile } from "@/lib/media";
export async function GET(_: Request, { params }: { params: Promise<{ ticket: string }> }) {
  return sendLocalFile((await params).ticket);
}
