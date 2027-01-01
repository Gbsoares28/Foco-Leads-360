// Upload de mídia do editor (logo/capa/galeria/vídeos).
//
// Causa do "cliquei em alterar a capa e o app não respondeu": o arquivo ia
// em base64 dentro do JSON para /api/uploads passando pelo proxy da Vercel,
// que recusa payloads acima de ~4,5 MB (413) — foto grande de celular e
// qualquer vídeo de capa estouravam, e o erro aparecia longe do campo.
// Correção em camadas: imagem grande é reduzida no navegador antes de
// enviar; payload que ainda assim é grande vai direto ao backend
// (CORS liberado só para essa rota); tamanho é validado antes, com
// mensagem clara no próprio campo.

export const UPLOAD_MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const UPLOAD_MAX_VIDEO_BYTES = 30 * 1024 * 1024;
/** Acima disso o JSON base64 não cabe no proxy da Vercel (~4,5 MB). */
export const UPLOAD_PROXY_SAFE_BYTES = 3 * 1024 * 1024;
export const UPLOAD_ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4'];

export function uploadSizeError(mimeType: string, sizeBytes: number): string | null {
  if (!UPLOAD_ALLOWED_MIME.includes(mimeType)) {
    return 'Use imagens JPG, PNG, WebP ou vídeo MP4.';
  }
  if (mimeType === 'video/mp4' && sizeBytes > UPLOAD_MAX_VIDEO_BYTES) {
    return `Vídeo de ${(sizeBytes / 1024 / 1024).toFixed(1)} MB excede o limite de 30 MB. Exporte em qualidade menor (curto, até 15 s) e tente de novo.`;
  }
  if (mimeType !== 'video/mp4' && sizeBytes > UPLOAD_MAX_IMAGE_BYTES) {
    return `Imagem de ${(sizeBytes / 1024 / 1024).toFixed(1)} MB excede o limite de 8 MB.`;
  }
  return null;
}

/** Payload grande demais para o proxy: enviar direto ao backend. */
export function needsDirectUpload(payloadBytes: number): boolean {
  return payloadBytes > UPLOAD_PROXY_SAFE_BYTES;
}

export function backendUploadUrl(hostname: string): string | null {
  // Só no domínio público (proxy Vercel) faz sentido ir direto ao backend;
  // em dev/preview local a rota relativa já é o próprio servidor.
  if (hostname.endsWith('.vercel.app')) {
    return 'https://foco-leads-360.ai.studio/api/uploads';
  }
  return null;
}

/**
 * Reduz imagem grande no navegador (máx. 1920px, JPEG 0.85) para caber no
 * envio sem perder qualidade visível na capa/logo. Arquivo pequeno ou
 * vídeo volta intacto. Falha de decodificação devolve o original.
 */
export async function prepareImageForUpload(
  file: File
): Promise<{ blob: Blob; mimeType: string; filename: string; resized: boolean }> {
  const original = { blob: file as Blob, mimeType: file.type, filename: file.name, resized: false };
  if (!file.type.startsWith('image/') || file.size <= UPLOAD_PROXY_SAFE_BYTES) return original;
  try {
    const bitmap = await createImageBitmap(file);
    const maxSide = 1920;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return original;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.85)
    );
    if (!blob || blob.size >= file.size) return original;
    return {
      blob,
      mimeType: 'image/jpeg',
      filename: file.name.replace(/\.[^.]+$/, '') + '.jpg',
      resized: true,
    };
  } catch {
    return original;
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo. Tente escolher de novo.'));
    reader.readAsDataURL(blob);
  });
}
