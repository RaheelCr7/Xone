import { describe, expect, it } from "vitest";
import { sniffImageType } from "./imageType";

const pad = (head: number[]) => new Uint8Array([...head, ...new Array(Math.max(0, 16 - head.length)).fill(0)]);

describe("sniffImageType", () => {
  it("recognises the four allowed formats from their magic bytes", () => {
    expect(sniffImageType(pad([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageType(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffImageType(pad([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]))).toBe("image/gif");
    expect(sniffImageType(pad([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe("image/webp");
  });
  it("rejects anything else, including HTML and SVG disguised as images", () => {
    expect(sniffImageType(new TextEncoder().encode("<html><script>alert(1)</script>"))).toBeNull();
    expect(sniffImageType(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
    expect(sniffImageType(new Uint8Array([0x47, 0x49, 0x46]))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });
});
