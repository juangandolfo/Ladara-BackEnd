import {NextFunction, Request, Response} from 'express';
import multer, {MulterError} from 'multer';
import {MAX_PRODUCT_IMAGE_SIZE} from './product-image';

const parseImage = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: MAX_PRODUCT_IMAGE_SIZE,
        files: 1,
        fields: 20,
        parts: 21,
        fieldSize: 64 * 1024,
    },
}).single('image');

export function uploadProductImage(req: Request, res: Response, next: NextFunction): void {
    parseImage(req, res, (err?: unknown) => {
        if (!err) {
            if (req.is('multipart/form-data') && req.body?.image !== undefined) {
                res.status(400).json({success: false, message: 'Image must be uploaded as a file'});
                return;
            }
            next();
            return;
        }

        if (err instanceof MulterError && err.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({success: false, message: 'Product image exceeds the 5 MB limit'});
            return;
        }

        res.status(400).json({success: false, message: 'Invalid product image upload'});
    });
}
