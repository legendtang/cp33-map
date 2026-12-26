/**
 * Safe Aliyun OSS image transform helpers for imagecdn3.allcpp.cn.
 * Prevents 2362x22991px (217MB GPU RGBA) ultra-tall posters from crashing mobile WebKit (Jetsam OOM)
 * while making 2x2 booth cover grids load ~10-40x faster on convention-hall cellular networks.
 */

function applyAllcppOssProcess(rawUrl: string, process: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    if (u.hostname !== 'imagecdn3.allcpp.cn') return trimmed;
    if (/\.gif$/i.test(u.pathname)) return trimmed;
    if (u.searchParams.has('x-oss-process') || u.searchParams.has('image_process')) return trimmed;
    u.searchParams.set('x-oss-process', process);
    return u.toString();
  } catch {
    return trimmed;
  }
}

/** Compact WebP thumbnail for 2x2 grids, booth lists, cart cards & thumbnail strips (<=420x960) */
export function optimizeCoverThumb(url: string): string {
  return applyAllcppOssProcess(url, 'image/resize,m_lfit,w_420,h_960,limit_1/quality,q_82/format,webp');
}

/** Medium-high WebP for the modal side preview pane (caps extreme 22,991px heights to <=4096px) */
export function optimizePreviewImage(url: string): string {
  return applyAllcppOssProcess(url, 'image/resize,m_lfit,w_1080,h_4096,limit_1/quality,q_85/format,webp');
}

/** Sharp full-width WebP for fullscreen Lightbox reading (1080px wide, crisp for long posters, safe for iOS RAM) */
export function optimizeLightboxImage(url: string): string {
  return applyAllcppOssProcess(url, 'image/resize,w_1080,limit_1/quality,q_86/format,webp');
}
