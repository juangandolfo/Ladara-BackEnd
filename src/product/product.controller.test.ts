import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {ProductController} from './product.controller';

function createResponse() {
    const response: any = {};
    const res: any = {
        status(code: number) {
            response.status = code;
            return res;
        },
        json(body: unknown) {
            response.body = body;
            return res;
        },
    };
    return {response, res};
}

function stubFilterProducts(controller: ProductController, result: any) {
    let received: {filters: any; userId: any} | undefined;
    (controller as any).productService.filterProducts = async (filters: any, userId: any) => {
        received = {filters, userId};
        return result;
    };
    return () => received;
}

const sampleResult = {
    products: [{id: 1, name: 'Widget', price: 10}],
    total: 1,
    count: 1,
    appliedFilters: {name: 'Widget'},
};

test('filterProductsQuery reads filters from req.query and returns products with meta', async () => {
    const controller = new ProductController();
    const getReceived = stubFilterProducts(controller, sampleResult);
    const {response, res} = createResponse();

    await controller.filterProductsQuery({query: {name: 'Widget'}} as any, res as any);

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, {
        success: true,
        message: 'Products filtered successfully',
        data: sampleResult.products,
        meta: {total: 1, count: 1, appliedFilters: sampleResult.appliedFilters},
    });
    assert.deepEqual(getReceived()!.filters, {name: 'Widget'});
});

test('filterProductsBody reads filters from req.body and returns products with meta', async () => {
    const controller = new ProductController();
    const getReceived = stubFilterProducts(controller, sampleResult);
    const {response, res} = createResponse();

    await controller.filterProductsBody({body: {name: 'Widget'}} as any, res as any);

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, {
        success: true,
        message: 'Products filtered successfully',
        data: sampleResult.products,
        meta: {total: 1, count: 1, appliedFilters: sampleResult.appliedFilters},
    });
    assert.deepEqual(getReceived()!.filters, {name: 'Widget'});
});

test('filterProductsQuery rejects minPrice greater than maxPrice without calling the service', async () => {
    const controller = new ProductController();
    const getReceived = stubFilterProducts(controller, sampleResult);
    const {response, res} = createResponse();

    await controller.filterProductsQuery({query: {minPrice: 50, maxPrice: 10}} as any, res as any);

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, {success: false, message: 'Minimum price cannot be greater than maximum price'});
    assert.equal(getReceived(), undefined);
});

test('filterProductsBody rejects minStock greater than maxStock without calling the service', async () => {
    const controller = new ProductController();
    const getReceived = stubFilterProducts(controller, sampleResult);
    const {response, res} = createResponse();

    await controller.filterProductsBody({body: {minStock: 50, maxStock: 10}} as any, res as any);

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, {success: false, message: 'Minimum stock cannot be greater than maximum stock'});
    assert.equal(getReceived(), undefined);
});

test('filterProductsQuery maps service errors to a 500 response', async () => {
    const controller = new ProductController();
    (controller as any).productService.filterProducts = async () => {
        throw new Error('boom');
    };
    const {response, res} = createResponse();

    await controller.filterProductsQuery({query: {}} as any, res as any);

    assert.equal(response.status, 500);
    assert.deepEqual(response.body, {success: false, message: 'Error filtering products', error: 'boom'});
});

test('filterProductsQuery resolves the userId from the authenticated req.entity', async () => {
    const controller = new ProductController();
    const getReceived = stubFilterProducts(controller, sampleResult);
    const {res} = createResponse();

    await controller.filterProductsQuery({query: {}, entity: {id: 'user-42'}} as any, res as any);

    assert.equal(getReceived()!.userId, 'user-42');
});

test('filterProductsBody resolves to an undefined userId for unauthenticated requests', async () => {
    const controller = new ProductController();
    const getReceived = stubFilterProducts(controller, sampleResult);
    const {res} = createResponse();

    await controller.filterProductsBody({body: {}} as any, res as any);

    assert.equal(getReceived()!.userId, undefined);
});

