import mammoth from "mammoth";
import { extractText as extractPdfText } from "unpdf";
import type { DocumentFileType } from "@awave-agente/shared";

async function extract(file: Blob, type: DocumentFileType): Promise<string> {
  switch (type) {
    case "pdf": {
      const { text } = await extractPdfText(new Uint8Array(await file.arrayBuffer()), { mergePages: true });
      return text;
    }
    case "docx": {
      const { value } = await mammoth.extractRawText({ buffer: Buffer.from(await file.arrayBuffer()) });
      return value;
    }
    default:
      return file.text(); // txt, md, csv
  }
}

export async function extractText(file: Blob, type: DocumentFileType): Promise<string> {
  // O Postgres recusa o caractere nulo, que aparece em alguns PDFs.
  return (await extract(file, type)).replaceAll("\u0000", "").trim();
}
