import { handle } from "@/middleware/handler";
export const runtime = "nodejs";
export const maxDuration = 60;
type Args = { params: Promise<{ path: string[] }> };
const run = async (request: Request, { params }: Args) => handle(request, (await params).path);
export { run as GET, run as POST, run as PUT, run as DELETE };
