import {open, mkdir, unlink} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

export const MAX_PRODUCT_IMAGE_SIZE = 5 * 1024 * 1024;
export const PRODUCT_IMAGE_DIRECTORY = path.resolve(process.cwd(), 'uploads/products');
export const PRODUCT_IMAGE_PUBLIC_PREFIX = '/uploads/products';

export type ProductImageFormat = 'jpeg' | 'png' | 'webp';

const extensions: Record<ProductImageFormat, string> = {
    jpeg: 'jpg',
    png: 'png',
    webp: 'webp',
};

export function detectProductImageFormat(buffer: Buffer): ProductImageFormat | null {
    if (buffer.length >= 10 &&
        buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff &&
        buffer.indexOf(Buffer.from([0xff, 0xda]), 2) !== -1 &&
        buffer[buffer.length - 2] === 0xff && buffer[buffer.length - 1] === 0xd9) {
        return 'jpeg';
    }

    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (buffer.length >= 45 && buffer.subarray(0, 8).equals(pngSignature)) {
        let offset = 8;
        let firstChunk = true;
        let hasImageData = false;

        while (offset + 12 <= buffer.length) {
            const chunkLength = buffer.readUInt32BE(offset);
            const chunkType = buffer.toString('ascii', offset + 4, offset + 8);
            const nextChunk = offset + 12 + chunkLength;
            if (nextChunk > buffer.length) return null;

            if (firstChunk) {
                if (chunkType !== 'IHDR' || chunkLength !== 13) return null;
                if (buffer.readUInt32BE(offset + 8) === 0 || buffer.readUInt32BE(offset + 12) === 0) return null;
                if (buffer[offset + 18] !== 0 || buffer[offset + 19] !== 0 || buffer[offset + 20] > 1) return null;
                firstChunk = false;
            } else if (chunkType === 'IHDR') {
                return null;
            }

            if (chunkType === 'IDAT' && chunkLength > 0) hasImageData = true;
            if (chunkType === 'IEND') {
                return chunkLength === 0 && hasImageData && nextChunk === buffer.length ? 'png' : null;
            }

            offset = nextChunk;
        }
    }

    if (buffer.length >= 16 &&
        buffer.toString('ascii', 0, 4) === 'RIFF' &&
        buffer.toString('ascii', 8, 12) === 'WEBP') {
        const riffSize = buffer.readUInt32LE(4);
        if (riffSize !== buffer.length - 8) return null;

        let offset = 12;
        let hasImageData = false;
        while (offset + 8 <= buffer.length) {
            const chunkType = buffer.toString('ascii', offset, offset + 4);
            const chunkLength = buffer.readUInt32LE(offset + 4);
            const nextChunk = offset + 8 + chunkLength + (chunkLength % 2);
            if (nextChunk > buffer.length) return null;
            if ((chunkType === 'VP8 ' || chunkType === 'VP8L') && chunkLength > 0) hasImageData = true;
            offset = nextChunk;
        }

        if (hasImageData && offset === buffer.length) return 'webp';
    }

    return null;
}

export async function storeProductImage(
    buffer: Buffer,
    format: ProductImageFormat,
): Promise<{publicUrl: string; absolutePath: string}> {
    await mkdir(PRODUCT_IMAGE_DIRECTORY, {recursive: true});

    for (let attempt = 0; attempt < 3; attempt++) {
        const filename = `${randomUUID()}.${extensions[format]}`;
        const absolutePath = path.join(PRODUCT_IMAGE_DIRECTORY, filename);
        let fileHandle;

        try {
            fileHandle = await open(absolutePath, 'wx', 0o644);
        } catch (err) {
            if ((err as NodeJS.ErrnoException).code === 'EEXIST') continue;
            throw err;
        }

        try {
            await fileHandle.writeFile(buffer);
            await fileHandle.close();
            return {
                publicUrl: `${PRODUCT_IMAGE_PUBLIC_PREFIX}/${filename}`,
                absolutePath,
            };
        } catch (err) {
            await fileHandle.close().catch(() => undefined);
            await unlink(absolutePath).catch(() => undefined);
            throw err;
        }
    }

    throw new Error('Unable to allocate a unique product image filename');
}

export async function removeProductImage(absolutePath: string): Promise<void> {
    await unlink(absolutePath).catch((err: NodeJS.ErrnoException) => {
        if (err.code !== 'ENOENT') throw err;
    });
}
