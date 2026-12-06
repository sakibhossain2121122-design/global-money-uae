import {createHash} from 'node:crypto';
import {ApiError} from './security.ts';

export function validateUploadedDocument(
    value: unknown,
    mime: unknown
) {
    if (
        typeof value !== 'string' ||
        value.length > 6990508 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(value)
    ) {
        throw new ApiError(400, 'Invalid file encoding');
    }

    const bytes = Buffer.from(value, 'base64');

    if (
        bytes.length < 8 ||
        bytes.length > 5242880 ||
        bytes.toString('base64') !== value
    ) {
        throw new ApiError(400, 'Invalid file size');
    }

    const jpeg = bytes.subarray(0,3)
        .equals(Buffer.from([255,216,255]));

    const png = bytes.subarray(0,8)
        .equals(Buffer.from([
            137,80,78,71,13,10,26,10
        ]));

    const pdf = bytes.subarray(0,5)
        .toString() === '%PDF-';

    const valid =
        (mime === 'image/jpeg' && jpeg) ||
        (mime === 'image/png' && png) ||
        (mime === 'application/pdf' && pdf);

    if (!valid) {
        throw new ApiError(400, 'Unsupported document');
    }

    return {
        bytes,
        mime,
        sha256: createHash('sha256')
            .update(bytes)
            .digest('hex')
    };
}
