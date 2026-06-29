import { NextResponse } from "next/server";
import { mkdir, mkdtemp, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const EXPORT_ROOT = join(tmpdir(), "opencut-photos-imports");

export const runtime = "nodejs";

type ExportedFileRecord = {
	name: string;
	type: string;
	size: number;
	lastModified: number;
	downloadUrl: string;
};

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

function getMimeTypeForPath({ fileName }: { fileName: string }): string | null {
	return MIME_TYPES_BY_EXTENSION[extname(fileName).toLowerCase()] ?? null;
}

async function ensureExportRoot(): Promise<void> {
	await mkdir(EXPORT_ROOT, { recursive: true });
}

async function exportSelectedPhotosToDirectory({
	directoryPath,
}: {
	directoryPath: string;
}): Promise<void> {
	const scriptLines = [
		"on run argv",
		'  set exportPath to POSIX file (item 1 of argv)',
		'  tell application "Photos"',
		'    if not running then error "Photos is not open."',
		"    set selectedItems to selection",
		'    if (count of selectedItems) is 0 then error "No items selected in Photos."',
		"    export selectedItems to exportPath with using originals",
		"  end tell",
		"end run",
	];

	const args = scriptLines.flatMap((line) => ["-e", line]);
	args.push("--", directoryPath);

	await execFileAsync("osascript", args);
}

export async function POST() {
	try {
		await ensureExportRoot();
		const sessionDirectory = await mkdtemp(join(EXPORT_ROOT, "session-"));
		await exportSelectedPhotosToDirectory({
			directoryPath: sessionDirectory,
		});

		const fileNames = await readdir(sessionDirectory);
		const files: ExportedFileRecord[] = [];

		for (const fileName of fileNames) {
			const mimeType = getMimeTypeForPath({ fileName });
			if (!mimeType) {
				continue;
			}

			const absolutePath = join(sessionDirectory, fileName);
			const fileStats = await stat(absolutePath);
			if (!fileStats.isFile()) {
				continue;
			}

			files.push({
				name: fileName,
				type: mimeType,
				size: fileStats.size,
				lastModified: fileStats.mtimeMs,
				downloadUrl: `/api/photos/import-selection/file?session=${encodeURIComponent(
					basename(sessionDirectory),
				)}&name=${encodeURIComponent(fileName)}`,
			});
		}

		if (files.length === 0) {
			return NextResponse.json(
				{
					error:
						"Photos exported the selection, but no supported media files were found.",
				},
				{ status: 400 },
			);
		}

		return NextResponse.json({ files });
	} catch (error) {
		const message =
			error instanceof Error
				? error.message
				: "Could not export the selected items from Photos.";
		return NextResponse.json({ error: message }, { status: 400 });
	}
}
