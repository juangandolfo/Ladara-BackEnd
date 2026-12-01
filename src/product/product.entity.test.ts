import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DataSource} from 'typeorm';
import {Product} from './product.entity';
import {Category} from './category.entity';

class TestDataSource extends DataSource {
    async validateMetadata(): Promise<void> {
        await this.buildMetadatas();
    }
}

test('product metadata supports a nullable image in MySQL', async () => {
    const dataSource = new TestDataSource({
        type: 'mysql',
        database: 'test',
        entities: [Product, Category],
    });

    await dataSource.validateMetadata();
    const image = dataSource.getMetadata(Product).findColumnWithPropertyName('image');
    assert.equal(image?.type, 'varchar');
    assert.equal(image?.isNullable, true);
});
