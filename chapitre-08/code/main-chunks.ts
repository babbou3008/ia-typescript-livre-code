import { GUIDE } from "./corpus.ts";
import { chunkText } from "./rag.ts";

const plain = chunkText(GUIDE, 150, 0);
console.log(`sans chevauchement : ${plain.length} passages`);
plain.forEach((c, i) => console.log(`  #${i + 1} ${JSON.stringify(c.slice(0, 60))}`));
const overlapped = chunkText(GUIDE, 150, 40);
console.log(`avec chevauchement de 40 : ${overlapped.length} passages, le deuxième commence par`);
console.log(`  ${JSON.stringify(overlapped[1].slice(0, 60))}`);
