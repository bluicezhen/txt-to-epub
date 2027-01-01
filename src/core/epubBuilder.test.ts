import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { buildEpub } from "./epubBuilder";
import type { BookMeta, Chapter } from "../types";

describe("lines to paragraphs for zh-CN", () => {
  it("keeps one line per paragraph for typical Chinese novel text", async () => {
    const lines: string[] = [
      "　　第一行内容。",
      "　　第二行内容。",
      "　　第三行内容？",
    ];

    const chapter: Chapter = {
      id: "ch1",
      title: "第1章 测试",
      lines,
    };

    const meta: BookMeta = {
      title: "测试小说",
      author: "测试作者",
      language: "zh-CN",
    };

    const blob = await buildEpub(meta, [chapter]);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xhtml = await zip.file("OEBPS/chapter-1.xhtml")?.async("string");
    expect(xhtml).toBeTruthy();

    // 只要能看到三个 <p> 标签，大概率说明并没有把三行合并成一个段落。
    const pCount = (xhtml!.match(/<p>/g) || []).length;
    expect(pCount).toBeGreaterThanOrEqual(3);
  });
});

describe("EPUB compression", () => {
  it("compresses chapter content with DEFLATE while keeping mimetype uncompressed (STORE)", async () => {
    const lines = Array.from(
      { length: 200 },
      (_, i) => `　　这是第 ${i + 1} 段用于验证 EPUB 压缩体积的小说正文内容，重复出现的中文文本在 DEFLATE 压缩下应当明显缩小。`,
    );
    const rawTextBytes = new TextEncoder().encode(lines.join("\n")).byteLength;

    const blob = await buildEpub(
      { title: "压缩测试", author: "作者", language: "zh-CN" },
      [{ id: "ch1", title: "第一章", lines }],
    );
    const buf = new Uint8Array(await blob.arrayBuffer());

    // ZIP local file header: first entry must be uncompressed (method 0 = STORE) "mimetype"
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint16(8, true)).toBe(0);
    const firstNameLen = view.getUint16(26, true);
    const firstName = new TextDecoder().decode(buf.slice(30, 30 + firstNameLen));
    expect(firstName).toBe("mimetype");

    // Compressed EPUB must be significantly smaller than raw plain text
    expect(blob.size).toBeLessThan(rawTextBytes * 0.5);

    // Content must still decompress cleanly via JSZip
    const zip = await JSZip.loadAsync(buf);
    const xhtml = await zip.file("OEBPS/chapter-1.xhtml")?.async("string");
    expect(xhtml).toContain("这是第 200 段用于验证 EPUB 压缩体积的小说正文内容");
  });
});
