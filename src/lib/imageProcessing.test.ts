import { describe, expect, it, vi } from "vitest";
import { MAX_IMAGE_SOURCE_BYTES, compressImageFile, validateImageFile } from "./imageProcessing";

describe("validateImageFile", () => {
  it.each([
    ["image/jpeg", "photo.jpg"],
    ["image/png", "photo.png"],
    ["image/webp", "photo.webp"]
  ])("accepts %s files", (type, name) => {
    const result = validateImageFile(new File(["image"], name, { type }));

    expect(result.ok).toBe(true);
  });

  it.each([
    ["image/svg+xml", "image.svg"],
    ["image/gif", "image.gif"]
  ])("rejects unsupported %s files", (type, name) => {
    expect(validateImageFile(new File(["image"], name, { type }))).toEqual({
      ok: false,
      message: "JPEG, PNG, WebP 이미지만 사용할 수 있습니다."
    });
  });

  it("rejects files larger than 5MB", () => {
    const result = validateImageFile(
      new File([new Uint8Array(MAX_IMAGE_SOURCE_BYTES + 1)], "large.jpg", { type: "image/jpeg" })
    );

    expect(result).toEqual({ ok: false, message: "이미지 파일은 5MB 이하만 사용할 수 있습니다." });
  });
});

describe("compressImageFile", () => {
  it("retries with lower quality until the encoded image fits the limit", async () => {
    const drawImage = vi.fn();
    const toDataUrl = vi
      .fn()
      .mockReturnValueOnce("data:image/webp;base64,QUJDRA==")
      .mockReturnValueOnce("data:image/webp;base64,QQ==");

    const result = await compressImageFile(new File(["image"], "photo.png", { type: "image/png" }), {
      maxEncodedBytes: 1,
      loadImage: async () => ({ source: {} as CanvasImageSource, width: 1920, height: 1080 }),
      createCanvas: () => ({ drawImage, toDataUrl })
    });

    expect(result).toEqual({ ok: true, value: "data:image/webp;base64,QQ==" });
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 1280, 720);
    expect(toDataUrl).toHaveBeenNthCalledWith(1, "image/webp", 0.82);
    expect(toDataUrl).toHaveBeenNthCalledWith(2, "image/webp", 0.74);
  });

  it("falls back to JPEG when WebP encoding is unavailable", async () => {
    const toDataUrl = vi
      .fn()
      .mockReturnValueOnce("data:image/png;base64,QQ==")
      .mockReturnValueOnce("data:image/jpeg;base64,QQ==");

    const result = await compressImageFile(new File(["image"], "photo.png", { type: "image/png" }), {
      maxEncodedBytes: 1,
      loadImage: async () => ({ source: {} as CanvasImageSource, width: 1, height: 1 }),
      createCanvas: () => ({ drawImage: vi.fn(), toDataUrl })
    });

    expect(result).toEqual({ ok: true, value: "data:image/jpeg;base64,QQ==" });
    expect(toDataUrl).toHaveBeenNthCalledWith(1, "image/webp", 0.82);
    expect(toDataUrl).toHaveBeenNthCalledWith(2, "image/jpeg", 0.82);
  });

  it("returns a Korean error when no encoded image can fit the limit", async () => {
    const result = await compressImageFile(new File(["image"], "photo.png", { type: "image/png" }), {
      maxEncodedBytes: 1,
      loadImage: async () => ({ source: {} as CanvasImageSource, width: 1, height: 1 }),
      createCanvas: () => ({
        drawImage: vi.fn(),
        toDataUrl: vi.fn(() => "data:image/webp;base64,QUJDRA==")
      })
    });

    expect(result).toEqual({
      ok: false,
      message: "이미지를 180KB 이하로 줄이지 못했습니다. 다른 이미지를 선택해 주세요."
    });
  });
});
