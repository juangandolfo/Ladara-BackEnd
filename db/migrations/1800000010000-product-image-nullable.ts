import {MigrationInterface, QueryRunner, TableColumn} from 'typeorm';

export class ProductImageNullable1800000010000 implements MigrationInterface {
    name = 'ProductImageNullable1800000010000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        if (await queryRunner.hasColumn('product', 'image')) {
            const table = await queryRunner.getTable('product');
            const imageColumn = table?.findColumnByName('image');
            if (imageColumn && !imageColumn.isNullable) {
                await queryRunner.changeColumn('product', 'image', new TableColumn({
                    name: 'image',
                    type: 'varchar',
                    length: '255',
                    isNullable: true,
                }));
            }
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        if (await queryRunner.hasColumn('product', 'image')) {
            await queryRunner.query("UPDATE `product` SET `image` = '' WHERE `image` IS NULL");
            const table = await queryRunner.getTable('product');
            const imageColumn = table?.findColumnByName('image');
            if (imageColumn?.isNullable) {
                await queryRunner.changeColumn('product', 'image', new TableColumn({
                    name: 'image',
                    type: 'varchar',
                    length: '255',
                    isNullable: false,
                }));
            }
        }
    }
}