test('getProductById returns 400 for a non-numeric id and 404 when missing', async () => {
    const controller = new ProductController();
    (controller as any).productService.getProductById = async () => null;

    const invalid = createResponse();
    await controller.getProductById({params: {id: 'abc'}} as any, invalid.res as any);
    assert.equal(invalid.response.status, 400);

    const missing = createResponse();
    await controller.getProductById({params: {id: '1'}} as any, missing.res as any);
    assert.equal(missing.response.status, 404);
});

test('createProduct returns 201 with the created product', async () => {
    const controller = new ProductController();
    const createdProduct = {id: 5, name: 'New'};
    let received: any;
    (controller as any).productService.createProduct = async (data: any) => {
        received = data;
        return createdProduct;
    };

    const {response, res} = createResponse();
    await controller.createProduct({body: {name: 'New'}, entity: {id: 'user-1', isAdmin: true, name: 'Admin'}} as any, res as any);

    assert.equal(response.status, 201);
    assert.deepEqual(response.body, {success: true, message: 'Product created successfully', data: createdProduct});
    assert.equal(received.image, null);
});

test('createProduct stores an uploaded JPEG and returns its generated public URL', async () => {
    const controller = new ProductController();
    let received: any;
    (controller as any).productService.createProduct = async (data: any) => {
        received = data;
        return {id: 6, ...data};
    };
    const {response, res} = createResponse();

    await controller.createProduct({
        body: {name: 'Photo', price: '12.50', stock: '2', category: 'Decor'},
        file: {
            buffer: Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0x00, 0x00, 0xff, 0xd9]),
            mimetype: 'image/jpeg',
            originalname: '../unsafe.jpg',
        },
        entity: {id: 'user-1', isAdmin: true, name: 'Admin'},
    } as any, res as any);

    const storedPath = typeof received?.image === 'string'
        ? join(process.cwd(), 'uploads', 'products', received.image.split('/').pop())
        : undefined;
    try {
        assert.equal(response.status, 201);
        const imageUrl = response.body.data.image;
        assert.match(imageUrl, /^\/uploads\/products\/[a-f0-9-]+\.jpg$/);
        assert.equal(received.image, imageUrl);
        assert.ok(storedPath);
        assert.equal(existsSync(storedPath), true);
    } finally {
        if (storedPath && existsSync(storedPath)) unlinkSync(storedPath);
    }
});

test('createProduct rejects unsupported image content without creating the product', async () => {
    const controller = new ProductController();
    let called = false;
    (controller as any).productService.createProduct = async () => {
        called = true;
        return {};
    };
    const {response, res} = createResponse();

    await controller.createProduct({
        body: {name: 'Photo', price: '12.50', stock: '2', category: 'Decor'},
        file: {buffer: Buffer.from('not an image'), mimetype: 'image/jpeg', originalname: 'photo.jpg'},
    } as any, res as any);

    assert.equal(response.status, 400);
    assert.equal(called, false);
});

test('createProduct removes its uploaded image when product persistence fails', async () => {
    const controller = new ProductController();
    let received: any;
    (controller as any).productService.createProduct = async (data: any) => {
        received = data;
        throw new Error('database unavailable');
    };
    const {response, res} = createResponse();

    await controller.createProduct({
        body: {name: 'Photo', price: '12.50', stock: '2', category: 'Decor'},
        file: {
            buffer: Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0x00, 0x00, 0xff, 0xd9]),
            mimetype: 'image/jpeg',
            originalname: 'photo.jpg',
        },
    } as any, res as any);

    assert.equal(response.status, 500);
    assert.match(received.image, /^\/uploads\/products\/[a-f0-9-]+\.jpg$/);
    const storedPath = join(process.cwd(), 'uploads', 'products', received.image.split('/').pop());
    assert.equal(existsSync(storedPath), false);
});

test('deleteProduct returns success message without a data field', async () => {
    const controller = new ProductController();
    (controller as any).productService.deleteProduct = async () => true;

    const {response, res} = createResponse();
    await controller.deleteProduct({params: {id: '1'}} as any, res as any);

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, {success: true, message: 'Product soft deleted successfully'});
});
