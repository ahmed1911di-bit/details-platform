import { streamFile } from "@/lib/media";
export async function GET(_: Request, { params }: { params: Promise<{ ticket: string; path: string[] }> }) {
  const { ticket, path } = await params;
  return streamFile(ticket, path);
}
