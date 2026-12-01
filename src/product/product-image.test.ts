import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
    detectProductImageFormat,
    PRODUCT_IMAGE_DIRECTORY,
    removeProductImage,
    storeProductImage,
} from './product-image';

function pngChunk(type: string, data: Buffer): Buffer {
    const header = Buffer.alloc(8);
    header.writeUInt32BE(data.length, 0);
    header.write(type, 4, 'ascii');
    return Buffer.concat([header, data, Buffer.alloc(4)]);
}

function samplePng(): Buffer {
    const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const header = Buffer.alloc(13);
    header.writeUInt32BE(1, 0);
    header.writeUInt32BE(1, 4);
    header[8] = 8;
    header[9] = 6;
    return Buffer.concat([
        signature,
        pngChunk('IHDR', header),
        pngChunk('IDAT', Buffer.from([0x01])),
        pngChunk('IEND', Buffer.alloc(0)),
    ]);
}

function sampleWebp(): Buffer {
    const chunk = Buffer.concat([Buffer.from('VP8 ', 'ascii'), Buffer.from([10, 0, 0, 0]), Buffer.alloc(10)]);
    const body = Buffer.concat([Buffer.from('WEBP', 'ascii'), chunk]);
    const header = Buffer.alloc(8);
    header.write('RIFF', 0, 'ascii');
    header.writeUInt32LE(body.length, 4);
    return Buffer.concat([header, body]);
}

test('detectProductImageFormat recognizes structurally valid supported image containers', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0x00, 0x00, 0xff, 0xd9]);
    assert.equal(detectProductImageFormat(jpeg), 'jpeg');
    assert.equal(detectProductImageFormat(samplePng()), 'png');
    assert.equal(detectProductImageFormat(sampleWebp()), 'webp');
});

test('detectProductImageFormat rejects malformed image headers and containers', () => {
    const malformedPng = samplePng().subarray(0, -12);
    const malformedWebp = sampleWebp().subarray(0, -1);
    assert.equal(detectProductImageFormat(Buffer.from('not an image')), null);
    assert.equal(detectProductImageFormat(Buffer.from([0xff, 0xd8, 0xff, 0xd9])), null);
    assert.equal(detectProductImageFormat(malformedPng), null);
    assert.equal(detectProductImageFormat(malformedWebp), null);
});

test('storeProductImage uses unique generated names confined to the products upload directory', async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0x00, 0x00, 0xff, 0xd9]);
    const first = await storeProductImage(jpeg, 'jpeg');
    const second = await storeProductImage(jpeg, 'jpeg');

    try {
        assert.notEqual(first.absolutePath, second.absolutePath);
        assert.match(first.publicUrl, /^\/uploads\/products\/[a-f0-9-]+\.jpg$/);
        assert.equal(path.dirname(first.absolutePath), PRODUCT_IMAGE_DIRECTORY);
        assert.equal(path.dirname(second.absolutePath), PRODUCT_IMAGE_DIRECTORY);
    } finally {
        await Promise.all([
            removeProductImage(first.absolutePath),
            removeProductImage(second.absolutePath),
        ]);
    }
});
