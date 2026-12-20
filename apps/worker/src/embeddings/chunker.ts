interface Chunk {
  content: string;
  metadata: {
    chunk_index: number;
    start_char: number;
    end_char: number;
  };
}

const CHUNK_SIZE = 1000; // characters
const CHUNK_OVERLAP = 200;

// Um emoji ocupa duas posições; cortar no meio gera um texto que o Postgres recusa.
function splitsSurrogatePair(text: string, index: number) {
  const code = text.charCodeAt(index);
  return code >= 0xdc00 && code <= 0xdfff;
}

export function chunkText(text: string): Chunk[] {
  const chunks: Chunk[] = [];
  let start = 0;

  while (start < text.length) {
    let end = start + CHUNK_SIZE;

    // Try to break at a paragraph or sentence boundary
    if (end < text.length) {
      const breakPoints = ["\n\n", "\n", ". ", "! ", "? "];
      for (const bp of breakPoints) {
        // Procura só na segunda metade do trecho: lastIndexOf no texto inteiro varreria até o início.
        const from = start + CHUNK_SIZE / 2 + 1;
        const found = text.slice(from, end + bp.length).lastIndexOf(bp);
        if (found !== -1) {
          end = from + found + bp.length;
          break;
        }
      }
      if (splitsSurrogatePair(text, end)) end--;
    } else {
      end = text.length;
    }

    const content = text.slice(start, end).trim();
    if (content.length > 0) {
      chunks.push({
        content,
        metadata: { chunk_index: chunks.length, start_char: start, end_char: end },
      });
    }

    // Sem esta saída, a sobreposição voltaria para antes do fim e o laço não terminaria.
    if (end >= text.length) break;
    start = end - CHUNK_OVERLAP;
    if (splitsSurrogatePair(text, start)) start--;
  }

  return chunks;
}
