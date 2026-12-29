import { url } from './url';

export const DEFAULT_BLOG_COVER_IMAGE = '/images/blogheadergraphic-3x.jpg';

export function getBlogSlug(id: string) {
	return id.split('/').pop() ?? id;
}

export function getBlogPath(id: string) {
	return url(`/blog/${getBlogSlug(id)}/`);
}
