import { toast } from "sonner";

const APPLE_PHOTOS_POSTER_NAME_PATTERN =
	/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}_\d+_\d+_[A-Za-z]\.jpe?g$/i;

export function isLikelyApplePhotosVideoPosterFile({
	file,
}: {
	file: File;
}): boolean {
	if (!file.type.startsWith("image/")) {
		return false;
	}

	return APPLE_PHOTOS_POSTER_NAME_PATTERN.test(file.name);
}

type ApplePhotosExportedFile = {
	name: string;
	type: string;
	size: number;
	lastModified: number;
	downloadUrl: string;
};

type ApplePhotosExportSelectionResponse = {
	files: ApplePhotosExportedFile[];
};

export async function resolveApplePhotosOriginalFiles({
	files,
}: {
	files: File[];
}): Promise<File[]> {
	if (files.length === 0) {
		return files;
	}

	if (!files.every((file) => isLikelyApplePhotosVideoPosterFile({ file }))) {
		return files;
	}

	try {
		const response = await fetch("/api/photos/import-selection", {
			method: "POST",
		});

		if (!response.ok) {
			const payload = (await response.json().catch(() => null)) as
				| { error?: string }
				| null;
			throw new Error(
				payload?.error ?? "Could not export the selected originals from Photos.",
			);
		}

		const payload =
			(await response.json()) as ApplePhotosExportSelectionResponse;

		if (!payload.files || payload.files.length === 0) {
			throw new Error("Photos did not return any exported files.");
		}

		const resolvedFiles = await Promise.all(
			payload.files.map(async (exportedFile) => {
				const fileResponse = await fetch(exportedFile.downloadUrl);
				if (!fileResponse.ok) {
					throw new Error(`Failed to download ${exportedFile.name}.`);
				}

				const blob = await fileResponse.blob();
				return new File([blob], exportedFile.name, {
					type: exportedFile.type,
					lastModified: exportedFile.lastModified,
				});
			}),
		);

		toast.success("Imported original files from Photos.");
		return resolvedFiles;
	} catch (error) {
		const description =
			error instanceof Error
				? error.message
				: "Could not retrieve the original media from Photos.";
		toast.warning("Photos only shared a poster image.", {
			description,
		});
		return files;
	}
}
