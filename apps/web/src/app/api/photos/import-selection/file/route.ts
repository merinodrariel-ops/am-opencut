import { NextRequest } from "next/server";
import { readFile, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { tmpdir } from "node:os";

export const runtime = "nodejs";

const EXPORT_ROOT = join(tmpdir(), "opencut-photos-imports");

const MIME_TYPES_BY_EXTENSION: Record<string, string> = {
	".aac": "audio/aac",
	".aif": "audio/aiff",
	".aiff": "audio/aiff",
	".gif": "image/gif",
	".heic": "image/heic",
	".jpeg": "image/jpeg",
	".jpg": "image/jpeg",
	".m4a": "audio/mp4",
	".m4v": "video/x-m4v",
	".mov": "video/quicktime",
	".mp3": "audio/mpeg",
	".mp4": "video/mp4",
	".png": "image/png",
	".wav": "audio/wav",
	".webm": "video/webm",
};

function getMimeTypeForPath({ fileName }: { fileName: string }): string {
	return (
		MIME_TYPES_BY_EXTENSION[extname(fileName).toLowerCase()] ??
		"application/octet-stream"
	);
}

export async function GET(request: NextRequest) {
	const session = request.nextUrl.searchParams.get("session");
	const name = request.nextUrl.searchParams.get("name");

	if (!session || !name) {
		return new Response("Missing session or file name.", { status: 400 });
	}

	const safeSession = basename(session);
	const safeName = basename(name);
	const absolutePath = join(EXPORT_ROOT, safeSession, safeName);

	try {
		const fileStats = await stat(absolutePath);
		if (!fileStats.isFile()) {
			return new Response("File not found.", { status: 404 });
		}

		const fileBuffer = await readFile(absolutePath);
		return new Response(fileBuffer, {
			status: 200,
			headers: {
				"Content-Length": String(fileStats.size),
				"Content-Type": getMimeTypeForPath({ fileName: safeName }),
				"Content-Disposition": `inline; filename="${safeName}"`,
			},
		});
	} catch {
		return new Response("File not found.", { status: 404 });
	}
}
