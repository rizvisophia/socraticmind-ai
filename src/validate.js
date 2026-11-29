import { AppError } from './errors.js';
export const MAX_IMAGE_BYTES = 512 * 1024;
export const LEVELS = ['Auto', 'Middle school', 'High school', 'University', 'Adult learner'];
export function object(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AppError(400, 'invalid_input', 'Expected a JSON object.');
  }
  return value;
}
export function text(value, name, maximum, optional = false) {
  if (optional && (value === undefined || value === '')) return '';
  if (typeof value !== 'string' || !value.trim() || value.length > maximum) {
    throw new AppError(400, 'invalid_input', `${name} must contain 1–${maximum} characters.`);
  }
  return value.trim();
}
export function context(body) {
  object(body);
  const course = text(body.course, 'Course', 160, true);
  const level = body.level || 'Auto';
  if (!LEVELS.includes(level)) throw new AppError(400, 'invalid_input', 'Choose a supported learner level.');
  return { course, level };
}
export function image(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new AppError(400, 'invalid_image', 'Invalid image attachment.');
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || match[2].length % 4 !== 0) {
    throw new AppError(400, 'invalid_image', 'Attach a PNG, JPEG, or WebP image.');
  }
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > MAX_IMAGE_BYTES) throw new AppError(413, 'image_too_large', 'Images must be 512 KB or smaller.');
  const png = bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const jpeg = bytes.length > 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const webp = bytes.length > 12 && bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP';
  if (!({ png, jpeg, webp })[match[1]]) throw new AppError(400, 'invalid_image', 'Image contents do not match the declared type.');
  return value;
}
export function turn(body) {
  object(body);
  return { message: text(body.message, 'Message', 4000), image: image(body.image) };
}
