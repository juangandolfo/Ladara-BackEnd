import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import productRoutes from './product.routes';
import {MAX_PRODUCT_IMAGE_SIZE} from './product-image';
import {uploadProductImage} from './product-upload.middleware';

async function startUploadServer() {
    const app = express();
    app.use(express.json());
    app.post('/upload', uploadProductImage, (req, res) => {
        res.status(201).json({
            body: req.body,
            fileName: req.file?.originalname ?? null,
            fileSize: req.file?.size ?? null,
        });
    });
    const server = app.listen(0);
    await new Promise<void>(resolve => server.once('listening', resolve));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    return {server, url: `http://127.0.0.1:${address.port}/upload`};
}

test('multipart parsing preserves fields, accepts one file, and rejects oversized or extra files', async () => {
    const {server, url} = await startUploadServer();

    try {
        const form = new FormData();
        form.append('name', 'Widget');
        form.append('image', new Blob([Buffer.from([0xff, 0xd8, 0xff, 0xd9])]), '../widget.jpg');
        const accepted = await fetch(url, {method: 'POST', body: form});

        assert.equal(accepted.status, 201);
        assert.deepEqual(await accepted.json(), {
            body: {name: 'Widget'},
            fileName: 'widget.jpg',
            fileSize: 4,
        });

        const json = await fetch(url, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({name: 'JSON client'}),
        });
        assert.equal(json.status, 201);
        assert.deepEqual(await json.json(), {
            body: {name: 'JSON client'},
            fileName: null,
            fileSize: null,
        });

        const tooLarge = new FormData();
        tooLarge.append('image', new Blob([Buffer.alloc(MAX_PRODUCT_IMAGE_SIZE + 1)]), 'large.jpg');
        const oversized = await fetch(url, {method: 'POST', body: tooLarge});
        assert.equal(oversized.status, 413);

        const extraFile = new FormData();
        extraFile.append('image', new Blob([Buffer.from('one')]), 'one.jpg');
        extraFile.append('image', new Blob([Buffer.from('two')]), 'two.jpg');
        const rejected = await fetch(url, {method: 'POST', body: extraFile});
        assert.equal(rejected.status, 400);
    } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve, reject) => {
            server.close(err => err ? reject(err) : resolve());
        });
    }
});

test('product creation rejects unauthenticated multipart requests before parsing uploads', async () => {
    const app = express();
    app.use('/api/products', productRoutes);
    const server = app.listen(0);

    try {
        await new Promise<void>(resolve => server.once('listening', resolve));
        const address = server.address();
        assert.ok(address && typeof address !== 'string');

        const form = new FormData();
        form.append('name', 'Oversized');
        form.append(
            'image',
            new Blob([Buffer.alloc(MAX_PRODUCT_IMAGE_SIZE + 1)], {type: 'image/jpeg'}),
            'oversized.jpg',
        );
        const response = await fetch(`http://127.0.0.1:${address.port}/api/products`, {
            method: 'POST',
            body: form,
        });

        assert.equal(response.status, 403);
    } finally {
        server.closeAllConnections();
        await new Promise<void>((resolve, reject) => {
            server.close(err => err ? reject(err) : resolve());
        });
    }
});
