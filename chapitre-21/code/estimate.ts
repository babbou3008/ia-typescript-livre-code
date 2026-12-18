// Rough order of magnitude (about 4 characters per token), as in chapters 19 and 20.
export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);
