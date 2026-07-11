import type { Result } from "../types";

export const MAX_IMAGE_SOURCE_BYTES = 5 * 1024 * 1024;
export const MAX_ENCODED_IMAGE_BYTES = 180 * 1024;

const ACCEPTED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const COMPRESSION_ERROR_MESSAGE = "이미지를 180KB 이하로 줄이지 못했습니다. 다른 이미지를 선택해 주세요.";
const RASTER_DATA_URL_PATTERN = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

type LoadedImage = {
  source: CanvasImageSource;
  width: number;
  height: number;
};

type ImageCanvas = {
  drawImage: (source: CanvasImageSource, width: number, height: number) => void;
  toDataUrl: (mimeType: "image/webp" | "image/jpeg", quality: number) => string;
};

type CompressionOptions = {
  maxWidth?: number;
  maxHeight?: number;
  maxEncodedBytes?: number;
  loadImage?: (file: File) => Promise<LoadedImage>;
  createCanvas?: (width: number, height: number) => ImageCanvas;
};

export function validateImageFile(file: File): Result<File> {
  if (!ACCEPTED_IMAGE_TYPES.has(file.type.toLowerCase())) {
    return { ok: false, message: "JPEG, PNG, WebP 이미지만 사용할 수 있습니다." };
  }

  if (file.size > MAX_IMAGE_SOURCE_BYTES) {
    return { ok: false, message: "이미지 파일은 5MB 이하만 사용할 수 있습니다." };
  }

  return { ok: true, value: file };
}

export function isValidImageSource(value: string): boolean {
  const imageSource = value.trim();
  if (!imageSource) {
    return true;
  }

  try {
    const url = new URL(imageSource);
    if (url.protocol === "http:" || url.protocol === "https:") {
      return true;
    }
  } catch {
    // Data URLs are validated below.
  }

  if (!RASTER_DATA_URL_PATTERN.test(imageSource)) {
    return false;
  }

  return encodedDataUrlBytes(imageSource) <= MAX_ENCODED_IMAGE_BYTES;
}

export async function compressImageFile(file: File, options: CompressionOptions = {}): Promise<Result<string>> {
  const validation = validateImageFile(file);
  if (!validation.ok) {
    return validation;
  }

  const maxWidth = options.maxWidth ?? 1280;
  const maxHeight = options.maxHeight ?? 720;
  const maxEncodedBytes = options.maxEncodedBytes ?? MAX_ENCODED_IMAGE_BYTES;

  try {
    const image = await (options.loadImage ?? loadBrowserImage)(file);
    const initialDimensions = constrainDimensions(image.width, image.height, maxWidth, maxHeight);
    let width = initialDimensions.width;
    let height = initialDimensions.height;

    while (width >= 1 && height >= 1) {
      const canvas = (options.createCanvas ?? createBrowserCanvas)(width, height);
      canvas.drawImage(image.source, width, height);

      for (let quality = 0.82; quality >= 0.18; quality = Number((quality - 0.08).toFixed(2))) {
        const dataUrl = encodeRasterImage(canvas, quality);
        if (encodedDataUrlBytes(dataUrl) <= maxEncodedBytes) {
          return { ok: true, value: dataUrl };
        }
      }

      const nextWidth = Math.max(1, Math.floor(width * 0.85));
      const nextHeight = Math.max(1, Math.floor(height * 0.85));
      if (nextWidth === width && nextHeight === height) {
        break;
      }

      width = nextWidth;
      height = nextHeight;
    }
  } catch {
    return { ok: false, message: "이미지를 처리하지 못했습니다. 다른 파일을 선택해 주세요." };
  }

  return { ok: false, message: COMPRESSION_ERROR_MESSAGE };
}

function constrainDimensions(width: number, height: number, maxWidth: number, maxHeight: number) {
  const scale = Math.min(1, maxWidth / width, maxHeight / height);

  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  };
}

function encodeRasterImage(canvas: ImageCanvas, quality: number): string {
  const webpDataUrl = canvas.toDataUrl("image/webp", quality);
  return webpDataUrl.startsWith("data:image/webp;") ? webpDataUrl : canvas.toDataUrl("image/jpeg", quality);
}

function encodedDataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.split(",", 2)[1] ?? "";
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function loadBrowserImage(file: File): Promise<LoadedImage> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ source: image, width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Unable to decode image"));
    };
    image.src = objectUrl;
  });
}

function createBrowserCanvas(width: number, height: number): ImageCanvas {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Canvas rendering is unavailable");
  }

  canvas.width = width;
  canvas.height = height;

  return {
    drawImage: (source, targetWidth, targetHeight) => context.drawImage(source, 0, 0, targetWidth, targetHeight),
    toDataUrl: (mimeType, quality) => canvas.toDataURL(mimeType, quality)
  };
}
